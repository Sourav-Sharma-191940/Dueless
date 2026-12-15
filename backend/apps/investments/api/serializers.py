from django.utils import timezone
from rest_framework import serializers

from apps.common.dates import latest_payment_date
from apps.common.fields import MoneyField

from .. import selectors
from ..models import Holding, InvestmentTransaction
from ..rules import ZERO, gain, gain_percent, holding_status, holding_value


class TransactionSerializer(serializers.ModelSerializer):
    amount = MoneyField()
    note = serializers.CharField(max_length=200, allow_blank=True, required=False)
    units = serializers.DecimalField(
        max_digits=16, decimal_places=4, min_value=0, required=False, allow_null=True
    )

    class Meta:
        model = InvestmentTransaction
        fields = ["id", "kind", "amount", "date", "units", "note", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_date(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The date cannot be in the future.")
        return value


class HoldingSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=120, trim_whitespace=True)
    institution = serializers.CharField(max_length=120, allow_blank=True, required=False)
    reference = serializers.CharField(max_length=60, allow_blank=True, required=False)
    owner = serializers.CharField(max_length=60, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    interest_rate = serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=0, max_value=100, required=False, allow_null=True
    )
    current_value = MoneyField(min_value=0, required=False, allow_null=True)
    contribution = MoneyField(required=False, allow_null=True)

    # Derived on every read.
    status = serializers.SerializerMethodField()
    invested = serializers.SerializerMethodField()
    withdrawn = serializers.SerializerMethodField()
    income = serializers.SerializerMethodField()
    value = serializers.SerializerMethodField()
    gain = serializers.SerializerMethodField()
    gain_percent = serializers.SerializerMethodField()
    days_until_contribution = serializers.SerializerMethodField()

    class Meta:
        model = Holding
        fields = [
            "id",
            "kind",
            "name",
            "institution",
            "reference",
            "owner",
            "interest_rate",
            "start_date",
            "maturity_date",
            "current_value",
            "value_as_of",
            "contribution",
            "contribution_frequency",
            "next_contribution_date",
            "days_until_contribution",
            "reminder_enabled",
            "closed_on",
            "notes",
            "status",
            "invested",
            "withdrawn",
            "income",
            "value",
            "gain",
            "gain_percent",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "value_as_of"]

    def _totals(self, holding) -> dict:
        cache = self.context.setdefault("_ledger", {})
        if holding.pk not in cache:
            cache.update(selectors.ledger_totals([holding.pk]))
            cache.setdefault(holding.pk, {"invested": ZERO, "withdrawn": ZERO, "income": ZERO})
        return cache[holding.pk]

    def _value(self, holding):
        t = self._totals(holding)
        return holding_value(holding.current_value, t["invested"], t["withdrawn"])

    def get_status(self, holding) -> str:
        return holding_status(
            holding.closed_on,
            holding.maturity_date,
            holding.next_contribution_date,
            timezone.localdate(),
        )

    def get_invested(self, holding):
        return self._totals(holding)["invested"]

    def get_withdrawn(self, holding):
        return self._totals(holding)["withdrawn"]

    def get_income(self, holding):
        return self._totals(holding)["income"]

    def get_value(self, holding):
        return self._value(holding)

    def get_gain(self, holding):
        return gain(self._value(holding), self._totals(holding))

    def get_gain_percent(self, holding):
        return gain_percent(self.get_gain(holding), self._totals(holding)["invested"])

    def get_days_until_contribution(self, holding) -> int | None:
        if holding.next_contribution_date is None:
            return None
        return (holding.next_contribution_date - timezone.localdate()).days

    def validate(self, attrs):
        current = self.instance
        get = lambda key: attrs[key] if key in attrs else getattr(current, key, None)  # noqa: E731
        start, maturity = get("start_date"), get("maturity_date")
        if start and maturity and maturity < start:
            raise serializers.ValidationError(
                {"maturity_date": "This cannot be before the start date."}
            )
        has_amount = get("contribution") is not None
        has_frequency = bool(get("contribution_frequency"))
        if has_amount != has_frequency:
            field = "contribution_frequency" if has_amount else "contribution"
            raise serializers.ValidationError(
                {field: "Set both the instalment amount and how often it is paid."}
            )
        if has_amount and get("next_contribution_date") is None:
            raise serializers.ValidationError(
                {"next_contribution_date": "Enter when the next instalment is due."}
            )
        if nxt := attrs.get("next_contribution_date"):
            attrs["anchor_day"] = nxt.day
        if "current_value" in attrs:
            attrs["value_as_of"] = (
                timezone.localdate() if attrs["current_value"] is not None else None
            )
        return attrs


class ContributionSerializer(serializers.Serializer):
    due_date = serializers.DateField()
    paid_on = serializers.DateField(required=False)
    amount = MoneyField(required=False)

    def validate_paid_on(self, value):
        if value > latest_payment_date():
            raise serializers.ValidationError("The date cannot be in the future.")
        return value
