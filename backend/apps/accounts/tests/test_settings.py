from datetime import timedelta

import pytest
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import devices, services
from apps.accounts.models import User, UserSession, UserSettings
from apps.reminders.models import Reminder
from apps.workspaces.models import Workspace, WorkspaceMember
from conftest import STRONG_PASSWORD

pytestmark = pytest.mark.django_db

NEW_PASSWORD = "Another-Str0ng-pass"


def data_of(response):
    return response.json()["data"]


def login(
    email="asha@example.com", agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120"
):
    client = APIClient()
    response = client.post(
        "/api/v1/auth/login",
        {"email": email, "password": STRONG_PASSWORD},
        format="json",
        HTTP_USER_AGENT=agent,
    )
    assert response.status_code == 200
    return client


# ── Profile ──────────────────────────────────────────────────────────────────


def test_profile_update_changes_name_email_and_phone(auth_client, user):
    response = auth_client.patch(
        "/api/v1/profile",
        {"name": "Asha R", "email": "New@Example.com", "phone": "98765 43210"},
        format="json",
    )

    assert response.status_code == 200
    body = data_of(response)
    assert (body["name"], body["email"], body["phone"]) == (
        "Asha R",
        "new@example.com",
        "+919876543210",
    )
    assert len(body["workspaces"]) == 1
    user.refresh_from_db()
    assert user.email == "new@example.com"


def test_profile_can_clear_the_phone(auth_client, user):
    auth_client.patch(
        "/api/v1/profile",
        {"name": "Asha", "email": user.email, "phone": "9876543210"},
        format="json",
    )

    response = auth_client.patch(
        "/api/v1/profile", {"name": "Asha", "email": user.email, "phone": ""}, format="json"
    )

    assert data_of(response)["phone"] == ""
    user.refresh_from_db()
    assert user.phone is None


def test_profile_rejects_an_email_or_phone_used_by_someone_else(auth_client, other_user):
    other_user.phone = "+919123456780"
    other_user.save()

    email = auth_client.patch(
        "/api/v1/profile", {"name": "Asha", "email": "ravi@example.com"}, format="json"
    )
    phone = auth_client.patch(
        "/api/v1/profile",
        {"name": "Asha", "email": "asha@example.com", "phone": "9123456780"},
        format="json",
    )

    assert email.status_code == 400
    assert "email" in email.json()["error"]["details"]
    assert phone.status_code == 400
    assert "phone" in phone.json()["error"]["details"]


def test_profile_requires_signing_in(client):
    assert (
        client.patch(
            "/api/v1/profile", {"name": "X Y", "email": "x@y.com"}, format="json"
        ).status_code
        == 401
    )


# ── Settings ─────────────────────────────────────────────────────────────────


def test_settings_start_with_defaults(auth_client):
    body = data_of(auth_client.get("/api/v1/settings"))

    assert body["preferences"] == {
        "currency": "INR (₹)",
        "date_format": "DD MMM YYYY",
        "landing_page": "/",
    }
    assert body["notifications"]["bills"] is True
    assert body["notifications"]["documents"] is False


def test_settings_are_saved_per_person(auth_client, user, other_user):
    current = data_of(auth_client.get("/api/v1/settings"))
    current["preferences"]["landing_page"] = "/bills"
    current["notifications"]["push"] = True

    response = auth_client.patch("/api/v1/settings", current, format="json")

    assert response.status_code == 200
    assert data_of(auth_client.get("/api/v1/settings"))["preferences"]["landing_page"] == "/bills"
    assert UserSettings.objects.get(user=user).notify_push is True
    assert not UserSettings.objects.filter(user=other_user).exists()


@pytest.mark.parametrize(
    "path, value",
    [("currency", "ZZZ"), ("date_format", "yy"), ("landing_page", "/nowhere")],
)
def test_settings_reject_unknown_choices(auth_client, path, value):
    current = data_of(auth_client.get("/api/v1/settings"))
    current["preferences"][path] = value

    assert auth_client.patch("/api/v1/settings", current, format="json").status_code == 400


# ── Password ─────────────────────────────────────────────────────────────────


