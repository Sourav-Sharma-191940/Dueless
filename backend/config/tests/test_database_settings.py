import pytest
from django.conf import settings

from config.settings.database import ssl_mode


@pytest.mark.parametrize("host", ["", None, "localhost", "127.0.0.1", "::1"])
def test_a_database_on_this_machine_may_skip_encryption(host):
    assert ssl_mode(host, None) == "prefer"


@pytest.mark.parametrize(
    "host", ["aws-0-ap-south-1.pooler.supabase.com", "db.example.rds.amazonaws.com"]
)
def test_any_other_database_must_be_encrypted(host):
    assert ssl_mode(host, None) == "require"


def test_an_explicit_mode_wins():
    assert ssl_mode("db.example.com", "verify-full") == "verify-full"
    assert ssl_mode("localhost", "require") == "require"


def test_tests_run_on_the_local_database_never_the_apps():
    assert settings.DATABASES["default"]["HOST"] in {"localhost", "127.0.0.1"}


def _load_prod_settings(database_url):
    """Import the production settings in a fresh interpreter, as a deploy would."""
    import os
    import subprocess
    import sys

    env = {
        **os.environ,
        "DATABASE_URL": database_url,
        "DB_SSLMODE": "",
        "DJANGO_SECRET_KEY": "x" * 50,
        "ALLOWED_HOSTS": "api.example.com",
        "CORS_ALLOWED_ORIGINS": "https://app.example.com",
        "CSRF_TRUSTED_ORIGINS": "https://app.example.com",
        "FIELD_ENCRYPTION_KEY": "x" * 44,
    }
    return subprocess.run(
        [sys.executable, "-c", "import config.settings.prod"],
        env=env,
        capture_output=True,
        text=True,
        cwd=settings.BASE_DIR,
    )


def test_production_refuses_an_unencrypted_database_connection():
    result = _load_prod_settings("postgres://u:p@db.example.com:5432/app?sslmode=disable")
    assert result.returncode != 0
    assert "encrypted database connection" in result.stderr


def test_production_starts_with_an_encrypted_database_connection():
    result = _load_prod_settings("postgres://u:p@db.example.com:5432/app")
    assert result.returncode == 0, result.stderr
