"""Calendar arithmetic shared by loans, subscriptions (renewals) and bills (due dates)."""

import calendar
from datetime import date, timedelta

# Billing cycles measured in whole months. "Weekly" is handled separately (7 days).
CYCLE_MONTHS = {"Monthly": 1, "Quarterly": 3, "Half-yearly": 6, "Yearly": 12}


def add_months(start: date, months: int, anchor_day: int | None = None) -> date:
    """`start` moved forward by whole months, landing on `anchor_day` (default: start's own day).

    A day that does not exist in the target month (31 in April, 29 in February) becomes the last
    day of that month. Passing the original day as `anchor_day` stops a bill due on the 31st from
    drifting to the 28th after one short month.
    """
    index = start.year * 12 + (start.month - 1) + months
    year, month0 = divmod(index, 12)
    month = month0 + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(anchor_day or start.day, last_day))


def advance_by_frequency(current: date, frequency: str, anchor_day: int | None = None) -> date:
    """The date one billing cycle after `current`."""
    if frequency == "Daily":
        return current + timedelta(days=1)
    if frequency == "Weekly":
        return current + timedelta(days=7)
    if frequency not in CYCLE_MONTHS:
        raise ValueError(f"{frequency!r} does not repeat")
    return add_months(current, CYCLE_MONTHS[frequency], anchor_day)


def latest_payment_date() -> date:
    """The latest date a payment may be recorded for.

    Dates come from the user's own calendar, but the server's "today" is in UTC. Someone ahead of
    UTC (India is +5:30) is on tomorrow's date for several hours each night, so refusing anything
    after the server's today would reject their genuine "today". One day of slack covers every
    time zone (the furthest ahead is +14:00) while still rejecting payments dated next week.
    """
    from django.utils import timezone

    return timezone.localdate() + timedelta(days=1)
