from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import Loan, LoanInstallment, LoanPayment
from ..rules import ScheduleError, full_schedule, installment_status, paid_history
from ..services import REDUCE_EMI, REDUCE_TENURE

# Terms that define the repayment. Editable until the first payment is recorded (the schedule is
# then rebuilt); after that they are fixed and payments are how the balance moves.
LOCKED_FIELDS = {
    "loan_amount",
    "service_charge",
    "total_interest",
    "outstanding_amount",
    "emi_amount",
    "tenure_months",
    "start_date",
    "next_due_date",
    "installments_paid",
    "paid_in_advance",
}


class LoanSerializer(serializers.ModelSerializer):
    """What the API returns for a loan. Needs the queryset from `loans_with_schedule_facts`."""

    total_payable = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    status = serializers.SerializerMethodField()
    next_due_date = serializers.DateField(read_only=True)
    next_installment_number = serializers.IntegerField(read_only=True)
    next_installment_amount = serializers.DecimalField(
        max_digits=14, decimal_places=2, read_only=True
    )
    end_date = serializers.DateField(read_only=True)
    remaining_installments = serializers.IntegerField(read_only=True)
    fees_paid = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    # True until a payment is recorded: the amounts and dates can still be corrected.
    terms_editable = serializers.SerializerMethodField()
    tenure_months = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    class Meta:
        model = Loan
        fields = [
            "id",
            "loan_number",
            "name",
            "lender",
            "type",
            "loan_amount",
            "service_charge",
            "total_interest",
            "total_payable",
            "interest_rate",
            "emi_amount",
            "outstanding_amount",
            "start_date",
            "end_date",
            "tenure_months",
            "next_due_date",
            "next_installment_number",
            "next_installment_amount",
            "remaining_installments",
            "fees_paid",
            "terms_editable",
            "progress",
            "status",
            "notes",
            "created_at",
        ]
        read_only_fields = fields

    def get_status(self, loan) -> str:
        return "Active" if loan.outstanding_amount > 0 else "Closed"

    def get_terms_editable(self, loan) -> bool:
        return not loan.has_payments

    def get_tenure_months(self, loan) -> int | None:
        """The tenure the lender stated. Loans added before it was asked for fall back to the
        months from the start date to the last installment."""
        if loan.tenure_months is not None:
            return loan.tenure_months
        if loan.end_date is None:
            return None
        start = loan.start_date
        return (loan.end_date.year - start.year) * 12 + (loan.end_date.month - start.month)

    def get_progress(self, loan) -> int:
        repaid = loan.total_payable - loan.outstanding_amount
        return int((repaid / loan.total_payable * 100).quantize(Decimal("1")))


def _check_terms(attrs: dict) -> dict:
    """Check a full set of loan terms and that they make a schedule. `outstanding_amount` missing
    or None means the whole total. Returns the terms with `next_due_date` as `first_due_date`."""
    total = (
        attrs["loan_amount"]
        + attrs.get("service_charge", Decimal("0"))
        + attrs.get("total_interest", Decimal("0"))
    )
    if attrs.get("outstanding_amount") is None:
        attrs["outstanding_amount"] = total
    outstanding = attrs["outstanding_amount"]
    if outstanding > total:
        raise serializers.ValidationError(
            {"outstanding_amount": "This cannot be more than the total payable."}
        )
    if attrs["next_due_date"] < attrs["start_date"]:
        raise serializers.ValidationError(
            {"next_due_date": "The next due date cannot be before the loan start date."}
        )
    paid = attrs.setdefault("installments_paid", 0)
    if attrs["tenure_months"] and paid >= attrs["tenure_months"]:
        raise serializers.ValidationError(
            {"installments_paid": "That is every EMI, so the loan is already repaid."}
        )
    next_due = attrs["next_due_date"]
    try:
        paid_history(total, outstanding, attrs["emi_amount"], paid, next_due, next_due.day)
    except ScheduleError as error:
        raise serializers.ValidationError({"outstanding_amount": str(error)}) from None
    advance = attrs.setdefault("paid_in_advance", False)
    try:
        full_schedule(
            total, outstanding, attrs["emi_amount"], attrs["tenure_months"], next_due, paid, advance
        )
    except ScheduleError as error:
        raise serializers.ValidationError({"emi_amount": str(error)}) from None
    attrs["first_due_date"] = attrs.pop("next_due_date")
    return attrs


