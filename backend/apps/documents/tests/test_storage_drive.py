from datetime import date
from decimal import Decimal
from urllib.parse import parse_qs, urlparse

import pytest
from django.core import signing

from apps.common import crypto
from apps.documents.api.storage_views import STATE_SALT
from apps.documents.models import Document, WorkspaceStorage
from apps.loans import services as loan_services

from .conftest import PDF
from .helpers import URL, data_of, send, start, upload_document

pytestmark = pytest.mark.django_db

STORAGE = "/api/v1/storage"
CALLBACK = f"{STORAGE}/google/callback"


def connect(client, code="good-code", state=None, headers=None):
    """Run the whole connect dance: ask for the Google address, then be sent back with a code."""
    headers = headers or {}
    if state is None:
        started = client.post(f"{STORAGE}/google/connect", **headers)
        assert started.status_code == 200, started.content
        state = parse_qs(urlparse(data_of(started)["authorization_url"]).query)["state"][0]
    return client.get(CALLBACK, {"code": code, "state": state}, **headers)


def use_drive(client, headers=None):
    response = client.patch(STORAGE, {"provider": "gdrive"}, format="json", **(headers or {}))
    assert response.status_code == 200, response.content


def make_loan(workspace, **overrides):
    return loan_services.create_loan(
        workspace=workspace,
        user=None,
        name="Home Loan",
        lender="HDFC",
        type="Home Loan",
        loan_amount=Decimal("100000"),
        emi_amount=Decimal("9000"),
        start_date=date(2026, 1, 1),
        first_due_date=date(2030, 1, 10),
        **overrides,
    )


@pytest.fixture
def drive(auth_client, fake_drive):
    """A workspace with Google Drive connected and chosen for new uploads."""
    assert connect(auth_client).status_code == 302
    use_drive(auth_client)
    return fake_drive


def drive_documents(fake):
    return {f["name"]: fake.path_of(fid) for fid, f in fake.files.items() if not f["trashed"]}


# ── settings ────────────────────────────────────────────────────────────────


def test_by_default_documents_use_dueless_storage(auth_client, fake_drive):
    data = data_of(auth_client.get(STORAGE))
    assert data == {
        "provider": "default",
        "default_provider": "local",
        "google": {"configured": True, "connected": False, "email": ""},
    }


def test_the_server_says_when_google_drive_is_not_set_up(auth_client, settings):
    settings.GOOGLE_OAUTH_CLIENT_ID = settings.GOOGLE_OAUTH_CLIENT_SECRET = ""
    assert data_of(auth_client.get(STORAGE))["google"]["configured"] is False
    response = auth_client.post(f"{STORAGE}/google/connect")
    assert (
        response.status_code == 503 and response.json()["error"]["code"] == "drive_not_configured"
    )


def test_drive_cannot_be_chosen_before_it_is_connected(auth_client, fake_drive):
    response = auth_client.patch(STORAGE, {"provider": "gdrive"}, format="json")
    assert response.status_code == 409 and response.json()["error"]["code"] == "drive_not_connected"


def test_an_unknown_provider_is_rejected(auth_client):
    assert (
        "provider"
        in auth_client.patch(STORAGE, {"provider": "dropbox"}, format="json").json()["error"][
            "details"
        ]
    )


# ── connecting ──────────────────────────────────────────────────────────────


def test_connecting_asks_google_only_for_files_dueless_creates(auth_client, fake_drive):
    started = auth_client.post(f"{STORAGE}/google/connect")
    state = parse_qs(urlparse(data_of(started)["authorization_url"]).query)["state"][0]
    claims = signing.loads(state, salt=STATE_SALT)
    assert set(claims) == {"workspace", "user"}


def test_a_successful_connection_makes_the_dueless_folder_and_stores_the_token_encrypted(
    auth_client, fake_drive, workspace
):
    response = connect(auth_client)
    assert response.status_code == 302
    assert response["Location"] == "http://localhost:3000/documents?drive=connected"
    row = WorkspaceStorage.objects.get(workspace=workspace)
    assert row.drive_connected and row.google_email == "asha@gmail.com"
    assert row.google_refresh_token != "refresh-secret-123"  # never stored in the clear
    assert crypto.decrypt(row.google_refresh_token) == "refresh-secret-123"
    assert fake_drive.folders[row.drive_root_folder_id]["name"] == "Dueless"
    assert fake_drive.folders[row.drive_root_folder_id]["parent"] is None
    assert row.provider == "default"  # connecting does not switch uploads by itself
    body = auth_client.get(STORAGE).content.decode()
    assert "refresh-secret-123" not in body and "asha@gmail.com" in body


