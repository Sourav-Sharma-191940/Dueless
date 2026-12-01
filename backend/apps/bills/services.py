from datetime import date
from decimal import Decimal

from django.db import transaction

from apps.common.dates import advance_by_frequency
from apps.common.exceptions import Conflict

from .models import Bill, BillPayment
from .rules import ONE_TIME


@transaction.atomic
def mark_paid(
    bill: Bill,
    *,
    user,
    due_date: date,
    paid_on: date,
    amount: Decimal | None = None,
    payment_method: str | None = None,
) -> Bill:
    """Record a payment for the bill's current due date.

    A repeating bill then moves to its next due date. A one-time bill stays where it is and
    shows as Paid. `due_date` is the cycle the caller believes is current; if it is not (a double
    click, or another tab already paid it) nothing changes and `Conflict` is raised.
    """
    locked = Bill.objects.select_for_update().get(pk=bill.pk)
    already_paid = locked.payments.exists()
    if locked.due_date != due_date or (locked.frequency == ONE_TIME and already_paid):
        raise Conflict("This bill was already paid. Refresh to see the latest due date.")
    BillPayment.objects.create(
        bill=locked,
        amount=amount if amount is not None else locked.amount,
        paid_on=paid_on,
        for_due_date=locked.due_date,
        payment_method=locked.payment_method if payment_method is None else payment_method,
        created_by=user,
    )
    if locked.frequency != ONE_TIME:
        locked.due_date = advance_by_frequency(locked.due_date, locked.frequency, locked.anchor_day)
        locked.save(update_fields=["due_date", "updated_at"])
    return locked