def test_changing_the_password_keeps_this_device_and_signs_out_the_others(user):
    laptop = login()
    phone = login(agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604")

    response = laptop.post(
        "/api/v1/auth/password",
        {"current_password": STRONG_PASSWORD, "new_password": NEW_PASSWORD},
        format="json",
    )

    assert response.status_code == 200
    assert laptop.get("/api/v1/auth/me").status_code == 200
    assert phone.get("/api/v1/auth/me").status_code == 401
    user.refresh_from_db()
    assert user.check_password(NEW_PASSWORD)
    assert UserSession.objects.filter(user=user).count() == 1


def test_changing_the_password_needs_the_right_current_password(auth_client, user):
    response = auth_client.post(
        "/api/v1/auth/password",
        {"current_password": "not-it-at-all1", "new_password": NEW_PASSWORD},
        format="json",
    )

    assert response.status_code == 400
    assert "current_password" in response.json()["error"]["details"]
    user.refresh_from_db()
    assert user.check_password(STRONG_PASSWORD)


@pytest.mark.parametrize("new", ["short1", "allletterspassword", STRONG_PASSWORD])
def test_a_weak_or_unchanged_new_password_is_rejected(auth_client, new):
    response = auth_client.post(
        "/api/v1/auth/password",
        {"current_password": STRONG_PASSWORD, "new_password": new},
        format="json",
    )

    assert response.status_code == 400
    assert "new_password" in response.json()["error"]["details"]


# ── Sessions ─────────────────────────────────────────────────────────────────


def test_signing_in_records_the_device(user):
    login(agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120 Safari/537")

    item = UserSession.objects.get(user=user)
    assert item.device == "Chrome on macOS"


@pytest.mark.parametrize(
    "agent, label",
    [
        (
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Version/17 Safari/604",
            "Safari on iPhone",
        ),
        ("Mozilla/5.0 (Windows NT 10.0; Win64) Gecko/20100101 Firefox/121.0", "Firefox on Windows"),
        ("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537 Edg/120", "Edge on Windows"),
        ("curl/8", "Unknown device"),
        ("", "Unknown device"),
    ],
)
def test_device_labels(agent, label):
    assert devices.device_label(agent) == label


def test_sessions_list_marks_this_device_and_orders_by_recent_use(user):
    laptop = login()
    login(agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604")
    UserSession.objects.filter(device="Safari on iPhone").update(
        last_seen_at=timezone.now() - timedelta(hours=2)
    )

    items = data_of(laptop.get("/api/v1/auth/sessions"))

    assert [i["device"] for i in items] == ["Chrome on macOS", "Safari on iPhone"]
    assert [i["current"] for i in items] == [True, False]


def test_a_session_from_before_tracking_appears_when_listed(auth_client, user):
    assert not UserSession.objects.exists()

    items = data_of(auth_client.get("/api/v1/auth/sessions"))

    assert len(items) == 1
    assert items[0]["current"] is True


def test_sessions_are_private_to_their_owner(user, other_user):
    login()
    ravi = APIClient()
    ravi.post(
        "/api/v1/auth/login",
        {"email": "ravi@example.com", "password": STRONG_PASSWORD},
        format="json",
    )

    items = data_of(ravi.get("/api/v1/auth/sessions"))

    assert len(items) == 1
    assert UserSession.objects.filter(user=user).count() == 1


def test_signing_out_other_devices_keeps_this_one(user):
    laptop = login()
    phone = login(agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604")

    response = laptop.delete("/api/v1/auth/sessions")

    assert response.status_code == 200
    assert laptop.get("/api/v1/auth/me").status_code == 200
    assert phone.get("/api/v1/auth/me").status_code == 401
    assert UserSession.objects.filter(user=user).count() == 1


def test_signing_out_other_devices_never_touches_someone_elses_sessions(user, other_user):
    laptop = login()
    ravi = APIClient()
    ravi.post(
        "/api/v1/auth/login",
        {"email": "ravi@example.com", "password": STRONG_PASSWORD},
        format="json",
    )

    laptop.delete("/api/v1/auth/sessions")

    assert ravi.get("/api/v1/auth/me").status_code == 200


def test_logging_out_removes_the_device_row(user):
    laptop = login()

    laptop.post("/api/v1/auth/logout", format="json")

    assert not UserSession.objects.filter(user=user).exists()


def test_last_active_is_refreshed_while_the_device_is_in_use(user):
    laptop = login()
    UserSession.objects.update(last_seen_at=timezone.now() - timedelta(days=1))
    cache.clear()  # the sign-in itself counted as activity a moment ago

    laptop.get("/api/v1/auth/me")

    assert UserSession.objects.get().last_seen_at > timezone.now() - timedelta(minutes=1)


# ── Delete account ───────────────────────────────────────────────────────────


def test_deleting_the_account_removes_the_user_their_data_and_sessions(
    user, workspace, other_user, other_workspace
):
    Reminder.objects.create(
        workspace=workspace,
        title="Mine",
        category="Personal",
        due_date=timezone.localdate(),
        anchor_day=1,
    )
    Reminder.objects.create(
        workspace=other_workspace,
        title="Theirs",
        category="Personal",
        due_date=timezone.localdate(),
        anchor_day=1,
    )
    laptop = login()
    laptop.get("/api/v1/settings")

    response = laptop.delete("/api/v1/account")

    assert response.status_code == 200
    assert not User.objects.filter(pk=user.pk).exists()
    assert not Workspace.objects.filter(pk=workspace.pk).exists()
    assert not Reminder.all_objects.filter(title="Mine").exists()
    assert not UserSettings.objects.exists()
    assert not UserSession.objects.filter(user_id=user.pk).exists()
    assert laptop.get("/api/v1/auth/me").status_code == 401
    # Somebody else's account and records are untouched.
    assert User.objects.filter(pk=other_user.pk).exists()
    assert Reminder.objects.filter(title="Theirs").exists()
    assert Session.objects.count() == 0


def test_deleting_the_account_removes_soft_deleted_records_too(user, workspace):
    reminder = Reminder.objects.create(
        workspace=workspace,
        title="Gone",
        category="Personal",
        due_date=timezone.localdate(),
        anchor_day=1,
    )
    reminder.soft_delete()
    laptop = login()

    laptop.delete("/api/v1/account")

    assert not Reminder.all_objects.filter(pk=reminder.pk).exists()


def test_an_owner_of_a_shared_workspace_cannot_delete_until_it_is_handed_on(user, other_user):
    family = Workspace.objects.create(name="Home", kind="family", owner=user)
    WorkspaceMember.objects.create(workspace=family, user=user, role="owner")
    WorkspaceMember.objects.create(workspace=family, user=other_user, role="member")
    laptop = login()

    response = laptop.delete("/api/v1/account")

    assert response.status_code == 409
    assert User.objects.filter(pk=user.pk).exists()
    assert Workspace.objects.filter(pk=family.pk).exists()


def test_a_family_workspace_with_only_its_owner_is_deleted_with_the_account(user):
    family = Workspace.objects.create(name="Home", kind="family", owner=user)
    WorkspaceMember.objects.create(workspace=family, user=user, role="owner")

    services.delete_account(user)

    assert not Workspace.objects.filter(pk=family.pk).exists()


def test_leaving_someone_elses_workspace_does_not_delete_it(user, other_user, other_workspace):
    WorkspaceMember.objects.create(workspace=other_workspace, user=user, role="member")

    services.delete_account(user)

    assert Workspace.objects.filter(pk=other_workspace.pk).exists()
    assert not WorkspaceMember.objects.filter(user_id=user.pk).exists()


def test_account_endpoints_need_a_session(client):
    for method, path in [
        ("get", "/api/v1/settings"),
        ("get", "/api/v1/auth/sessions"),
        ("delete", "/api/v1/account"),
    ]:
        assert getattr(client, method)(path).status_code == 401


def test_deleting_the_account_clears_loans_with_their_payments_and_other_records(
    user, workspace, other_user, other_workspace
):
    from apps.insurance.models import InsurancePolicy, PremiumPayment
    from apps.investments.models import Holding, InvestmentTransaction
    from apps.loans.models import Loan
    from apps.loans.tests.helpers import make_loan
    from apps.subscriptions.models import Subscription

    loan = make_loan(workspace, user)
    other_loan = make_loan(other_workspace, other_user)
    laptop = login()
    paid = laptop.post(
        f"/api/v1/loans/{loan.id}/payments",
        {"kind": "EMI", "installment_number": 1, "paid_on": str(timezone.localdate())},
        format="json",
    )
    assert paid.status_code == 201
    Subscription.objects.create(
        workspace=workspace,
        name="Netflix",
        category="Entertainment",
        amount=500,
        frequency="Monthly",
        start_date=timezone.localdate(),
        renewal_date=timezone.localdate(),
        anchor_day=1,
    )

    policy = InsurancePolicy.objects.create(
        workspace=workspace, kind="Health", insurer="Star", premium=100, premium_frequency="Single"
    )
    PremiumPayment.objects.create(policy=policy, amount=100, paid_on=timezone.localdate())
    holding = Holding.objects.create(workspace=workspace, kind="PPF", name="PPF")
    InvestmentTransaction.objects.create(
        holding=holding, kind="Invest", amount=500, date=timezone.localdate()
    )

    assert laptop.delete("/api/v1/account").status_code == 200
    assert not InsurancePolicy.all_objects.filter(workspace_id=workspace.pk).exists()
    assert not PremiumPayment.objects.exists() and not InvestmentTransaction.objects.exists()
    assert not Holding.all_objects.filter(workspace_id=workspace.pk).exists()

    assert not Loan.all_objects.filter(pk=loan.pk).exists()
    assert not Subscription.all_objects.filter(workspace_id=workspace.pk).exists()
    assert Loan.objects.filter(pk=other_loan.pk).exists()
