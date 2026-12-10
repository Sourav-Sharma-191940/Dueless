import os

# Tests must not depend on a developer's real secret.
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-used-anywhere-else")
# Tests never touch the app's own database (DATABASE_URL may point at cloud staging). They use
# the local Postgres, where Django creates and drops a throwaway test database on every run.
# No password here: libpq reads it from ~/.pgpass. CI sets TEST_DATABASE_URL instead.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgres://zorvo@localhost:5432/zorvo"
)

from .base import *  # noqa: E402, F403

ALLOWED_HOSTS = ["testserver", "localhost"]
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
