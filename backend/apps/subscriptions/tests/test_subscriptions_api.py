from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.subscriptions.models import Subscription
from apps.subscriptions.rules import brand_of, initials_of, monthly_cost

URL = "/api/v1/subscriptions"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_sub(workspace, user=None, **overrides) -> Subscription:
    renewal = overrides.pop("renewal_date", today() + timedelta(days=20))
    fields = {
        "name": "Netflix",
        "category": "Entertainment",
        "plan": "Premium",
        "amount": Decimal("649"),
        "frequency": "Monthly",
        "start_date": today() - timedelta(days=400),
        "status": "Active",
        "created_by": user,
        **overrides,
    }
    return Subscription.objects.create(
        workspace=workspace, renewal_date=renewal, anchor_day=renewal.day, **fields
    )


def payload(**overrides) -> dict:
    return {
        "name": "Spotify",
        "category": "Music",
        "plan": "Individual",
        "amount": 119,
        "frequency": "Monthly",
        "start_date": str(today() - timedelta(days=100)),
        "renewal_date": str(today() + timedelta(days=10)),
        "status": "Active",
        "payment_method": "UPI",
        "payment_account": "Google Pay",
        "website": "spotify.com",
        "reminder_enabled": True,
        "reminder_timing": "3 days before",
        "notes": "",
        **overrides,
    }


def data_of(response):
    return response.json()["data"]


# ── derived values (no database) ────────────────────────────────────────────


@pytest.mark.parametrize(
    ("name", "initials", "brand"),
    [
        ("Netflix", "N", "netflix"),
        ("YouTube Premium", "YP", "youtube"),
        ("Microsoft 365", "M", "microsoft"),
        ("Amazon Prime", "AP", "amazon"),
        ("  gym  ", "G", "generic"),
        ("123", "1", "generic"),
    ],
)
def test_initials_and_brand_come_from_the_name(name, initials, brand):
    assert initials_of(name) == initials
    assert brand_of(name) == brand


@pytest.mark.parametrize(
    ("amount", "frequency", "expected"),
    [
        (1200, "Monthly", "1200.00"),
        (1200, "Yearly", "100.00"),
        (300, "Quarterly", "100.00"),
        (12, "Weekly", "52.00"),
    ],
)
def test_monthly_cost_normalises_every_billing_cycle(amount, frequency, expected):
    assert monthly_cost(Decimal(amount), frequency) == Decimal(expected)


# ── create / read / update / delete ─────────────────────────────────────────


def test_create_returns_the_record_with_derived_fields(auth_client, workspace, user):
    response = auth_client.post(URL, payload(), format="json")
    assert response.status_code == 201
    data = data_of(response)
    sub = Subscription.objects.get(pk=data["id"])
    assert sub.workspace_id == workspace.id and sub.created_by_id == user.id
    assert (data["initials"], data["brand"]) == ("S", "spotify")
    assert data["renewal_in_days"] == 10
    assert data["status"] == "Active" and data["expiring_soon"] is False
    assert sub.anchor_day == sub.renewal_date.day


def test_a_client_cannot_choose_the_workspace_owner_or_payment_date(
    auth_client, workspace, other_workspace, other_user
):
    response = auth_client.post(
        URL,
        payload(
            workspace=str(other_workspace.id),
            created_by=str(other_user.id),
            last_paid_on="2020-01-01",
        ),
        format="json",
    )
    sub = Subscription.objects.get(pk=data_of(response)["id"])
    assert sub.workspace_id == workspace.id
    assert sub.created_by_id != other_user.id
    assert sub.last_paid_on is None


def test_optional_fields_default_sensibly(auth_client):
    minimal = {
        "name": "Gym",
        "category": "Health & Fitness",
        "amount": 500,
        "frequency": "Monthly",
        "start_date": "2026-01-01",
        "renewal_date": str(today() + timedelta(days=3)),
    }
    data = data_of(auth_client.post(URL, minimal, format="json"))
    assert data["status"] == "Active"
    assert data["reminder_enabled"] is True and data["reminder_timing"] == "3 days before"
    assert data["plan"] == "" and data["website"] == ""


