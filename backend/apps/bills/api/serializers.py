from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import Bill
from ..rules import bill_status, days_until_due


def _payment_facts(bill) -> tuple[bool, object]:
    """(has it ever been paid, date of the last payment). Annotated by the list queries; looked
    up for a bill that was just created, changed or paid."""
    if hasattr(bill, "has_payment"):
        return bill.has_payment, bill.last_paid_on
    last = bill.payments.order_by("-paid_on").values_list("paid_on", flat=True).first()
    return last is not None, last


class BillSerializer(serializers.ModelSerializer):
    amount = MoneyField()
    name = serializers.CharField(max_length=120, trim_whitespace=True)
    payee = serializers.CharField(max_length=120, trim_whitespace=True)
    category = serializers.CharField(max_length=60, trim_whitespace=True)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    payment_account = serializers.CharField(max_length=120, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)

    # Derived on every read.
    status = serializers.SerializerMethodField()
    days_until_due = serializers.SerializerMethodField()
    last_paid_on = serializers.SerializerMethodField()

    class Meta:
        model = Bill
        fields = [
            "id",
            "name",
            "payee",
            "category",
            "amount",
            "due_date",
            "days_until_due",
            "frequency",
            "status",
            "payment_method",
            "payment_account",
            "reminder_enabled",
            "last_paid_on",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_status(self, bill) -> str:
        has_payment, _ = _payment_facts(bill)
        return bill_status(bill.frequency, has_payment, bill.due_date, timezone.localdate())

    def get_days_until_due(self, bill) -> int:
        return days_until_due(bill.due_date, timezone.localdate())

    def get_last_paid_on(self, bill):
        return _payment_facts(bill)[1]

    def validate(self, attrs):
        if "due_date" in attrs:
            attrs["anchor_day"] = attrs["due_date"].day
        return attrs


class MarkPaidSerializer(serializers.Serializer):
    # The due date the client is paying, so a repeated request cannot skip a cycle.
    due_date = serializers.DateField()
    paid_on = serializers.DateField(required=False)
    amount = MoneyField(required=False)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The payment date cannot be in the future.")
        return value
