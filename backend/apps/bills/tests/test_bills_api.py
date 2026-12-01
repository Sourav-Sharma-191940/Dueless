from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.bills import services
from apps.bills.models import Bill, BillPayment
from apps.bills.rules import bill_status

URL = "/api/v1/bills"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_bill(workspace, user=None, **overrides) -> Bill:
    due = overrides.pop("due_date", today() + timedelta(days=10))
    fields = {
        "name": "Electricity Bill",
        "payee": "Tata Power",
        "category": "Utilities",
        "amount": Decimal("1499"),
        "frequency": "Monthly",
        "payment_method": "UPI",
        "created_by": user,
        **overrides,
    }
    return Bill.objects.create(workspace=workspace, due_date=due, anchor_day=due.day, **fields)


def payload(**overrides) -> dict:
    return {
        "name": "Internet Bill",
        "payee": "Airtel Fiber",
        "category": "Internet",
        "amount": 999,
        "due_date": str(today() + timedelta(days=10)),
        "frequency": "Monthly",
        "payment_method": "Credit Card",
        "payment_account": "HDFC Regalia",
        "reminder_enabled": True,
        "notes": "",
        **overrides,
    }


def data_of(response):
    return response.json()["data"]


# ── derived status (no database) ────────────────────────────────────────────

TODAY = date(2026, 10, 10)


@pytest.mark.parametrize(
    ("frequency", "paid", "offset", "expected"),
    [
        ("One-time", True, 30, "Paid"),
        ("One-time", True, -30, "Paid"),
        ("One-time", False, -1, "Overdue"),
        ("One-time", False, 0, "Due soon"),
        ("One-time", False, 3, "Due soon"),
        ("One-time", False, 4, "Upcoming"),
        # A repeating bill has already moved on after a payment, so it is never "Paid".
        ("Monthly", True, 20, "Upcoming"),
        ("Monthly", True, -2, "Overdue"),
        ("Monthly", False, 2, "Due soon"),
    ],
)
def test_status_is_derived(frequency, paid, offset, expected):
    assert bill_status(frequency, paid, TODAY + timedelta(days=offset), TODAY) == expected


# ── create / read / update / delete ─────────────────────────────────────────


def test_create_returns_the_record_with_derived_fields(auth_client, workspace, user):
    response = auth_client.post(URL, payload(), format="json")
    assert response.status_code == 201
    data = data_of(response)
    bill = Bill.objects.get(pk=data["id"])
    assert bill.workspace_id == workspace.id and bill.created_by_id == user.id
    assert data["status"] == "Upcoming" and data["days_until_due"] == 10
    assert data["last_paid_on"] is None
    assert bill.anchor_day == bill.due_date.day


def test_a_client_cannot_choose_the_workspace_or_owner(
    auth_client, workspace, other_workspace, other_user
):
    response = auth_client.post(
        URL,
        payload(workspace=str(other_workspace.id), created_by=str(other_user.id)),
        format="json",
    )
    bill = Bill.objects.get(pk=data_of(response)["id"])
    assert bill.workspace_id == workspace.id and bill.created_by_id != other_user.id


def test_a_new_bill_due_in_the_past_is_overdue(auth_client):
    data = data_of(
        auth_client.post(URL, payload(due_date=str(today() - timedelta(days=2))), format="json")
    )
    assert data["status"] == "Overdue" and data["days_until_due"] == -2


def test_required_fields_are_reported(auth_client):
    response = auth_client.post(URL, {}, format="json")
    assert set(response.json()["error"]["details"]) == {
        "name",
        "payee",
        "category",
        "amount",
        "due_date",
        "frequency",
    }


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"amount": 0}, "amount"),
        ({"amount": -1}, "amount"),
        ({"amount": 1_000_000_000_000}, "amount"),
        ({"frequency": "Daily"}, "frequency"),
        ({"due_date": "10/10/2026"}, "due_date"),
        ({"status": "Scheduled"}, None),  # not a field at all: ignored, never stored
    ],
)
def test_bad_input_is_rejected(auth_client, override, field):
    response = auth_client.post(URL, payload(**override), format="json")
    if field is None:
        assert response.status_code == 201
        assert data_of(response)["status"] == "Upcoming"
    else:
        assert response.status_code == 400
        assert field in response.json()["error"]["details"]


