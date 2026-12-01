import logging

from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.exceptions import ServiceUnavailable

logger = logging.getLogger(__name__)


class HealthView(APIView):
    """Liveness and database check for the load balancer. Public, and reveals nothing internal."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
        except Exception:
            logger.exception("Health check: database unreachable")
            raise ServiceUnavailable from None
        return Response({"status": "ok"})
