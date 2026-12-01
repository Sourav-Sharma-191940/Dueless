import pytest
from django.contrib.auth import get_user_model
from rest_framework.throttling import SimpleRateThrottle

from apps.workspaces.models import Workspace, WorkspaceMember

URL = "/api/v1/auth/signup"
User = get_user_model()
pytestmark = pytest.mark.django_db


def test_signup_creates_user_personal_workspace_and_membership(client, signup_payload):
    response = client.post(URL, signup_payload, format="json")

    assert response.status_code == 201
    body = response.json()
    assert body["success"] is True
    data = body["data"]
    assert data["name"] == "Asha Rao"
    assert data["email"] == "asha@example.com"
    assert data["phone"] == ""
    assert len(data["workspaces"]) == 1
    assert data["workspaces"][0]["kind"] == "personal"
    assert data["workspaces"][0]["role"] == "owner"

    user = User.objects.get(email="asha@example.com")
    workspace = Workspace.objects.get(owner=user)
    assert workspace.kind == "personal"
    assert WorkspaceMember.objects.filter(workspace=workspace, user=user, role="owner").exists()


def test_signup_signs_the_user_in(client, signup_payload):
    client.post(URL, signup_payload, format="json")

    me = client.get("/api/v1/auth/me")

    assert me.status_code == 200
    assert me.json()["data"]["email"] == "asha@example.com"


def test_response_never_contains_the_password_or_hash(client, signup_payload):
    response = client.post(URL, signup_payload, format="json")

    text = response.content.decode()
    assert signup_payload["password"] not in text
    assert "argon2" not in text
    assert "password" not in response.json()["data"]


def test_password_is_hashed_with_argon2(client, signup_payload):
    client.post(URL, signup_payload, format="json")

    stored = User.objects.get(email="asha@example.com").password
    assert stored.startswith("argon2$")
    assert signup_payload["password"] not in stored


def test_email_is_stored_lowercase(client, signup_payload):
    client.post(URL, {**signup_payload, "email": "  Asha@Example.COM "}, format="json")

    assert User.objects.get().email == "asha@example.com"


def test_duplicate_email_is_rejected_case_insensitively(client, signup_payload, user):
    response = client.post(URL, {**signup_payload, "email": "ASHA@example.com"}, format="json")

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert "email" in error["details"]
    assert User.objects.count() == 1


@pytest.mark.parametrize(
    ("password", "expected"),
    [
        ("short1", "at least 8"),
        ("onlyletters", "at least one number"),
        ("12345678901", "at least one letter"),
        ("password123", "too common"),
    ],
)
def test_weak_passwords_are_rejected_with_a_reason(client, signup_payload, password, expected):
    response = client.post(URL, {**signup_payload, "password": password}, format="json")

    assert response.status_code == 400
    messages = " ".join(response.json()["error"]["details"]["password"]).lower()
    assert expected in messages
    assert not User.objects.exists()


def test_password_similar_to_email_is_rejected(client, signup_payload):
    response = client.post(
        URL,
        {**signup_payload, "email": "ashasharma@example.com", "password": "ashasharma1"},
        format="json",
    )

    assert response.status_code == 400
    assert "password" in response.json()["error"]["details"]


def test_missing_fields_are_reported_per_field(client):
    response = client.post(URL, {}, format="json")

    assert response.status_code == 400
    assert set(response.json()["error"]["details"]) == {"name", "email", "password"}


@pytest.mark.parametrize("email", ["not-an-email", "a@b", "@example.com", ""])
def test_invalid_email_is_rejected(client, signup_payload, email):
    response = client.post(URL, {**signup_payload, "email": email}, format="json")

    assert response.status_code == 400
    assert "email" in response.json()["error"]["details"]


def test_overlong_password_is_rejected(client, signup_payload):
    response = client.post(URL, {**signup_payload, "password": "a1" * 100}, format="json")

    assert response.status_code == 400
    assert "password" in response.json()["error"]["details"]


def test_a_failed_signup_leaves_nothing_behind(client, signup_payload):
    client.post(URL, {**signup_payload, "password": "weak"}, format="json")

    assert not User.objects.exists()
    assert not Workspace.objects.exists()


def test_signup_is_rate_limited_per_ip(client, signup_payload, monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "signup_ip", "2/hour")

    codes = [
        client.post(
            URL, {**signup_payload, "email": f"user{i}@example.com"}, format="json"
        ).status_code
        for i in range(3)
    ]

    assert codes == [201, 201, 429]


def test_signup_requires_a_csrf_token(csrf_client, signup_payload):
    response = csrf_client.post(URL, signup_payload, format="json")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"
    assert not User.objects.exists()
