from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import Subscription
from ..rules import (
    brand_of,
    cycle_label,
    days_until,
    has_ended,
    has_payment_due,
    initials_of,
    is_expiring_soon,
)


class SubscriptionSerializer(serializers.ModelSerializer):
    amount = MoneyField()
    name = serializers.CharField(max_length=120, trim_whitespace=True)
    category = serializers.CharField(max_length=60, trim_whitespace=True)
    plan = serializers.CharField(max_length=80, allow_blank=True, required=False)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    payment_account = serializers.CharField(max_length=120, allow_blank=True, required=False)
    website = serializers.CharField(max_length=200, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    interval_count = serializers.IntegerField(
        min_value=1, max_value=1095, allow_null=True, required=False
    )
    account_number = serializers.CharField(max_length=60, allow_blank=True, required=False)
    for_whom = serializers.CharField(max_length=60, allow_blank=True, required=False)

    # Derived on every read.
    initials = serializers.SerializerMethodField()
    brand = serializers.SerializerMethodField()
    renewal_in_days = serializers.SerializerMethodField()
    expiring_soon = serializers.SerializerMethodField()
    cycle_label = serializers.SerializerMethodField()
    payment_due = serializers.SerializerMethodField()
    ended = serializers.SerializerMethodField()

    class Meta:
        model = Subscription
        fields = [
            "id",
            "name",
            "initials",
            "brand",
            "category",
            "plan",
            "amount",
            "frequency",
            "interval_count",
            "interval_unit",
            "cycle_label",
            "account_number",
            "for_whom",
            "start_date",
            "end_date",
            "payment_due",
            "ended",
            "renewal_date",
            "renewal_in_days",
            "status",
            "expiring_soon",
            "payment_method",
            "payment_account",
            "website",
            "reminder_enabled",
            "reminder_timing",
            "notes",
            "last_paid_on",
            "created_at",
        ]
        read_only_fields = ["id", "last_paid_on", "created_at"]

    def get_initials(self, subscription) -> str:
        return initials_of(subscription.name)

    def get_brand(self, subscription) -> str:
        return brand_of(subscription.name)

    def get_renewal_in_days(self, subscription) -> int:
        return days_until(subscription.renewal_date, timezone.localdate())

    def get_expiring_soon(self, subscription) -> bool:
        return is_expiring_soon(
            subscription.status,
            subscription.renewal_date,
            timezone.localdate(),
            subscription.end_date,
        )

    def get_cycle_label(self, subscription) -> str:
        return cycle_label(
            subscription.frequency, subscription.interval_count, subscription.interval_unit
        )

    def get_payment_due(self, subscription) -> bool:
        return subscription.status in ("Active", "Trial") and has_payment_due(
            subscription.renewal_date, subscription.end_date
        )

    def get_ended(self, subscription) -> bool:
        return has_ended(subscription.end_date, timezone.localdate())

    def validate(self, attrs):
        instance = self.instance
        start = attrs.get("start_date", instance.start_date if instance else None)
        renewal = attrs.get("renewal_date", instance.renewal_date if instance else None)
        if start and renewal and renewal < start:
            raise serializers.ValidationError(
                {"renewal_date": "The renewal date cannot be before the start date."}
            )
        end = attrs.get("end_date", instance.end_date if instance else None)
        if start and end and end < start:
            raise serializers.ValidationError(
                {"end_date": "The end date cannot be before the start date."}
            )
        self._validate_interval(attrs)
        if "renewal_date" in attrs:
            attrs["anchor_day"] = attrs["renewal_date"].day
        return attrs

    def _validate_interval(self, attrs):
        """A custom cycle needs both parts of "every N units"; any other cycle has neither."""
        instance = self.instance
        frequency = attrs.get("frequency", instance.frequency if instance else None)
        if frequency != Subscription.Frequency.CUSTOM:
            attrs["interval_count"] = None
            attrs["interval_unit"] = ""
            return
        errors = {}
        if not attrs.get("interval_count", instance.interval_count if instance else None):
            errors["interval_count"] = "Enter how often it renews."
        if not attrs.get("interval_unit", instance.interval_unit if instance else ""):
            errors["interval_unit"] = "Choose days, weeks or months."
        if errors:
            raise serializers.ValidationError(errors)


class MarkPaidSerializer(serializers.Serializer):
    # The renewal the client is paying, so a repeated request cannot skip a cycle.
    renewal_date = serializers.DateField()
    paid_on = serializers.DateField(required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The payment date cannot be in the future.")
        return value