def test_database_refuses_a_non_positive_amount(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        make_bill(workspace, amount=Decimal("0"))


def test_update_and_delete(auth_client, workspace, user):
    bill = make_bill(workspace, user)
    patched = auth_client.patch(f"{URL}/{bill.id}", {"amount": 1600}, format="json")
    assert patched.status_code == 200 and data_of(patched)["amount"] == 1600
    assert auth_client.delete(f"{URL}/{bill.id}").status_code == 200
    assert auth_client.get(f"{URL}/{bill.id}").status_code == 404
    assert Bill.all_objects.get(pk=bill.pk).deleted_at is not None


def test_changing_the_due_date_moves_the_anchor_day(auth_client, workspace, user):
    bill = make_bill(workspace, user, due_date=date(2030, 1, 31))
    auth_client.patch(f"{URL}/{bill.id}", {"due_date": "2030-03-15"}, format="json")
    bill.refresh_from_db()
    assert bill.anchor_day == 15


def test_list_is_paginated_and_ordered_by_due_date(auth_client, workspace):
    make_bill(workspace, name="Later", due_date=today() + timedelta(days=20))
    make_bill(workspace, name="Sooner", due_date=today() + timedelta(days=1))
    body = auth_client.get(URL).json()
    assert [b["name"] for b in body["data"]] == ["Sooner", "Later"]
    assert body["meta"]["pagination"]["total"] == 2


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, payload(), format="json").status_code == 401


# ── paying a bill ───────────────────────────────────────────────────────────


def pay(client, bill, due=None, **extra):
    body = {"due_date": str(due or bill.due_date), **extra}
    return client.post(f"{URL}/{bill.id}/mark-paid", body, format="json")


def test_paying_a_repeating_bill_records_a_payment_and_moves_the_due_date(
    auth_client, workspace, user
):
    bill = make_bill(workspace, user, due_date=date(2030, 1, 15), amount=Decimal("1499"))
    response = pay(auth_client, bill)
    assert response.status_code == 200
    data = data_of(response)
    assert data["due_date"] == "2030-02-15"
    assert data["last_paid_on"] == str(today())
    assert data["status"] == "Upcoming"  # not "Paid": the next cycle is open
    payment = BillPayment.objects.get(bill=bill)
    assert (payment.amount, payment.paid_on, payment.for_due_date) == (
        Decimal("1499.00"),
        today(),
        date(2030, 1, 15),
    )
    assert payment.payment_method == "UPI" and payment.created_by_id == user.id


@pytest.mark.parametrize(
    ("frequency", "start", "expected"),
    [
        ("Weekly", date(2030, 1, 10), date(2030, 1, 17)),
        ("Monthly", date(2030, 1, 31), date(2030, 2, 28)),
        ("Quarterly", date(2030, 1, 15), date(2030, 4, 15)),
        ("Half-yearly", date(2030, 8, 31), date(2031, 2, 28)),
        ("Yearly", date(2030, 3, 1), date(2031, 3, 1)),
    ],
)
def test_the_next_due_date_follows_the_frequency(
    auth_client, workspace, frequency, start, expected
):
    bill = make_bill(workspace, frequency=frequency, due_date=start)
    assert data_of(pay(auth_client, bill))["due_date"] == str(expected)


def test_a_bill_due_on_the_31st_returns_to_the_31st(auth_client, workspace):
    bill = make_bill(workspace, due_date=date(2030, 1, 31))
    pay(auth_client, bill)  # -> 28 Feb
    bill.refresh_from_db()
    pay(auth_client, bill)  # -> 31 Mar, not 28 Mar
    bill.refresh_from_db()
    assert bill.due_date == date(2030, 3, 31)


def test_paying_a_one_time_bill_marks_it_paid_and_keeps_its_due_date(auth_client, workspace):
    bill = make_bill(workspace, frequency="One-time", due_date=today() + timedelta(days=2))
    data = data_of(pay(auth_client, bill))
    assert data["status"] == "Paid"
    assert data["due_date"] == str(bill.due_date)
    assert data["last_paid_on"] == str(today())
    assert data_of(auth_client.get(f"{URL}/{bill.id}"))["status"] == "Paid"  # and it stays paid


def test_a_one_time_bill_cannot_be_paid_twice(auth_client, workspace):
    bill = make_bill(workspace, frequency="One-time")
    assert pay(auth_client, bill).status_code == 200
    again = pay(auth_client, bill)
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"
    assert BillPayment.objects.filter(bill=bill).count() == 1


