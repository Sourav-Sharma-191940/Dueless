"""Loan rules that need no database. Zorvo does not calculate interest: the schedule only divides
the amount still to repay into EMIs."""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_CEILING, ROUND_UP, Decimal

from apps.common.dates import add_months

CENT = Decimal("0.01")
MAX_INSTALLMENTS = 480  # 40 years of monthly EMIs
DUE_SOON_DAYS = 7


class ScheduleError(ValueError):
    """The loan terms cannot produce a repayment schedule. The message is shown to the user."""


@dataclass(frozen=True)
class InstallmentPlan:
    number: int
    due_date: date
    total: Decimal
    balance_after: Decimal


def build_schedule(
    outstanding: Decimal,
    emi: Decimal,
    first_due: date,
    due_day: int,
    start_number: int = 1,
) -> list[InstallmentPlan]:
    """Split `outstanding` into installments of `emi`, the first falling due on `first_due`.

    The last installment is whatever is left, so it is usually a little smaller than the EMI and
    the balance ends at exactly zero. Numbering starts at `start_number`.
    """
    if outstanding <= 0:
        return []
    count = int((outstanding / emi).to_integral_value(rounding=ROUND_CEILING))
    if count > MAX_INSTALLMENTS:
        raise ScheduleError("At this EMI the loan would take more than 40 years to repay.")
    balance = outstanding
    plan = []
    for index in range(count):
        amount = min(emi, balance)
        balance -= amount
        plan.append(
            InstallmentPlan(
                number=start_number + index,
                due_date=add_months(first_due, index, anchor_day=due_day),
                total=amount,
                balance_after=balance,
            )
        )
    return plan


def emi_for_count(outstanding: Decimal, count: int) -> Decimal:
    """The EMI that clears `outstanding` in at most `count` installments (rounded up)."""
    return (outstanding / count).quantize(CENT, rounding=ROUND_UP)


def installment_status(paid_on: date | None, due_date: date, today: date) -> str:
    if paid_on is not None:
        return "Paid"
    if due_date < today:
        return "Overdue"
    if due_date <= today + timedelta(days=DUE_SOON_DAYS):
        return "Due soon"
    return "Upcoming"