def test_reconnecting_reuses_the_same_dueless_folder(auth_client, fake_drive, workspace):
    connect(auth_client)
    first = WorkspaceStorage.objects.get(workspace=workspace).drive_root_folder_id
    auth_client.post(f"{STORAGE}/google/disconnect")
    connect(auth_client)
    assert WorkspaceStorage.objects.get(workspace=workspace).drive_root_folder_id == first
    assert len([f for f in fake_drive.folders.values() if f["name"] == "Dueless"]) == 1


@pytest.mark.parametrize(
    "params",
    [
        {"code": "good-code", "state": "garbage"},
        {"code": "good-code"},
        {"state": "x"},
        {"error": "access_denied"},
    ],
)
def test_a_broken_callback_goes_back_to_the_app_with_a_reason(auth_client, fake_drive, params):
    response = auth_client.get(CALLBACK, params)
    assert response.status_code == 302
    assert response["Location"].startswith("http://localhost:3000/documents?drive=")
    assert not response["Location"].endswith("connected")


def test_google_refusing_the_code_is_an_error_not_a_crash(auth_client, fake_drive, workspace):
    response = connect(auth_client, code="bad-code")
    assert response["Location"].endswith("drive=error")
    assert not WorkspaceStorage.objects.filter(
        workspace=workspace, google_refresh_token__gt=""
    ).exists()


def test_cancelling_at_google_is_reported_as_cancelled(auth_client, fake_drive):
    assert auth_client.get(CALLBACK, {"error": "access_denied"})["Location"].endswith(
        "drive=cancelled"
    )


def test_the_callback_needs_the_person_who_started_it_to_be_signed_in(
    auth_client, client, fake_drive
):
    started = auth_client.post(f"{STORAGE}/google/connect")
    state = parse_qs(urlparse(data_of(started)["authorization_url"]).query)["state"][0]
    client.logout()
    assert client.get(CALLBACK, {"code": "good-code", "state": state})["Location"].endswith(
        "drive=error"
    )


def test_someone_else_cannot_finish_a_connection_started_by_another_user(
    auth_client, client, fake_drive, other_user, workspace
):
    started = auth_client.post(f"{STORAGE}/google/connect")
    state = parse_qs(urlparse(data_of(started)["authorization_url"]).query)["state"][0]
    client.force_login(other_user)
    response = client.get(CALLBACK, {"code": "good-code", "state": state})
    assert response["Location"].endswith("drive=error")
    assert not WorkspaceStorage.objects.filter(
        workspace=workspace, google_refresh_token__gt=""
    ).exists()


def test_an_old_state_is_not_accepted(auth_client, fake_drive, workspace, user, settings):
    stale = signing.dumps({"workspace": str(workspace.id), "user": str(user.id)}, salt=STATE_SALT)
    import apps.documents.api.storage_views as views

    original = views.STATE_MAX_AGE_SECONDS
    views.STATE_MAX_AGE_SECONDS = -1
    try:
        assert connect(auth_client, state=stale)["Location"].endswith("drive=error")
    finally:
        views.STATE_MAX_AGE_SECONDS = original


def test_only_an_owner_or_admin_can_manage_storage(
    auth_client, family, user, other_user, make_member, fake_drive
):
    headers = {"HTTP_X_WORKSPACE_ID": str(family.id)}
    make_member(family, other_user, "member")
    auth_client.force_login(other_user)
    assert (
        auth_client.get(STORAGE, **headers).status_code == 200
    )  # anyone in the workspace may look
    assert (
        auth_client.patch(STORAGE, {"provider": "default"}, format="json", **headers).status_code
        == 403
    )
    assert auth_client.post(f"{STORAGE}/google/connect", **headers).status_code == 403
    assert auth_client.post(f"{STORAGE}/google/disconnect", **headers).status_code == 403


