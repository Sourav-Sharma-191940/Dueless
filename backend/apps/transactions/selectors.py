from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Sum
from django.db.models.functions import TruncDay, TruncMonth

from .models import Transaction

# Ranges up to this many days are charted per day; longer ones per month.
DAILY_CHART_MAX_DAYS = 62
TOP_CATEGORIES = 6


def _expense_total_by(qs, bucket_fn) -> dict[date, Decimal]:
    rows = qs.annotate(bucket=bucket_fn("date")).values("bucket").annotate(total=Sum("amount"))
    return {row["bucket"]: row["total"] for row in rows}


def _buckets(start: date, end: date, daily: bool) -> list[date]:
    if daily:
        return [start + timedelta(days=i) for i in range((end - start).days + 1)]
    out, current = [], start.replace(day=1)
    while current <= end:
        out.append(current)
        current = (current.replace(day=28) + timedelta(days=4)).replace(day=1)
    return out


def _sum(qs, type_: str) -> Decimal:
    return qs.filter(type=type_).aggregate(total=Sum("amount"))["total"] or Decimal("0")


def summarize(workspace, date_from: date, date_to: date) -> dict:
    """Totals, spending by category, and a spending trend for a period, with the period just
    before it (same length) for comparison. All figures are computed in the database."""
    days = (date_to - date_from).days + 1
    prev_to = date_from - timedelta(days=1)
    prev_from = prev_to - timedelta(days=days - 1)

    base = Transaction.objects.filter(workspace=workspace)
    current = base.filter(date__range=(date_from, date_to))
    previous = base.filter(date__range=(prev_from, prev_to))

    expense, income = Transaction.Type.EXPENSE, Transaction.Type.INCOME
    total_expenses, total_income = _sum(current, expense), _sum(current, income)

    # Biggest categories by name, with the long tail folded into "Other".
    rows = list(
        current.filter(type=expense)
        .values("category")
        .annotate(total=Sum("amount"))
        .order_by("-total", "category")
    )
    by_category = [{"category": r["category"], "amount": r["total"]} for r in rows[:TOP_CATEGORIES]]
    tail = sum((r["total"] for r in rows[TOP_CATEGORIES:]), Decimal("0"))
    if tail:
        by_category.append({"category": "Other", "amount": tail})

    # Trend: current and previous period lined up bucket by bucket.
    daily = days <= DAILY_CHART_MAX_DAYS
    bucket_fn = TruncDay if daily else TruncMonth
    cur_totals = _expense_total_by(current.filter(type=expense), bucket_fn)
    prev_totals = _expense_total_by(previous.filter(type=expense), bucket_fn)
    cur_keys = _buckets(date_from, date_to, daily)
    prev_keys = _buckets(prev_from, prev_to, daily)
    trend = []
    for index, key in enumerate(cur_keys):
        prev_key = prev_keys[index] if index < len(prev_keys) else None
        trend.append(
            {
                "date": key,
                "current": cur_totals.get(key, Decimal("0")),
                "previous": prev_totals.get(prev_key, Decimal("0")) if prev_key else Decimal("0"),
            }
        )

    return {
        "date_from": date_from,
        "date_to": date_to,
        "granularity": "day" if daily else "month",
        "total_expenses": total_expenses,
        "total_income": total_income,
        "net_savings": total_income - total_expenses,
        "transaction_count": current.count(),
        "previous": {
            "total_expenses": _sum(previous, expense),
            "total_income": _sum(previous, income),
        },
        "by_category": by_category,
        "trend": trend,
    }


def categories_in_use(workspace) -> list[str]:
    return list(
        Transaction.objects.filter(workspace=workspace)
        .values_list("category", flat=True)
        .distinct()
        .order_by("category")
    )
