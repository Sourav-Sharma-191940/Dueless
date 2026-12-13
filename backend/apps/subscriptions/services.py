from datetime import date

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.exceptions import Conflict

from .models import Subscription
from .rules import counts_in_months, has_payment_due, next_renewal


@transaction.atomic
def mark_paid(subscription: Subscription, *, renewal_date: date, paid_on: date) -> Subscription:
    """Record that the renewal due on `renewal_date` was paid, and move to the next cycle.

    `renewal_date` is the cycle the caller believes is current. If it is not (a double click, or
    another tab already did this) nothing changes and `Conflict` is raised. Paying a trial turns
    it into a paid subscription.
    """
    locked = Subscription.objects.select_for_update().get(pk=subscription.pk)
    if locked.status not in (Subscription.Status.ACTIVE, Subscription.Status.TRIAL):
        raise ValidationError(
            {"status": f"A {locked.status.lower()} subscription has no payment due."}
        )
    if locked.renewal_date != renewal_date:
        raise Conflict("This renewal was already recorded. Refresh to see the latest date.")
    if not has_payment_due(locked.renewal_date, locked.end_date):
        raise ValidationError({"end_date": "This subscription has no payments left."})
    locked.renewal_date = next_renewal(
        locked.renewal_date,
        locked.frequency,
        locked.interval_count,
        locked.interval_unit,
        locked.anchor_day,
    )
    if not counts_in_months(locked.frequency, locked.interval_unit):
        # Keeps a later switch to a monthly cycle from jumping back to an old day of the month.
        locked.anchor_day = locked.renewal_date.day
    locked.last_paid_on = paid_on
    if locked.status == Subscription.Status.TRIAL:
        locked.status = Subscription.Status.ACTIVE
    locked.save(
        update_fields=["renewal_date", "anchor_day", "last_paid_on", "status", "updated_at"]
    )
    return locked
