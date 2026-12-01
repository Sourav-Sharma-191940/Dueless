from datetime import date, timedelta

from django.db.models import Count, Q

from .models import Reminder
from .rules import UPCOMING_DAYS


def summarize(workspace, today: date) -> dict:
    """How many reminders are in each state. The conditions mirror `rules.reminder_status`."""
    done = Q(completed_on__isnull=False)
    snoozed = ~done & Q(snoozed_until__gt=today)
    open_ = ~done & ~snoozed
    horizon = today + timedelta(days=UPCOMING_DAYS)
    counts = Reminder.objects.filter(workspace=workspace).aggregate(
        completed=Count("id", filter=done),
        snoozed=Count("id", filter=snoozed),
        overdue=Count("id", filter=open_ & Q(due_date__lt=today)),
        due_today=Count("id", filter=open_ & Q(due_date=today)),
        upcoming=Count("id", filter=open_ & Q(due_date__gt=today, due_date__lte=horizon)),
        pending=Count("id", filter=open_ & Q(due_date__gt=horizon)),
    )
    counts["active"] = sum(
        counts[key] for key in ("snoozed", "overdue", "due_today", "upcoming", "pending")
    )
    return counts
