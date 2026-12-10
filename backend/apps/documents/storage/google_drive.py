"""Google Drive as a place to keep documents.

The user grants Dueless the `drive.file` permission: Dueless can see only the folders and files
it created itself, nothing else in their Drive. Dueless makes a "Dueless" folder, then subfolders
inside it (one per document category, and "Loans/<loan>" for loan documents).
"""

import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.core.cache import cache

from apps.common import crypto

from .base import Storage, UploadInstruction
from .errors import DriveNotConfigured, DriveNotConnected, StorageError

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - a URL, not a secret
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
FILES_URL = "https://www.googleapis.com/drive/v3/files"
UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
# drive.file: only files and folders this app created. `email` lets us show which account it is.
SCOPES = "https://www.googleapis.com/auth/drive.file email"
FOLDER_MIME = "application/vnd.google-apps.folder"
ROOT_FOLDER_NAME = "Dueless"
TIMEOUT = 30
CHUNK = 256 * 1024


class DriveAccessRevoked(Exception):
    """Google no longer honours the stored permission (the user removed Dueless's access)."""


class DriveNotFound(Exception):
    """A folder or file we expected is gone (the user deleted it)."""


@dataclass(frozen=True)
class Grant:
    refresh_token: str
    access_token: str
    expires_in: int
    email: str


def _q(value: str) -> str:
    """Escape a value for a Drive search query."""
    return value.replace("\\", "\\\\").replace("'", "\\'")


