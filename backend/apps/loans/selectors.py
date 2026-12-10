from datetime import date, timedelta
from decimal import Decimal

from django.db.models import (
    Count,
    DecimalField,
    Exists,
    F,
    Max,
    Min,
    OuterRef,
    Q,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce

from .models import Loan, LoanInstallment, LoanPayment
from .rules import installment_status

UPCOMING_WINDOW_DAYS = 30
MONEY = DecimalField(max_digits=14, decimal_places=2)


def loans_with_schedule_facts():
    """Loans plus the schedule facts the API shows, all computed in one query."""
    unpaid = Q(installments__paid_on__isnull=True)
    next_unpaid = LoanInstallment.objects.filter(
        loan=OuterRef("pk"), paid_on__isnull=True
    ).order_by("number")
    fees = (
        LoanPayment.objects.filter(loan=OuterRef("pk"))
        .values("loan")
        .annotate(total=Sum("fee"))
        .values("total")
    )
    return Loan.objects.annotate(
        next_due_date=Min("installments__due_date", filter=unpaid),
        next_installment_number=Min("installments__number", filter=unpaid),
        next_installment_amount=Subquery(next_unpaid.values("total")[:1]),
        end_date=Max("installments__due_date"),
        remaining_installments=Count("installments", filter=unpaid),
        has_payments=Exists(LoanPayment.objects.filter(loan=OuterRef("pk"))),
        fees_paid=Coalesce(
            Subquery(fees, output_field=MONEY), Value(Decimal("0.00")), output_field=MONEY
        ),
    ).order_by(F("next_due_date").asc(nulls_last=True), "created_at")


def upcoming_emis(workspace, today: date) -> list[dict]:
    """Each open loan's next EMI, when it falls due within 30 days (or is already late)."""
    horizon = today + timedelta(days=UPCOMING_WINDOW_DAYS)
    loans = (
        loans_with_schedule_facts()
        .filter(workspace=workspace, next_due_date__lte=horizon)
        .order_by("next_due_date", "created_at")
    )
    return [
        {
            "loan_id": loan.id,
            "loan_name": loan.name,
            "lender": loan.lender,
            "installment_number": loan.next_installment_number,
            "due_date": loan.next_due_date,
            "amount": loan.next_installment_amount,
            "status": installment_status(None, loan.next_due_date, today),
        }
        for loan in loans
    ]


def summarize(workspace, today: date) -> dict:
    loans = Loan.objects.filter(workspace=workspace)
    open_loans = loans.filter(outstanding_amount__gt=0)
    zero = Decimal("0.00")
    all_totals = loans.aggregate(
        payable=Sum(
            F("loan_amount") + F("service_charge") + F("total_interest"), output_field=MONEY
        ),
        outstanding=Sum("outstanding_amount"),
    )
    open_totals = open_loans.aggregate(
        outstanding=Sum("outstanding_amount"), emi=Sum("emi_amount"), count=Count("id")
    )
    upcoming = upcoming_emis(workspace, today)
    return {
        "active_loans": open_totals["count"],
        "total_outstanding": open_totals["outstanding"] or zero,
        "monthly_emi": open_totals["emi"] or zero,
        "total_repaid": (all_totals["payable"] or zero) - (all_totals["outstanding"] or zero),
        "upcoming_count": len(upcoming),
        "upcoming_amount": sum((row["amount"] for row in upcoming), zero),
        "window_days": UPCOMING_WINDOW_DAYS,
    }


def paid_in_month(workspace, today: date) -> Decimal:
    """Paid towards loans (EMIs and part payments, not fees) since the 1st of this month."""
    total = LoanPayment.objects.filter(
        loan__workspace=workspace,
        loan__deleted_at__isnull=True,
        paid_on__gte=today.replace(day=1),
    ).aggregate(total=Sum("amount"))["total"]
    return total or Decimal("0.00")
