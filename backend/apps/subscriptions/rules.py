"""Subscription rules that need no database."""

import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

# A subscription renewing within this many days (or already past due) is "Expiring soon".
EXPIRING_SOON_DAYS = 7

# How many of each billing cycle fit in a month. Weekly is 52 weeks / 12 months.
_PER_MONTH = {
    "Weekly": Decimal(52) / Decimal(12),
    "Monthly": Decimal(1),
    "Quarterly": Decimal(1) / Decimal(3),
    "Yearly": Decimal(1) / Decimal(12),
}

# Names the UI has a brand colour for. Matched against the lower-cased name.
_BRANDS = ("netflix", "spotify", "youtube", "google", "microsoft", "amazon", "cult")


def monthly_cost(amount: Decimal, frequency: str) -> Decimal:
    return (amount * _PER_MONTH[frequency]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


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


def is_expiring_soon(status: str, renewal_date: date, today: date) -> bool:
    """Only a subscription that is still running can be about to renew."""
    return status in ("Active", "Trial") and days_until(renewal_date, today) <= EXPIRING_SOON_DAYS
