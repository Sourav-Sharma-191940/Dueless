from urllib.parse import parse_qs, urlparse

import boto3
import pytest
from botocore.config import Config
from botocore.stub import Stubber

from apps.documents.models import Document

from .conftest import PDF
from .helpers import URL, data_of, start

pytestmark = pytest.mark.django_db

BUCKET = "dueless-test-documents"


@pytest.fixture
def s3(settings, monkeypatch):
    """New uploads go to S3. The client is real (so links are really signed) but its API calls
    are scripted, so no network or AWS account is involved."""
    settings.DOCUMENT_STORAGE = "s3"
    settings.AWS_STORAGE_BUCKET_NAME = BUCKET
    settings.AWS_S3_REGION_NAME = "ap-south-1"
    client = boto3.client(
        "s3",
        region_name="ap-south-1",
        aws_access_key_id="test",
        aws_secret_access_key="test",
        config=Config(signature_version="s3v4"),
    )
    monkeypatch.setattr(boto3, "client", lambda *a, **k: client)
    with Stubber(client) as stubber:
        yield stubber
        stubber.assert_no_pending_responses()


def key_of(document_id):
    return Document.objects.get(pk=document_id).storage_key


def test_starting_an_upload_returns_a_signed_link_that_pins_the_size_and_type(
    auth_client, workspace, s3
):
    data = data_of(start(auth_client))
    upload = data["upload"]
    assert upload["mode"] == "direct" and upload["method"] == "PUT"
    assert upload["headers"] == {"Content-Type": "application/pdf"}
    parsed = urlparse(upload["url"])
    assert parsed.netloc.startswith(f"{BUCKET}.s3")
    assert parsed.path == f"/documents/{workspace.id}/{data['id']}"  # no filename in the key
    query = parse_qs(parsed.query)
    assert "content-length" in query["X-Amz-SignedHeaders"][0]  # S3 refuses any other size
    assert "content-type" in query["X-Amz-SignedHeaders"][0]
    assert query["X-Amz-Expires"] == ["300"]
    assert Document.objects.get(pk=data["id"]).storage_provider == "s3"


def test_confirming_checks_with_s3_that_the_file_arrived(auth_client, s3):
    created = data_of(start(auth_client))
    s3.add_response(
        "head_object", {"ContentLength": len(PDF)}, {"Bucket": BUCKET, "Key": key_of(created["id"])}
    )
    response = auth_client.post(f"{URL}/{created['id']}/confirm")
    assert response.status_code == 200 and data_of(response)["upload_status"] == "ready"
    assert [d["id"] for d in data_of(auth_client.get(URL))] == [created["id"]]


def test_confirming_before_the_upload_is_a_conflict(auth_client, s3):
    created = data_of(start(auth_client))
    s3.add_client_error("head_object", service_error_code="404", http_status_code=404)
    response = auth_client.post(f"{URL}/{created['id']}/confirm")
    assert response.status_code == 409
    assert Document.objects.get(pk=created["id"]).upload_status == "pending"


def test_a_file_of_the_wrong_size_is_deleted_and_refused(auth_client, s3):
    created = data_of(start(auth_client))
    key = key_of(created["id"])
    s3.add_response("head_object", {"ContentLength": 999_999}, {"Bucket": BUCKET, "Key": key})
    s3.add_response("delete_object", {}, {"Bucket": BUCKET, "Key": key})
    response = auth_client.post(f"{URL}/{created['id']}/confirm")
    assert response.status_code == 400 and "file" in response.json()["error"]["details"]
    assert Document.objects.get(pk=created["id"]).upload_status == "pending"


def test_an_s3_failure_is_reported_as_a_storage_error_not_a_crash(auth_client, s3):
    created = data_of(start(auth_client))
    s3.add_client_error("head_object", service_error_code="InternalError", http_status_code=500)
    response = auth_client.post(f"{URL}/{created['id']}/confirm")
    assert response.status_code == 502 and response.json()["error"]["code"] == "storage_error"


def confirmed(auth_client, s3):
    created = data_of(start(auth_client, name="Policy", filename="Health policy.pdf"))
    s3.add_response(
        "head_object", {"ContentLength": len(PDF)}, {"Bucket": BUCKET, "Key": key_of(created["id"])}
    )
    auth_client.post(f"{URL}/{created['id']}/confirm")
    return created["id"]


def test_downloading_redirects_to_a_short_lived_signed_link(auth_client, s3):
    document_id = confirmed(auth_client, s3)
    response = auth_client.get(f"{URL}/{document_id}/content")
    assert response.status_code == 302
    query = parse_qs(urlparse(response["Location"]).query)
    assert query["X-Amz-Expires"] == ["300"]
    assert query["response-content-disposition"] == ['attachment; filename="Health policy.pdf"']
    assert query["response-content-type"] == ["application/pdf"]
    inline = auth_client.get(f"{URL}/{document_id}/content", {"disposition": "inline"})
    assert parse_qs(urlparse(inline["Location"]).query)["response-content-disposition"][
        0
    ].startswith("inline")


def test_deleting_removes_the_object_from_s3(auth_client, s3):
    document_id = confirmed(auth_client, s3)
    s3.add_response("delete_object", {}, {"Bucket": BUCKET, "Key": key_of(document_id)})
    assert auth_client.delete(f"{URL}/{document_id}").status_code == 200
    assert auth_client.get(f"{URL}/{document_id}").status_code == 404


def test_the_record_is_deleted_even_if_s3_cannot_remove_the_file(auth_client, s3):
    document_id = confirmed(auth_client, s3)
    s3.add_client_error("delete_object", service_error_code="InternalError", http_status_code=500)
    assert auth_client.delete(f"{URL}/{document_id}").status_code == 200
    assert Document.all_objects.get(pk=document_id).deleted_at is not None


def test_a_document_keeps_the_provider_it_was_stored_with(auth_client, settings, s3):
    document_id = confirmed(auth_client, s3)
    settings.DOCUMENT_STORAGE = "local"  # the deployment changes its default later
    assert Document.objects.get(pk=document_id).storage_provider == "s3"
    assert auth_client.get(f"{URL}/{document_id}/content").status_code == 302
