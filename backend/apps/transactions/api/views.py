from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors
from ..models import Transaction
from .filters import TransactionFilter
from .serializers import SummaryQuerySerializer, TransactionSerializer


class TransactionViewSet(WorkspaceScopedViewSet):
    queryset = Transaction.objects.order_by("-date", "-created_at")
    serializer_class = TransactionSerializer
    filterset_class = TransactionFilter

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals, category split and trend for a period, for the Expenses page."""
        query = SummaryQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        data = selectors.summarize(self.workspace_context.workspace, **query.validated_data)
        return Response(data)

    @action(detail=False, methods=["get"])
    def categories(self, request):
        """Categories already used in this workspace, for the filter dropdown."""
        return Response(selectors.categories_in_use(self.workspace_context.workspace))
