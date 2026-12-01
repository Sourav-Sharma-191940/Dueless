from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.transactions.models import Transaction

URL = "/api/v1/transactions"
pytestmark = pytest.mark.django_db


def make_txn(workspace, user=None, **overrides) -> Transaction:
    fields = {
        "type": "Expense",
        "amount": Decimal("100.00"),
        "description": "Groceries",
        "merchant": "Nature's Basket",
        "category": "Food & Dining",
        "payment_method": "UPI",
        "date": date(2026, 10, 5),
        "created_by": user,
    }
    return Transaction.objects.create(workspace=workspace, **{**fields, **overrides})


def payload(**overrides) -> dict:
    return {
        "type": "Expense",
        "amount": 1499,
        "description": "Electricity bill",
        "merchant": "Tata Power",
        "category": "Utilities",
        "payment_method": "UPI",
        "date": "2026-10-02",
        "notes": "",
        **overrides,
    }


# ── create / read / update / delete ─────────────────────────────────────────


def test_create_returns_the_record_in_the_workspace(auth_client, workspace, user):
    response = auth_client.post(URL, payload(), format="json")

    assert response.status_code == 201
    data = response.json()["data"]
    assert data["amount"] == 1499
    assert data["category"] == "Utilities"
    assert data["payment_method"] == "UPI"
    txn = Transaction.objects.get(pk=data["id"])
    assert txn.workspace_id == workspace.id
    assert txn.created_by_id == user.id


def test_a_client_cannot_choose_the_workspace_or_owner_in_the_body(
    auth_client, workspace, other_workspace, other_user
):
    response = auth_client.post(
        URL,
        payload(workspace=str(other_workspace.id), created_by=str(other_user.id)),
        format="json",
    )

    assert response.status_code == 201
    txn = Transaction.objects.get(pk=response.json()["data"]["id"])
    assert txn.workspace_id == workspace.id
    assert txn.created_by_id != other_user.id


def test_list_is_paginated_newest_first_with_meta(auth_client, workspace):
    for day in range(1, 4):
        make_txn(workspace, date=date(2026, 10, day))

    response = auth_client.get(URL, {"page_size": 2})

    body = response.json()
    assert [t["date"] for t in body["data"]] == ["2026-10-03", "2026-10-02"]
    assert body["meta"]["pagination"] == {"page": 1, "page_size": 2, "total": 3, "total_pages": 2}


def test_page_size_is_capped(auth_client, workspace):
    response = auth_client.get(URL, {"page_size": 100000})

    assert response.json()["meta"]["pagination"]["page_size"] == 100


def test_retrieve_update_and_delete(auth_client, workspace, user):
    txn = make_txn(workspace, user)

    assert auth_client.get(f"{URL}/{txn.id}").status_code == 200

    patched = auth_client.patch(f"{URL}/{txn.id}", {"amount": 250.5}, format="json")
    assert patched.status_code == 200
    assert patched.json()["data"]["amount"] == 250.5

    assert auth_client.delete(f"{URL}/{txn.id}").status_code == 200
    assert auth_client.get(f"{URL}/{txn.id}").status_code == 404


def test_delete_is_soft_and_the_row_is_kept(auth_client, workspace, user):
    txn = make_txn(workspace, user)

    auth_client.delete(f"{URL}/{txn.id}")

    assert Transaction.objects.filter(pk=txn.pk).count() == 0
    kept = Transaction.all_objects.get(pk=txn.pk)
    assert kept.deleted_at is not None
    assert auth_client.get(URL).json()["data"] == []


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, payload(), format="json").status_code == 401


# ── validation ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize("amount", [0, -5, "abc", 1_000_000_000_000, 10.123])
def test_bad_amounts_are_rejected(auth_client, amount):
    response = auth_client.post(URL, payload(amount=amount), format="json")

    assert response.status_code == 400
    assert "amount" in response.json()["error"]["details"]


def test_required_fields_are_reported(auth_client):
    response = auth_client.post(URL, {}, format="json")

    assert set(response.json()["error"]["details"]) == {
        "type",
        "amount",
        "description",
        "category",
        "date",
    }


def test_unknown_type_and_bad_date_are_rejected(auth_client):
    response = auth_client.post(URL, payload(type="Gift", date="31/10/2026"), format="json")

    assert set(response.json()["error"]["details"]) == {"type", "date"}


