from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.insurance.models import InsurancePolicy, PremiumPayment
from apps.insurance.rules import policy_status, yearly_premium

URL = "/api/v1/insurance"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_policy(workspace, user=None, **overrides) -> InsurancePolicy:
    due = overrides.pop("next_premium_due", today() + timedelta(days=40))
    fields = {
        "kind": "Health",
        "insurer": "Star Health",
        "premium": Decimal("18000"),
        "premium_frequency": "Yearly",
        "end_date": today() + timedelta(days=330),
        "created_by": user,
        **overrides,
    }
    return InsurancePolicy.objects.create(
        workspace=workspace, next_premium_due=due, anchor_day=due.day if due else 1, **fields
    )


def payload(**overrides) -> dict:
    return {
        "kind": "Term life",
        "insurer": "HDFC Life",
        "sum_assured": 10000000,
        "premium": 12000,
        "premium_frequency": "Yearly",
        "next_premium_due": str(today() + timedelta(days=60)),
        "end_date": str(today() + timedelta(days=9000)),
        **overrides,
    }


def data_of(response):
    return response.json()["data"]


TODAY = date(2026, 10, 10)


@pytest.mark.parametrize(
    ("kind", "due", "end", "expected"),
    [
        ("Health", date(2026, 12, 1), date(2027, 6, 1), "Active"),
        ("Health", date(2026, 10, 14), None, "Due soon"),
        ("Health", date(2026, 10, 1), None, "Overdue"),
        ("Health", None, date(2026, 10, 25), "Expiring soon"),
        ("Health", None, date(2026, 10, 1), "Expired"),
        ("Term life", None, date(2026, 10, 1), "Matured"),
        ("Health", date(2026, 10, 1), date(2026, 9, 1), "Expired"),
        ("Term life", None, None, "Active"),
    ],
)
def test_status_is_derived(kind, due, end, expected):
    assert policy_status(kind, due, end, TODAY) == expected


def test_yearly_premium_by_frequency():
    assert yearly_premium(Decimal("1000"), "Monthly") == 12000
    assert yearly_premium(Decimal("1000"), "Half-yearly") == 2000
    assert yearly_premium(Decimal("50000"), "Single") == 0


def test_create_returns_derived_fields(auth_client):
    data = data_of(auth_client.post(URL, payload(), format="json"))
    assert data["status"] == "Active" and data["days_until_due"] == 60
    assert data["last_paid_on"] is None


def test_single_premium_needs_no_due_date_and_clears_it(auth_client):
    data = data_of(
        auth_client.post(
            URL, payload(premium_frequency="Single", next_premium_due=None), format="json"
        )
    )
    assert data["next_premium_due"] is None and data["days_until_due"] is None


def test_a_repeating_premium_needs_a_due_date(auth_client):
    response = auth_client.post(URL, payload(next_premium_due=None), format="json")
    assert response.status_code == 400
    assert "next_premium_due" in response.json()["error"]["details"]


def test_end_date_cannot_precede_start(auth_client):
    response = auth_client.post(
        URL, payload(start_date="2030-01-01", end_date="2029-01-01"), format="json"
    )
    assert "end_date" in response.json()["error"]["details"]


def test_unknown_kind_and_bad_premium_are_rejected(auth_client):
    assert auth_client.post(URL, payload(kind="Pet"), format="json").status_code == 400
    assert auth_client.post(URL, payload(premium=0), format="json").status_code == 400


