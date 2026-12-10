from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import DATABASES, env
from .database import ENCRYPTED_SSL_MODES

# The production database is reached over a network: refuse to start without encryption.
if DATABASES["default"]["OPTIONS"]["sslmode"] not in ENCRYPTED_SSL_MODES:
    raise ImproperlyConfigured(
        "Production needs an encrypted database connection: set sslmode=require (or "
        "verify-full) in DATABASE_URL or DB_SSLMODE."
    )

DEBUG = False

# No defaults on purpose: a production deploy must say which hosts and origins it serves.
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS")
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS")

# TLS is terminated by the load balancer, which reports the original scheme.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=True)
# The load balancer's health check speaks plain HTTP; do not redirect it.
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health$"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
# Short at first: HSTS cannot be undone for browsers that saw it. Raise to a year
# (31536000) once HTTPS is confirmed working on the final domain.
SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", default=3600)
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

# No default on purpose: the key that encrypts stored Google tokens must not be derivable from
# anything else, and losing it makes every stored token unreadable.
FIELD_ENCRYPTION_KEY = env("FIELD_ENCRYPTION_KEY")
