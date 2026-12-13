import re

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.workspaces.selectors import memberships_for

from ..models import User, UserSession, UserSettings

MAX_PASSWORD_LENGTH = 128


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    # No strength rules at login: this only checks what the user typed.
    password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


_INDIAN_MOBILE = re.compile(r"[6-9]\d{9}")
_E164 = re.compile(r"\+[1-9]\d{7,14}")


def normalize_phone(value: str) -> str:
    """A mobile number in international form (+919876543210), or "" when none was given.

    Ten digits are an Indian mobile; anything else must start with + and a country code.
    Spaces, dashes, dots and brackets are ignored. Raises ValidationError when it is not a number.
    """
    raw = value.strip()
    if not raw:
        return ""
    compact = re.sub(r"[\s\-().]", "", raw)
    if compact.startswith("00"):
        compact = "+" + compact[2:]
    if compact.startswith("+91"):
        compact = compact[3:]
        if not _INDIAN_MOBILE.fullmatch(compact):
            raise serializers.ValidationError("Enter a valid 10-digit Indian mobile number.")
        return "+91" + compact
    if compact.startswith("0") and _INDIAN_MOBILE.fullmatch(compact[1:]):
        return "+91" + compact[1:]
    if _INDIAN_MOBILE.fullmatch(compact):
        return "+91" + compact
    if _E164.fullmatch(compact):
        return compact
    raise serializers.ValidationError(
        "Enter a 10-digit mobile number, or include the country code (e.g. +1 415 555 0100)."
    )


class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80)
    email = serializers.EmailField(max_length=254)
    # Optional. Not verified yet: it is for the phone (OTP) sign-in that comes later.
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True, default="")
    password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )

    def validate_email(self, value: str) -> str:
        email = value.strip().lower()
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_phone(self, value: str) -> str:
        phone = normalize_phone(value)
        if phone and User.objects.filter(phone=phone).exists():
            raise serializers.ValidationError(
                "This mobile number is already used by another account."
            )
        return phone

    def validate(self, attrs):
        # Passing an unsaved user lets the "too similar to your name/email" check run.
        candidate = User(name=attrs["name"], email=attrs["email"])
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs


def user_payload(user: User) -> dict:
    """The signed-in user as the frontend's session expects, plus their workspaces."""
    landing = UserSettings.objects.filter(user=user).values_list("landing_page", flat=True).first()
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email or "",
        "phone": user.phone or "",
        "landing_page": landing or "/",
        "workspaces": [
            {
                "id": str(m.workspace_id),
                "name": m.workspace.name,
                "kind": m.workspace.kind,
                "role": m.role,
            }
            for m in memberships_for(user)
        ],
    }


CURRENCIES = ["INR (₹)", "USD ($)", "EUR (€)", "GBP (£)"]
DATE_FORMATS = ["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]
LANDING_PAGES = [
    "/",
    "/documents",
    "/expenses",
    "/loans",
    "/subscriptions",
    "/bills",
    "/reminders",
    "/analytics",
]


class ProfileSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80)
    email = serializers.EmailField(max_length=254)
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True, default="")

    def validate_name(self, value: str) -> str:
        return value.strip()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_phone(self, value: str) -> str:
        return normalize_phone(value)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )
    new_password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )

    def validate(self, attrs):
        if attrs["new_password"] == attrs["current_password"]:
            raise serializers.ValidationError(
                {"new_password": ["Choose a password you haven't used here."]}
            )
        try:
            validate_password(attrs["new_password"], user=self.context["user"])
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)}) from exc
        return attrs


class _PreferencesSerializer(serializers.Serializer):
    currency = serializers.ChoiceField(choices=CURRENCIES)
    date_format = serializers.ChoiceField(choices=DATE_FORMATS)
    landing_page = serializers.ChoiceField(choices=LANDING_PAGES)


class _NotificationsSerializer(serializers.Serializer):
    bills = serializers.BooleanField()
    emi = serializers.BooleanField()
    reminders = serializers.BooleanField()
    renewals = serializers.BooleanField()
    documents = serializers.BooleanField()
    email = serializers.BooleanField()
    push = serializers.BooleanField()


class SettingsSerializer(serializers.Serializer):
    preferences = _PreferencesSerializer()
    notifications = _NotificationsSerializer()


_NOTIFY = ["bills", "emi", "reminders", "renewals", "documents", "email", "push"]


def settings_payload(settings: UserSettings) -> dict:
    return {
        "preferences": {
            "currency": settings.currency,
            "date_format": settings.date_format,
            "landing_page": settings.landing_page,
        },
        "notifications": {name: getattr(settings, f"notify_{name}") for name in _NOTIFY},
    }


def apply_settings(settings: UserSettings, data: dict) -> None:
    for key, value in data["preferences"].items():
        setattr(settings, key, value)
    for key, value in data["notifications"].items():
        setattr(settings, f"notify_{key}", value)
    settings.save()


def session_payload(item: UserSession, current_key: str | None) -> dict:
    return {
        "id": str(item.id),
        "device": item.device or "Unknown device",
        "ip_address": item.ip_address,
        "last_active": item.last_seen_at,
        "current": item.session_key == current_key,
    }
