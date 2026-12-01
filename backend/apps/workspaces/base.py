"""Building blocks every business module (transactions, loans, bills, ...) inherits.

A record that belongs to a workspace subclasses `WorkspaceScopedModel`. It is then reachable
only through `WorkspaceScopedViewSet`, which filters every query by the caller's workspace.
New modules get tenant isolation by inheriting, not by remembering to add a filter.
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class AliveManager(models.Manager):
    """Default manager: hides soft-deleted rows, so forgetting to filter cannot resurrect them."""

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class WorkspaceScopedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.PROTECT, related_name="+"
    )
    # SET_NULL so removing a member's account keeps the shared records they created.
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Financial records are soft-deleted: recoverable, and auditable.
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)

    # Order matters: the first manager declared is Django's default, and the default must be the
    # one that hides soft-deleted rows.
    objects = AliveManager()
    all_objects = models.Manager()  # noqa: DJ012

    class Meta:
        abstract = True

    def soft_delete(self) -> None:
        self.deleted_at = timezone.now()
        self.save(update_fields=["deleted_at", "updated_at"])
