from datetime import date
from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.exceptions import Conflict

from .models import Loan, LoanInstallment, LoanPayment
from .rules import build_schedule, emi_for_count

REDUCE_TENURE = "reduce_tenure"  # keep the EMI, finish sooner
REDUCE_EMI = "reduce_emi"  # keep the number of installments, pay less each month

STALE = "The loan changed since this page loaded. Refresh to see the latest balance."


def _installments(loan, plan):
    return [
        LoanInstallment(
            loan=loan,
            number=row.number,
            due_date=row.due_date,
            total=row.total,
            balance_after=row.balance_after,
        )
        for row in plan
    ]


@transaction.atomic
def create_loan(*, workspace, user, first_due_date: date, **fields) -> Loan:
    """Add a loan and generate its installments from what is still to repay.

    `outstanding_amount` defaults to the whole total payable. Raises `rules.ScheduleError` when the
    EMI is too small to ever clear the loan (the serializer checks first, so this is a backstop).
    """
    total = (
        fields["loan_amount"] + fields.get("service_charge", 0) + fields.get("total_interest", 0)
    )
    fields.setdefault("outstanding_amount", total)
    plan = build_schedule(
        fields["outstanding_amount"], fields["emi_amount"], first_due_date, first_due_date.day
    )
    loan = Loan.objects.create(
        workspace=workspace, created_by=user, due_day=first_due_date.day, **fields
    )
    LoanInstallment.objects.bulk_create(_installments(loan, plan))
    return loan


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
