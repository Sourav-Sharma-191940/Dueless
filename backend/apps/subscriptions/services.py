from datetime import date

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.dates import advance_by_frequency
from apps.common.exceptions import Conflict

from .models import Subscription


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
    locked.renewal_date = advance_by_frequency(
        locked.renewal_date, locked.frequency, locked.anchor_day
    )
    locked.last_paid_on = paid_on
    if locked.status == Subscription.Status.TRIAL:
        locked.status = Subscription.Status.ACTIVE
    locked.save(update_fields=["renewal_date", "last_paid_on", "status", "updated_at"])
    return locked
