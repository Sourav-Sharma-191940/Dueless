import math

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import exceptions, status


class CsrfFailed(exceptions.PermissionDenied):
    default_code = "csrf_failed"
    default_detail = "Your session could not be verified. Refresh the page and try again."


class Conflict(exceptions.APIException):
    """The request is valid but no longer matches the record's current state (409). For example
    paying an installment that was already paid from another tab."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "This was changed elsewhere. Refresh and try again."


class ServiceUnavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "service_unavailable"
    default_detail = "The service is temporarily unavailable."


# DRF's internal codes -> the codes our API documents to clients.
_CODE_ALIASES = {
    "throttled": "rate_limited",
    "parse_error": "invalid_request",
    "authentication_failed": "not_authenticated",
    "invalid": "validation_error",
}


def _flatten(detail, prefix: str = "") -> dict[str, list[str]]:
    """Turn DRF's nested error structure into `{ "field.sub": ["message", ...] }`."""
    out: dict[str, list[str]] = {}
    if isinstance(detail, dict):
        for key, value in detail.items():
            path = f"{prefix}.{key}" if prefix else str(key)
            out.update(_flatten(value, path))
    elif isinstance(detail, list):
        messages = [str(item) for item in detail if not isinstance(item, (dict, list))]
        if messages:
            out[prefix or "non_field_errors"] = messages
        for index, item in enumerate(detail):
            if isinstance(item, (dict, list)):
                out.update(_flatten(item, f"{prefix}.{index}" if prefix else str(index)))
    else:
        out[prefix or "non_field_errors"] = [str(detail)]
    return out


def _error_body(code: str, message: str, details: dict | None = None) -> dict:
    error: dict = {"code": code, "message": message}
    if details:
        error["details"] = details
    return {"success": False, "error": error}


def api_exception_handler(exc, context):
    """Shape every handled error as `{ "success": false, "error": { code, message, details? } }`.

    Anything not handled here (a genuine bug) returns None, so Django logs it and
    `apps.common.views.server_error` responds, without leaking internals.
    """
    # Imported here, not at the top: DRF imports this module's neighbours while it is
    # still loading rest_framework.views, so a top-level import would be circular.
    from rest_framework.views import exception_handler

    # Django's own 404 / 403 (e.g. from get_object_or_404) have no `.detail`; DRF turns them into
    # its equivalents inside exception_handler, so do the same here before reading `exc.detail`.
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()

    response = exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, exceptions.ValidationError):
        response.data = _error_body(
            "validation_error", "Check the highlighted fields.", _flatten(exc.detail)
        )
        return response

    raw_code = getattr(exc.detail, "code", None) or exc.default_code
    code = _CODE_ALIASES.get(raw_code, raw_code)

    if isinstance(exc, exceptions.Throttled):
        wait = math.ceil(exc.wait) if exc.wait else None
        minutes = math.ceil(wait / 60) if wait else None
        message = (
            f"Too many attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''}."
            if minutes
            else "Too many attempts. Try again later."
        )
    elif isinstance(exc.detail, (list, dict)):
        message = exc.default_detail
    else:
        message = str(exc.detail)

    response.data = _error_body(code, message)
    return response
