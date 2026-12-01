import uuid
from dataclasses import dataclass

from rest_framework.exceptions import NotFound

from .models import Workspace, WorkspaceMember

WORKSPACE_HEADER = "HTTP_X_WORKSPACE_ID"


@dataclass(frozen=True)
class WorkspaceContext:
    workspace: Workspace
    role: str

    @property
    def can_write(self) -> bool:
        return self.role != WorkspaceMember.Role.VIEWER

    @property
    def can_manage_all(self) -> bool:
        return self.role in (WorkspaceMember.Role.OWNER, WorkspaceMember.Role.ADMIN)


def resolve_workspace(request) -> WorkspaceContext:
    """Which workspace is this request for, and what may the caller do in it?

    The workspace comes from the `X-Workspace-Id` header, or is the caller's Personal workspace
    when the header is absent. Membership is always checked in the database: a workspace the
    caller does not belong to answers 404, exactly like one that does not exist, so ids cannot
    be probed.
    """
    # request is a DRF Request; META is proxied from the underlying request.
    raw = request.META.get(WORKSPACE_HEADER)
    memberships = WorkspaceMember.objects.filter(user=request.user).select_related("workspace")

    if raw:
        try:
            workspace_id = uuid.UUID(raw)
        except ValueError:
            raise NotFound("Workspace not found.") from None
        member = memberships.filter(workspace_id=workspace_id).first()
    else:
        member = memberships.filter(workspace__kind=Workspace.Kind.PERSONAL).first()

    if member is None:
        raise NotFound("Workspace not found.")
    return WorkspaceContext(workspace=member.workspace, role=member.role)