def test_required_fields_are_reported(auth_client):
    response = auth_client.post(URL, {}, format="json")
    assert set(response.json()["error"]["details"]) == {
        "name",
        "category",
        "amount",
        "frequency",
        "start_date",
        "renewal_date",
    }


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"amount": 0}, "amount"),
        ({"amount": -5}, "amount"),
        ({"amount": 1_000_000_000_000}, "amount"),
        ({"frequency": "Fortnightly"}, "frequency"),
        ({"status": "Expiring soon"}, "status"),  # derived, not something you can set
        ({"reminder_timing": "tomorrow"}, "reminder_timing"),
        ({"renewal_date": "12/10/2026"}, "renewal_date"),
        ({"start_date": "2999-01-01"}, "renewal_date"),  # renewal before start
    ],
)
def test_bad_input_is_rejected(auth_client, override, field):
    response = auth_client.post(URL, payload(**override), format="json")
    assert response.status_code == 400
    assert field in response.json()["error"]["details"]


def test_database_refuses_a_non_positive_amount(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        make_sub(workspace, amount=Decimal("0"))


def test_update_and_delete(auth_client, workspace, user):
    sub = make_sub(workspace, user)
    patched = auth_client.patch(
        f"{URL}/{sub.id}", {"status": "Paused", "amount": 700}, format="json"
    )
    assert patched.status_code == 200
    assert data_of(patched)["status"] == "Paused" and data_of(patched)["amount"] == 700
    assert auth_client.delete(f"{URL}/{sub.id}").status_code == 200
    assert auth_client.get(f"{URL}/{sub.id}").status_code == 404
    assert Subscription.all_objects.get(pk=sub.pk).deleted_at is not None


def test_changing_the_renewal_date_moves_the_anchor_day(auth_client, workspace, user):
    sub = make_sub(workspace, user, renewal_date=date(2030, 1, 31))
    auth_client.patch(f"{URL}/{sub.id}", {"renewal_date": "2030-03-15"}, format="json")
    sub.refresh_from_db()
    assert sub.anchor_day == 15


def test_a_partial_update_still_checks_the_dates_against_the_stored_ones(
    auth_client, workspace, user
):
    sub = make_sub(workspace, user, start_date=today() - timedelta(days=10))
    response = auth_client.patch(
        f"{URL}/{sub.id}", {"renewal_date": str(today() - timedelta(days=30))}, format="json"
    )
    assert response.status_code == 400


def test_list_is_paginated_and_ordered_by_renewal_date(auth_client, workspace):
    make_sub(workspace, name="Later", renewal_date=today() + timedelta(days=30))
    make_sub(workspace, name="Sooner", renewal_date=today() + timedelta(days=2))
    body = auth_client.get(URL).json()
    assert [s["name"] for s in body["data"]] == ["Sooner", "Later"]
    assert body["meta"]["pagination"]["total"] == 2


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, payload(), format="json").status_code == 401


# ── "Expiring soon" is derived ──────────────────────────────────────────────


@pytest.mark.parametrize(
    ("status", "days", "expected"),
    [
        ("Active", 7, True),
        ("Active", 8, False),
        ("Active", 0, True),
        ("Active", -3, True),  # the renewal date has passed and nobody marked it paid
        ("Trial", 2, True),
        ("Paused", 2, False),
        ("Cancelled", 2, False),
    ],
)
def test_expiring_soon_depends_on_status_and_renewal_date(
    auth_client, workspace, status, days, expected
):
    sub = make_sub(workspace, status=status, renewal_date=today() + timedelta(days=days))
    data = data_of(auth_client.get(f"{URL}/{sub.id}"))
    assert data["expiring_soon"] is expected
    assert data["status"] == status  # the stored status is untouched
    assert data["renewal_in_days"] == days


# ── mark as paid ────────────────────────────────────────────────────────────


