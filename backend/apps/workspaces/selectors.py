from django.db.models import QuerySet

from .models import WorkspaceMember


def memberships_for(user) -> QuerySet[WorkspaceMember]:
    """The user's workspace memberships, oldest first, with each workspace loaded (no N+1)."""
    return (
        WorkspaceMember.objects.filter(user=user).select_related("workspace").order_by("created_at")
    )
