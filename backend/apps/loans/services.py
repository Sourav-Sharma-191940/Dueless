from datetime import date
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.common.exceptions import Conflict

from .models import Loan, LoanInstallment, LoanPayment
from .rules import build_schedule, emi_for_count, full_schedule

REDUCE_TENURE = "reduce_tenure"  # keep the EMI, finish sooner
REDUCE_EMI = "reduce_emi"  # keep the number of installments, pay less each month

STALE = "The loan changed since this page loaded. Refresh to see the latest balance."


def _installments(loan, plan, *, paid=False):
    return [
        LoanInstallment(
            loan=loan,
            number=row.number,
            due_date=row.due_date,
            total=row.total,
            balance_after=row.balance_after,
            # EMIs entered as paid in advance fall due later; they were paid by today.
            paid_on=min(row.due_date, timezone.localdate()) if paid else None,
        )
        for row in plan
    ]


def _create_schedule(loan: Loan, first_due_date: date, paid: int, advance: bool = False) -> None:
    """All of a new (or corrected) loan's installments: those already paid when it was added
    (marked paid on their due dates, with no payment rows: Dueless did not see those payments),
    then the ones still to pay from `first_due_date`."""
    history, rest = full_schedule(
        loan.total_payable,
        loan.outstanding_amount,
        loan.emi_amount,
        loan.tenure_months,
        first_due_date,
        paid,
        advance,
    )
    LoanInstallment.objects.bulk_create(
        _installments(loan, history, paid=True) + _installments(loan, rest)
    )


@transaction.atomic
def create_loan(
    *,
    workspace,
    user,
    first_due_date: date,
    installments_paid: int = 0,
    paid_in_advance: bool = False,
    **fields,
) -> Loan:
    """Add a loan and generate its installments: `installments_paid` already paid, then what is
    still to repay from `first_due_date` (the next EMI due).

    The final installment follows the stated tenure: it is what the other EMIs leave of the total,
    so it may be a little less or more than the EMI. `outstanding_amount` defaults to the whole
    total payable. Raises `rules.ScheduleError` when the terms make no schedule (the serializer
    checks first, so this is a backstop).
    """
    total = (
        fields["loan_amount"] + fields.get("service_charge", 0) + fields.get("total_interest", 0)
    )
    fields.setdefault("outstanding_amount", total)
    loan = Loan.objects.create(
        workspace=workspace, created_by=user, due_day=first_due_date.day, **fields
    )
    _create_schedule(loan, first_due_date, installments_paid, paid_in_advance)
    return loan


@transaction.atomic
def update_loan_terms(
    loan: Loan,
    *,
    first_due_date: date,
    installments_paid: int = 0,
    paid_in_advance: bool = False,
    **terms,
) -> Loan:
    """Correct the terms of a loan that has no payments yet and rebuild its schedule.

    `terms` is the full set (as `create_loan` takes it). Raises `Conflict` if a payment was
    recorded meanwhile, since the schedule's history then depends on the old terms.
    """
    locked = _lock(loan)
    if locked.payments.exists():
        raise Conflict(STALE)
    for field, value in terms.items():
        setattr(locked, field, value)
    locked.due_day = first_due_date.day
    locked.save()
    locked.installments.all().delete()
    _create_schedule(locked, first_due_date, installments_paid, paid_in_advance)
    return locked


def _lock(loan: Loan) -> Loan:
    return Loan.objects.select_for_update().get(pk=loan.pk)


def _unpaid(loan: Loan):
    return loan.installments.select_for_update().filter(paid_on__isnull=True).order_by("number")


