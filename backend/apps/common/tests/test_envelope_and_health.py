from unittest.mock import patch

import pytest
from django.test import RequestFactory

from apps.common import views

pytestmark = pytest.mark.django_db


def test_health_is_public_and_reports_ok(client):
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"success": True, "data": {"status": "ok"}, "meta": None}


def test_health_returns_503_without_leaking_details_when_the_database_is_down(client):
    with patch("apps.common.api.views.connection") as connection:
        connection.cursor.side_effect = RuntimeError(
            "password authentication failed for user dueless"
        )
        response = client.get("/api/v1/health")

    assert response.status_code == 503
    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "service_unavailable"
    assert "dueless" not in response.content.decode()


def test_unknown_url_returns_a_json_error_envelope(client):
    response = client.get("/api/v1/nope")

    assert response.status_code == 404
    assert response["Content-Type"].startswith("application/json")
    assert response.json()["error"]["code"] == "not_found"


def test_malformed_json_is_a_400_in_the_standard_shape(client):
    response = client.post("/api/v1/auth/login", data="{not json", content_type="application/json")

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_request"


def test_non_json_content_type_is_rejected(client):
    response = client.post("/api/v1/auth/login", data="email=a", content_type="text/plain")

    assert response.status_code == 415
    assert response.json()["success"] is False


def test_wrong_http_method_is_a_405_in_the_standard_shape(client):
    response = client.get("/api/v1/auth/login")

    assert response.status_code == 405
    assert response.json()["error"]["code"] == "method_not_allowed"


def test_server_error_view_does_not_leak_internals():
    response = views.server_error(RequestFactory().get("/"))

    assert response.status_code == 500
    assert b"Traceback" not in response.content
    assert (
        b'"code": "server_error"' in response.content
        or b'"code":"server_error"' in response.content
    )


def test_errors_never_contain_a_traceback_or_setting_names(client):
    response = client.post("/api/v1/auth/signup", {}, format="json")

    text = response.content.decode()
    for leaked in ("Traceback", "SECRET_KEY", "DATABASE_URL", "/Users/"):
        assert leaked not in text
