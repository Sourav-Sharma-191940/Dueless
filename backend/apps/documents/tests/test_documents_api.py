from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.documents.models import Document
from apps.loans import services as loan_services

from .conftest import PDF, PNG
from .helpers import URL, data_of, send, start, upload_document

pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_loan(workspace, **overrides):
    return loan_services.create_loan(
        workspace=workspace,
        user=None,
        name="Home Loan",
        lender="HDFC",
        type="Home Loan",
        loan_amount=Decimal("100000"),
        emi_amount=Decimal("9000"),
        start_date=today(),
        first_due_date=today() + timedelta(days=10),
        **overrides,
    )


# ── the upload flow ─────────────────────────────────────────────────────────


def test_starting_an_upload_creates_a_pending_document_and_says_how_to_send_the_file(
    auth_client, workspace, user
):
    response = start(
        auth_client, name="Health policy", expires_on="2030-01-01", notes="Family floater"
    )
    assert response.status_code == 201
    data = data_of(response)
    document = Document.objects.get(pk=data["id"])
    assert document.workspace_id == workspace.id and document.created_by_id == user.id
    assert document.upload_status == "pending" and document.storage_provider == "local"
    assert (data["name"], data["category"], data["notes"]) == (
        "Health policy",
        "Insurance",
        "Family floater",
    )
    assert data["upload"] == {
        "mode": "api",
        "method": "POST",
        "url": f"/documents/{data['id']}/content",
        "headers": {},
    }
    assert data["file_type"] == "PDF" and data["can_preview"] is True


def test_the_server_decides_the_content_type_not_the_client(auth_client):
    data = data_of(
        start(auth_client, filename="scan.PNG", size_bytes=len(PNG), content_type="text/html")
    )
    assert data["content_type"] == "image/png"


def test_a_pending_document_is_not_listed_until_its_file_arrives(auth_client):
    created = data_of(start(auth_client))
    assert data_of(auth_client.get(URL)) == []
    assert send(auth_client, created["id"]).status_code == 200
    assert [d["id"] for d in data_of(auth_client.get(URL))] == [created["id"]]


def test_the_full_flow_stores_the_file_and_serves_it_back(auth_client, storage_root):
    document = upload_document(auth_client, name="Policy")
    assert document["upload_status"] == "ready" and document["size_bytes"] == len(PDF)
    assert any(path.is_file() for path in storage_root.rglob("*"))
    response = auth_client.get(f"{URL}/{document['id']}/content")
    assert response.status_code == 200
    assert b"".join(response.streaming_content) == PDF
    assert response["Content-Type"] == "application/pdf"
    assert response["Content-Disposition"].startswith("attachment")
    assert response["Cache-Control"] == "private, no-store"


def test_a_pdf_can_be_shown_inline_but_only_when_asked(auth_client):
    document = upload_document(auth_client)
    inline = auth_client.get(f"{URL}/{document['id']}/content", {"disposition": "inline"})
    assert inline["Content-Disposition"].startswith("inline")


def test_documents_that_are_not_safe_to_display_are_always_downloaded(auth_client):
    document = upload_document(auth_client, content=b"a,b\n1,2\n", filename="data.csv")
    response = auth_client.get(f"{URL}/{document['id']}/content", {"disposition": "inline"})
    assert response["Content-Disposition"].startswith("attachment")
    assert document["can_preview"] is False


def test_confirming_twice_is_harmless(auth_client):
    document = upload_document(auth_client)
    assert auth_client.post(f"{URL}/{document['id']}/confirm").status_code == 200


def test_the_file_cannot_be_sent_twice(auth_client):
    document = upload_document(auth_client)
    again = send(auth_client, document["id"])
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"


def test_a_document_still_waiting_for_its_file_cannot_be_downloaded(auth_client):
    created = data_of(start(auth_client))
    assert auth_client.get(f"{URL}/{created['id']}/content").status_code == 404


def test_the_file_name_is_cleaned_and_the_name_defaults_to_it(auth_client):
    data = data_of(start(auth_client, filename="C:\\Users\\asha\\Home Loan Agreement.pdf"))
    assert data["original_filename"] == "Home Loan Agreement.pdf"
    assert data["name"] == "Home Loan Agreement"


# ── what is accepted ────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "filename", ["virus.exe", "page.html", "image.svg", "noextension", "x.pdf.sh"]
)
def test_unsupported_file_types_are_refused(auth_client, filename):
    response = start(auth_client, filename=filename)
    assert response.status_code == 400
    assert "filename" in response.json()["error"]["details"]


