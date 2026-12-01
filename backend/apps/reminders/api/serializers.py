from django.utils import timezone
from rest_framework import serializers

from ..models import Reminder
from ..rules import reminder_status

TIME_FORMAT = "%H:%M"


class ReminderSerializer(serializers.ModelSerializer):
    title = serializers.CharField(max_length=200, trim_whitespace=True)
    description = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    related = serializers.CharField(max_length=120, allow_blank=True, required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    # "HH:mm", or null for an all-day reminder.
    due_time = serializers.TimeField(
        format=TIME_FORMAT, input_formats=[TIME_FORMAT, "%H:%M:%S"], allow_null=True, required=False
    )
    status = serializers.SerializerMethodField()

    class Meta:
        model = Reminder
        fields = [
            "id",
            "title",
            "description",
            "related",
            "category",
            "due_date",
            "due_time",
            "priority",
            "status",
            "repeat",
            "notification",
            "enabled",
            "notes",
            "completed_on",
            "snoozed_until",
            "created_at",
        ]
        read_only_fields = ["id", "completed_on", "snoozed_until", "created_at"]

    def get_status(self, reminder) -> str:
        return reminder_status(
            reminder.completed_on, reminder.snoozed_until, reminder.due_date, timezone.localdate()
        )

    def validate(self, attrs):
        if "due_date" in attrs:
            attrs["anchor_day"] = attrs["due_date"].day
            # Moving the date makes an old snooze meaningless.
            attrs["snoozed_until"] = None
        return attrs


class CompleteSerializer(serializers.Serializer):
    # The occurrence being completed, so a repeated request cannot complete the next one too.
    due_date = serializers.DateField()


class SnoozeSerializer(serializers.Serializer):
    days = serializers.IntegerField(min_value=1, max_value=30, default=1)
