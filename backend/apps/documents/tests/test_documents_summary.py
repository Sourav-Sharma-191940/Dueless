from datetime import timedelta

import pytest
from django.utils import timezone

from .conftest import PDF, PNG
from .helpers import URL, data_of, start, upload_document

pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def test_summary_counts_ready_documents_in_this_workspace_only(
    auth_client, client, other_user, user
):
    upload_document(auth_client, category="Insurance", expires_on=str(today() + timedelta(days=10)))
    upload_document(auth_client, category="Identity", expires_on=str(today() - timedelta(days=1)))
    upload_document(auth_client, category="Identity", content=PNG, filename="a.png")
    start(auth_client)  # still waiting for its file: not counted
    client.force_login(other_user)
    upload_document(client)  # someone else's
    auth_client.force_login(user)
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data["total_documents"] == 3
    assert data["total_bytes"] == len(PDF) * 2 + len(PNG)
    assert data["expiring_soon"] == 1 and data["expired"] == 1
    assert data["categories_in_use"] == 2
    assert data["added_this_month"] == 3
    assert data["expiring_window_days"] == 30


def test_summary_of_an_empty_workspace_is_zeros(auth_client):
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert (
        data["total_documents"] == 0 and data["total_bytes"] == 0 and data["categories_in_use"] == 0
    )


def test_expiring_lists_expired_and_soon_to_expire_documents_soonest_first(auth_client):
    upload_document(auth_client, name="Far", expires_on=str(today() + timedelta(days=90)))
    upload_document(auth_client, name="Soon", expires_on=str(today() + timedelta(days=20)))
    upload_document(auth_client, name="Gone", expires_on=str(today() - timedelta(days=5)))
    upload_document(auth_client, name="Never expires")
    rows = data_of(auth_client.get(f"{URL}/expiring"))
    assert [(r["name"], r["status"]) for r in rows] == [
        ("Gone", "Expired"),
        ("Soon", "Expiring soon"),
    ]


def test_deleted_documents_leave_the_summary_and_expiring_list(auth_client):
    document = upload_document(auth_client, expires_on=str(today() + timedelta(days=3)))
    auth_client.delete(f"{URL}/{document['id']}")
    assert data_of(auth_client.get(f"{URL}/summary"))["total_documents"] == 0
    assert data_of(auth_client.get(f"{URL}/expiring")) == []