def test_a_file_over_the_limit_is_refused(auth_client, settings):
    settings.DOCUMENT_MAX_BYTES = 1000
    response = start(auth_client, size_bytes=1001)
    assert "size_bytes" in response.json()["error"]["details"]
    assert Document.objects.count() == 0


def test_an_empty_file_is_refused(auth_client):
    assert "size_bytes" in start(auth_client, size_bytes=0).json()["error"]["details"]


def test_the_real_bytes_must_match_the_extension(auth_client):
    created = data_of(start(auth_client, filename="fake.pdf", size_bytes=len(PNG)))
    response = send(auth_client, created["id"], content=PNG, name="fake.pdf")
    assert response.status_code == 400 and "file" in response.json()["error"]["details"]
    assert Document.objects.get(pk=created["id"]).upload_status == "pending"


@pytest.mark.parametrize(
    ("filename", "content"),
    [
        ("a.png", PNG),
        ("a.jpg", b"\xff\xd8\xff\xe0" + b"j" * 50),
        ("a.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"w" * 20),
        ("a.docx", b"PK\x03\x04" + b"z" * 50),
        ("a.xlsx", b"PK\x03\x04" + b"z" * 50),
        ("a.txt", b"hello"),
    ],
)
def test_each_supported_type_is_accepted(auth_client, filename, content):
    assert (
        upload_document(auth_client, content=content, filename=filename)["upload_status"] == "ready"
    )


def test_a_text_file_cannot_hide_binary_data(auth_client):
    created = data_of(start(auth_client, filename="a.txt", size_bytes=10))
    assert (
        send(auth_client, created["id"], content=b"abc\x00def\x00\x00", name="a.txt").status_code
        == 400
    )


def test_a_file_larger_than_the_limit_is_refused_even_if_it_announced_less(auth_client, settings):
    settings.DOCUMENT_MAX_BYTES = 300
    created = data_of(start(auth_client, size_bytes=100))
    response = send(auth_client, created["id"], content=PDF + b"z" * 500)
    assert response.status_code == 400


def test_sending_no_file_is_a_clear_error(auth_client):
    created = data_of(start(auth_client))
    response = auth_client.post(f"{URL}/{created['id']}/content", {}, format="multipart")
    assert response.status_code == 400 and "file" in response.json()["error"]["details"]


def test_required_fields_and_bad_values_are_reported(auth_client):
    assert set(auth_client.post(URL, {}, format="json").json()["error"]["details"]) == {
        "category",
        "filename",
        "size_bytes",
    }
    bad = start(auth_client, category="Secrets", expires_on="31/12/2030")
    assert set(bad.json()["error"]["details"]) == {"category", "expires_on"}


# ── derived status ──────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("days", "expected"),
    [
        (None, "Valid"),
        (200, "Valid"),
        (31, "Valid"),
        (30, "Expiring soon"),
        (0, "Expiring soon"),
        (-1, "Expired"),
    ],
)
def test_status_comes_from_the_expiry_date(auth_client, days, expected):
    expires = None if days is None else str(today() + timedelta(days=days))
    assert data_of(start(auth_client, expires_on=expires))["status"] == expected


# ── loans ───────────────────────────────────────────────────────────────────


def test_a_document_can_belong_to_a_loan(auth_client, workspace):
    loan = make_loan(workspace)
    data = data_of(start(auth_client, category="Financial", loan=str(loan.id)))
    assert data["loan"] == str(loan.id) and data["loan_name"] == "Home Loan"


def test_a_loan_from_another_workspace_cannot_be_linked(auth_client, other_workspace):
    theirs = make_loan(other_workspace)
    response = start(auth_client, loan=str(theirs.id))
    assert response.status_code == 400 and "loan" in response.json()["error"]["details"]
    assert Document.objects.count() == 0


def test_the_error_for_a_foreign_loan_is_the_same_as_for_one_that_does_not_exist(
    auth_client, other_workspace
):
    theirs = make_loan(other_workspace)
    missing_id = "00000000-0000-0000-0000-000000000000"
    foreign = start(auth_client, loan=str(theirs.id)).json()["error"]["details"]["loan"]
    missing = start(auth_client, loan=missing_id).json()["error"]["details"]["loan"]
    # The message echoes the id the caller sent; apart from that the two are identical.
    assert [m.replace(str(theirs.id), "ID") for m in foreign] == [
        m.replace(missing_id, "ID") for m in missing
    ]


