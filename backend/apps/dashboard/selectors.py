from datetime import date, timedelta
from decimal import Decimal

from apps.analytics import ranges
from apps.analytics import selectors as analytics
from apps.bills import selectors as bill_selectors
from apps.bills.rules import bill_status
from apps.documents import selectors as document_selectors
from apps.insurance import selectors as insurance_selectors
from apps.insurance.rules import policy_status
from apps.investments import selectors as investment_selectors
from apps.investments.rules import holding_status
from apps.loans import selectors as loan_selectors
from apps.subscriptions import selectors as subscription_selectors
from apps.subscriptions.rules import EXPIRING_SOON_DAYS, cycle_label
from apps.transactions.models import Transaction

ZERO = Decimal("0.00")
UPCOMING_SHOWN = 6
ACTIVITY_SHOWN = 5
CATEGORY_SHOWN = 4
ALERTS_SHOWN = 4
WINDOW_DAYS = 30


def _payment_status(status: str) -> str:
    """The three labels the Dashboard shows; a policy or holding has more states than that."""
    return status if status in ("Overdue", "Due soon") else "Upcoming"


def _upcoming_payments(workspace, today: date) -> list[dict]:
    """Loan EMIs, unpaid bills and subscription renewals due within 30 days (or already late)."""
    items = []
    for emi in loan_selectors.upcoming_emis(workspace, today):
        items.append(
            {
                "kind": "Loan EMI",
                "id": emi["loan_id"],
                "title": f"{emi['loan_name']} EMI",
                "meta": emi["lender"],
                "due_date": emi["due_date"],
                "amount": emi["amount"],
                "status": emi["status"],
            }
        )
    for bill in bill_selectors.upcoming(workspace, today):
        items.append(
            {
                "kind": "Bill",
                "id": bill.id,
                "title": bill.name,
                "meta": bill.payee,
                "due_date": bill.due_date,
                "amount": bill.amount,
                "status": bill_status(bill.frequency, bill.has_payment, bill.due_date, today),
            }
        )
    for sub in subscription_selectors.upcoming(workspace, today):
        cycle = cycle_label(sub.frequency, sub.interval_count, sub.interval_unit)
        days = (sub.renewal_date - today).days
        items.append(
            {
                "kind": "Subscription",
                "id": sub.id,
                "title": sub.name,
                "meta": f"Subscription · {cycle}",
                "due_date": sub.renewal_date,
                "amount": sub.amount,
                "status": "Overdue"
                if days < 0
                else "Due soon"
                if days <= EXPIRING_SOON_DAYS
                else "Upcoming",
            }
        )
    for policy in insurance_selectors.upcoming(workspace, today):
        items.append(
            {
                "kind": "Insurance",
                "id": policy.id,
                "title": f"{policy.insurer} {policy.kind} premium",
                "meta": policy.plan_name or policy.insured or policy.premium_frequency,
                "due_date": policy.next_premium_due,
                "amount": policy.premium,
                "status": _payment_status(
                    policy_status(policy.kind, policy.next_premium_due, policy.end_date, today)
                ),
            }
        )
    for holding in investment_selectors.upcoming(workspace, today):
        items.append(
            {
                "kind": "Investment",
                "id": holding.id,
                "title": f"{holding.name} {holding.contribution_frequency.lower()} instalment",
                "meta": holding.kind,
                "due_date": holding.next_contribution_date,
                "amount": holding.contribution,
                "status": _payment_status(
                    holding_status(
                        holding.closed_on,
                        holding.maturity_date,
                        holding.next_contribution_date,
                        today,
                    )
                ),
            }
        )
    return sorted(items, key=lambda item: (item["due_date"], item["title"]))


def build_overview(workspace, today: date, period_key: str) -> dict:
    month = ranges.resolve("this_month", today)
    last_month = ranges.previous(month)  # the same days of last month
    spent = analytics.totals(analytics.transactions_in(workspace, month))[1]
    spent_before = analytics.totals(analytics.transactions_in(workspace, last_month))[1]

    loans = loan_selectors.summarize(workspace, today)
    subscriptions = subscription_selectors.summarize(workspace, today)
    upcoming = _upcoming_payments(workspace, today)
    week = today + timedelta(days=7)
    renewals_this_week = sum(
        1
        for sub in subscription_selectors.upcoming(workspace, today)
        if today <= sub.renewal_date <= week
    )

    period = ranges.resolve(period_key, today)
    earlier = ranges.previous(period)
    series = [
        {"month": row["month"], "amount": row["expenses"]}
        for row in analytics.monthly_flow(workspace, period.start, period.end)
    ]
    period_total = analytics.totals(analytics.transactions_in(workspace, period))[1]
    earlier_total = analytics.totals(analytics.transactions_in(workspace, earlier))[1]

    this_month_categories = analytics.category_totals(
        analytics.transactions_in(workspace, month), Transaction.Type.EXPENSE
    )
    categories = analytics.rank_categories(
        this_month_categories, {}, "Other", with_change=False, top_count=CATEGORY_SHOWN - 1
    )

    return {
        "expenses": {
            "this_month": spent,
            "change": analytics.percent_change(spent, spent_before),
        },
        "upcoming": {
            "total": sum((item["amount"] for item in upcoming), ZERO),
            "count": len(upcoming),
            "items": upcoming[:UPCOMING_SHOWN],
            "window_days": WINDOW_DAYS,
        },
        "loans": {
            "outstanding": loans["total_outstanding"],
            "paid_this_month": loan_selectors.paid_in_month(workspace, today),
        },
        "subscriptions": {
            "monthly": subscriptions["monthly_estimate"],
            "renewals_this_week": renewals_this_week,
        },
        "spending": {
            "total": period_total,
            "change": analytics.percent_change(period_total, earlier_total),
            "series": series,
        },
        "categories": {"total": spent, "items": categories},
        "recent_activity": [
            {
                "id": t.id,
                "description": t.description,
                "source": t.merchant,
                "category": t.category,
                "date": t.date,
                "type": t.type,
                "amount": t.amount,
            }
            for t in Transaction.objects.filter(workspace=workspace).order_by(
                "-date", "-created_at"
            )[:ACTIVITY_SHOWN]
        ],
        "document_alerts": [
            {
                "id": doc.id,
                "title": doc.name,
                "category": doc.category,
                "expires_on": doc.expires_on,
                "days": (doc.expires_on - today).days,
                "status": "Expired" if doc.expires_on < today else "Expiring soon",
            }
            for doc in document_selectors.needing_attention(workspace, today)[:ALERTS_SHOWN]
        ],
    }
