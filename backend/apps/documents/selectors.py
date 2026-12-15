from datetime import date, timedelta

from django.db.models import Count, Q, Sum

from .models import Document
from .rules import EXPIRING_SOON_DAYS

EXPIRING_LIMIT = 20


def _ready(workspace):
    return Document.objects.filter(workspace=workspace, upload_status=Document.UploadStatus.READY)


def summarize(workspace, today: date) -> dict:
    horizon = today + timedelta(days=EXPIRING_SOON_DAYS)
    totals = _ready(workspace).aggregate(
        total=Count("id"),
        size=Sum("size_bytes"),
        added=Count("id", filter=Q(created_at__date__gte=today.replace(day=1))),
        expiring=Count("id", filter=Q(expires_on__gte=today, expires_on__lte=horizon)),
        expired=Count("id", filter=Q(expires_on__lt=today)),
    )
    return {
        "total_documents": totals["total"],
        "total_bytes": totals["size"] or 0,
        "added_this_month": totals["added"],
        "expiring_soon": totals["expiring"],
        "expired": totals["expired"],
        "categories_in_use": _ready(workspace).values("category").distinct().count(),
        "expiring_window_days": EXPIRING_SOON_DAYS,
    }


def needing_attention(workspace, today: date):
    """Documents that have expired or expire within 30 days, soonest first."""
    return (
        _ready(workspace)
        .select_related("loan", "insurance_policy")
        .filter(expires_on__lte=today + timedelta(days=EXPIRING_SOON_DAYS))
        .order_by("expires_on", "name")[:EXPIRING_LIMIT]
    )
