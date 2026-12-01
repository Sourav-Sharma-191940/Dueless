"""Reminder rules that need no database."""

from datetime import date, timedelta

UPCOMING_DAYS = 7
NO_REPEAT = "Does not repeat"


def reminder_status(
    completed_on: date | None, snoozed_until: date | None, due_date: date, today: date
) -> str:
    if completed_on is not None:
        return "Completed"
    if snoozed_until is not None and snoozed_until > today:
        return "Snoozed"
    if due_date < today:
        return "Overdue"
    if due_date == today:
        return "Due today"
    if due_date <= today + timedelta(days=UPCOMING_DAYS):
        return "Upcoming"
    return "Pending"
