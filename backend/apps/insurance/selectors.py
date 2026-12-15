from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Q, Sum

from .models import InsurancePolicy, PremiumPayment
from .rules import LIFE_KINDS, PAYMENTS_PER_YEAR, policy_status

UPCOMING_WINDOW_DAYS = 30
UPCOMING_LIMIT = 50
ZERO = Decimal("0.00")


def policies(workspace):
    return InsurancePolicy.objects.filter(workspace=workspace).order_by(
        "next_premium_due", "insurer"
    )


def _live(queryset, today: date):
    """Policies whose cover has not ended."""
    return queryset.filter(Q(end_date__isnull=True) | Q(end_date__gte=today))


def upcoming(workspace, today: date):
    """Premiums due within 30 days, plus any already late, on policies still in force."""
    return _live(policies(workspace), today).filter(
        next_premium_due__isnull=False,
        next_premium_due__lte=today + timedelta(days=UPCOMING_WINDOW_DAYS),
    )[:UPCOMING_LIMIT]


def summarize(workspace, today: date) -> dict:
    live = list(_live(policies(workspace), today))
    yearly = sum((p.premium * PAYMENTS_PER_YEAR.get(p.premium_frequency, 0) for p in live), ZERO)
    life = sum((p.sum_assured or ZERO for p in live if p.kind in LIFE_KINDS), ZERO)
    health = sum((p.sum_assured or ZERO for p in live if p.kind == "Health"), ZERO)
    due_window = today + timedelta(days=UPCOMING_WINDOW_DAYS)
    due_amount = sum(
        (
            p.premium
            for p in live
            if p.next_premium_due is not None and p.next_premium_due <= due_window
        ),
        ZERO,
    )
    needing_attention = sum(
        1 for p in live if policy_status(p.kind, p.next_premium_due, p.end_date, today) != "Active"
    )
    paid_this_year = PremiumPayment.objects.filter(
        policy__workspace=workspace,
        policy__deleted_at__isnull=True,
        paid_on__year=today.year,
    ).aggregate(total=Sum("amount"))["total"]
    return {
        "active_count": len(live),
        "yearly_premium": yearly,
        "life_cover": life,
        "health_cover": health,
        "due_in_30_days": due_amount,
        "attention_count": needing_attention,
        "paid_this_year": paid_this_year or ZERO,
    }
