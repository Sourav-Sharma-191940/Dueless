"""Loan rules that need no database. No interest maths happens here: the schedule only divides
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


def planned_last_emi(total: Decimal, emi: Decimal, tenure: int | None) -> Decimal | None:
    """The final EMI the lender's terms imply: whatever of `total` is left after `tenure - 1`
    regular EMIs. It can be a little less or more than the EMI (lenders round the EMI and settle the
    difference in the last one). None when it is not between zero and twice the EMI: a difference
    of a whole EMI or more is not rounding but figures that disagree, and the schedule then follows
    the EMI alone."""
    if not tenure:
        return None
    last = total - emi * (tenure - 1)
    return last if 0 < last < 2 * emi else None


def _amounts(
    outstanding: Decimal, emi: Decimal, last: Decimal | None, first: Decimal | None = None
) -> list[Decimal]:
    # An EMI partly paid already (advance credit): it comes first, then the plan continues.
    if first is not None and 0 < first < outstanding:
        return [first, *_amounts(outstanding - first, emi, last)]
    # The lender's plan: regular EMIs, then the final one. It applies only while what is left is
    # exactly that, so a part-repaid loan still on plan keeps its final EMI.
    if last is not None and 0 < last <= outstanding:
        regular, leftover = divmod(outstanding - last, emi)
        if leftover == 0 and regular < MAX_INSTALLMENTS:
            return [emi] * int(regular) + [last]
    count = int((outstanding / emi).to_integral_value(rounding=ROUND_CEILING))
    if count > MAX_INSTALLMENTS:
        raise ScheduleError("At this EMI the loan would take more than 40 years to repay.")
    return [min(emi, outstanding - emi * index) for index in range(count)]


def build_schedule(
    outstanding: Decimal,
    emi: Decimal,
    first_due: date,
    due_day: int,
    start_number: int = 1,
    last: Decimal | None = None,
    first: Decimal | None = None,
) -> list[InstallmentPlan]:
    """Split `outstanding` into installments of `emi`, the first falling due on `first_due`.

    With `last` (the lender's final EMI, see `planned_last_emi`) and `outstanding` being exactly
    some regular EMIs plus it, the final installment is `last`, smaller or larger than the EMI.
    Otherwise the last installment is whatever is left, so it is usually a little smaller than the
    EMI. Either way the balance ends at exactly zero. Numbering starts at `start_number`.
    """
    if outstanding <= 0:
        return []
    balance = outstanding
    plan = []
    for index, amount in enumerate(_amounts(outstanding, emi, last, first)):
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


def paid_history(
    total: Decimal, outstanding: Decimal, emi: Decimal, count: int, next_due: date, due_day: int
) -> list[InstallmentPlan]:
    """The `count` EMIs paid before the loan was added, numbered from 1 and falling due monthly up
    to `next_due`. Each is the EMI except the latest, which takes any difference so the balance
    lands on `outstanding` (the user may have paid a little more or less along the way)."""
    if count <= 0:
        return []
    latest = (total - outstanding) - emi * (count - 1)
    if latest <= 0:
        raise ScheduleError(
            "This is more than is left after the EMIs already paid. Check it, or the number of "
            "EMIs paid."
        )
    balance = total
    rows = []
    for index in range(count):
        amount = emi if index < count - 1 else latest
        balance -= amount
        rows.append(
            InstallmentPlan(
                number=index + 1,
                due_date=add_months(next_due, index - count, anchor_day=due_day),
                total=amount,
                balance_after=balance,
            )
        )
    return rows


def full_schedule(
    total: Decimal,
    outstanding: Decimal,
    emi: Decimal,
    tenure: int | None,
    next_due: date,
    paid: int = 0,
    advance: bool = False,
) -> tuple[list[InstallmentPlan], list[InstallmentPlan]]:
    """A new loan's installments: the `paid` ones already behind it, then what is still owed from
    `next_due`, numbered on from them. Raises `ScheduleError` (from either part).

    Money paid beyond `paid` EMIs is a prepayment by default: the latest paid EMI shows it. With
    `advance` it was paid towards EMIs ahead: the paid EMIs are plain EMIs and what is left over
    (less than an EMI) is taken off the next one."""
    credit = total - outstanding - emi * paid
    first = None
    if advance and credit > 0:
        if credit >= emi:
            raise ScheduleError("Count every whole EMI paid in advance as paid.")
        first = emi - credit
        history = paid_history(total, outstanding + credit, emi, paid, next_due, next_due.day)
    else:
        history = paid_history(total, outstanding, emi, paid, next_due, next_due.day)
    rest = build_schedule(
        outstanding,
        emi,
        next_due,
        next_due.day,
        start_number=paid + 1,
        last=planned_last_emi(total, emi, tenure),
        first=first,
    )
    return history, rest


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
