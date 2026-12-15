from datetime import date
from decimal import Decimal

from django.db import transaction

from apps.common.dates import advance_by_frequency
from apps.common.exceptions import Conflict

from .models import Holding, InvestmentTransaction


@transaction.atomic
def add_transaction(
    holding: Holding,
    *,
    user,
    kind: str,
    amount: Decimal,
    on: date,
    units: Decimal | None = None,
    note: str = "",
) -> InvestmentTransaction:
    """Add one line to the ledger. A payout that closes the holding is a separate, explicit step."""
    if holding.closed_on is not None:
        raise Conflict("This holding is closed. Reopen it to add more.")
    return InvestmentTransaction.objects.create(
        holding=holding, kind=kind, amount=amount, date=on, units=units, note=note, created_by=user
    )


@transaction.atomic
def record_contribution(
    holding: Holding, *, user, due_date: date, paid_on: date, amount: Decimal | None = None
) -> Holding:
    """Record the repeating contribution for the current due date and move to the next one.

    `due_date` is the cycle the caller believes is current; if it is not (a double click, or
    another tab already recorded it) nothing changes and `Conflict` is raised. The next date is
    cleared once it would fall after the maturity date.
    """
    locked = Holding.objects.select_for_update().get(pk=holding.pk)
    if locked.next_contribution_date is None or locked.next_contribution_date != due_date:
        raise Conflict("This contribution was already recorded. Refresh to see the latest date.")
    if locked.closed_on is not None:
        raise Conflict("This holding is closed.")
    pay = amount if amount is not None else locked.contribution
    InvestmentTransaction.objects.create(
        holding=locked,
        kind=InvestmentTransaction.Kind.SIP,
        amount=pay,
        date=paid_on,
        note="Contribution",
        created_by=user,
    )
    following = advance_by_frequency(
        locked.next_contribution_date, locked.contribution_frequency, locked.anchor_day
    )
    past_maturity = locked.maturity_date is not None and following > locked.maturity_date
    locked.next_contribution_date = None if past_maturity else following
    locked.save(update_fields=["next_contribution_date", "updated_at"])
    return locked
