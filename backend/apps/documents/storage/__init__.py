"""Pick the right storage provider for a document or a new upload."""

from django.conf import settings

from ..models import WorkspaceStorage
from . import google_drive
from .base import Storage, UploadInstruction
from .errors import DriveNotConnected, StorageError
from .local import LocalStorage
from .s3 import S3Storage

__all__ = [
    "Storage",
    "StorageError",
    "UploadInstruction",
    "default_provider_name",
    "for_document",
    "for_new_upload",
]


def default_provider_name() -> str:
    return settings.DOCUMENT_STORAGE


def _default() -> Storage:
    return S3Storage() if settings.DOCUMENT_STORAGE == "s3" else LocalStorage()


def _drive(workspace) -> Storage:
    row = WorkspaceStorage.objects.filter(workspace=workspace).first()
    if row is None or not row.drive_connected:
        raise DriveNotConnected
    return google_drive.GoogleDriveStorage(row)


def for_new_upload(workspace) -> Storage:
    """Where a new file goes: the workspace's Google Drive if it chose that, else our storage."""
    row = WorkspaceStorage.objects.filter(workspace=workspace).first()
    if row is not None and row.provider == WorkspaceStorage.Choice.GOOGLE_DRIVE:
        return _drive(workspace)
    return _default()


def for_document(document) -> Storage:
    """The storage a document was saved with, whatever the workspace uses now."""
    if document.storage_provider == "gdrive":
        return _drive(document.workspace_id)
    if document.storage_provider == "s3":
        return S3Storage()
    return LocalStorage()
