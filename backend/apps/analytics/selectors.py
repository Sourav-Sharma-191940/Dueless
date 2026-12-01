from datetime import date
from decimal import Decimal

from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth

from apps.bills import selectors as bill_selectors
from apps.common.dates import add_months
from apps.loans import selectors as loan_selectors
from apps.subscriptions import selectors as subscription_selectors
from apps.transactions.models import Transaction

from . import ranges
from .ranges import Period

EXPENSE, INCOME = Transaction.Type.EXPENSE, Transaction.Type.INCOME
TOP_CATEGORIES = 7
TREND_MONTHS = 12
ACTIVITY_LIMIT = 10
ZERO = Decimal("0.00")


def percent_change(current: Decimal, previous: Decimal) -> float | None:
    """How much `current` differs from `previous`, in percent. None when there is nothing to
    compare against: a rise from zero is not a percentage."""
    if previous == 0:
        return None
    return round(float((current - previous) / abs(previous) * 100), 1)


def transactions_in(workspace, period: Period):
    return Transaction.objects.filter(workspace=workspace, date__range=(period.start, period.end))


def _by_month(queryset) -> dict[date, dict[str, Decimal]]:
    rows = (
        queryset.annotate(month=TruncMonth("date"))
        .values("month")
        .annotate(
            income=Sum("amount", filter=Q(type=INCOME)),
            expenses=Sum("amount", filter=Q(type=EXPENSE)),
        )
    )
    return {
        row["month"]: {"income": row["income"] or ZERO, "expenses": row["expenses"] or ZERO}
        for row in rows
    }


def totals(queryset) -> tuple[Decimal, Decimal]:
    sums = queryset.aggregate(
        income=Sum("amount", filter=Q(type=INCOME)),
        expenses=Sum("amount", filter=Q(type=EXPENSE)),
    )
    return sums["income"] or ZERO, sums["expenses"] or ZERO


def category_totals(queryset, type_: str) -> dict[str, Decimal]:
    rows = queryset.filter(type=type_).values("category").annotate(total=Sum("amount"))
    return {row["category"]: row["total"] for row in rows}


def rank_categories(
    current: dict[str, Decimal],
    previous: dict[str, Decimal],
    other_name: str,
    with_change: bool,
    top_count: int = TOP_CATEGORIES,
) -> list[dict]:
    """The biggest categories, the rest folded into one row, each with its change from before."""
    # A real category that happens to share the folded row's name goes into that row, not beside it.
    ordered = sorted(
        ((n, a) for n, a in current.items() if n != other_name),
        key=lambda pair: (-pair[1], pair[0]),
    )
    top = ordered[:top_count]
    top_names = {name for name, _ in top}
    rows = [(name, amount, previous.get(name, ZERO)) for name, amount in top]
    tail = sum((a for n, a in current.items() if n not in top_names), ZERO)
    if tail:
        rows.append(
            (other_name, tail, sum((a for n, a in previous.items() if n not in top_names), ZERO))
        )
    return [
        {
            "name": name,
            "amount": amount,
            **({"change": percent_change(amount, before)} if with_change else {}),
        }
        for name, amount, before in rows
    ]


def monthly_flow(workspace, start: date, end: date) -> list[dict]:
    """Income and expenses for every month from `start`'s month to `end`'s month, oldest first."""
    months = ranges.month_starts(start, end)
    with_year = months[-1].year != months[0].year
    rows = _by_month(Transaction.objects.filter(workspace=workspace, date__range=(months[0], end)))
    return [
        {
            "month": ranges.month_label(m, with_year),
            "income": rows.get(m, {}).get("income", ZERO),
            "expenses": rows.get(m, {}).get("expenses", ZERO),
        }
        for m in months
    ]


def expense_trend(workspace, end: date) -> list[dict]:
    """Expenses for the 12 months up to `end`'s month, oldest first."""
    start = add_months(end.replace(day=1), -(TREND_MONTHS - 1))
    return [
        {"month": row["month"], "amount": row["expenses"]}
        for row in monthly_flow(workspace, start, end)
    ]


def commitments(workspace, today: date) -> dict:
    loans = loan_selectors.summarize(workspace, today)
    subscriptions = subscription_selectors.summarize(workspace, today)
    bills = bill_selectors.summarize(workspace, today, "this_month")
    due_soon = [
        bill for bill in bill_selectors.upcoming(workspace, today) if bill.due_date >= today
    ]
    return {
        "loans": {
            "count": loans["active_loans"],
            "outstanding": loans["total_outstanding"],
            "monthly_emi": loans["monthly_emi"],
        },
        "subscriptions": {
            "count": subscriptions["active_count"],
            "monthly": subscriptions["monthly_estimate"],
        },
        "bills": {
            "overdue": bills["overdue_count"],
            "upcoming": sum((bill.amount for bill in due_soon), ZERO),
            "paid_this_month": bills["paid_in_period"],
        },
    }


def build_report(workspace, period: Period, today: date) -> dict | None:
    """Everything the Analytics page shows for `period`, or None when nothing is recorded in it."""
    current = transactions_in(workspace, period)
    if not current.exists():
        return None
    earlier = ranges.previous(period)
    before = transactions_in(workspace, earlier)

    income, expenses = totals(current)
    prev_income, prev_expenses = totals(before)
    savings, prev_savings = income - expenses, prev_income - prev_expenses
    rate = float(savings / income * 100) if income else 0.0
    prev_rate = float(prev_savings / prev_income * 100) if prev_income else None

    return {
        "compared_with": ranges.period_label(earlier),
        # Settings (where a goal would be set) is not built, so no target is invented.
        "savings_target": None,
        "changes": {
            "income": percent_change(income, prev_income),
            "expenses": percent_change(expenses, prev_expenses),
            "savings": percent_change(savings, prev_savings),
            # A change in a rate is the difference in percentage points.
            "savings_rate": None if prev_rate is None else round(rate - prev_rate, 1),
        },
        "monthly": monthly_flow(workspace, period.start, period.end),
        "spending": rank_categories(
            category_totals(current, EXPENSE), category_totals(before, EXPENSE), "Other", True
        ),
        "income_sources": rank_categories(
            category_totals(current, INCOME), category_totals(before, INCOME), "Other income", False
        ),
        "trend": expense_trend(workspace, period.end),
        "commitments": commitments(workspace, today),
        "activity": [
            {
                "id": t.id,
                "description": t.description,
                "source": t.merchant,
                "category": t.category,
                "date": t.date,
                "type": t.type,
                "amount": t.amount,
            }
            for t in current.order_by("-date", "-created_at")[:ACTIVITY_LIMIT]
        ],
    }
