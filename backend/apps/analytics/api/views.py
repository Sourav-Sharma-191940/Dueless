from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.workspaces.context import resolve_workspace

from .. import ranges, selectors
from .serializers import ReportQuerySerializer


class AnalyticsReportView(APIView):
    """The Analytics page: income, spending, savings and commitments for a date range."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = ReportQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        today = timezone.localdate()
        try:
            period = ranges.resolve(
                params["range"], today, params.get("date_from"), params.get("date_to")
            )
        except ranges.RangeError as error:
            field = "date_to" if params["range"] == "custom" else "range"
            raise ValidationError({field: str(error)}) from None
        workspace = resolve_workspace(request).workspace
        # `null` data (not an error) means nothing was recorded in this range.
        return Response(selectors.build_report(workspace, period, today))