def test_paying_the_same_cycle_twice_is_a_conflict_and_skips_nothing(auth_client, workspace):
    bill = make_bill(workspace, due_date=date(2030, 1, 10))
    original = bill.due_date
    assert pay(auth_client, bill, original).status_code == 200
    again = pay(auth_client, bill, original)  # a double click, or a stale second tab
    assert again.status_code == 409
    bill.refresh_from_db()
    assert bill.due_date == date(2030, 2, 10)
    assert BillPayment.objects.filter(bill=bill).count() == 1


def test_the_amount_and_date_of_a_payment_can_differ_from_the_bill(auth_client, workspace):
    bill = make_bill(workspace, amount=Decimal("1000"))
    yesterday = today() - timedelta(days=1)
    pay(auth_client, bill, amount=1234.5, paid_on=str(yesterday), payment_method="Cash")
    payment = BillPayment.objects.get(bill=bill)
    assert (payment.amount, payment.paid_on, payment.payment_method) == (
        Decimal("1234.50"),
        yesterday,
        "Cash",
    )


def test_bad_payment_input_is_rejected_and_records_nothing(auth_client, workspace):
    bill = make_bill(workspace)
    assert pay(auth_client, bill, paid_on=str(today() + timedelta(days=2))).status_code == 400
    assert pay(auth_client, bill, amount=0).status_code == 400
    assert auth_client.post(f"{URL}/{bill.id}/mark-paid", {}, format="json").status_code == 400
    assert BillPayment.objects.count() == 0


def test_the_last_payment_date_is_the_most_recent_one(auth_client, workspace):
    bill = make_bill(workspace, due_date=date(2030, 1, 10))
    pay(auth_client, bill, paid_on=str(today() - timedelta(days=5)))
    bill.refresh_from_db()
    pay(auth_client, bill, paid_on=str(today() - timedelta(days=1)))
    assert data_of(auth_client.get(f"{URL}/{bill.id}"))["last_paid_on"] == str(
        today() - timedelta(days=1)
    )


def test_two_simultaneous_payments_cannot_both_succeed(workspace, user):
    """The service locks the bill, so the second caller finds the due date already moved."""
    from apps.common.exceptions import Conflict

    bill = make_bill(workspace, due_date=date(2030, 1, 10))
    services.mark_paid(bill, user=user, due_date=date(2030, 1, 10), paid_on=today())
    with pytest.raises(Conflict):
        services.mark_paid(bill, user=user, due_date=date(2030, 1, 10), paid_on=today())


# ── summary and upcoming ────────────────────────────────────────────────────


def first_of_month(offset=0):
    from apps.common.dates import add_months

    return add_months(today().replace(day=1), offset)


def test_summary_for_this_month(auth_client, workspace, other_workspace, user):
    this_month = first_of_month() + timedelta(days=14)
    make_bill(workspace, name="Rent", amount=Decimal("18000"), due_date=this_month)
    make_bill(workspace, name="Water", amount=Decimal("650"), due_date=today() - timedelta(days=40))
    make_bill(
        workspace,
        name="Next",
        amount=Decimal("500"),
        due_date=first_of_month(1) + timedelta(days=3),
    )
    settled = make_bill(workspace, frequency="One-time", amount=Decimal("300"), due_date=this_month)
    services.mark_paid(settled, user=user, due_date=this_month, paid_on=today())
    make_bill(other_workspace, name="Secret", amount=Decimal("99999"), due_date=this_month)
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert Decimal(str(data["total_due"])) == Decimal("19150")  # 18000 + 650 + 500; paid one is out
    assert Decimal(str(data["due_in_period"])) == Decimal("18000")
    assert data["overdue_count"] >= 1  # Water, plus Rent if its day has passed
    assert Decimal(str(data["paid_in_period"])) == Decimal("300")
    assert data["period"] == "this_month"


def test_summary_for_next_month(auth_client, workspace):
    make_bill(workspace, amount=Decimal("500"), due_date=first_of_month(1) + timedelta(days=3))
    make_bill(workspace, amount=Decimal("777"), due_date=first_of_month() + timedelta(days=3))
    data = data_of(auth_client.get(f"{URL}/summary", {"period": "next_month"}))
    assert Decimal(str(data["due_in_period"])) == Decimal("500")
    assert Decimal(str(data["paid_in_period"])) == 0
    assert data["period"] == "next_month"


def test_summary_rejects_an_unknown_period(auth_client):
    assert auth_client.get(f"{URL}/summary", {"period": "last_year"}).status_code == 400


