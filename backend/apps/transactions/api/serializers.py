from decimal import Decimal

from rest_framework import serializers

from ..models import Transaction

MAX_AMOUNT = Decimal("999999999999.99")  # 12 digits before the decimal point


class TransactionSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(
        max_digits=14, decimal_places=2, min_value=Decimal("0.01"), max_value=MAX_AMOUNT
    )
    description = serializers.CharField(max_length=200, trim_whitespace=True)
    merchant = serializers.CharField(max_length=120, allow_blank=True, required=False)
    category = serializers.CharField(max_length=60, trim_whitespace=True)
    payment_method = serializers.CharField(max_length=30, allow_blank=True, required=False)
    notes = serializers.CharField(allow_blank=True, required=False, max_length=2000)

    class Meta:
        model = Transaction
        fields = [
            "id",
            "type",
            "amount",
            "description",
            "merchant",
            "category",
            "payment_method",
            "date",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class SummaryQuerySerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()

    def validate(self, attrs):
        if attrs["date_to"] < attrs["date_from"]:
            raise serializers.ValidationError(
                {"date_to": "End date must be on or after the start date."}
            )
        if (attrs["date_to"] - attrs["date_from"]).days > 366:
            raise serializers.ValidationError({"date_to": "Choose a range of at most one year."})
        return attrs
