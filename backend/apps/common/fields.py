from decimal import Decimal

from rest_framework import serializers

MAX_AMOUNT = Decimal("999999999999.99")  # 12 digits before the decimal point


class MoneyField(serializers.DecimalField):
    """A positive rupee amount with two decimals, matching the `Decimal(14,2)` database columns."""

    def __init__(self, **kwargs):
        kwargs.setdefault("max_digits", 14)
        kwargs.setdefault("decimal_places", 2)
        kwargs.setdefault("min_value", Decimal("0.01"))
        kwargs.setdefault("max_value", MAX_AMOUNT)
        super().__init__(**kwargs)