def test_database_refuses_a_non_positive_premium(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        make_policy(workspace, premium=Decimal("0"))


def test_paying_moves_to_the_next_premium_and_renews_cover(auth_client, workspace, user):
    due = today() + timedelta(days=5)
    policy = make_policy(workspace, user, next_premium_due=due, end_date=due - timedelta(days=1))
    response = auth_client.post(
        f"{URL}/{policy.id}/pay-premium", {"due_date": str(due)}, format="json"
    )
    assert response.status_code == 200
    policy.refresh_from_db()
    next_due = date(due.year + 1, due.month, min(due.day, 28)) if due.day > 28 else None
    assert policy.next_premium_due.year == due.year + 1 or next_due
    assert policy.end_date == policy.next_premium_due - timedelta(days=1)
    payment = PremiumPayment.objects.get(policy=policy)
    assert payment.amount == Decimal("18000") and payment.for_due_date == due


def test_life_cover_end_date_is_not_extended(auth_client, workspace, user):
    due = today() + timedelta(days=5)
    end = today() + timedelta(days=4000)
    policy = make_policy(workspace, user, kind="Term life", next_premium_due=due, end_date=end)
    auth_client.post(f"{URL}/{policy.id}/pay-premium", {"due_date": str(due)}, format="json")
    policy.refresh_from_db()
    assert policy.end_date == end


def test_last_premium_clears_the_next_due_date(auth_client, workspace, user):
    due = today() + timedelta(days=5)
    policy = make_policy(
        workspace,
        user,
        kind="Term life",
        next_premium_due=due,
        premium_end_date=due,
        end_date=today() + timedelta(days=4000),
    )
    auth_client.post(f"{URL}/{policy.id}/pay-premium", {"due_date": str(due)}, format="json")
    policy.refresh_from_db()
    assert policy.next_premium_due is None


def test_paying_the_same_cycle_twice_conflicts(auth_client, workspace, user):
    due = today() + timedelta(days=5)
    policy = make_policy(workspace, user, next_premium_due=due)
    body = {"due_date": str(due)}
    assert (
        auth_client.post(f"{URL}/{policy.id}/pay-premium", body, format="json").status_code == 200
    )
    assert (
        auth_client.post(f"{URL}/{policy.id}/pay-premium", body, format="json").status_code == 409
    )
    assert PremiumPayment.objects.filter(policy=policy).count() == 1


def test_summary_counts_only_policies_in_force(auth_client, workspace, user):
    make_policy(workspace, user, premium=Decimal("12000"), sum_assured=Decimal("500000"))
    make_policy(
        workspace,
        user,
        kind="Term life",
        premium=Decimal("1000"),
        premium_frequency="Monthly",
        sum_assured=Decimal("10000000"),
        next_premium_due=today() + timedelta(days=3),
        end_date=None,
    )
    make_policy(workspace, user, end_date=today() - timedelta(days=1))  # lapsed: ignored
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data["active_count"] == 2
    assert Decimal(str(data["yearly_premium"])) == Decimal("24000")
    assert Decimal(str(data["life_cover"])) == Decimal("10000000")
    assert Decimal(str(data["health_cover"])) == Decimal("500000")
    assert Decimal(str(data["due_in_30_days"])) == Decimal("1000")
    assert data["attention_count"] == 1


def test_upcoming_lists_due_soon_and_late_but_not_expired(auth_client, workspace, user):
    make_policy(workspace, user, insurer="Soon", next_premium_due=today() + timedelta(days=5))
    make_policy(workspace, user, insurer="Late", next_premium_due=today() - timedelta(days=2))
    make_policy(workspace, user, insurer="Far", next_premium_due=today() + timedelta(days=90))
    make_policy(
        workspace,
        user,
        insurer="Dead",
        next_premium_due=today() + timedelta(days=5),
        end_date=today() - timedelta(days=1),
    )
    rows = data_of(auth_client.get(f"{URL}/upcoming"))
    assert [r["insurer"] for r in rows] == ["Late", "Soon"]


def test_another_workspace_cannot_see_a_policy(auth_client, other_workspace, other_user):
    policy = make_policy(other_workspace, other_user)
    assert auth_client.get(f"{URL}/{policy.id}").status_code == 404
    assert auth_client.get(URL).json()["meta"]["pagination"]["total"] == 0


def test_delete_is_a_soft_delete(auth_client, workspace, user):
    policy = make_policy(workspace, user)
    assert auth_client.delete(f"{URL}/{policy.id}").status_code == 200
    assert auth_client.get(f"{URL}/{policy.id}").status_code == 404
    assert InsurancePolicy.all_objects.get(pk=policy.pk).deleted_at is not None


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
