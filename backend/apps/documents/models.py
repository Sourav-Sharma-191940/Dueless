import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Document(WorkspaceScopedModel):
    """Metadata about one stored file. The file itself lives with a storage provider
    (this server's disk, S3, or the workspace's own Google Drive); `storage_provider` and
    `storage_key` say where. Status (Valid / Expiring soon / Expired) is derived from `expires_on`.
    """

    class Category(models.TextChoices):
        IDENTITY = "Identity", "Identity"
        FINANCIAL = "Financial", "Financial"
        PROPERTY = "Property", "Property"
        INSURANCE = "Insurance", "Insurance"
        MEDICAL = "Medical", "Medical"
        EMPLOYMENT = "Employment", "Employment"
        OTHER = "Other", "Other"

    class UploadStatus(models.TextChoices):
        PENDING = "pending", "Waiting for the file"
        READY = "ready", "Stored"

    name = models.CharField(max_length=200)
    category = models.CharField(max_length=20, choices=Category.choices)
    notes = models.TextField(blank=True)
    expires_on = models.DateField(null=True, blank=True)
    # A document can belong to a loan (agreement, sanction letter, foreclosure receipt).
    loan = models.ForeignKey(
        "loans.Loan", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    # ... or to an insurance policy (policy document, premium receipts, claim papers).
    insurance_policy = models.ForeignKey(
        "insurance.InsurancePolicy",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )

    # The file. `size_bytes` and `content_type` are set by the server, never taken from the client.
    original_filename = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100)
    size_bytes = models.BigIntegerField()
    storage_provider = models.CharField(max_length=10)
    # Opaque to everything except the provider: a path, an S3 key, or a Google Drive file id.
    storage_key = models.CharField(max_length=500, blank=True)
    upload_status = models.CharField(
        max_length=10, choices=UploadStatus.choices, default=UploadStatus.PENDING
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(size_bytes__gt=0), name="document_size_positive"
            ),
        ]
        indexes = [
            models.Index(fields=["workspace", "category"], name="doc_ws_category_idx"),
            models.Index(fields=["workspace", "-created_at"], name="doc_ws_created_idx"),
            models.Index(fields=["loan"], name="doc_loan_idx"),
            models.Index(fields=["insurance_policy"], name="doc_policy_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.category})"


class WorkspaceStorage(models.Model):
    """Which storage a workspace's new documents use, and its Google Drive connection if any.

    No row means "use the default". Files already stored stay where they are when this changes.
    """

    class Choice(models.TextChoices):
        DEFAULT = "default", "Dueless storage"
        GOOGLE_DRIVE = "gdrive", "Google Drive"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.OneToOneField(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="storage"
    )
    provider = models.CharField(max_length=10, choices=Choice.choices, default=Choice.DEFAULT)

    # Google Drive connection. The refresh token is stored encrypted (apps.common.crypto).
    google_email = models.CharField(max_length=254, blank=True)
    google_refresh_token = models.TextField(blank=True)
    # "Dueless" folder in the user's Drive, and the subfolders made inside it (path -> folder id).
    drive_root_folder_id = models.CharField(max_length=100, blank=True)
    drive_folder_ids = models.JSONField(default=dict, blank=True)
    connected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    connected_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.workspace_id}: {self.provider}"

    @property
    def drive_connected(self) -> bool:
        return bool(self.google_refresh_token and self.drive_root_folder_id)
