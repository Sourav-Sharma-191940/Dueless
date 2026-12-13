"""Subscription rules that need no database."""

import re
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from apps.common.dates import add_months, advance_by_frequency

# A subscription renewing within this many days (or already past due) is "Expiring soon".
EXPIRING_SOON_DAYS = 7

# How many of each billing cycle fit in a month. Weekly is 52 weeks / 12 months.
_PER_MONTH = {
    "Weekly": Decimal(52) / Decimal(12),
    "Monthly": Decimal(1),
    "Quarterly": Decimal(1) / Decimal(3),
    "Yearly": Decimal(1) / Decimal(12),
}
# The same for a custom cycle of one day, week or month.
_UNITS_PER_MONTH = {
    "Days": Decimal(365) / Decimal(12),
    "Weeks": Decimal(52) / Decimal(12),
    "Months": Decimal(1),
}

# Names the UI has a brand colour for. Matched against the lower-cased name.
_BRANDS = ("netflix", "spotify", "youtube", "google", "microsoft", "amazon", "cult")


def monthly_cost(
    amount: Decimal, frequency: str, interval_count: int | None = None, interval_unit: str = ""
) -> Decimal:
    if frequency == "Custom":
        per_month = _UNITS_PER_MONTH[interval_unit] / interval_count
    else:
        per_month = _PER_MONTH[frequency]
    return (amount * per_month).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def cycle_label(frequency: str, interval_count: int | None, interval_unit: str) -> str:
    """ "Monthly", or for a custom cycle "Every 28 days"."""
    if frequency != "Custom":
        return frequency
    unit = interval_unit.lower()
    if interval_count == 1:
        return f"Every {unit.removesuffix('s')}"
    return f"Every {interval_count} {unit}"


def next_renewal(
    current: date,
    frequency: str,
    interval_count: int | None,
    interval_unit: str,
    anchor_day: int,
) -> date:
    """The renewal date one cycle after `current`. `anchor_day` applies to month-based cycles."""
    if frequency != "Custom":
        return advance_by_frequency(current, frequency, anchor_day)
    if interval_unit == "Months":
        return add_months(current, interval_count, anchor_day)
    return current + timedelta(days=interval_count * (7 if interval_unit == "Weeks" else 1))


def counts_in_months(frequency: str, interval_unit: str) -> bool:
    """Whether the cycle keeps to a day of the month (a day- or week-based one does not)."""
    return interval_unit == "Months" if frequency == "Custom" else frequency != "Weekly"


def has_payment_due(renewal_date: date, end_date: date | None) -> bool:
    return end_date is None or renewal_date <= end_date


def has_ended(end_date: date | None, today: date) -> bool:
    return end_date is not None and end_date < today


def brand_of(name: str) -> str:
    lowered = name.lower()
    return next((brand for brand in _BRANDS if brand in lowered), "generic")


def initials_of(name: str) -> str:
    """One letter for a one-word name, two for a longer one ("Amazon Prime" -> "AP")."""
    words = [word for word in re.split(r"\s+", name.strip()) if word[:1].isalpha()]
    if not words:
        return name.strip()[:1].upper() or "?"
    return "".join(word[0] for word in words[:2]).upper()


def days_until(renewal_date: date, today: date) -> int:
    return (renewal_date - today).days


def is_expiring_soon(
    status: str, renewal_date: date, today: date, end_date: date | None = None
) -> bool:
    """Only a running subscription with a payment still to come can be about to renew."""
    return (
        status in ("Active", "Trial")
        and has_payment_due(renewal_date, end_date)
        and days_until(renewal_date, today) <= EXPIRING_SOON_DAYS
    )