def test_database_refuses_a_non_positive_amount_even_if_the_api_is_bypassed(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        make_txn(workspace, amount=Decimal("0"))


# ── search, filter, order ───────────────────────────────────────────────────


def test_filters_and_search(auth_client, workspace):
    make_txn(
        workspace,
        description="Salary",
        type="Income",
        category="Salary",
        merchant="Acme",
        amount=5000,
    )
    make_txn(
        workspace,
        description="Rent",
        category="Housing",
        merchant="Landlord",
        payment_method="Bank transfer",
    )
    make_txn(workspace, description="Coffee", category="Food & Dining", merchant="Blue Tokai")

    def ids(**params):
        return sorted(t["description"] for t in auth_client.get(URL, params).json()["data"])

    assert ids(type="Income") == ["Salary"]
    assert ids(category="Housing") == ["Rent"]
    assert ids(payment_method="Bank transfer") == ["Rent"]
    assert ids(search="blue") == ["Coffee"]  # merchant, case-insensitive
    assert ids(search="  ") == ["Coffee", "Rent", "Salary"]  # blank search means no filter


def test_date_range_filter_is_inclusive(auth_client, workspace):
    for day in (1, 15, 30):
        make_txn(workspace, description=f"d{day}", date=date(2026, 10, day))

    response = auth_client.get(URL, {"date_from": "2026-10-15", "date_to": "2026-10-30"})

    assert sorted(t["description"] for t in response.json()["data"]) == ["d15", "d30"]


def test_ordering_by_amount(auth_client, workspace):
    for amount in (30, 10, 20):
        make_txn(workspace, amount=amount)

    response = auth_client.get(URL, {"ordering": "-amount"})

    assert [t["amount"] for t in response.json()["data"]] == [30, 20, 10]


def test_list_query_count_does_not_grow_with_rows(
    auth_client, workspace, django_assert_max_num_queries
):
    for i in range(25):
        make_txn(workspace, description=f"t{i}")

    with django_assert_max_num_queries(7):
        assert len(auth_client.get(URL, {"page_size": 25}).json()["data"]) == 25


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_records_are_invisible_everywhere(auth_client, other_workspace, other_user):
    theirs = make_txn(other_workspace, other_user)

    assert auth_client.get(URL).json()["data"] == []
    missing = auth_client.get(f"{URL}/{theirs.id}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"
    assert str(theirs.id) not in missing.content.decode()
    assert auth_client.patch(f"{URL}/{theirs.id}", {"amount": 1}, format="json").status_code == 404
    assert auth_client.delete(f"{URL}/{theirs.id}").status_code == 404
    theirs.refresh_from_db()
    assert theirs.amount == Decimal("100.00") and theirs.deleted_at is None


def test_asking_for_a_workspace_you_do_not_belong_to_is_404_not_403(auth_client, other_workspace):
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id))

    assert response.status_code == 404


def test_a_garbage_workspace_header_is_404(auth_client):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID="not-a-uuid").status_code == 404


def test_the_workspace_header_selects_a_shared_workspace(auth_client, family, user):
    make_txn(family, user, description="Family dinner")

    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))

    assert [t["description"] for t in response.json()["data"]] == ["Family dinner"]
    assert auth_client.get(URL).json()["data"] == []  # personal workspace is separate


# ── roles inside a shared workspace ─────────────────────────────────────────


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}


def test_a_viewer_can_read_but_not_write(auth_client, family, user, other_user, make_member):
    txn = make_txn(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")

    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.post(URL, payload(), format="json", **headers).status_code == 403
    assert (
        auth_client.patch(f"{URL}/{txn.id}", {"amount": 1}, format="json", **headers).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{txn.id}", **headers).status_code == 403


def test_a_member_can_change_their_own_records_but_not_others(
    auth_client, family, user, other_user, make_member
):
    owners = make_txn(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "member")
    mine = auth_client.post(URL, payload(), format="json", **headers).json()["data"]["id"]

    assert (
        auth_client.patch(f"{URL}/{mine}", {"amount": 5}, format="json", **headers).status_code
        == 200
    )
    forbidden = auth_client.patch(f"{URL}/{owners.id}", {"amount": 5}, format="json", **headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "permission_denied"
    assert auth_client.delete(f"{URL}/{owners.id}", **headers).status_code == 403


def test_an_admin_can_change_anyones_records(auth_client, family, user, other_user, make_member):
    owners = make_txn(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "admin")

    assert (
        auth_client.patch(f"{URL}/{owners.id}", {"amount": 5}, format="json", **headers).status_code
        == 200
    )
    assert auth_client.delete(f"{URL}/{owners.id}", **headers).status_code == 200


# ── categories ──────────────────────────────────────────────────────────────


def test_categories_lists_only_this_workspaces_distinct_names(
    auth_client, workspace, other_workspace
):
    make_txn(workspace, category="Housing")
    make_txn(workspace, category="Housing")
    make_txn(workspace, category="Travel")
    make_txn(other_workspace, category="Secret")

    assert auth_client.get(f"{URL}/categories").json()["data"] == ["Housing", "Travel"]
