from django.middleware.csrf import CsrfViewMiddleware
from rest_framework.permissions import SAFE_METHODS, BasePermission

from .exceptions import CsrfFailed


class _CSRFCheck(CsrfViewMiddleware):
    def _reject(self, request, reason):
        # Return the reason instead of an HTTP response, so the caller can raise.
        return reason


def enforce_csrf(request) -> None:
    """Run Django's CSRF check (token header or cookie, plus Origin/Referer) on a DRF request.

    DRF skips CSRF for requests that are not authenticated. That is not enough for
    login and signup: without a check, another site could sign a victim in to an
    attacker's account ("login CSRF").
    """
    check = _CSRFCheck(lambda _request: None)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise CsrfFailed()


class CsrfProtected(BasePermission):
    """Require a valid CSRF token on unsafe methods, even for anonymous callers."""

    def has_permission(self, request, view):
        if request.method not in SAFE_METHODS:
            enforce_csrf(request)
        return True
