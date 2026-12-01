from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from ..models import Subscription
from ..rules import brand_of, days_until, initials_of, is_expiring_soon


class SubscriptionSerializer(serializers.ModelSerializer):
    amount = MoneyField()
    name = serializers.CharField(max_length=120, trim_whitespace=True)
    category = serializers.CharField(max_length=60, trim_whitespace=True)
    plan = serializers.CharField(max_length=80, allow_blank=True, required=False)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    payment_account = serializers.CharField(max_length=120, allow_blank=True, required=False)
    website = serializers.CharField(max_length=200, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)

    # Derived on every read.
    initials = serializers.SerializerMethodField()
    brand = serializers.SerializerMethodField()
    renewal_in_days = serializers.SerializerMethodField()
    expiring_soon = serializers.SerializerMethodField()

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
            "start_date",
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
            subscription.status, subscription.renewal_date, timezone.localdate()
        )

    def validate(self, attrs):
        instance = self.instance
        start = attrs.get("start_date", instance.start_date if instance else None)
        renewal = attrs.get("renewal_date", instance.renewal_date if instance else None)
        if start and renewal and renewal < start:
            raise serializers.ValidationError(
                {"renewal_date": "The renewal date cannot be before the start date."}
            )
        if "renewal_date" in attrs:
            attrs["anchor_day"] = attrs["renewal_date"].day
        return attrs


class MarkPaidSerializer(serializers.Serializer):
    # The renewal the client is paying, so a repeated request cannot skip a cycle.
    renewal_date = serializers.DateField()
    paid_on = serializers.DateField(required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The payment date cannot be in the future.")
        return value