def _check_loan_number(value: str, workspace, exclude_pk=None) -> str:
    value = value.strip()
    if value:
        clash = Loan.objects.filter(workspace=workspace, loan_number__iexact=value)
        if exclude_pk:
            clash = clash.exclude(pk=exclude_pk)
        if clash.exists():
            raise serializers.ValidationError("You already have a loan with this number.")
    return value


class LoanCreateSerializer(serializers.Serializer):
    loan_number = serializers.CharField(max_length=50, allow_blank=True, required=False)
    name = serializers.CharField(max_length=120, trim_whitespace=True)
    lender = serializers.CharField(max_length=120, trim_whitespace=True)
    type = serializers.ChoiceField(choices=Loan.Type.choices)
    loan_amount = MoneyField()
    service_charge = MoneyField(required=False, min_value=Decimal("0"))
    total_interest = MoneyField(required=False, min_value=Decimal("0"))
    # Stored as sent; the server calculates nothing from it.
    interest_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0"),
        max_value=Decimal("100"),
        required=False,
        allow_null=True,
    )
    emi_amount = MoneyField()
    # As the lender states it. The last EMI is whatever of the total the other EMIs leave, so it can
    # be a little less or more than the EMI; see rules.planned_last_emi.
    tenure_months = serializers.IntegerField(min_value=1, max_value=480)
    # What is still to repay today. Defaults to the full total payable (a loan that just started).
    outstanding_amount = MoneyField(required=False)
    start_date = serializers.DateField()
    # The due date of the first installment still to be paid.
    next_due_date = serializers.DateField()
    # EMIs already paid before the loan is added. They are listed as paid, numbered from 1, falling
    # due monthly up to `next_due_date`.
    installments_paid = serializers.IntegerField(min_value=0, max_value=479, required=False)
    # Money paid beyond those EMIs went towards EMIs ahead: the leftover lowers the next EMI.
    # Otherwise it is a prepayment and lowers the balance.
    paid_in_advance = serializers.BooleanField(required=False)
    notes = serializers.CharField(allow_blank=True, required=False, max_length=2000)

    def validate_loan_number(self, value):
        return _check_loan_number(value, self.context["workspace"])

    def validate(self, attrs):
        return _check_terms(attrs)


class LoanUpdateSerializer(serializers.Serializer):
    """Descriptive fields at any time. The terms (amounts, tenure, dates) too, until the first
    payment is recorded: sending any of them rebuilds the schedule from the merged terms, returned
    under `terms` in the validated data."""

    loan_number = serializers.CharField(max_length=50, allow_blank=True, required=False)
    name = serializers.CharField(max_length=120, trim_whitespace=True, required=False)
    lender = serializers.CharField(max_length=120, trim_whitespace=True, required=False)
    type = serializers.ChoiceField(choices=Loan.Type.choices, required=False)
    interest_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0"),
        max_value=Decimal("100"),
        required=False,
        allow_null=True,
    )
    notes = serializers.CharField(allow_blank=True, required=False, max_length=2000)
    loan_amount = MoneyField(required=False)
    service_charge = MoneyField(required=False, min_value=Decimal("0"))
    total_interest = MoneyField(required=False, min_value=Decimal("0"))
    emi_amount = MoneyField(required=False)
    tenure_months = serializers.IntegerField(min_value=1, max_value=480, required=False)
    # Null means the whole total payable (a loan that has just started).
    outstanding_amount = MoneyField(required=False, allow_null=True)
    start_date = serializers.DateField(required=False)
    next_due_date = serializers.DateField(required=False)
    installments_paid = serializers.IntegerField(min_value=0, max_value=479, required=False)
    paid_in_advance = serializers.BooleanField(required=False)

    def to_internal_value(self, data):
        locked = LOCKED_FIELDS.intersection(data)
        if locked and self.context["loan"].payments.exists():
            raise serializers.ValidationError(
                {
                    field: "This cannot be changed once a payment has been recorded."
                    for field in sorted(locked)
                }
            )
        return super().to_internal_value(data)

    def validate(self, attrs):
        sent = LOCKED_FIELDS.intersection(attrs)
        if not sent:
            return attrs
        loan = self.context["loan"]
        derived = {"next_due_date", "installments_paid", "paid_in_advance"}
        current = {field: getattr(loan, field) for field in LOCKED_FIELDS - derived}
        # No payments yet, so any paid installment is one entered as paid before the loan was added.
        current["installments_paid"] = loan.installments.filter(paid_on__isnull=False).count()
        first = loan.installments.filter(paid_on__isnull=True).order_by("number").first()
        current["next_due_date"] = first.due_date if first else loan.start_date
        # Not stored: a correction that does not say so treats extra money as a prepayment.
        current["paid_in_advance"] = False
        # A loan entered as just started keeps owing its whole (possibly new) total.
        if "outstanding_amount" not in attrs and loan.outstanding_amount == loan.total_payable:
            current["outstanding_amount"] = None
        terms = {**current, **{field: attrs.pop(field) for field in sent}}
        attrs["terms"] = _check_terms(terms)
        return attrs

    def validate_loan_number(self, value):
        return _check_loan_number(value, self.context["workspace"], self.context["loan"].pk)


class InstallmentSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()

    class Meta:
        model = LoanInstallment
        fields = ["id", "number", "due_date", "total", "balance_after", "paid_on", "status"]
        read_only_fields = fields

    def get_status(self, installment) -> str:
        return installment_status(installment.paid_on, installment.due_date, timezone.localdate())


class LoanPaymentSerializer(serializers.ModelSerializer):
    installment_number = serializers.IntegerField(
        source="installment.number", read_only=True, default=None
    )

    class Meta:
        model = LoanPayment
        fields = [
            "id",
            "kind",
            "amount",
            "fee",
            "paid_on",
            "installment_number",
            "payment_method",
            "reference",
            "notes",
            "outstanding_after",
            "created_at",
        ]
        read_only_fields = fields


class LoanPaymentCreateSerializer(serializers.Serializer):
    """Input for recording a payment. Which fields are needed depends on `kind`."""

    kind = serializers.ChoiceField(choices=LoanPayment.Kind.choices)
    paid_on = serializers.DateField()
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    reference = serializers.CharField(max_length=100, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    # A fee the lender charged for a part payment or prepayment. Not deducted from the loan.
    fee = serializers.DecimalField(
        max_digits=14, decimal_places=2, min_value=Decimal("0"), required=False
    )
    # EMI: the installment the client believes is next, and how many to pay from it (more than one
    # is paying EMIs in advance).
    installment_number = serializers.IntegerField(min_value=1, required=False)
    installment_count = serializers.IntegerField(min_value=1, max_value=480, required=False)
    # Part payment and full prepayment: the balance the client is looking at.
    expected_outstanding = serializers.DecimalField(max_digits=14, decimal_places=2, required=False)
    # Part payment only.
    amount = MoneyField(required=False)
    mode = serializers.ChoiceField(choices=[REDUCE_TENURE, REDUCE_EMI], required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The payment date cannot be in the future.")
        return value

    def validate(self, attrs):
        kind = attrs["kind"]
        needed = {
            LoanPayment.Kind.EMI: ["installment_number"],
            LoanPayment.Kind.PART: ["amount", "mode", "expected_outstanding"],
            LoanPayment.Kind.FULL: ["expected_outstanding"],
        }[kind]
        missing = {field: "This field is required." for field in needed if field not in attrs}
        if missing:
            raise serializers.ValidationError(missing)
        if kind == LoanPayment.Kind.EMI and "fee" in attrs:
            raise serializers.ValidationError({"fee": "A scheduled EMI has no separate fee."})
        if kind != LoanPayment.Kind.EMI and "installment_count" in attrs:
            raise serializers.ValidationError({"installment_count": "Only EMIs are paid by count."})
        return attrs
