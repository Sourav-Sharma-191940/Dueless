"""Settings shared by every environment. Environment-specific values come from
environment variables (see .env.example); dev/test/prod only override defaults."""

import base64
import hashlib
from pathlib import Path

import environ

from .database import ssl_mode

BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()
_env_file = BASE_DIR / ".env"
if _env_file.exists():
    # Real environment variables win over the file (overwrite=False).
    env.read_env(_env_file)

SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = False
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=[])

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "corsheaders",
    "rest_framework",
    "django_filters",
    "apps.common",
    "apps.accounts",
    "apps.workspaces",
    "apps.transactions",
    "apps.loans",
    "apps.subscriptions",
    "apps.bills",
    "apps.insurance",
    "apps.investments",
    "apps.documents",
    "apps.reminders",
    "apps.analytics",
    "apps.dashboard",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.accounts.middleware.DeviceActivityMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# Routes have no trailing slash (the frontend calls `/auth/login`). Redirecting a
# POST to a slash URL would drop its body, so don't.
APPEND_SLASH = False

# ── Database ────────────────────────────────────────────────────────────────
DATABASES = {"default": env.db("DATABASE_URL")}
DATABASES["default"]["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=60)
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True
# Encrypt the connection to any database that is not on this machine (staging and production
# live in the cloud). A URL's own ?sslmode=... or DB_SSLMODE overrides this.
_db_options = DATABASES["default"].setdefault("OPTIONS", {})
_db_options["sslmode"] = ssl_mode(
    DATABASES["default"].get("HOST"), _db_options.get("sslmode") or env("DB_SSLMODE", default="")
)
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ── Cache ───────────────────────────────────────────────────────────────────
# In-process by default. It is NOT shared between worker processes, so rate limits
# are per worker until CACHE_URL points at Redis (required once you run more than one).
CACHES = {"default": env.cache("CACHE_URL", default="locmemcache://")}

# ── Authentication ──────────────────────────────────────────────────────────
AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = ["django.contrib.auth.backends.ModelBackend"]

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    # Kept only so hashes created by Django's older default still verify and get upgraded.
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
        "OPTIONS": {"user_attributes": ("name", "email")},
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 8},
    },
    # Same rule as the frontend form (a letter and a number), enforced here too.
    {"NAME": "apps.accounts.validators.LetterAndNumberValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Database-backed sessions: revocable from any server. Switch to "cached_db" only
# after CACHE_URL is a shared Redis, otherwise a logout on one worker is not seen by others.
SESSION_ENGINE = "django.contrib.sessions.backends.db"
SESSION_COOKIE_AGE = env.int("SESSION_COOKIE_AGE", default=60 * 60 * 24 * 14)
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_FAILURE_VIEW = "apps.common.views.csrf_failure"

# ── CORS / CSRF origins ─────────────────────────────────────────────────────
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=[])
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[])

# ── REST framework ──────────────────────────────────────────────────────────
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.common.authentication.CookieSessionAuthentication"],
    # Secure by default: public endpoints must opt out with AllowAny.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["apps.common.renderers.EnvelopeJSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    # Money is exact in the database (Decimal) and sent to the browser as a JSON number.
    "COERCE_DECIMAL_TO_STRING": False,
    "EXCEPTION_HANDLER": "apps.common.exceptions.api_exception_handler",
    # How many reverse proxies sit in front of the app. Must be exact: 0 trusts only the
    # socket address, so a client cannot dodge rate limits by forging X-Forwarded-For.
    "NUM_PROXIES": env.int("TRUSTED_PROXY_COUNT", default=0),
    "DEFAULT_THROTTLE_RATES": {
        "login_ip": "30/min",
        "signup_ip": "20/hour",
    },
}

# ── i18n / time ─────────────────────────────────────────────────────────────
LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

# ── Logging ─────────────────────────────────────────────────────────────────
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", default="INFO")},
}


# ── Documents and file storage ──────────────────────────────────────────────
# Where new files go unless a workspace chose its own Google Drive: "local" (development: files on
# this machine's disk) or "s3" (AWS). A document remembers the provider it was stored with.
DOCUMENT_STORAGE = env("DOCUMENT_STORAGE", default="local")
DOCUMENT_MAX_BYTES = env.int("DOCUMENT_MAX_BYTES", default=15 * 1024 * 1024)
DOCUMENT_LOCAL_ROOT = Path(env("DOCUMENT_LOCAL_ROOT", default=str(BASE_DIR / "private_files")))
AWS_STORAGE_BUCKET_NAME = env("AWS_STORAGE_BUCKET_NAME", default="")
AWS_S3_REGION_NAME = env("AWS_S3_REGION_NAME", default="ap-south-1")
# Presigned download links stay valid this long.
DOCUMENT_URL_TTL_SECONDS = 300

# Google Drive as an alternative to our own storage. Unset means the option is off.
GOOGLE_OAUTH_CLIENT_ID = env("GOOGLE_OAUTH_CLIENT_ID", default="")
GOOGLE_OAUTH_CLIENT_SECRET = env("GOOGLE_OAUTH_CLIENT_SECRET", default="")
GOOGLE_OAUTH_REDIRECT_URI = env(
    "GOOGLE_OAUTH_REDIRECT_URI", default="http://localhost:8000/api/v1/storage/google/callback"
)
# Where the browser is sent after the Google consent screen.
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:3000").rstrip("/")

# Encrypts secrets we must store (a workspace's Google refresh token). A urlsafe-base64 32-byte key:
#   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
# Development derives one from the secret key; production must set its own (see prod.py).
FIELD_ENCRYPTION_KEY = env(
    "FIELD_ENCRYPTION_KEY",
    default=base64.urlsafe_b64encode(hashlib.sha256(SECRET_KEY.encode()).digest()).decode(),
)
