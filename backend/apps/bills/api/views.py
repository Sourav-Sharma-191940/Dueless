from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from .serializers import BillSerializer, MarkPaidSerializer


class SummaryQuerySerializer(serializers.Serializer):
    period = serializers.ChoiceField(choices=["this_month", "next_month"], default="this_month")


class BillViewSet(WorkspaceScopedViewSet):
    queryset = selectors.bills_with_payment_facts()
    serializer_class = BillSerializer

    @action(detail=True, methods=["post"], url_path="mark-paid")
    def mark_paid(self, request, pk=None):
        """Record a payment. A repeating bill moves to its next due date."""
        bill = self.get_object()
        serializer = MarkPaidSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.mark_paid(
            bill,
            user=request.user,
            due_date=data["due_date"],
            paid_on=data.get("paid_on", timezone.localdate()),
            amount=data.get("amount"),
            payment_method=data.get("payment_method"),
        )
        return Response(BillSerializer(self.get_queryset().get(pk=bill.pk)).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals for the stat cards, for this month or next month."""
        query = SummaryQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        return Response(
            selectors.summarize(
                self.workspace_context.workspace,
                timezone.localdate(),
                query.validated_data["period"],
            )
        )

    @action(detail=False, methods=["get"])
    def upcoming(self, request):
        """Unpaid bills due within 30 days (or overdue), soonest first."""
        rows = selectors.upcoming(self.workspace_context.workspace, timezone.localdate())
        return Response(BillSerializer(rows, many=True).data)
