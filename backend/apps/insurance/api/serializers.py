from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import InsurancePolicy
from ..rules import SINGLE, policy_status


class PolicySerializer(serializers.ModelSerializer):
    premium = MoneyField()
    sum_assured = MoneyField(required=False, allow_null=True)
    insurer = serializers.CharField(max_length=120, trim_whitespace=True)
    plan_name = serializers.CharField(max_length=120, allow_blank=True, required=False)
    policy_number = serializers.CharField(max_length=60, allow_blank=True, required=False)
    insured = serializers.CharField(max_length=200, allow_blank=True, required=False)
    policyholder = serializers.CharField(max_length=120, allow_blank=True, required=False)
    nominee = serializers.CharField(max_length=120, allow_blank=True, required=False)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)

    # Derived on every read.
    status = serializers.SerializerMethodField()
    days_until_due = serializers.SerializerMethodField()
    last_paid_on = serializers.SerializerMethodField()

    class Meta:
        model = InsurancePolicy
        fields = [
            "id",
            "kind",
            "insurer",
            "plan_name",
            "policy_number",
            "insured",
            "policyholder",
            "nominee",
            "sum_assured",
            "premium",
            "premium_frequency",
            "next_premium_due",
            "days_until_due",
            "premium_end_date",
            "start_date",
            "end_date",
            "status",
            "payment_method",
            "reminder_enabled",
            "last_paid_on",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_status(self, policy) -> str:
        return policy_status(
            policy.kind, policy.next_premium_due, policy.end_date, timezone.localdate()
        )

    def get_days_until_due(self, policy) -> int | None:
        if policy.next_premium_due is None:
            return None
        return (policy.next_premium_due - timezone.localdate()).days

    def get_last_paid_on(self, policy):
        return policy.payments.order_by("-paid_on").values_list("paid_on", flat=True).first()

    def validate(self, attrs):
        current = self.instance
        get = lambda key: attrs[key] if key in attrs else getattr(current, key, None)  # noqa: E731
        frequency = get("premium_frequency")
        due = get("next_premium_due")
        if frequency == SINGLE:
            attrs["next_premium_due"] = None
        elif due is None and ("next_premium_due" in attrs or current is None):
            raise serializers.ValidationError(
                {"next_premium_due": "Enter when the next premium is due."}
            )
        start, end = get("start_date"), get("end_date")
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "This cannot be before the start date."})
        if due := attrs.get("next_premium_due"):
            attrs["anchor_day"] = due.day
        return attrs


class PayPremiumSerializer(serializers.Serializer):
    # The due date the client is paying, so a repeated request cannot skip a cycle.
    due_date = serializers.DateField()
    paid_on = serializers.DateField(required=False)
    amount = MoneyField(required=False)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The payment date cannot be in the future.")
        return value
