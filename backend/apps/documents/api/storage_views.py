"""Choosing where documents are kept, and connecting a workspace's Google Drive."""

from django.conf import settings
from django.core import signing
from django.http import HttpResponseRedirect
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.workspaces.context import WorkspaceContext, resolve_workspace
from apps.workspaces.models import WorkspaceMember

from .. import storage
from ..models import WorkspaceStorage
from ..storage import google_drive
from ..storage.errors import DriveNotConfigured, DriveNotConnected, StorageError
from .serializers import StorageSettingsSerializer

STATE_SALT = "documents.google-drive-connect"
STATE_MAX_AGE_SECONDS = 10 * 60


def _row(workspace) -> WorkspaceStorage:
    row, _ = WorkspaceStorage.objects.get_or_create(workspace=workspace)
    return row


def _describe(row: WorkspaceStorage) -> dict:
    return {
        "provider": row.provider,
        "default_provider": storage.default_provider_name(),
        "google": {
            "configured": google_drive.drive_api().configured,
            "connected": row.drive_connected,
            "email": row.google_email if row.drive_connected else "",
        },
    }


def _require_manager(context: WorkspaceContext) -> None:
    if not context.can_manage_all:
        raise PermissionDenied(
            "Only a workspace owner or admin can change where documents are kept."
        )


class StorageSettingsView(APIView):
    """GET: where this workspace keeps documents. PATCH: switch between Zorvo storage and Drive."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        context = resolve_workspace(request)
        return Response(_describe(_row(context.workspace)))

    def patch(self, request):
        context = resolve_workspace(request)
        _require_manager(context)
        serializer = StorageSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        row = _row(context.workspace)
        choice = serializer.validated_data["provider"]
        if choice == WorkspaceStorage.Choice.GOOGLE_DRIVE and not row.drive_connected:
            raise DriveNotConnected
        row.provider = choice
        row.save(update_fields=["provider", "updated_at"])
        return Response(_describe(row))


class GoogleConnectView(APIView):
    """Start connecting Google Drive: returns the Google consent-screen address."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        context = resolve_workspace(request)
        _require_manager(context)
        state = signing.dumps(
            {"workspace": str(context.workspace.id), "user": str(request.user.id)}, salt=STATE_SALT
        )
        return Response({"authorization_url": google_drive.drive_api().authorization_url(state)})


class GoogleCallbackView(APIView):
    """Google sends the browser here after consent. Always ends in a redirect to the app, so the
    user lands on a page, never on raw JSON."""

    # Not IsAuthenticated: a failure must redirect with a message, not answer 401 JSON.
    permission_classes = [AllowAny]

    @staticmethod
    def _back(result: str) -> HttpResponseRedirect:
        return HttpResponseRedirect(f"{settings.FRONTEND_URL}/documents?drive={result}")

    def get(self, request):
        if request.query_params.get("error"):  # the user pressed "Cancel" at Google
            return self._back("cancelled")
        code, state = request.query_params.get("code"), request.query_params.get("state")
        if not code or not state or not request.user.is_authenticated:
            return self._back("error")
        try:
            claims = signing.loads(state, salt=STATE_SALT, max_age=STATE_MAX_AGE_SECONDS)
        except signing.BadSignature:
            return self._back("error")
        # The person who finishes must be the person who started, and still be allowed to.
        if claims["user"] != str(request.user.id):
            return self._back("error")
        member = (
            WorkspaceMember.objects.filter(
                workspace_id=claims["workspace"],
                user=request.user,
                role__in=[WorkspaceMember.Role.OWNER, WorkspaceMember.Role.ADMIN],
            )
            .select_related("workspace")
            .first()
        )
        if member is None:
            return self._back("error")
        api = google_drive.drive_api()
        try:
            grant = api.exchange_code(code)
            google_drive.connect(_row(member.workspace), grant, request.user, api)
        except (StorageError, google_drive.DriveAccessRevoked, DriveNotConfigured):
            return self._back("error")
        return self._back("connected")


class GoogleDisconnectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        context = resolve_workspace(request)
        _require_manager(context)
        row = _row(context.workspace)
        google_drive.disconnect(row, revoke=True)
        return Response(_describe(row))
