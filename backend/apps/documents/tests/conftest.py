import pytest

from apps.documents.storage import google_drive
from apps.documents.storage.errors import StorageError

PDF = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n" + b"x" * 200
PNG = b"\x89PNG\r\n\x1a\n" + b"y" * 100


class FakeDrive:
    """An in-memory Google Drive that behaves like the real API for what Dueless uses."""

    configured = True

    def __init__(self):
        self.folders = {}  # id -> {"name", "parent", "trashed"}
        self.files = {}  # id -> {"name", "parent", "type", "data", "trashed"}
        self.revoked_tokens = []
        self.access_revoked = False  # the user removed Dueless's access in their Google account
        self.issued = 0
        self.email = "asha@gmail.com"

    # OAuth
    def authorization_url(self, state):
        return f"https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state={state}"

    def exchange_code(self, code):
        if code != "good-code":
            raise StorageError
        return google_drive.Grant("refresh-secret-123", "access-0", 3600, self.email)

    def refresh_access(self, refresh_token):
        if self.access_revoked:
            raise google_drive.DriveAccessRevoked
        self.issued += 1
        return f"access-{self.issued}", 3600

    def revoke(self, token):
        self.revoked_tokens.append(token)

    # Drive
    def find_folder(self, access, name, parent=None):
        for fid, f in self.folders.items():
            if f["name"] == name and f["parent"] == parent and not f["trashed"]:
                return fid
        return None

    def create_folder(self, access, name, parent=None):
        fid = f"folder-{len(self.folders) + 1}"
        self.folders[fid] = {"name": name, "parent": parent, "trashed": False}
        return fid

    def folder_exists(self, access, folder_id):
        return folder_id in self.folders and not self.folders[folder_id]["trashed"]

    def upload(self, access, name, parent, content_type, data):
        if not self.folder_exists(access, parent):
            raise google_drive.DriveNotFound
        fid = f"file-{len(self.files) + 1}"
        self.files[fid] = {
            "name": name,
            "parent": parent,
            "type": content_type,
            "data": data,
            "trashed": False,
        }
        return fid

    def file_size(self, access, file_id):
        f = self.files.get(file_id)
        return None if f is None or f["trashed"] else len(f["data"])

    def stream(self, access, file_id):
        f = self.files.get(file_id)
        if f is None or f["trashed"]:
            raise google_drive.DriveNotFound
        return iter([f["data"][:50], f["data"][50:]])

    def trash(self, access, file_id):
        if file_id in self.files:
            self.files[file_id]["trashed"] = True

    # helpers for assertions
    def path_of(self, file_id):
        parts, parent = [], self.files[file_id]["parent"]
        while parent:
            parts.append(self.folders[parent]["name"])
            parent = self.folders[parent]["parent"]
        return "/".join(reversed(parts))


@pytest.fixture(autouse=True)
def storage_root(settings, tmp_path):
    """Every test keeps its files in its own temporary folder."""
    settings.DOCUMENT_LOCAL_ROOT = tmp_path / "files"
    settings.DOCUMENT_STORAGE = "local"
    return settings.DOCUMENT_LOCAL_ROOT


@pytest.fixture
def fake_drive(settings, monkeypatch):
    drive = FakeDrive()
    monkeypatch.setattr(google_drive, "drive_api", lambda: drive)
    settings.GOOGLE_OAUTH_CLIENT_ID = "test-client"
    settings.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret"
    return drive
