from django.utils import timezone
from rest_framework import serializers

from apps.insurance.models import InsurancePolicy
from apps.loans.models import Loan

from .. import files
from ..models import Document, WorkspaceStorage
from ..rules import document_status


class DocumentSerializer(serializers.ModelSerializer):
    """What the API returns for a document, and what editing may change. The file itself is
    fixed once uploaded; to replace it, delete the document and add a new one."""

    name = serializers.CharField(max_length=200, trim_whitespace=True)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    loan = serializers.PrimaryKeyRelatedField(
        queryset=Loan.objects.none(), allow_null=True, required=False
    )

    insurance_policy = serializers.PrimaryKeyRelatedField(
        queryset=InsurancePolicy.objects.none(), allow_null=True, required=False
    )

    status = serializers.SerializerMethodField()
    loan_name = serializers.SerializerMethodField()
    file_type = serializers.SerializerMethodField()
    can_preview = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = [
            "id",
            "name",
            "category",
            "notes",
            "expires_on",
            "status",
            "loan",
            "loan_name",
            "insurance_policy",
            "original_filename",
            "file_type",
            "content_type",
            "size_bytes",
            "can_preview",
            "storage_provider",
            "upload_status",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "original_filename",
            "content_type",
            "size_bytes",
            "storage_provider",
            "upload_status",
            "created_at",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        workspace = self.context.get("workspace")
        if workspace is not None:
            # A document can only point at a loan in its own workspace. Anything else reads as
            # "no such loan", so ids from other workspaces cannot be probed.
            self.fields["loan"].queryset = Loan.objects.filter(workspace=workspace)
            self.fields["insurance_policy"].queryset = InsurancePolicy.objects.filter(
                workspace=workspace
            )

    def get_status(self, document) -> str:
        return document_status(document.expires_on, timezone.localdate())

    def _loan(self, document):
        loan = document.loan
        return loan if loan is not None and loan.deleted_at is None else None

    def to_representation(self, document):
        data = super().to_representation(document)
        if self._loan(document) is None:
            data["loan"] = None
        policy = document.insurance_policy
        if policy is None or policy.deleted_at is not None:
            data["insurance_policy"] = None
        return data

    def get_loan_name(self, document) -> str | None:
        loan = self._loan(document)
        return loan.name if loan else None

    def get_file_type(self, document) -> str:
        return files.file_type_label(document.original_filename)

    def get_can_preview(self, document) -> bool:
        return document.content_type in files.INLINE_TYPES


class DocumentCreateSerializer(DocumentSerializer):
    """Starting an upload: the document's details plus the file the client is about to send."""

    name = serializers.CharField(max_length=200, trim_whitespace=True, required=False)
    filename = serializers.CharField(max_length=255, write_only=True)
    size_bytes = serializers.IntegerField(min_value=1)

    class Meta(DocumentSerializer.Meta):
        fields = [*DocumentSerializer.Meta.fields, "filename"]
        read_only_fields = [
            f for f in DocumentSerializer.Meta.read_only_fields if f != "size_bytes"
        ]

    def validate(self, attrs):
        if not attrs.get("name"):
            attrs["name"] = (
                files.clean_filename(attrs["filename"]).rsplit(".", 1)[0][:200] or "Document"
            )
        return attrs


class UploadInstructionSerializer(serializers.Serializer):
    mode = serializers.CharField()
    method = serializers.CharField()
    url = serializers.CharField()
    headers = serializers.DictField(child=serializers.CharField())


class StorageSettingsSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=WorkspaceStorage.Choice.choices)
