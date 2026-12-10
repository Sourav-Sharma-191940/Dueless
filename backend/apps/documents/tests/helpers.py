from django.core.files.uploadedfile import SimpleUploadedFile

from .conftest import PDF

URL = "/api/v1/documents"


def data_of(response):
    return response.json()["data"]


def start(client, headers=None, **overrides):
    body = {
        "category": "Insurance",
        "filename": "policy.pdf",
        "size_bytes": len(PDF),
        **overrides,
    }
    return client.post(URL, body, format="json", **(headers or {}))


def send(client, document_id, content=PDF, name="policy.pdf", **extra):
    upload = SimpleUploadedFile(name, content, content_type="application/octet-stream")
    return client.post(
        f"{URL}/{document_id}/content", {"file": upload}, format="multipart", **extra
    )


def upload_document(client, content=PDF, filename="policy.pdf", headers=None, **overrides):
    """The whole flow for storage that uploads through Dueless: start, send, confirm."""
    headers = headers or {}
    created = data_of(
        start(client, headers=headers, filename=filename, size_bytes=len(content), **overrides)
    )
    sent = send(client, created["id"], content, filename, **headers)
    assert sent.status_code == 200, sent.content
    assert client.post(f"{URL}/{created['id']}/confirm", **headers).status_code == 200
    return data_of(sent)