def mark_paid(client, sub, renewal_date=None, **extra):
    body = {"renewal_date": str(renewal_date or sub.renewal_date), **extra}
    return client.post(f"{URL}/{sub.id}/mark-paid", body, format="json")


@pytest.mark.parametrize(
    ("frequency", "start", "expected"),
    [
        ("Weekly", date(2030, 1, 10), date(2030, 1, 17)),
        ("Monthly", date(2030, 1, 31), date(2030, 2, 28)),
        ("Quarterly", date(2030, 1, 15), date(2030, 4, 15)),
        ("Yearly", date(2030, 2, 28), date(2031, 2, 28)),
    ],
)
def test_mark_paid_advances_one_billing_cycle(auth_client, workspace, frequency, start, expected):
    sub = make_sub(workspace, frequency=frequency, renewal_date=start)
    response = mark_paid(auth_client, sub)
    assert response.status_code == 200
    assert data_of(response)["renewal_date"] == str(expected)
    assert data_of(response)["last_paid_on"] == str(today())


def test_a_renewal_on_the_31st_returns_to_the_31st(auth_client, workspace):
    sub = make_sub(workspace, renewal_date=date(2030, 1, 31))
    mark_paid(auth_client, sub)  # -> 28 Feb
    sub.refresh_from_db()
    mark_paid(auth_client, sub)  # -> 31 Mar, not 28 Mar
    sub.refresh_from_db()
    assert sub.renewal_date == date(2030, 3, 31)


def test_paying_the_same_renewal_twice_is_a_conflict_and_skips_no_cycle(auth_client, workspace):
    sub = make_sub(workspace, renewal_date=date(2030, 1, 10))
    original = sub.renewal_date
    assert mark_paid(auth_client, sub, original).status_code == 200
    again = mark_paid(auth_client, sub, original)  # a double click
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"
    sub.refresh_from_db()
    assert sub.renewal_date == date(2030, 2, 10)


def test_paying_a_trial_makes_it_a_paid_subscription(auth_client, workspace):
    sub = make_sub(workspace, status="Trial")
    assert data_of(mark_paid(auth_client, sub))["status"] == "Active"


@pytest.mark.parametrize("status", ["Paused", "Cancelled"])
def test_a_paused_or_cancelled_subscription_has_nothing_to_pay(auth_client, workspace, status):
    sub = make_sub(workspace, status=status)
    response = mark_paid(auth_client, sub)
    assert response.status_code == 400
    assert "status" in response.json()["error"]["details"]


def test_the_payment_date_cannot_be_in_the_future(auth_client, workspace):
    sub = make_sub(workspace)
    response = mark_paid(auth_client, sub, paid_on=str(today() + timedelta(days=2)))
    assert response.status_code == 400


# ── summary and upcoming ────────────────────────────────────────────────────


def test_summary_counts_only_running_subscriptions(auth_client, workspace, other_workspace):
    make_sub(workspace, name="A", amount=Decimal("1200"), renewal_date=today() + timedelta(days=5))
    make_sub(
        workspace,
        name="B",
        amount=Decimal("1200"),
        frequency="Yearly",
        status="Trial",
        renewal_date=today() + timedelta(days=60),
    )
    make_sub(workspace, name="C", status="Paused")
    make_sub(workspace, name="D", status="Cancelled")
    make_sub(other_workspace, name="Secret", amount=Decimal("99999"))
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data["active_count"] == 2 and data["paused_count"] == 1
    # B is a trial that first charges in 60 days, so it is not a cost yet.
    assert Decimal(str(data["monthly_estimate"])) == Decimal("1200.00")
    assert Decimal(str(data["annual_projection"])) == Decimal("14400.00")
    assert data["upcoming_count"] == 1
    assert Decimal(str(data["next_30_days"])) == Decimal("1200")


