from rest_framework.authentication import SessionAuthentication

from .csrf import enforce_csrf


class CookieSessionAuthentication(SessionAuthentication):
    """Django session cookie, with CSRF enforced on unsafe methods.

    Differs from DRF's SessionAuthentication in two ways: failures answer 401
    (DRF's answers 403 when an authenticator has no challenge header), and CSRF
    failures use our own error code.
    """

    def authenticate_header(self, request):
        return "Session"

    def enforce_csrf(self, request):
        enforce_csrf(request)
