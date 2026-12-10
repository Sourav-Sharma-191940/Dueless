import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Loan(WorkspaceScopedModel):
    """A loan being repaid in monthly installments (EMIs).

    The server does not calculate interest (the web form may suggest EMI, rate and total interest
    from each other). It stores what is submitted (loan amount,
    service charge, total interest, EMI, tenure) and Dueless tracks the repayment of that total: the
    schedule is the amount still to repay divided into EMIs. The terms are fixed after creation;
    prepayments are the way the balance and schedule change afterwards. Derived on read, never
    stored: status, next due date, end date, remaining installments, progress.
    """

    class Type(models.TextChoices):
        HOME = "Home Loan", "Home Loan"
        PERSONAL = "Personal Loan", "Personal Loan"
        CAR = "Car Loan", "Car Loan"
        EDUCATION = "Education Loan", "Education Loan"
        GOLD = "Gold Loan", "Gold Loan"
        BUSINESS = "Business Loan", "Business Loan"
        OTHER = "Other", "Other"

    # The lender's reference (account / agreement number). Optional, unique within a workspace.
    loan_number = models.CharField(max_length=50, blank=True)
    name = models.CharField(max_length=120)
    lender = models.CharField(max_length=120)
    type = models.CharField(max_length=20, choices=Type.choices)
    loan_amount = models.DecimalField(max_digits=14, decimal_places=2)
    # Fees the lender added to the loan (processing, service). Repaid along with the loan amount.
    service_charge = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    # Interest over the whole loan, as stated by the lender. Dueless never works this out.
    total_interest = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    # Annual rate as entered (the add form fills it from the EMI or total interest, or the other
    # way round). The server stores it and does no maths with it; the schedule follows the EMI.
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    emi_amount = models.DecimalField(max_digits=14, decimal_places=2)
    # The tenure the lender states, in months. Shown as entered; the schedule follows the EMI.
    # Null only for loans added before the field existed.
    tenure_months = models.PositiveSmallIntegerField(null=True, blank=True)
    # Still to repay: falls with every payment. Starts at the amount entered when adding the loan.
    outstanding_amount = models.DecimalField(max_digits=14, decimal_places=2)
    start_date = models.DateField()
    # Day of the month installments fall on, so a loan due on the 31st returns to the 31st after a
    # short month. Set from the first due date; not exposed.
    due_day = models.PositiveSmallIntegerField()
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(loan_amount__gt=0), name="loan_amount_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(service_charge__gte=0) & models.Q(total_interest__gte=0),
                name="loan_extras_not_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(outstanding_amount__gte=0)
                & models.Q(
                    outstanding_amount__lte=models.F("loan_amount")
                    + models.F("service_charge")
                    + models.F("total_interest")
                ),
                name="loan_outstanding_within_total",
            ),
            models.CheckConstraint(condition=models.Q(emi_amount__gt=0), name="loan_emi_positive"),
            models.CheckConstraint(
                condition=models.Q(tenure_months__isnull=True)
                | (models.Q(tenure_months__gte=1) & models.Q(tenure_months__lte=480)),
                name="loan_tenure_months_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(interest_rate__isnull=True)
                | (models.Q(interest_rate__gte=0) & models.Q(interest_rate__lte=100)),
                name="loan_rate_percent",
            ),
            models.CheckConstraint(
                condition=models.Q(due_day__gte=1) & models.Q(due_day__lte=31),
                name="loan_due_day_valid",
            ),
            # One lender reference per workspace; deleted loans free their number again.
            models.UniqueConstraint(
                fields=["workspace", "loan_number"],
                condition=~models.Q(loan_number="") & models.Q(deleted_at__isnull=True),
                name="uniq_loan_number_per_workspace",
            ),
        ]
        indexes = [models.Index(fields=["workspace", "-created_at"], name="loan_ws_created_idx")]

    @property
    def total_payable(self):
        return self.loan_amount + self.service_charge + self.total_interest

    def __str__(self) -> str:
        return f"{self.name} ({self.lender})"


class LoanInstallment(models.Model):
    """One monthly EMI of a loan. Reached only through its loan, which is workspace-scoped."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="installments")
    number = models.PositiveIntegerField()
    due_date = models.DateField()
    total = models.DecimalField(max_digits=14, decimal_places=2)
    # What is still to repay once this installment is paid.
    balance_after = models.DecimalField(max_digits=14, decimal_places=2)
    # Set when the EMI is recorded as paid. Null means unpaid.
    paid_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["loan", "number"], name="uniq_installment_number"),
        ]
        indexes = [
            models.Index(fields=["loan", "paid_on", "due_date"], name="inst_loan_paid_due_idx")
        ]

    def __str__(self) -> str:
        return f"{self.loan_id} #{self.number}"


class LoanPayment(models.Model):
    """Money paid towards a loan: a scheduled EMI, an extra part payment, or a full prepayment.

    A ledger row, never edited. Reached only through its loan.
    """

    class Kind(models.TextChoices):
        EMI = "EMI", "EMI"
        PART = "Part payment", "Part payment"
        FULL = "Full prepayment", "Full prepayment"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="payments")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    # Counts against what is owed. A fee (below) does not.
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    # A charge the lender made for the payment (foreclosure or part-payment fee). Paid on top.
    fee = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    paid_on = models.DateField()
    installment = models.ForeignKey(
        LoanInstallment, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    payment_method = models.CharField(max_length=30, blank=True)
    reference = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    outstanding_after = models.DecimalField(max_digits=14, decimal_places=2)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-paid_on", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="loan_payment_amount_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(fee__gte=0), name="loan_payment_fee_not_negative"
            ),
        ]
        indexes = [models.Index(fields=["loan", "-paid_on"], name="loanpay_loan_paid_idx")]

    def __str__(self) -> str:
        return f"{self.kind} {self.amount} on {self.paid_on}"
