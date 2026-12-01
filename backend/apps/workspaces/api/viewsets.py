from functools import cached_property

from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated
from rest_framework.response import Response

from apps.common.pagination import StandardPagination

from ..context import WorkspaceContext, resolve_workspace


class WorkspaceAccess(BasePermission):
    """Role rules for records inside a workspace.

    viewer: read only. member: create, and change or delete their own records.
    admin / owner: change or delete anyone's records.
    """

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        if not view.workspace_context.can_write:
            raise PermissionDenied("You have view-only access to this workspace.")
        return True

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS or view.workspace_context.can_manage_all:
            return True
        if obj.created_by_id == request.user.id:
            return True
        raise PermissionDenied(
            "Only the person who added this, or a workspace admin, can change it."
        )


class WorkspaceScopedViewSet(viewsets.ModelViewSet):
    """CRUD over one kind of workspace-owned record.

    Subclasses set `queryset`, `serializer_class` and optionally `filterset_class`. Every query
    is restricted to the caller's workspace here, so a record in another workspace is simply
    not found (404), never forbidden (which would confirm it exists).
    """

    permission_classes = [IsAuthenticated, WorkspaceAccess]
    pagination_class = StandardPagination

    @cached_property
    def workspace_context(self) -> WorkspaceContext:
        return resolve_workspace(self.request)

    def get_queryset(self):
        return super().get_queryset().filter(workspace=self.workspace_context.workspace)

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "workspace": self.workspace_context.workspace}

    def perform_create(self, serializer):
        serializer.save(workspace=self.workspace_context.workspace, created_by=self.request.user)

    def perform_destroy(self, instance):
        instance.soft_delete()

    def destroy(self, request, *args, **kwargs):
        super().destroy(request, *args, **kwargs)
        # 200 with `data: null`, not an empty 204: the frontend parses a JSON body from every reply.
        return Response(None)
