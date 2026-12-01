import pytest

pytestmark = pytest.mark.django_db


def test_me_requires_authentication(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.json()["success"] is False
    assert response.json()["error"]["code"] == "not_authenticated"


def test_me_returns_the_user_and_their_workspaces(client, user):
    client.force_login(user)

    data = client.get("/api/v1/auth/me").json()["data"]

    assert data["id"] == str(user.id)
    assert data["email"] == "asha@example.com"
    assert [w["kind"] for w in data["workspaces"]] == ["personal"]


def test_logout_ends_the_session(client, user):
    client.force_login(user)

    response = client.post("/api/v1/auth/logout", format="json")

    assert response.status_code == 200
    assert response.json() == {"success": True, "data": None, "meta": None}
    assert client.get("/api/v1/auth/me").status_code == 401


def test_logout_requires_being_signed_in(client):
    assert client.post("/api/v1/auth/logout", format="json").status_code == 401


def test_logout_requires_a_csrf_token(csrf_client, user):
    csrf_client.force_login(user)

    response = csrf_client.post("/api/v1/auth/logout", format="json")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"
    # Still signed in: a forged cross-site request must not sign you out.
    assert csrf_client.get("/api/v1/auth/me").status_code == 200


def test_csrf_endpoint_returns_a_token_and_sets_the_cookie(client):
    response = client.get("/api/v1/auth/csrf")

    assert response.status_code == 200
    assert response.json()["data"]["csrf_token"]
    assert "csrftoken" in response.cookies


def test_the_user_model_has_no_way_to_fetch_the_password_through_the_api(client, user):
    client.force_login(user)

    text = client.get("/api/v1/auth/me").content.decode()

    assert "password" not in text
    assert "argon2" not in text
