import pytest
from rest_framework.throttling import SimpleRateThrottle

from apps.accounts import lockout
from apps.accounts.models import User
from conftest import STRONG_PASSWORD

URL = "/api/v1/auth/login"
pytestmark = pytest.mark.django_db


def creds(**overrides) -> dict:
    return {"email": "asha@example.com", "password": STRONG_PASSWORD, **overrides}


def test_login_succeeds_and_starts_a_session(client, user):
    response = client.post(URL, creds(), format="json")

    assert response.status_code == 200
    assert response.json()["data"]["email"] == "asha@example.com"
    assert "sessionid" in response.cookies
    assert client.get("/api/v1/auth/me").status_code == 200


def test_session_cookie_is_httponly_and_samesite_lax(client, user):
    response = client.post(URL, creds(), format="json")

    cookie = response.cookies["sessionid"]
    assert cookie["httponly"]
    assert cookie["samesite"] == "Lax"


def test_email_is_matched_case_insensitively(client, user):
    response = client.post(URL, creds(email="  ASHA@Example.com "), format="json")

    assert response.status_code == 200


def test_wrong_password_and_unknown_email_look_identical(client, user):
    wrong_password = client.post(URL, creds(password="Not-the-password1"), format="json")
    unknown_email = client.post(URL, creds(email="nobody@example.com"), format="json")

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()
    error = wrong_password.json()["error"]
    assert error["code"] == "invalid_credentials"
    assert error["message"] == "Incorrect email or password."


def test_disabled_account_cannot_log_in_and_looks_the_same(client, user):
    User.objects.filter(pk=user.pk).update(is_active=False)

    response = client.post(URL, creds(), format="json")

    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Incorrect email or password."


def test_login_issues_a_fresh_session_key(client, user):
    client.get("/api/v1/auth/csrf")  # creates an anonymous session-less visit
    before = client.cookies.get("sessionid")

    client.post(URL, creds(), format="json")

    after = client.cookies["sessionid"].value
    assert after and (before is None or before.value != after)


def test_missing_fields_are_validation_errors(client):
    response = client.post(URL, {}, format="json")

    assert response.status_code == 400
    assert set(response.json()["error"]["details"]) == {"email", "password"}


def test_five_failures_lock_out_that_email_and_ip(client, user):
    for _ in range(lockout.MAX_FAILURES):
        assert client.post(URL, creds(password="wrong-password1"), format="json").status_code == 401

    blocked = client.post(URL, creds(password="wrong-password1"), format="json")

    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert "Try again in" in blocked.json()["error"]["message"]


def test_correct_password_is_also_refused_while_locked_out(client, user):
    for _ in range(lockout.MAX_FAILURES):
        client.post(URL, creds(password="wrong-password1"), format="json")

    response = client.post(URL, creds(), format="json")

    assert response.status_code == 429


def test_lockout_does_not_lock_a_different_ip_out_of_the_same_account(client, user):
    """An attacker guessing from one address must not be able to lock the real owner out."""
    for _ in range(lockout.MAX_FAILURES):
        client.post(
            URL, creds(password="wrong-password1"), format="json", REMOTE_ADDR="203.0.113.9"
        )

    owner = client.post(URL, creds(), format="json", REMOTE_ADDR="198.51.100.4")

    assert owner.status_code == 200


def test_lockout_does_not_affect_other_accounts(client, user):
    for _ in range(lockout.MAX_FAILURES):
        client.post(URL, creds(password="wrong-password1"), format="json")
    User.objects.create_user(email="other@example.com", password=STRONG_PASSWORD, name="Other")

    response = client.post(URL, creds(email="other@example.com"), format="json")

    assert response.status_code == 200


def test_successful_login_resets_the_failure_count(client, user):
    for _ in range(lockout.MAX_FAILURES - 1):
        client.post(URL, creds(password="wrong-password1"), format="json")
    assert client.post(URL, creds(), format="json").status_code == 200
    client.post("/api/v1/auth/logout", format="json")

    for _ in range(lockout.MAX_FAILURES - 1):
        assert client.post(URL, creds(password="wrong-password1"), format="json").status_code == 401


def test_login_is_rate_limited_per_ip(client, user, monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "login_ip", "3/min")

    codes = [client.post(URL, creds(), format="json").status_code for _ in range(4)]

    assert codes == [200, 200, 200, 429]


def test_forged_forwarded_for_header_does_not_dodge_the_ip_limit(client, user, monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "login_ip", "2/min")

    codes = [
        client.post(URL, creds(), format="json", HTTP_X_FORWARDED_FOR=f"10.0.0.{i}").status_code
        for i in range(3)
    ]

    assert codes == [200, 200, 429]


def test_login_requires_a_csrf_token(csrf_client, user):
    response = csrf_client.post(URL, creds(), format="json")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"


def test_login_works_with_a_csrf_token(csrf_client, user):
    token = csrf_client.get("/api/v1/auth/csrf").json()["data"]["csrf_token"]

    response = csrf_client.post(URL, creds(), format="json", HTTP_X_CSRFTOKEN=token)

    assert response.status_code == 200
