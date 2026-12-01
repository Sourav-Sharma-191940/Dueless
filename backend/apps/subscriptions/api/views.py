from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from ..models import Subscription
from .serializers import MarkPaidSerializer, SubscriptionSerializer


class SubscriptionViewSet(WorkspaceScopedViewSet):
    queryset = Subscription.objects.order_by("renewal_date", "name")
    serializer_class = SubscriptionSerializer

    @action(detail=True, methods=["post"], url_path="mark-paid")
    def mark_paid(self, request, pk=None):
        """The current renewal was paid: move the renewal date one billing cycle ahead."""
        subscription = self.get_object()
        serializer = MarkPaidSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        updated = services.mark_paid(
            subscription,
            renewal_date=data["renewal_date"],
            paid_on=data.get("paid_on", timezone.localdate()),
        )
        return Response(SubscriptionSerializer(updated).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Spending estimates and counts for the stat cards."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))

    @action(detail=False, methods=["get"])
    def upcoming(self, request):
        """Running subscriptions renewing within 30 days, soonest first."""
        rows = selectors.upcoming(self.workspace_context.workspace, timezone.localdate())
        return Response(SubscriptionSerializer(rows, many=True).data)