def test_a_member_cannot_complete_a_connection_for_a_workspace_they_do_not_manage(
    auth_client, family, other_user, make_member, fake_drive
):
    make_member(family, other_user, "member")
    auth_client.force_login(other_user)
    state = signing.dumps(
        {"workspace": str(family.id), "user": str(other_user.id)}, salt=STATE_SALT
    )
    assert connect(auth_client, state=state)["Location"].endswith("drive=error")
    assert not WorkspaceStorage.objects.filter(workspace=family).exists()


# ── uploading to and reading from Drive ─────────────────────────────────────


def test_new_documents_go_into_a_subfolder_per_category(auth_client, drive, storage_root):
    document = upload_document(auth_client, category="Insurance", filename="policy.pdf")
    stored = Document.objects.get(pk=document["id"])
    assert stored.storage_provider == "gdrive" and stored.storage_key in drive.files
    assert drive_documents(drive) == {"policy.pdf": "Dueless/Insurance"}
    assert drive.files[stored.storage_key]["data"] == PDF
    assert not storage_root.exists() or not any(p.is_file() for p in storage_root.rglob("*"))


def test_loan_documents_go_under_loans_in_a_folder_for_that_loan(auth_client, drive, workspace):
    loan = make_loan(workspace, loan_number="HL-77")
    upload_document(auth_client, category="Financial", filename="agreement.pdf", loan=str(loan.id))
    assert drive_documents(drive) == {"agreement.pdf": "Dueless/Loans/Home Loan (HL-77)"}


def test_the_same_folder_is_reused_not_recreated(auth_client, drive):
    upload_document(auth_client, category="Medical", filename="a.pdf")
    upload_document(auth_client, category="Medical", filename="b.pdf")
    assert [f["name"] for f in drive.folders.values()].count("Medical") == 1


def test_a_document_can_be_downloaded_from_drive(auth_client, drive):
    document = upload_document(auth_client)
    response = auth_client.get(f"{URL}/{document['id']}/content")
    assert response.status_code == 200 and b"".join(response.streaming_content) == PDF


def test_the_stored_token_is_enough_no_new_google_sign_in_for_each_upload(auth_client, drive):
    upload_document(auth_client)
    upload_document(auth_client, filename="b.pdf")
    assert drive.issued == 0  # the access token from connecting was reused


def test_if_the_user_deletes_the_folder_the_next_upload_makes_it_again(auth_client, drive):
    upload_document(auth_client, category="Medical", filename="a.pdf")
    folder = next(fid for fid, f in drive.folders.items() if f["name"] == "Medical")
    drive.folders[folder]["trashed"] = True
    upload_document(auth_client, category="Medical", filename="b.pdf")
    assert drive_documents(drive)["b.pdf"] == "Dueless/Medical"
    assert (
        len([f for f in drive.folders.values() if f["name"] == "Medical" and not f["trashed"]]) == 1
    )


def test_a_drive_failure_leaves_the_document_waiting_so_the_upload_can_be_retried(
    auth_client, drive, monkeypatch
):
    from apps.documents.storage.errors import StorageError

    created = data_of(start(auth_client))
    original = drive.upload
    monkeypatch.setattr(drive, "upload", lambda *a, **k: (_ for _ in ()).throw(StorageError()))
    failed = send(auth_client, created["id"])
    assert failed.status_code == 502 and failed.json()["error"]["code"] == "storage_error"
    assert Document.objects.get(pk=created["id"]).upload_status == "pending"
    monkeypatch.setattr(drive, "upload", original)
    assert send(auth_client, created["id"]).status_code == 200


def test_deleting_a_document_moves_its_drive_file_to_the_trash(auth_client, drive):
    document = upload_document(auth_client)
    assert auth_client.delete(f"{URL}/{document['id']}").status_code == 200
    assert (
        drive_documents(drive) == {}
    )  # trashed, so the user can still restore it from Drive's bin
    assert any(f["trashed"] for f in drive.files.values())


