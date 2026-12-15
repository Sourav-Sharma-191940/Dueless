from datetime import date, timedelta
from decimal import Decimal

from django.db import transaction

from apps.common.dates import advance_by_frequency
from apps.common.exceptions import Conflict

from .models import InsurancePolicy, PremiumPayment
from .rules import MATURING_KINDS, SINGLE


@transaction.atomic
def pay_premium(
    policy: InsurancePolicy,
    *,
    user,
    due_date: date,
    paid_on: date,
    amount: Decimal | None = None,
    payment_method: str | None = None,
) -> InsurancePolicy:
    """Record the premium for the policy's current due date and move to the next one.

    `due_date` is the cycle the caller believes is current; if it is not (a double click, or
    another tab already paid it) nothing changes and `Conflict` is raised. Once the next premium
    would fall after the last payable date there is none left, and `next_premium_due` is cleared.
    A renewable policy (health, vehicle...) whose cover would end before that next due date is
    extended to the day before it, because paying the renewal premium is what keeps it going.
    """
    locked = InsurancePolicy.objects.select_for_update().get(pk=policy.pk)
    if locked.next_premium_due is None or locked.next_premium_due != due_date:
        raise Conflict("This premium was already paid. Refresh to see the latest due date.")
    PremiumPayment.objects.create(
        policy=locked,
        amount=amount if amount is not None else locked.premium,
        paid_on=paid_on,
        for_due_date=locked.next_premium_due,
        payment_method=locked.payment_method if payment_method is None else payment_method,
        created_by=user,
    )
    following = advance_by_frequency(
        locked.next_premium_due, locked.premium_frequency, locked.anchor_day
    )
    if locked.premium_end_date is not None and following > locked.premium_end_date:
        locked.next_premium_due = None
    else:
        locked.next_premium_due = following
        if (
            locked.kind not in MATURING_KINDS
            and locked.end_date is not None
            and locked.end_date < following
        ):
            locked.end_date = following - timedelta(days=1)
    locked.save(update_fields=["next_premium_due", "end_date", "updated_at"])
    return locked


def is_single(policy: InsurancePolicy) -> bool:
    return policy.premium_frequency == SINGLE
