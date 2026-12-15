from dataclasses import asdict
from urllib.parse import quote

from django.http import HttpResponseRedirect, StreamingHttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import files, selectors, services
from ..models import Document
from .filters import DocumentFilter
from .serializers import DocumentCreateSerializer, DocumentSerializer, UploadInstructionSerializer


class DocumentViewSet(WorkspaceScopedViewSet):
    queryset = Document.objects.select_related("loan", "insurance_policy").order_by("-created_at")
    serializer_class = DocumentSerializer
    filterset_class = DocumentFilter
    # PUT would suggest replacing the file; only PATCH of the details is offered.
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            # A document still waiting for its file is not a document yet.
            queryset = queryset.filter(upload_status=Document.UploadStatus.READY)
        return queryset

    def create(self, request, *args, **kwargs):
        serializer = DocumentCreateSerializer(
            data=request.data, context=self.get_serializer_context()
        )
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        document, instruction = services.start_upload(
            workspace=self.workspace_context.workspace,
            user=request.user,
            filename=data.pop("filename"),
            size_bytes=data.pop("size_bytes"),
            **data,
        )
        body = DocumentSerializer(document, context=self.get_serializer_context()).data
        body["upload"] = UploadInstructionSerializer(asdict(instruction)).data
        return Response(body, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        services.remove(instance)

    @action(
        detail=True, methods=["get", "post"], parser_classes=[MultiPartParser], url_path="content"
    )
    def content(self, request, pk=None):
        """POST: send the file (storage that uploads via Dueless). GET: open or download it."""
        document = self.get_object()
        if request.method == "POST":
            uploaded = request.FILES.get("file")
            if uploaded is None:
                raise ValidationError({"file": "Send the file in the `file` field."})
            document = services.receive_file(document, uploaded)
            return Response(
                DocumentSerializer(document, context=self.get_serializer_context()).data
            )

        if document.upload_status != Document.UploadStatus.READY:
            raise NotFound
        inline = (
            request.query_params.get("disposition") == "inline"
            and document.content_type in files.INLINE_TYPES
        )
        link, chunks = services.stream_or_redirect(document, inline=inline)
        if link:
            return HttpResponseRedirect(link)
        response = StreamingHttpResponse(chunks, content_type=document.content_type)
        name = quote(document.original_filename)
        response["Content-Disposition"] = (
            f"{'inline' if inline else 'attachment'}; filename*=UTF-8''{name}"
        )
        response["Content-Length"] = str(document.size_bytes)
        response["Cache-Control"] = "private, no-store"
        return response

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        """The client finished uploading directly to storage."""
        document = services.confirm_upload(self.get_object())
        return Response(DocumentSerializer(document, context=self.get_serializer_context()).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Counts and total size for the stat cards."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))

    @action(detail=False, methods=["get"])
    def expiring(self, request):
        """Documents that have expired or expire within 30 days, soonest first."""
        rows = selectors.needing_attention(self.workspace_context.workspace, timezone.localdate())
        return Response(
            DocumentSerializer(rows, many=True, context=self.get_serializer_context()).data
        )
