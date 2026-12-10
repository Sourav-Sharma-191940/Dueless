import logging

from django.conf import settings
from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.exceptions import Conflict

from . import files, storage
from .models import Document
from .storage.errors import DriveNotConnected

log = logging.getLogger(__name__)

HEAD_BYTES = 8192


@transaction.atomic
def start_upload(*, workspace, user, filename: str, size_bytes: int, **fields):
    """Create the document record (waiting for its file) and say how to send the file.

    Returns `(document, instruction)`. The provider is chosen now and stays with the document.
    """
    name = files.check_declared(filename, size_bytes, settings.DOCUMENT_MAX_BYTES)
    provider = storage.for_new_upload(workspace)
    document = Document(
        workspace=workspace,
        created_by=user,
        original_filename=name,
        content_type=files.content_type_for(name),
        size_bytes=size_bytes,
        storage_provider=provider.name,
        **fields,
    )
    document.storage_key = provider.key_for(document)
    document.save()
    return document, provider.upload_instruction(document)


def receive_file(document: Document, uploaded_file) -> Document:
    """Take the file for providers that upload through Dueless, check it, store it."""
    not_connected = None
    with transaction.atomic():
        locked = Document.objects.select_for_update().get(pk=document.pk)
        if locked.upload_status == Document.UploadStatus.READY:
            raise Conflict("This document already has its file.")
        if uploaded_file.size > settings.DOCUMENT_MAX_BYTES or uploaded_file.size < 1:
            raise ValidationError({"file": "The file is empty or larger than the limit."})
        head = uploaded_file.read(HEAD_BYTES)
        uploaded_file.seek(0)
        files.check_content(locked.original_filename, head)
        try:
            storage.for_document(locked).store(locked, uploaded_file)
        except DriveNotConnected as error:
            # Storing found that Google access is gone and cleared the saved connection. Leave
            # this block normally so that clean-up is committed, then report the problem.
            not_connected = error
        else:
            locked.size_bytes = uploaded_file.size
            locked.upload_status = Document.UploadStatus.READY
            locked.save(update_fields=["storage_key", "size_bytes", "upload_status", "updated_at"])
    if not_connected is not None:
        raise not_connected
    return locked


def confirm_upload(document: Document) -> Document:
    """The client says it sent the file. Check the provider has it, then mark it ready."""
    if document.upload_status == Document.UploadStatus.READY:
        return document
    provider = storage.for_document(document)
    size = provider.size_in_storage(document)
    if size is None:
        raise Conflict("The file has not arrived yet. Upload it, then confirm.")
    if size != document.size_bytes:
        provider.delete(document)
        raise ValidationError({"file": "The uploaded file does not match what was announced."})
    document.upload_status = Document.UploadStatus.READY
    document.save(update_fields=["upload_status", "updated_at"])
    return document


def remove(document: Document) -> None:
    """Delete the stored file and hide the record. A storage failure does not block the delete: a
    stray file is better than a record the user cannot get rid of; it is logged for clean-up."""
    if document.upload_status == Document.UploadStatus.READY:
        try:
            storage.for_document(document).delete(document)
        except Exception:  # noqa: BLE001 - any provider failure, including a disconnected Drive
            log.warning("could not delete stored file for document %s", document.pk, exc_info=True)
    document.soft_delete()


def stream_or_redirect(document: Document, *, inline: bool):
    """The provider's direct link when it has one, else the bytes to stream through Dueless."""
    provider = storage.for_document(document)
    link = provider.direct_url(document, document.original_filename, inline)
    if link:
        return link, None
    return None, provider.open(document)