@transaction.atomic
def pay_emi(loan: Loan, *, user, installment_number: int, paid_on: date, **details) -> LoanPayment:
    """Record the next scheduled EMI as paid and lower what is still to repay by its amount.

    `installment_number` is the one the caller believes is next. If it is not (a double click, or
    another tab already recorded it) nothing changes and `Conflict` is raised.
    """
    locked = _lock(loan)
    installment = _unpaid(locked).first()
    if installment is None or installment.number != installment_number:
        raise Conflict("That installment was already recorded. Refresh to see the latest balance.")
    installment.paid_on = paid_on
    installment.save(update_fields=["paid_on"])
    locked.outstanding_amount = installment.balance_after
    locked.save(update_fields=["outstanding_amount", "updated_at"])
    return LoanPayment.objects.create(
        loan=locked,
        kind=LoanPayment.Kind.EMI,
        amount=installment.total,
        paid_on=paid_on,
        installment=installment,
        outstanding_after=locked.outstanding_amount,
        created_by=user,
        **details,
    )


@transaction.atomic
def pay_emis(
    loan: Loan, *, user, installment_number: int, installment_count: int = 1, **details
) -> list[LoanPayment]:
    """Pay `installment_count` EMIs from `installment_number` on: the next one, or several in
    advance. Each is recorded as its own EMI payment; all or none are."""
    left = _unpaid(_lock(loan)).count()
    # A single EMI keeps pay_emi's answer (409: already recorded) when none is left.
    if installment_count > 1 and installment_count > left:
        raise ValidationError(
            {"installment_count": f"Only {left} EMI{'s' if left != 1 else ''} left to pay."}
        )
    return [
        pay_emi(loan, user=user, installment_number=installment_number + offset, **details)
        for offset in range(installment_count)
    ]


@transaction.atomic
def part_payment(
    loan: Loan,
    *,
    user,
    amount: Decimal,
    mode: str,
    expected_outstanding: Decimal,
    paid_on: date,
    fee: Decimal = Decimal("0"),
    **details,
) -> LoanPayment:
    """An extra payment beyond the scheduled EMI. It lowers what is still to repay, then the
    installments still to come are rebuilt: with `reduce_tenure` the EMI stays and the loan ends
    sooner, with `reduce_emi` the number of installments stays and each one is smaller."""
    locked = _lock(loan)
    if locked.outstanding_amount != expected_outstanding:
        raise Conflict(STALE)
    if amount >= locked.outstanding_amount:
        raise ValidationError(
            {"amount": "This clears the whole loan. Record it as a full prepayment instead."}
        )
    unpaid = list(_unpaid(locked))
    first = unpaid[0]
    remaining = locked.outstanding_amount - amount
    emi = locked.emi_amount if mode == REDUCE_TENURE else emi_for_count(remaining, len(unpaid))
    plan = build_schedule(remaining, emi, first.due_date, locked.due_day, start_number=first.number)
    locked.installments.filter(paid_on__isnull=True).delete()
    LoanInstallment.objects.bulk_create(_installments(locked, plan))
    locked.outstanding_amount = remaining
    locked.emi_amount = emi
    locked.save(update_fields=["outstanding_amount", "emi_amount", "updated_at"])
    return LoanPayment.objects.create(
        loan=locked,
        kind=LoanPayment.Kind.PART,
        amount=amount,
        fee=fee,
        paid_on=paid_on,
        outstanding_after=remaining,
        created_by=user,
        **details,
    )


@transaction.atomic
def full_prepayment(
    loan: Loan,
    *,
    user,
    expected_outstanding: Decimal,
    paid_on: date,
    fee: Decimal = Decimal("0"),
    **details,
) -> LoanPayment:
    """Pay off everything still owed at once. The loan closes and its remaining installments go."""
    locked = _lock(loan)
    if locked.outstanding_amount != expected_outstanding or locked.outstanding_amount == 0:
        raise Conflict(STALE)
    paid = locked.outstanding_amount
    locked.installments.filter(paid_on__isnull=True).delete()
    locked.outstanding_amount = Decimal("0.00")
    locked.save(update_fields=["outstanding_amount", "updated_at"])
    return LoanPayment.objects.create(
        loan=locked,
        kind=LoanPayment.Kind.FULL,
        amount=paid,
        fee=fee,
        paid_on=paid_on,
        outstanding_after=locked.outstanding_amount,
        created_by=user,
        **details,
    )
