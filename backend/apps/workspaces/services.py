from django.db import transaction

from .models import Workspace, WorkspaceMember


@transaction.atomic
def create_personal_workspace(user) -> Workspace:
    """Create the user's Personal workspace and make them its owner."""
    workspace = Workspace.objects.create(name="Personal", kind=Workspace.Kind.PERSONAL, owner=user)
    WorkspaceMember.objects.create(workspace=workspace, user=user, role=WorkspaceMember.Role.OWNER)
    return workspace
