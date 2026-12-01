from datetime import date, timedelta

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.dates import advance_by_frequency
from apps.common.exceptions import Conflict

from .models import Reminder
from .rules import NO_REPEAT

# Fields copied onto the next occurrence of a repeating reminder.
CARRIED = (
    "title",
    "description",
    "related",
    "category",
    "due_time",
    "priority",
    "repeat",
    "notification",
    "enabled",
    "notes",
    "anchor_day",
)


def next_occurrence(reminder: Reminder, after: date) -> date:
    """The first date of the reminder's cycle that is later than `after`. Occurrences missed while
    the reminder sat overdue are skipped: nobody wants three "pay rent" reminders for old months."""
    due = advance_by_frequency(reminder.due_date, reminder.repeat, reminder.anchor_day)
    while due <= after:
        due = advance_by_frequency(due, reminder.repeat, reminder.anchor_day)
    return due


@transaction.atomic
def complete(
    reminder: Reminder, *, due_date: date, completed_on: date
) -> tuple[Reminder, Reminder | None]:
    """Mark a reminder done. A repeating one also gets its next occurrence.

    `due_date` is the occurrence the caller believes it is completing. If it is not (a double
    click, or another tab already completed it) nothing changes and `Conflict` is raised.
    """
    locked = Reminder.objects.select_for_update().get(pk=reminder.pk)
    if locked.completed_on is not None or locked.due_date != due_date:
        raise Conflict("This reminder was already completed. Refresh to see the latest.")
    locked.completed_on = completed_on
    locked.snoozed_until = None
    locked.save(update_fields=["completed_on", "snoozed_until", "updated_at"])
    following = None
    if locked.repeat != NO_REPEAT:
        following = Reminder.objects.create(
            workspace_id=locked.workspace_id,
            created_by_id=locked.created_by_id,
            due_date=next_occurrence(locked, completed_on),
            **{field: getattr(locked, field) for field in CARRIED},
        )
    return locked, following


def snooze(reminder: Reminder, *, days: int, today: date) -> Reminder:
    """Hide a reminder from "needs attention" until `days` from now."""
    if reminder.completed_on is not None:
        raise ValidationError({"status": "A completed reminder cannot be snoozed."})
    reminder.snoozed_until = today + timedelta(days=days)
    reminder.save(update_fields=["snoozed_until", "updated_at"])
    return reminder
