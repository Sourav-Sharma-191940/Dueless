from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import Loan, LoanInstallment, LoanPayment
from ..rules import ScheduleError, build_schedule, installment_status
from ..services import REDUCE_EMI, REDUCE_TENURE

# Terms that define the repayment. Fixed once the loan exists; payments are how the balance moves.
LOCKED_FIELDS = {
    "loan_amount",
    "service_charge",
    "total_interest",
    "outstanding_amount",
    "emi_amount",
    "start_date",
    "next_due_date",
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
            "progress",
            "status",
            "notes",
            "created_at",
        ]
        read_only_fields = fields

    def get_status(self, loan) -> str:
        return "Active" if loan.outstanding_amount > 0 else "Closed"

    def get_tenure_months(self, loan) -> int | None:
        if loan.end_date is None:
            return None
        start = loan.start_date
        return (loan.end_date.year - start.year) * 12 + (loan.end_date.month - start.month)

    def get_progress(self, loan) -> int:
        repaid = loan.total_payable - loan.outstanding_amount
        return int((repaid / loan.total_payable * 100).quantize(Decimal("1")))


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
    # For reference only; nothing is calculated from it.
    interest_rate = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0"),
        max_value=Decimal("100"),
        required=False,
        allow_null=True,
    )
    emi_amount = MoneyField()
    # What is still to repay today. Defaults to the full total payable (a loan that just started).
    outstanding_amount = MoneyField(required=False)
    start_date = serializers.DateField()
    # The due date of the first installment still to be paid.
    next_due_date = serializers.DateField()
    notes = serializers.CharField(allow_blank=True, required=False, max_length=2000)

    def validate_loan_number(self, value):
        return _check_loan_number(value, self.context["workspace"])

    def validate(self, attrs):
        total = (
            attrs["loan_amount"]
            + attrs.get("service_charge", Decimal("0"))
            + attrs.get("total_interest", Decimal("0"))
        )
        outstanding = attrs.setdefault("outstanding_amount", total)
        if outstanding > total:
            raise serializers.ValidationError(
                {"outstanding_amount": "This cannot be more than the total payable."}
            )
        if attrs["next_due_date"] < attrs["start_date"]:
            raise serializers.ValidationError(
                {"next_due_date": "The next due date cannot be before the loan start date."}
            )
        try:
            build_schedule(
                outstanding, attrs["emi_amount"], attrs["next_due_date"], attrs["next_due_date"].day
            )
        except ScheduleError as error:
            raise serializers.ValidationError({"emi_amount": str(error)}) from None
        attrs["first_due_date"] = attrs.pop("next_due_date")
        return attrs


class LoanUpdateSerializer(serializers.Serializer):
    """Descriptive fields only. The amounts define the schedule and move through payments."""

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

    def to_internal_value(self, data):
        locked = LOCKED_FIELDS.intersection(data)
        if locked:
            raise serializers.ValidationError(
                {
                    field: "This cannot be changed after the loan is added."
                    for field in sorted(locked)
                }
            )
        return super().to_internal_value(data)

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
    # EMI: the installment the client believes is next.
    installment_number = serializers.IntegerField(min_value=1, required=False)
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
        return attrs
