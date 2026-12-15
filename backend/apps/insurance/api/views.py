from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from ..models import InsurancePolicy
from .serializers import PayPremiumSerializer, PolicySerializer


class PolicyViewSet(WorkspaceScopedViewSet):
    queryset = InsurancePolicy.objects.order_by("next_premium_due", "insurer")
    serializer_class = PolicySerializer

    @action(detail=True, methods=["post"], url_path="pay-premium")
    def pay_premium(self, request, pk=None):
        """Record a premium. The policy moves to its next due date."""
        policy = self.get_object()
        serializer = PayPremiumSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        services.pay_premium(
            policy,
            user=request.user,
            due_date=data["due_date"],
            paid_on=data.get("paid_on", timezone.localdate()),
            amount=data.get("amount"),
            payment_method=data.get("payment_method"),
        )
        return Response(PolicySerializer(self.get_queryset().get(pk=policy.pk)).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals for the stat cards."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))

    @action(detail=False, methods=["get"])
    def upcoming(self, request):
        """Premiums due within 30 days (or late), soonest first."""
        rows = selectors.upcoming(self.workspace_context.workspace, timezone.localdate())
        return Response(PolicySerializer(rows, many=True).data)
