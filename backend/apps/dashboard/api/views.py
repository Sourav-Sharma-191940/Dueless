from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.workspaces.context import resolve_workspace

from .. import selectors


class OverviewQuerySerializer(serializers.Serializer):
    period = serializers.ChoiceField(
        choices=["last_3_months", "last_6_months", "this_year"], default="last_6_months"
    )


class DashboardView(APIView):
    """Everything the home page shows, in one request."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = OverviewQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        workspace = resolve_workspace(request).workspace
        return Response(
            selectors.build_overview(
                workspace, timezone.localdate(), query.validated_data["period"]
            )
        )