def test_documents_stored_before_switching_stay_where_they_were(auth_client, fake_drive):
    before = upload_document(auth_client)  # stored locally
    connect(auth_client)
    use_drive(auth_client)
    after = upload_document(auth_client, filename="new.pdf")
    assert Document.objects.get(pk=before["id"]).storage_provider == "local"
    assert Document.objects.get(pk=after["id"]).storage_provider == "gdrive"
    assert auth_client.get(f"{URL}/{before['id']}/content").status_code == 200


def test_switching_back_sends_new_documents_to_dueless_storage(auth_client, drive):
    assert auth_client.patch(STORAGE, {"provider": "default"}, format="json").status_code == 200
    document = upload_document(auth_client)
    assert Document.objects.get(pk=document["id"]).storage_provider == "local"
    assert drive.files == {}


# ── losing access ───────────────────────────────────────────────────────────


def test_if_google_access_was_removed_uploads_say_so_and_the_connection_is_cleared(
    auth_client, drive, workspace
):
    from django.core.cache import cache

    cache.clear()  # the cached access token has expired
    drive.access_revoked = True
    created = data_of(start(auth_client))
    response = send(auth_client, created["id"])
    assert response.status_code == 409 and response.json()["error"]["code"] == "drive_not_connected"
    row = WorkspaceStorage.objects.get(workspace=workspace)
    assert not row.drive_connected and row.provider == "default"
    assert data_of(auth_client.get(STORAGE))["google"]["connected"] is False
    # and the next upload simply uses Dueless storage again
    assert upload_document(auth_client, filename="next.pdf")["storage_provider"] == "local"


def test_starting_an_upload_to_a_disconnected_drive_is_refused_clearly(
    auth_client, drive, workspace
):
    WorkspaceStorage.objects.filter(workspace=workspace).update(google_refresh_token="")
    response = start(auth_client)
    assert response.status_code == 409 and response.json()["error"]["code"] == "drive_not_connected"
    assert Document.objects.count() == 0


def test_disconnecting_revokes_the_grant_and_stops_access_to_drive_files(
    auth_client, drive, workspace
):
    document = upload_document(auth_client)
    response = auth_client.post(f"{STORAGE}/google/disconnect")
    assert response.status_code == 200
    data = data_of(response)
    assert data["provider"] == "default" and data["google"]["connected"] is False
    assert drive.revoked_tokens == ["refresh-secret-123"]
    row = WorkspaceStorage.objects.get(workspace=workspace)
    assert row.google_refresh_token == "" and row.google_email == ""
    gone = auth_client.get(f"{URL}/{document['id']}/content")
    assert gone.status_code == 409 and gone.json()["error"]["code"] == "drive_not_connected"
    assert drive.files  # the files themselves are left alone in the user's Drive


def test_a_token_that_can_no_longer_be_decrypted_reads_as_not_connected(
    auth_client, drive, workspace, settings
):
    from django.core.cache import cache

    document = upload_document(auth_client)
    cache.clear()
    settings.FIELD_ENCRYPTION_KEY = "q3k4q4S5t8hQ1yq6s0n7bG3x2Zk9m5Wv1Yp8aR6cD0E="
    response = auth_client.get(f"{URL}/{document['id']}/content")
    assert response.status_code == 409 and response.json()["error"]["code"] == "drive_not_connected"


# ── isolation ───────────────────────────────────────────────────────────────


def test_one_workspaces_drive_is_never_used_by_another(auth_client, client, drive, other_user):
    client.force_login(other_user)
    document = upload_document(client)
    assert document["storage_provider"] == "local"
    assert data_of(client.get(STORAGE))["google"]["connected"] is False
    assert drive.files == {}


# ── encryption ──────────────────────────────────────────────────────────────


def test_encryption_round_trips_and_is_not_deterministic():
    first, second = crypto.encrypt("secret"), crypto.encrypt("secret")
    assert first != "secret" and first != second
    assert crypto.decrypt(first) == crypto.decrypt(second) == "secret"


def test_a_value_encrypted_with_another_key_cannot_be_read(settings):
    token = crypto.encrypt("secret")
    settings.FIELD_ENCRYPTION_KEY = "q3k4q4S5t8hQ1yq6s0n7bG3x2Zk9m5Wv1Yp8aR6cD0E="
    with pytest.raises(crypto.DecryptionError):
        crypto.decrypt(token)
