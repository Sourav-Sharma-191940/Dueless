from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Exists, OuterRef, Q, Subquery, Sum

from apps.common.dates import add_months

from .models import Bill, BillPayment
from .rules import ONE_TIME

UPCOMING_WINDOW_DAYS = 30
UPCOMING_LIMIT = 50


def bills_with_payment_facts():
    """Bills plus whether they have ever been paid and when last, in one query."""
    payments = BillPayment.objects.filter(bill=OuterRef("pk"))
    return Bill.objects.annotate(
        has_payment=Exists(payments),
        last_paid_on=Subquery(payments.order_by("-paid_on").values("paid_on")[:1]),
    ).order_by("due_date", "name")


def _unpaid(queryset):
    """Bills that still need paying: everything except a one-time bill that has been paid."""
    return queryset.exclude(Q(frequency=ONE_TIME) & Q(has_payment=True))


def upcoming(workspace, today: date):
    """Unpaid bills due within 30 days, plus any already overdue, soonest first."""
    return _unpaid(bills_with_payment_facts().filter(workspace=workspace)).filter(
        due_date__lte=today + timedelta(days=UPCOMING_WINDOW_DAYS)
    )[:UPCOMING_LIMIT]


def month_bounds(today: date, period: str) -> tuple[date, date]:
    first = today.replace(day=1)
    if period == "next_month":
        first = add_months(first, 1)
    return first, add_months(first, 1) - timedelta(days=1)


def summarize(workspace, today: date, period: str) -> dict:
    first, last = month_bounds(today, period)
    unpaid = _unpaid(bills_with_payment_facts().filter(workspace=workspace))
    zero = Decimal("0.00")
    paid = BillPayment.objects.filter(
        bill__workspace=workspace,
        bill__deleted_at__isnull=True,
        paid_on__range=(first, last),
    ).aggregate(total=Sum("amount"))["total"]
    return {
        "period": period,
        "total_due": unpaid.aggregate(total=Sum("amount"))["total"] or zero,
        "due_in_period": unpaid.filter(due_date__range=(first, last)).aggregate(
            total=Sum("amount")
        )["total"]
        or zero,
        "overdue_count": unpaid.filter(due_date__lt=today).count(),
        "paid_in_period": paid or zero,
    }
