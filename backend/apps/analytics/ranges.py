"""Date ranges for reports, and the period just before one, for comparison."""

from dataclasses import dataclass, field
from datetime import date, timedelta

from apps.common.dates import add_months

MAX_CUSTOM_DAYS = 366

RANGE_KEYS = (
    "this_month",
    "last_month",
    "last_3_months",
    "last_6_months",
    "this_year",
    "custom",
)


@dataclass(frozen=True)
class Period:
    start: date
    end: date
    # How many months to step back to find the period to compare with. None means "the stretch of
    # the same length just before" (custom ranges).
    shift_months: int | None = field(default=None, compare=False)

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


class RangeError(ValueError):
    """The requested range makes no sense. The message is shown to the user."""


def resolve(
    key: str, today: date, date_from: date | None = None, date_to: date | None = None
) -> Period:
    first_of_month = today.replace(day=1)
    if key == "this_month":
        return Period(first_of_month, today, shift_months=1)
    if key == "last_month":
        start = add_months(first_of_month, -1)
        return Period(start, first_of_month - timedelta(days=1), shift_months=1)
    if key in ("last_3_months", "last_6_months"):
        months = int(key.split("_")[1])
        return Period(add_months(first_of_month, -(months - 1)), today, shift_months=months)
    if key == "this_year":
        return Period(today.replace(month=1, day=1), today, shift_months=12)
    if key == "custom":
        if date_from is None or date_to is None:
            raise RangeError("Choose a start and an end date.")
        if date_to < date_from:
            raise RangeError("The end date must be on or after the start date.")
        if (date_to - date_from).days + 1 > MAX_CUSTOM_DAYS:
            raise RangeError("Choose a range of at most one year.")
        return Period(date_from, date_to)
    raise RangeError("Unknown range.")


def previous(period: Period) -> Period:
    """The period to compare with. A month compares with the month before it, six months with the
    six before, a year with the year before (over the same dates). A custom range compares with
    the stretch of the same length just before it."""
    if period.shift_months:
        return Period(
            add_months(period.start, -period.shift_months),
            add_months(period.end, -period.shift_months),
            period.shift_months,
        )
    end = period.start - timedelta(days=1)
    return Period(end - timedelta(days=period.days - 1), end)


def month_starts(start: date, end: date) -> list[date]:
    """The first day of every month from `start`'s month to `end`'s month."""
    months, current = [], start.replace(day=1)
    while current <= end:
        months.append(current)
        current = add_months(current, 1)
    return months


def month_label(month: date, with_year: bool = False) -> str:
    return month.strftime("%b %y" if with_year else "%b")


def period_label(period: Period) -> str:
    """ "Dec 2025–May 2026", or "May 2026" when it sits inside one month."""
    first, last = period.start.strftime("%b %Y"), period.end.strftime("%b %Y")
    return first if first == last else f"{first}–{last}"