def test_upcoming_is_running_subscriptions_within_thirty_days_soonest_first(auth_client, workspace):
    make_sub(workspace, name="Third", renewal_date=today() + timedelta(days=25))
    make_sub(workspace, name="First", renewal_date=today() + timedelta(days=1))
    make_sub(workspace, name="Late", renewal_date=today() - timedelta(days=2))
    make_sub(workspace, name="Far", renewal_date=today() + timedelta(days=40))
    make_sub(workspace, name="Paused", status="Paused", renewal_date=today() + timedelta(days=3))
    rows = data_of(auth_client.get(f"{URL}/upcoming"))
    assert [r["name"] for r in rows] == ["Late", "First", "Third"]


def test_deleted_subscriptions_leave_the_summary(auth_client, workspace):
    sub = make_sub(workspace)
    auth_client.delete(f"{URL}/{sub.id}")
    assert data_of(auth_client.get(f"{URL}/summary"))["active_count"] == 0
    assert data_of(auth_client.get(f"{URL}/upcoming")) == []


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_subscriptions_are_invisible_everywhere(
    auth_client, other_workspace, other_user
):
    theirs = make_sub(other_workspace, other_user)
    assert data_of(auth_client.get(URL)) == []
    for method, suffix, body in [
        ("get", "", None),
        ("patch", "", {"amount": 1}),
        ("delete", "", None),
        ("post", "/mark-paid", {"renewal_date": str(theirs.renewal_date)}),
    ]:
        call = getattr(auth_client, method)
        path = f"{URL}/{theirs.id}{suffix}"
        response = call(path) if body is None else call(path, body, format="json")
        assert response.status_code == 404, (method, suffix)
        assert response.json()["error"]["code"] == "not_found"
        assert str(theirs.id) not in response.content.decode()
    theirs.refresh_from_db()
    assert theirs.deleted_at is None and theirs.last_paid_on is None
    assert theirs.amount == Decimal("649.00")


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_the_workspace_header_selects_a_shared_workspace(auth_client, family, user):
    make_sub(family, user, name="Family plan")
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))
    assert [s["name"] for s in data_of(response)] == ["Family plan"]
    assert data_of(auth_client.get(URL)) == []


# ── roles in a shared workspace ─────────────────────────────────────────────


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}


def test_a_viewer_can_read_but_not_write(auth_client, family, user, other_user, make_member):
    sub = make_sub(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.post(URL, payload(), format="json", **headers).status_code == 403
    body = {"renewal_date": str(sub.renewal_date)}
    assert (
        auth_client.post(f"{URL}/{sub.id}/mark-paid", body, format="json", **headers).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{sub.id}", **headers).status_code == 403


def test_a_member_changes_only_their_own(auth_client, family, user, other_user, make_member):
    owners = make_sub(family, user)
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
    owners = make_sub(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "admin")
    body = {"renewal_date": str(owners.renewal_date)}
    assert (
        auth_client.post(f"{URL}/{owners.id}/mark-paid", body, format="json", **headers).status_code
        == 200
    )
    assert auth_client.delete(f"{URL}/{owners.id}", **headers).status_code == 200


# ── query counts ────────────────────────────────────────────────────────────


def test_list_query_count_does_not_grow_with_rows(
    auth_client, workspace, django_assert_max_num_queries
):
    for i in range(25):
        make_sub(workspace, name=f"S{i}")
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(URL, {"page_size": 25}))) == 25


# ── custom cycles ───────────────────────────────────────────────────────────


def custom(count, unit, **extra):
    return {"frequency": "Custom", "interval_count": count, "interval_unit": unit, **extra}


@pytest.mark.parametrize(
    ("count", "unit", "label"),
    [(28, "Days", "Every 28 days"), (2, "Weeks", "Every 2 weeks"), (1, "Months", "Every month")],
)
def test_a_custom_cycle_is_stored_and_labelled(auth_client, count, unit, label):
    response = auth_client.post(URL, payload(**custom(count, unit)), format="json")
    assert response.status_code == 201
    data = data_of(response)
    assert (data["interval_count"], data["interval_unit"]) == (count, unit)
    assert data["cycle_label"] == label


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"frequency": "Custom"}, "interval_count"),
        ({"frequency": "Custom", "interval_count": 28}, "interval_unit"),
        (custom(0, "Days"), "interval_count"),
        (custom(5000, "Days"), "interval_count"),
        (custom(1, "Years"), "interval_unit"),
        ({"end_date": "2000-01-01"}, "end_date"),
    ],
)
def test_bad_cycle_or_end_date_is_rejected(auth_client, override, field):
    response = auth_client.post(URL, payload(**override), format="json")
    assert response.status_code == 400
    assert field in response.json()["error"]["details"]


