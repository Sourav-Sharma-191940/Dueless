from rest_framework.throttling import SimpleRateThrottle


class _IPThrottle(SimpleRateThrottle):
    """Limit requests per client IP. Rates live in REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"].

    The client IP comes from REST_FRAMEWORK["NUM_PROXIES"] (TRUSTED_PROXY_COUNT): with 0 only
    the socket address is trusted, so a forged X-Forwarded-For header cannot dodge the limit.
    """

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class LoginIPThrottle(_IPThrottle):
    scope = "login_ip"


class SignupIPThrottle(_IPThrottle):
    scope = "signup_ip"
