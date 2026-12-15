"""Insurance rules that need no database."""

from datetime import date, timedelta
from decimal import Decimal

DUE_SOON_DAYS = 7
EXPIRING_SOON_DAYS = 30
SINGLE = "Single"

# Premiums per year, to compare a monthly and a yearly policy.
PAYMENTS_PER_YEAR = {"Monthly": 12, "Quarterly": 4, "Half-yearly": 2, "Yearly": 1, SINGLE: 0}
# Cover that ends in a payout, not in a renewal.
MATURING_KINDS = {"Term life", "Life / endowment"}
LIFE_KINDS = MATURING_KINDS


def yearly_premium(premium: Decimal, frequency: str) -> Decimal:
    return premium * PAYMENTS_PER_YEAR.get(frequency, 0)


def policy_status(
    kind: str, next_premium_due: date | None, end_date: date | None, today: date
) -> str:
    """Matured/Expired beats a late premium, which beats an upcoming one, then upcoming expiry."""
    if end_date is not None and end_date < today:
        return "Matured" if kind in MATURING_KINDS else "Expired"
    if next_premium_due is not None:
        days = (next_premium_due - today).days
        if days < 0:
            return "Overdue"
        if days <= DUE_SOON_DAYS:
            return "Due soon"
    if end_date is not None and end_date <= today + timedelta(days=EXPIRING_SOON_DAYS):
        return "Expiring soon"
    return "Active"


def is_live(kind: str, end_date: date | None, today: date) -> bool:
    return end_date is None or end_date >= today
