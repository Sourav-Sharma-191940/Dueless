from datetime import date, timedelta
from decimal import Decimal

from .models import Subscription
from .rules import monthly_cost

UPCOMING_WINDOW_DAYS = 30
UPCOMING_LIMIT = 50
RUNNING = (Subscription.Status.ACTIVE, Subscription.Status.TRIAL)


def upcoming(workspace, today: date):
    """Running subscriptions renewing within 30 days, or already past their renewal date."""
    return Subscription.objects.filter(
        workspace=workspace,
        status__in=RUNNING,
        renewal_date__lte=today + timedelta(days=UPCOMING_WINDOW_DAYS),
    ).order_by("renewal_date", "name")[:UPCOMING_LIMIT]


def summarize(workspace, today: date) -> dict:
    """Spending estimates over running (Active and Trial) subscriptions. A paused or cancelled
    one costs nothing. Done in Python because a workspace has tens of subscriptions."""
    rows = list(
        Subscription.objects.filter(workspace=workspace).values_list(
            "status", "amount", "frequency", "renewal_date"
        )
    )
    running = [row for row in rows if row[0] in RUNNING]
    monthly = sum((monthly_cost(amount, freq) for _, amount, freq, _ in running), Decimal("0.00"))
    horizon = today + timedelta(days=UPCOMING_WINDOW_DAYS)
    due = [row for row in running if row[3] <= horizon]
    return {
        "monthly_estimate": monthly,
        "annual_projection": monthly * 12,
        "next_30_days": sum((amount for _, amount, _, _ in due), Decimal("0.00")),
        "upcoming_count": len(due),
        "active_count": len(running),
        "paused_count": sum(1 for row in rows if row[0] == Subscription.Status.PAUSED),
        "window_days": UPCOMING_WINDOW_DAYS,
    }
