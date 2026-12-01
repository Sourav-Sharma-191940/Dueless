from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.workspaces.selectors import memberships_for

from ..models import User

MAX_PASSWORD_LENGTH = 128


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    # No strength rules at login: this only checks what the user typed.
    password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True
    )

    def validate_email(self, value: str) -> str:
        email = value.strip().lower()
        if User.objects.filter(email=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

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
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email or "",
        "phone": user.phone or "",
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
