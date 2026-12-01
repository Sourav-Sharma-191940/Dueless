from rest_framework import serializers

from ..ranges import RANGE_KEYS


class ReportQuerySerializer(serializers.Serializer):
    range = serializers.ChoiceField(choices=RANGE_KEYS, default="last_6_months")
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