class DriveApi:
    """The few Drive and OAuth calls Dueless makes, over plain HTTPS."""

    def __init__(self, session=None):
        self.http = session or requests.Session()

    # ── OAuth ──────────────────────────────────────────────────────────────
    @property
    def configured(self) -> bool:
        return bool(settings.GOOGLE_OAUTH_CLIENT_ID and settings.GOOGLE_OAUTH_CLIENT_SECRET)

    def authorization_url(self, state: str) -> str:
        if not self.configured:
            raise DriveNotConfigured
        query = urlencode(
            {
                "client_id": settings.GOOGLE_OAUTH_CLIENT_ID,
                "redirect_uri": settings.GOOGLE_OAUTH_REDIRECT_URI,
                "response_type": "code",
                "scope": SCOPES,
                # offline + consent: we need a refresh token, which Google only sends on consent.
                "access_type": "offline",
                "prompt": "consent",
                "include_granted_scopes": "true",
                "state": state,
            }
        )
        return f"{AUTH_URL}?{query}"

    def _post_token(self, data: dict) -> dict:
        try:
            response = self.http.post(
                TOKEN_URL,
                data={
                    "client_id": settings.GOOGLE_OAUTH_CLIENT_ID,
                    "client_secret": settings.GOOGLE_OAUTH_CLIENT_SECRET,
                    **data,
                },
                timeout=TIMEOUT,
            )
        except requests.RequestException:
            raise StorageError from None
        if response.status_code == 400 and response.json().get("error") == "invalid_grant":
            raise DriveAccessRevoked
        if not response.ok:
            raise StorageError
        return response.json()

    def exchange_code(self, code: str) -> Grant:
        token = self._post_token(
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings.GOOGLE_OAUTH_REDIRECT_URI,
            }
        )
        refresh = token.get("refresh_token")
        if not refresh:
            raise StorageError("Google did not grant lasting access. Please try connecting again.")
        try:
            info = self.http.get(
                USERINFO_URL,
                headers={"Authorization": f"Bearer {token['access_token']}"},
                timeout=TIMEOUT,
            )
            email = info.json().get("email", "") if info.ok else ""
        except requests.RequestException:
            email = ""
        return Grant(refresh, token["access_token"], int(token.get("expires_in", 3600)), email)

    def refresh_access(self, refresh_token: str) -> tuple[str, int]:
        token = self._post_token({"grant_type": "refresh_token", "refresh_token": refresh_token})
        return token["access_token"], int(token.get("expires_in", 3600))

    def revoke(self, token: str) -> None:
        try:
            self.http.post(REVOKE_URL, data={"token": token}, timeout=TIMEOUT)
        except requests.RequestException:
            pass  # best effort: the user can also remove access from their Google account

    # ── Drive ──────────────────────────────────────────────────────────────
    def _call(self, method: str, url: str, access: str, **kwargs):
        try:
            response = self.http.request(
                method,
                url,
                headers={"Authorization": f"Bearer {access}"},
                timeout=TIMEOUT,
                **kwargs,
            )
        except requests.RequestException:
            raise StorageError from None
        if response.status_code == 404:
            raise DriveNotFound
        if response.status_code == 401:
            raise DriveAccessRevoked
        if not response.ok:
            raise StorageError
        return response

    def find_folder(self, access: str, name: str, parent: str | None = None) -> str | None:
        query = f"mimeType='{FOLDER_MIME}' and trashed=false and name='{_q(name)}'"
        if parent:
            query += f" and '{_q(parent)}' in parents"
        found = self._call(
            "GET", FILES_URL, access, params={"q": query, "fields": "files(id)", "pageSize": 1}
        ).json()["files"]
        return found[0]["id"] if found else None

    def create_folder(self, access: str, name: str, parent: str | None = None) -> str:
        body = {"name": name, "mimeType": FOLDER_MIME}
        if parent:
            body["parents"] = [parent]
        return self._call("POST", FILES_URL, access, json=body, params={"fields": "id"}).json()[
            "id"
        ]

    def folder_exists(self, access: str, folder_id: str) -> bool:
        try:
            info = self._call(
                "GET", f"{FILES_URL}/{folder_id}", access, params={"fields": "id,trashed"}
            )
        except DriveNotFound:
            return False
        return not info.json().get("trashed", False)

    def upload(self, access: str, name: str, parent: str, content_type: str, data: bytes) -> str:
        boundary = uuid.uuid4().hex
        meta = json.dumps({"name": name, "parents": [parent]}).encode()
        body = (
            f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode()
            + meta
            + f"\r\n--{boundary}\r\nContent-Type: {content_type}\r\n\r\n".encode()
            + data
            + f"\r\n--{boundary}--".encode()
        )
        response = self._call(
            "POST",
            UPLOAD_URL,
            access,
            params={"uploadType": "multipart", "fields": "id"},
            data=body,
            headers={"Content-Type": f"multipart/related; boundary={boundary}"},
        )
        return response.json()["id"]

    def file_size(self, access: str, file_id: str) -> int | None:
        try:
            info = self._call(
                "GET", f"{FILES_URL}/{file_id}", access, params={"fields": "size,trashed"}
            ).json()
        except DriveNotFound:
            return None
        return None if info.get("trashed") else int(info.get("size", 0))

    def stream(self, access: str, file_id: str) -> Iterator[bytes]:
        response = self._call(
            "GET", f"{FILES_URL}/{file_id}", access, params={"alt": "media"}, stream=True
        )
        return response.iter_content(CHUNK)

    def trash(self, access: str, file_id: str) -> None:
        try:
            self._call("PATCH", f"{FILES_URL}/{file_id}", access, json={"trashed": True})
        except DriveNotFound:
            pass


def drive_api() -> DriveApi:
    """The Drive client. A function so tests can substitute a fake."""
    return DriveApi()


