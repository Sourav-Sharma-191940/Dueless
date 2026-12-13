from django.middleware.csrf import get_token
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.csrf import CsrfProtected
from apps.common.exceptions import Conflict

from .. import devices, services
from ..exceptions import InvalidCredentialsError
from .serializers import (
    LoginSerializer,
    PasswordChangeSerializer,
    ProfileSerializer,
    SettingsSerializer,
    SignupSerializer,
    apply_settings,
    session_payload,
    settings_payload,
    user_payload,
)
from .throttles import LoginIPThrottle, SignupIPThrottle


class _PublicView(APIView):
    """Endpoints a signed-out visitor calls. No session is read, but CSRF is still required."""

    authentication_classes: list = []
    permission_classes = [AllowAny, CsrfProtected]


class CsrfView(APIView):
    """Hand the browser a CSRF token (also sets the cookie). Call before the first POST."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrf_token": get_token(request)})


def _field_error(field: str, message: str) -> Response:
    return Response(
        {
            "success": False,
            "error": {
                "code": "validation_error",
                "message": "Check the highlighted fields.",
                "details": {field: [message]},
            },
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


class SignupView(_PublicView):
    throttle_classes = [SignupIPThrottle]

    def post(self, request):
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = services.register_user(**serializer.validated_data)
        except services.EmailAlreadyRegistered:
            # Lost a race with another signup for the same email.
            return _field_error("email", "An account with this email already exists.")
        except services.PhoneAlreadyRegistered:
            return _field_error("phone", "This mobile number is already used by another account.")
        services.start_session(request, user)
        return Response(user_payload(user), status=status.HTTP_201_CREATED)


class LoginView(_PublicView):
    throttle_classes = [LoginIPThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        try:
            user = services.authenticate_credentials(
                request,
                email=email,
                password=serializer.validated_data["password"],
                ip=LoginIPThrottle().get_ident(request),
            )
        except services.InvalidCredentials:
            raise InvalidCredentialsError from None
        services.start_session(request, user)
        return Response(user_payload(user))


class LogoutView(APIView):
    """Needs a signed-in session (and CSRF), so a stray cross-site request cannot sign you out."""

    def post(self, request):
        services.end_session(request)
        return Response(None)


class MeView(APIView):
    def get(self, request):
        return Response(user_payload(request.user))


class ProfileView(APIView):
    def patch(self, request):
        serializer = ProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = services.update_profile(request.user, **serializer.validated_data)
        except services.EmailInUse:
            return _field_error("email", "An account with this email already exists.")
        except services.PhoneInUse:
            return _field_error("phone", "This mobile number is already used by another account.")
        return Response(user_payload(user))


class PasswordView(APIView):
    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data, context={"user": request.user})
        serializer.is_valid(raise_exception=True)
        try:
            services.change_password(request, request.user, **serializer.validated_data)
        except services.WrongPassword:
            return _field_error("current_password", "That isn't your current password.")
        return Response(None)


class SettingsView(APIView):
    def get(self, request):
        return Response(settings_payload(services.get_settings(request.user)))

    def patch(self, request):
        serializer = SettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        settings = services.get_settings(request.user)
        apply_settings(settings, serializer.validated_data)
        return Response(settings_payload(settings))


class SessionsView(APIView):
    def get(self, request):
        devices.ensure_current(request)
        key = request.session.session_key
        return Response([session_payload(item, key) for item in devices.list_for(request.user)])

    def delete(self, request):
        devices.sign_out_others(request.user, request.session.session_key)
        return Response(None)


class AccountView(APIView):
    def delete(self, request):
        try:
            services.delete_account(request.user)
        except services.SharedWorkspaceOwner:
            raise Conflict(
                "You own a shared workspace that other people still use. "
                "Remove them or hand it over before deleting your account."
            ) from None
        services.end_session(request)
        return Response(None)
