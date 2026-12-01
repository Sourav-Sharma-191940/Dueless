import uuid

from django.conf import settings
from django.db import models


class Workspace(models.Model):
    """A space that owns business data: someone's personal records, or a shared family space.

    Every business record added later (expenses, loans, bills, ...) belongs to a workspace,
    never directly to a user. That is what makes family sharing possible without a redesign.
    """

    class Kind(models.TextChoices):
        PERSONAL = "personal", "Personal"
        FAMILY = "family", "Family"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=80)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    default_currency = models.CharField(max_length=3, default="INR")
    # PROTECT: deleting a user must go through an explicit service that decides what
    # happens to their data, never a silent cascade through financial records.
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="owned_workspaces"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            # A user has exactly one personal workspace.
            models.UniqueConstraint(
                fields=["owner"],
                condition=models.Q(kind="personal"),
                name="uniq_personal_workspace_per_owner",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.kind})"


class WorkspaceMember(models.Model):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        ADMIN = "admin", "Admin"
        MEMBER = "member", "Member"
        VIEWER = "viewer", "Viewer"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships"
    )
    role = models.CharField(max_length=16, choices=Role.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "user"], name="uniq_workspace_member"),
        ]
        indexes = [models.Index(fields=["user"], name="workspace_member_user_idx")]

    def __str__(self) -> str:
        return f"{self.user_id} is {self.role} of {self.workspace_id}"