def test_a_deleted_loan_cannot_be_linked_and_unlinks_existing_documents(auth_client, workspace):
    loan = make_loan(workspace)
    document = upload_document(auth_client, loan=str(loan.id))
    auth_client.delete(f"/api/v1/loans/{loan.id}")
    assert data_of(auth_client.get(f"{URL}/{document['id']}"))["loan"] is None
    assert "loan" in start(auth_client, loan=str(loan.id)).json()["error"]["details"]


def test_a_document_can_be_moved_to_another_loan_or_none(auth_client, workspace, other_workspace):
    first, second = make_loan(workspace), make_loan(workspace, loan_number="2")
    document = upload_document(auth_client, loan=str(first.id))
    moved = auth_client.patch(f"{URL}/{document['id']}", {"loan": str(second.id)}, format="json")
    assert data_of(moved)["loan"] == str(second.id)
    cleared = auth_client.patch(f"{URL}/{document['id']}", {"loan": None}, format="json")
    assert data_of(cleared)["loan"] is None
    theirs = make_loan(other_workspace)
    stolen = auth_client.patch(f"{URL}/{document['id']}", {"loan": str(theirs.id)}, format="json")
    assert stolen.status_code == 400


# ── list, filter, edit, delete ──────────────────────────────────────────────


def test_filters_search_and_paging(auth_client, workspace):
    loan = make_loan(workspace)
    upload_document(
        auth_client, name="Home loan agreement", category="Financial", loan=str(loan.id)
    )
    upload_document(auth_client, name="Car insurance", category="Insurance", notes="renews in May")
    upload_document(auth_client, name="Passport", category="Identity")

    def names(**params):
        return sorted(d["name"] for d in data_of(auth_client.get(URL, params)))

    assert names(category="Insurance") == ["Car insurance"]
    assert names(loan=str(loan.id)) == ["Home loan agreement"]
    assert names(search="MAY") == ["Car insurance"]  # notes, case-insensitive
    assert names(search="  ") == ["Car insurance", "Home loan agreement", "Passport"]
    body = auth_client.get(URL, {"page_size": 2}).json()
    assert len(body["data"]) == 2 and body["meta"]["pagination"]["total"] == 3


def test_editing_changes_details_but_never_the_file(auth_client):
    document = upload_document(auth_client)
    response = auth_client.patch(
        f"{URL}/{document['id']}",
        {
            "name": "Renamed",
            "category": "Medical",
            "notes": "n",
            "expires_on": "2031-02-03",
            "size_bytes": 5,
            "storage_provider": "s3",
            "original_filename": "evil.exe",
            "upload_status": "pending",
        },
        format="json",
    )
    data = data_of(response)
    assert (data["name"], data["category"], data["expires_on"]) == (
        "Renamed",
        "Medical",
        "2031-02-03",
    )
    assert data["size_bytes"] == len(PDF) and data["storage_provider"] == "local"
    assert data["original_filename"] == "policy.pdf" and data["upload_status"] == "ready"


def test_put_is_not_allowed(auth_client):
    document = upload_document(auth_client)
    assert (
        auth_client.put(f"{URL}/{document['id']}", {"name": "x"}, format="json").status_code == 405
    )


def test_deleting_removes_the_file_and_hides_the_record(auth_client, storage_root):
    document = upload_document(auth_client)
    assert auth_client.delete(f"{URL}/{document['id']}").status_code == 200
    assert auth_client.get(f"{URL}/{document['id']}").status_code == 404
    assert not any(path.is_file() for path in storage_root.rglob("*"))
    assert Document.all_objects.get(pk=document["id"]).deleted_at is not None


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, {}, format="json").status_code == 401


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_documents_are_invisible_everywhere(
    auth_client, client, other_user, other_workspace
):
    client.force_login(other_user)
    theirs = upload_document(client)
    client.logout()
    from apps.accounts import services

    mine = services.register_user(
        name="Me", email="me@example.com", password="Tr0ub4dor-horse-staple"
    )
    auth_client.force_login(mine)
    assert data_of(auth_client.get(URL)) == []
    for method, suffix, body in [
        ("get", "", None),
        ("patch", "", {"name": "x"}),
        ("delete", "", None),
        ("get", "/content", None),
        ("post", "/confirm", None),
    ]:
        call = getattr(auth_client, method)
        path = f"{URL}/{theirs['id']}{suffix}"
        response = call(path) if body is None else call(path, body, format="json")
        assert response.status_code == 404, (method, suffix)
        assert response.json()["error"]["code"] == "not_found"
        assert theirs["id"] not in response.content.decode()
    assert send(auth_client, theirs["id"]).status_code == 404
    assert Document.objects.get(pk=theirs["id"]).deleted_at is None


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


