from datetime import date, timedelta
from decimal import Decimal

from django.db.models import F, Q

from .models import Subscription
from .rules import has_ended, has_payment_due, monthly_cost

UPCOMING_WINDOW_DAYS = 30
UPCOMING_LIMIT = 50
RUNNING = (Subscription.Status.ACTIVE, Subscription.Status.TRIAL)


def upcoming(workspace, today: date):
    """Running subscriptions renewing within 30 days, or already past their renewal date."""
    return Subscription.objects.filter(
        Q(end_date__isnull=True) | Q(renewal_date__lte=F("end_date")),
        workspace=workspace,
        status__in=RUNNING,
        renewal_date__lte=today + timedelta(days=UPCOMING_WINDOW_DAYS),
    ).order_by("renewal_date", "name")[:UPCOMING_LIMIT]


def summarize(workspace, today: date) -> dict:
    """Spending estimates over running (Active and Trial) subscriptions. A paused or cancelled
    one costs nothing, neither does one with no payments left before its end date, and a trial
    counts only once its first charge is within 30 days. Done in
    Python because a workspace has tens of subscriptions."""
    rows = list(
        Subscription.objects.filter(workspace=workspace).values(
            "status",
            "amount",
            "frequency",
            "interval_count",
            "interval_unit",
            "renewal_date",
            "end_date",
        )
    )
    running = [
        row for row in rows if row["status"] in RUNNING and not has_ended(row["end_date"], today)
    ]
    paying = [row for row in running if has_payment_due(row["renewal_date"], row["end_date"])]
    horizon = today + timedelta(days=UPCOMING_WINDOW_DAYS)
    # A trial costs nothing until its first charge, so it counts only once that is near.
    costing = [
        row
        for row in paying
        if row["status"] != Subscription.Status.TRIAL or row["renewal_date"] <= horizon
    ]
    monthly = sum(
        (
            monthly_cost(
                row["amount"], row["frequency"], row["interval_count"], row["interval_unit"]
            )
            for row in costing
        ),
        Decimal("0.00"),
    )
    due = [row for row in paying if row["renewal_date"] <= horizon]
    return {
        "monthly_estimate": monthly,
        "annual_projection": monthly * 12,
        "next_30_days": sum((row["amount"] for row in due), Decimal("0.00")),
        "upcoming_count": len(due),
        "active_count": len(running),
        "paused_count": sum(1 for row in rows if row["status"] == Subscription.Status.PAUSED),
        "window_days": UPCOMING_WINDOW_DAYS,
    }
