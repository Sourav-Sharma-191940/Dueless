from rest_framework import exceptions, status

from apps.common.exceptions import Conflict


class StorageError(exceptions.APIException):
    """The storage provider failed (network, permissions). The user can try again."""

    status_code = status.HTTP_502_BAD_GATEWAY
    default_code = "storage_error"
    default_detail = "File storage is not responding. Please try again in a moment."


class DriveNotConnected(Conflict):
    default_code = "drive_not_connected"
    default_detail = "Google Drive is not connected. Connect it again from the Documents page."


class DriveNotConfigured(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "drive_not_configured"
    default_detail = "Google Drive is not set up on this server."
