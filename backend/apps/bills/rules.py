"""Bill rules that need no database."""

from datetime import date

DUE_SOON_DAYS = 3
ONE_TIME = "One-time"


def days_until_due(due_date: date, today: date) -> int:
    return (due_date - today).days


def is_settled(frequency: str, has_payment: bool) -> bool:
    """Only a one-time bill can be finished. A repeating bill moves on to its next due date."""
    return frequency == ONE_TIME and has_payment


def bill_status(frequency: str, has_payment: bool, due_date: date, today: date) -> str:
    if is_settled(frequency, has_payment):
        return "Paid"
    days = days_until_due(due_date, today)
    if days < 0:
        return "Overdue"
    if days <= DUE_SOON_DAYS:
        return "Due soon"
    return "Upcoming"
