import os

# Tests must not depend on a developer's real secret.
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-used-anywhere-else")
# Tests never touch the app's own database (DATABASE_URL points at Supabase). They need a
# throwaway Postgres where Django creates and drops a test database on every run: GitHub
# Actions provides one (.github/workflows/backend-tests.yml). There is no local Postgres.
_test_db = os.environ.get("TEST_DATABASE_URL", "")
if not _test_db:
    raise RuntimeError(
        "Set TEST_DATABASE_URL to a throwaway Postgres. Tests run on GitHub Actions; "
        "they never use the app's database."
    )
if "supabase" in _test_db:
    raise RuntimeError("TEST_DATABASE_URL must not point at Supabase.")
os.environ["DATABASE_URL"] = _test_db

from .base import *  # noqa: E402, F403

ALLOWED_HOSTS = ["testserver", "localhost"]
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