def test_payments_of_deleted_bills_leave_the_summary(auth_client, workspace, user):
    bill = make_bill(workspace, due_date=today())
    services.mark_paid(bill, user=user, due_date=today(), paid_on=today())
    auth_client.delete(f"{URL}/{bill.id}")
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert Decimal(str(data["paid_in_period"])) == 0 and Decimal(str(data["total_due"])) == 0


def test_upcoming_is_unpaid_bills_due_within_thirty_days_soonest_first(
    auth_client, workspace, user
):
    make_bill(workspace, name="Third", due_date=today() + timedelta(days=25))
    make_bill(workspace, name="First", due_date=today() + timedelta(days=1))
    make_bill(workspace, name="Late", due_date=today() - timedelta(days=2))
    make_bill(workspace, name="Far", due_date=today() + timedelta(days=40))
    done = make_bill(
        workspace, name="Done", frequency="One-time", due_date=today() + timedelta(days=2)
    )
    services.mark_paid(done, user=user, due_date=done.due_date, paid_on=today())
    rows = data_of(auth_client.get(f"{URL}/upcoming"))
    assert [r["name"] for r in rows] == ["Late", "First", "Third"]
    assert rows[0]["status"] == "Overdue"


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_bills_are_invisible_everywhere(auth_client, other_workspace, other_user):
    theirs = make_bill(other_workspace, other_user)
    assert data_of(auth_client.get(URL)) == []
    for method, suffix, body in [
        ("get", "", None),
        ("patch", "", {"amount": 1}),
        ("delete", "", None),
        ("post", "/mark-paid", {"due_date": str(theirs.due_date)}),
    ]:
        call = getattr(auth_client, method)
        path = f"{URL}/{theirs.id}{suffix}"
        response = call(path) if body is None else call(path, body, format="json")
        assert response.status_code == 404, (method, suffix)
        assert response.json()["error"]["code"] == "not_found"
        assert str(theirs.id) not in response.content.decode()
    theirs.refresh_from_db()
    assert theirs.deleted_at is None and theirs.amount == Decimal("1499.00")
    assert BillPayment.objects.count() == 0


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_the_workspace_header_selects_a_shared_workspace(auth_client, family, user):
    make_bill(family, user, name="Family rent")
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))
    assert [b["name"] for b in data_of(response)] == ["Family rent"]
    assert data_of(auth_client.get(URL)) == []


# ── roles in a shared workspace ─────────────────────────────────────────────


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}


def test_a_viewer_can_read_but_not_write(auth_client, family, user, other_user, make_member):
    bill = make_bill(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.post(URL, payload(), format="json", **headers).status_code == 403
    body = {"due_date": str(bill.due_date)}
    assert (
        auth_client.post(f"{URL}/{bill.id}/mark-paid", body, format="json", **headers).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{bill.id}", **headers).status_code == 403


def test_a_member_changes_only_their_own(auth_client, family, user, other_user, make_member):
    owners = make_bill(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "member")
    mine = data_of(auth_client.post(URL, payload(), format="json", **headers))["id"]
    assert (
        auth_client.patch(f"{URL}/{mine}", {"amount": 5}, format="json", **headers).status_code
        == 200
    )
    forbidden = auth_client.patch(f"{URL}/{owners.id}", {"amount": 5}, format="json", **headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "permission_denied"


def test_an_admin_changes_anyones(auth_client, family, user, other_user, make_member):
    owners = make_bill(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "admin")
    body = {"due_date": str(owners.due_date)}
    assert (
        auth_client.post(f"{URL}/{owners.id}/mark-paid", body, format="json", **headers).status_code
        == 200
    )
    assert auth_client.delete(f"{URL}/{owners.id}", **headers).status_code == 200


# ── query counts ────────────────────────────────────────────────────────────


def test_list_query_count_does_not_grow_with_rows(
    auth_client, workspace, user, django_assert_max_num_queries
):
    for i in range(25):
        bill = make_bill(workspace, name=f"B{i}", frequency="One-time")
        if i % 2:
            services.mark_paid(bill, user=user, due_date=bill.due_date, paid_on=today())
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(URL, {"page_size": 25}))) == 25


def test_a_payment_dated_tomorrow_in_utc_is_accepted_for_users_ahead_of_utc(auth_client, workspace):
    """Someone in India is on tomorrow's date for hours each night; their "today" must work."""
    bill = make_bill(workspace)
    response = pay(auth_client, bill, paid_on=str(today() + timedelta(days=1)))
    assert response.status_code == 200