def test_leaving_a_custom_cycle_clears_the_interval(auth_client):
    created = data_of(auth_client.post(URL, payload(**custom(28, "Days")), format="json"))
    response = auth_client.patch(f"{URL}/{created['id']}", {"frequency": "Monthly"}, format="json")
    data = data_of(response)
    assert data["interval_count"] is None and data["interval_unit"] == ""


@pytest.mark.parametrize(
    ("count", "unit", "expected"),
    [(28, "Days", "2030-02-28"), (3, "Weeks", "2030-02-21"), (6, "Months", "2030-07-31")],
)
def test_mark_paid_advances_a_custom_cycle(auth_client, count, unit, expected):
    body = payload(**custom(count, unit, renewal_date="2030-01-31"))
    created = data_of(auth_client.post(URL, body, format="json"))
    response = auth_client.post(
        f"{URL}/{created['id']}/mark-paid", {"renewal_date": "2030-01-31"}, format="json"
    )
    assert data_of(response)["renewal_date"] == expected


@pytest.mark.parametrize(
    ("amount", "count", "unit", "expected"),
    [(280, 28, "Days", "304.17"), (100, 2, "Weeks", "216.67"), (600, 6, "Months", "100.00")],
)
def test_monthly_cost_of_a_custom_cycle(amount, count, unit, expected):
    assert monthly_cost(Decimal(amount), "Custom", count, unit) == Decimal(expected)


# ── who it is for, account number, end date ─────────────────────────────────


def test_account_number_and_person_are_stored(auth_client):
    body = payload(account_number="98765 43210", for_whom="Mum")
    data = data_of(auth_client.post(URL, body, format="json"))
    assert (data["account_number"], data["for_whom"]) == ("98765 43210", "Mum")


def test_the_last_payment_before_the_end_date_leaves_nothing_due(auth_client, workspace):
    renewal = today() + timedelta(days=2)
    sub = make_sub(workspace, renewal_date=renewal, end_date=renewal + timedelta(days=5))
    paid = data_of(mark_paid(auth_client, sub))
    assert paid["payment_due"] is False and paid["ended"] is False
    assert paid["expiring_soon"] is False
    again = mark_paid(auth_client, sub, paid["renewal_date"])
    assert again.status_code == 400 and "end_date" in again.json()["error"]["details"]
    assert data_of(auth_client.get(f"{URL}/upcoming")) == []
    summary = data_of(auth_client.get(f"{URL}/summary"))
    assert summary["active_count"] == 1 and summary["monthly_estimate"] == 0


def test_an_ended_subscription_is_not_counted(auth_client, workspace):
    make_sub(
        workspace,
        renewal_date=today() - timedelta(days=1),
        end_date=today() - timedelta(days=1),
    )
    summary = data_of(auth_client.get(f"{URL}/summary"))
    assert summary["active_count"] == 0 and summary["next_30_days"] == 0
    assert data_of(auth_client.get(URL))[0]["ended"] is True


def test_a_trial_counts_towards_the_estimate_once_its_first_charge_is_near(auth_client, workspace):
    make_sub(
        workspace, status="Trial", amount=Decimal("300"), renewal_date=today() + timedelta(days=10)
    )
    make_sub(
        workspace, status="Trial", amount=Decimal("999"), renewal_date=today() + timedelta(days=300)
    )
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert Decimal(str(data["monthly_estimate"])) == Decimal("300.00")
    assert data["active_count"] == 2 and data["upcoming_count"] == 1