# ── roles in a shared workspace ─────────────────────────────────────────────


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}


def test_a_viewer_can_read_and_download_but_not_change_anything(
    auth_client, family, user, other_user, make_member
):
    document = upload_document(auth_client, headers={"HTTP_X_WORKSPACE_ID": str(family.id)})
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.get(f"{URL}/{document['id']}/content", **headers).status_code == 200
    assert start(auth_client, headers=headers).status_code == 403
    assert (
        auth_client.patch(
            f"{URL}/{document['id']}", {"name": "x"}, format="json", **headers
        ).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{document['id']}", **headers).status_code == 403


def test_a_member_changes_only_their_own_documents(
    auth_client, family, user, other_user, make_member
):
    owners = upload_document(auth_client, headers={"HTTP_X_WORKSPACE_ID": str(family.id)})
    headers = as_role(auth_client, other_user, family, make_member, "member")
    mine = data_of(start(auth_client, headers=headers))["id"]
    assert send(auth_client, mine, **headers).status_code == 200
    forbidden = auth_client.patch(f"{URL}/{owners['id']}", {"name": "x"}, format="json", **headers)
    assert forbidden.status_code == 403 and forbidden.json()["error"]["code"] == "permission_denied"
    assert auth_client.delete(f"{URL}/{owners['id']}", **headers).status_code == 403


def test_an_admin_changes_anyones_documents(auth_client, family, user, other_user, make_member):
    owners = upload_document(auth_client, headers={"HTTP_X_WORKSPACE_ID": str(family.id)})
    headers = as_role(auth_client, other_user, family, make_member, "admin")
    assert (
        auth_client.patch(
            f"{URL}/{owners['id']}", {"name": "x"}, format="json", **headers
        ).status_code
        == 200
    )
    assert auth_client.delete(f"{URL}/{owners['id']}", **headers).status_code == 200


# ── storage safety and efficiency ───────────────────────────────────────────


def test_a_stored_path_can_never_escape_the_storage_folder(auth_client, storage_root):
    document = upload_document(auth_client)
    Document.objects.filter(pk=document["id"]).update(storage_key="../../etc/passwd")
    assert auth_client.get(f"{URL}/{document['id']}/content").status_code == 502


def test_list_query_count_does_not_grow_with_rows(
    auth_client, workspace, django_assert_max_num_queries
):
    loan = make_loan(workspace)
    for i in range(12):
        upload_document(auth_client, name=f"Doc {i}", loan=str(loan.id) if i % 2 else None)
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(URL, {"page_size": 12}))) == 12


# ── documents attached to an insurance policy ───────────────────────────────


def test_a_document_can_belong_to_an_insurance_policy_and_be_filtered_by_it(auth_client, workspace):
    from apps.insurance.tests.test_insurance_api import make_policy

    policy = make_policy(workspace)
    data = data_of(start(auth_client, category="Insurance", insurance_policy=str(policy.id)))
    assert data["insurance_policy"] == str(policy.id)
    upload_document(auth_client)  # one that belongs to nothing
    mine = upload_document(auth_client, insurance_policy=str(policy.id))
    listed = data_of(auth_client.get(f"{URL}?insurance_policy={policy.id}"))
    assert [d["id"] for d in listed] == [mine["id"]]


def test_a_policy_from_another_workspace_cannot_be_linked(auth_client, other_workspace):
    from apps.insurance.tests.test_insurance_api import make_policy

    theirs = make_policy(other_workspace)
    response = start(auth_client, insurance_policy=str(theirs.id))
    assert response.status_code == 400
    assert "insurance_policy" in response.json()["error"]["details"]
    assert Document.objects.count() == 0


def test_deleting_a_policy_unlinks_its_documents_but_keeps_them(auth_client, workspace):
    from apps.insurance.tests.test_insurance_api import make_policy

    policy = make_policy(workspace)
    document = upload_document(auth_client, insurance_policy=str(policy.id))
    auth_client.delete(f"/api/v1/insurance/{policy.id}")
    kept = data_of(auth_client.get(f"{URL}/{document['id']}"))
    assert kept["insurance_policy"] is None