class GoogleDriveStorage(Storage):
    """A workspace's documents in its own Google Drive, uploaded and read through Dueless."""

    name = "gdrive"

    def __init__(self, workspace_storage, api: DriveApi | None = None):
        self.settings_row = workspace_storage
        self.api = api or drive_api()

    # ── access token (cached for most of its hour) ─────────────────────────
    def _access(self) -> str:
        row = self.settings_row
        if not row.drive_connected:
            raise DriveNotConnected
        cache_key = f"gdrive-access:{row.pk}"
        token = cache.get(cache_key)
        if token:
            return token
        try:
            token, expires_in = self.api.refresh_access(crypto.decrypt(row.google_refresh_token))
        except (DriveAccessRevoked, crypto.DecryptionError):
            disconnect(row)
            raise DriveNotConnected from None
        cache.set(cache_key, token, max(expires_in - 120, 60))
        return token

    # ── folders ────────────────────────────────────────────────────────────
    @staticmethod
    def folder_path(document) -> list[str]:
        loan = document.loan
        if loan is not None and loan.deleted_at is None:
            label = f"{loan.name} ({loan.loan_number})" if loan.loan_number else loan.name
            return ["Loans", label.replace("/", "-")]
        return [document.category]

    def _folder(self, access: str, path: list[str], *, fresh: bool = False) -> str:
        row = self.settings_row
        parent = row.drive_root_folder_id
        for depth in range(1, len(path) + 1):
            key = "/".join(path[:depth])
            folder = None if fresh else row.drive_folder_ids.get(key)
            if not folder:
                folder = self.api.find_folder(
                    access, path[depth - 1], parent
                ) or self.api.create_folder(access, path[depth - 1], parent)
                row.drive_folder_ids[key] = folder
                row.save(update_fields=["drive_folder_ids", "updated_at"])
            parent = folder
        return parent

    # ── Storage interface ──────────────────────────────────────────────────
    def upload_instruction(self, document) -> UploadInstruction:
        return UploadInstruction(mode="api", url=f"/documents/{document.id}/content")

    def store(self, document, uploaded_file) -> None:
        access = self._access()
        data = uploaded_file.read()
        path = self.folder_path(document)
        try:
            parent = self._folder(access, path)
            try:
                file_id = self.api.upload(
                    access, document.original_filename, parent, document.content_type, data
                )
            except DriveNotFound:  # the user deleted the folder: rebuild it and try once more
                parent = self._folder(access, path, fresh=True)
                file_id = self.api.upload(
                    access, document.original_filename, parent, document.content_type, data
                )
        except DriveAccessRevoked:
            disconnect(self.settings_row)
            raise DriveNotConnected from None
        document.storage_key = file_id

    def size_in_storage(self, document) -> int | None:
        return self.api.file_size(self._access(), document.storage_key)

    def open(self, document) -> Iterator[bytes]:
        try:
            return self.api.stream(self._access(), document.storage_key)
        except DriveNotFound:
            raise StorageError("This file is no longer in your Google Drive.") from None
        except DriveAccessRevoked:
            disconnect(self.settings_row)
            raise DriveNotConnected from None

    def delete(self, document) -> None:
        if document.storage_key:
            self.api.trash(self._access(), document.storage_key)


# ── connecting and disconnecting ───────────────────────────────────────────


def connect(row, grant: Grant, user, api: DriveApi) -> None:
    """Save a granted connection and make sure the "Dueless" folder exists in the user's Drive."""
    from django.utils import timezone

    root = None
    if row.drive_root_folder_id and api.folder_exists(grant.access_token, row.drive_root_folder_id):
        root = row.drive_root_folder_id  # reconnecting: keep using the same folder
    root = (
        root
        or api.find_folder(grant.access_token, ROOT_FOLDER_NAME)
        or api.create_folder(grant.access_token, ROOT_FOLDER_NAME)
    )
    if root != row.drive_root_folder_id:
        row.drive_folder_ids = {}
    row.drive_root_folder_id = root
    row.google_refresh_token = crypto.encrypt(grant.refresh_token)
    row.google_email = grant.email
    row.connected_by = user
    row.connected_at = timezone.now()
    row.save()
    cache.set(f"gdrive-access:{row.pk}", grant.access_token, max(grant.expires_in - 120, 60))


def disconnect(row, api: DriveApi | None = None, *, revoke: bool = False) -> None:
    """Forget the connection. The files stay in the user's Drive; they just stop being reachable."""
    if revoke and row.google_refresh_token:
        try:
            (api or drive_api()).revoke(crypto.decrypt(row.google_refresh_token))
        except crypto.DecryptionError:
            pass
    row.google_refresh_token = ""
    row.google_email = ""
    row.connected_at = None
    row.provider = row.Choice.DEFAULT
    row.save()
    cache.delete(f"gdrive-access:{row.pk}")
