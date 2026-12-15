from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from ..models import Holding
from .serializers import ContributionSerializer, HoldingSerializer, TransactionSerializer


class HoldingViewSet(WorkspaceScopedViewSet):
    queryset = Holding.objects.order_by("name")
    serializer_class = HoldingSerializer

    def _fresh(self, holding):
        return HoldingSerializer(
            self.get_queryset().get(pk=holding.pk), context=self.get_serializer_context()
        ).data

    @action(detail=True, methods=["get", "post"])
    def transactions(self, request, pk=None):
        """GET: the ledger, newest first. POST: add a line (invest, withdraw, interest...)."""
        holding = self.get_object()
        if request.method == "GET":
            rows = holding.transactions.order_by("-date", "-created_at")
            return Response(TransactionSerializer(rows, many=True).data)
        serializer = TransactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.add_transaction(
            holding,
            user=request.user,
            kind=data["kind"],
            amount=data["amount"],
            on=data["date"],
            units=data.get("units"),
            note=data.get("note", ""),
        )
        return Response(self._fresh(holding))

    @action(detail=True, methods=["post"])
    def contribute(self, request, pk=None):
        """Record the repeating instalment for its current due date; move to the next one."""
        holding = self.get_object()
        serializer = ContributionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.record_contribution(
            holding,
            user=request.user,
            due_date=data["due_date"],
            paid_on=data.get("paid_on", timezone.localdate()),
            amount=data.get("amount"),
        )
        return Response(self._fresh(holding))

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals and the split by kind for the stat cards and the allocation chart."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))

    @action(detail=False, methods=["get"])
    def upcoming(self, request):
        """Instalments due within 30 days (or late), soonest first."""
        rows = selectors.upcoming(self.workspace_context.workspace, timezone.localdate())
        return Response(
            HoldingSerializer(rows, many=True, context=self.get_serializer_context()).data
        )
