"""Investment rules that need no database."""

from datetime import date, timedelta
from decimal import Decimal

ZERO = Decimal("0.00")
DUE_SOON_DAYS = 7
MATURING_SOON_DAYS = 30

MONEY_IN = {"Invest", "SIP"}
MONEY_OUT = {"Withdraw", "Maturity"}
INCOME = {"Income"}


def totals(rows) -> dict[str, Decimal]:
    """Money put in, taken out and earned, from (kind, amount) pairs."""
    invested = sum((a for k, a in rows if k in MONEY_IN), ZERO)
    withdrawn = sum((a for k, a in rows if k in MONEY_OUT), ZERO)
    income = sum((a for k, a in rows if k in INCOME), ZERO)
    return {"invested": invested, "withdrawn": withdrawn, "income": income}


def holding_value(current_value: Decimal | None, invested: Decimal, withdrawn: Decimal) -> Decimal:
    """What it is worth now: the user's figure, else what is still in it at cost."""
    if current_value is not None:
        return current_value
    return max(invested - withdrawn, ZERO)


def gain(value: Decimal, totals_: dict[str, Decimal]) -> Decimal:
    """Everything it has given back or is worth, minus what was put in. Not annualised."""
    return value + totals_["withdrawn"] + totals_["income"] - totals_["invested"]


def gain_percent(gain_: Decimal, invested: Decimal) -> float | None:
    if invested <= 0:
        return None
    return round(float(gain_ / invested * 100), 1)


def holding_status(
    closed_on: date | None,
    maturity_date: date | None,
    next_contribution_date: date | None,
    today: date,
) -> str:
    if closed_on is not None:
        return "Closed"
    if maturity_date is not None and maturity_date < today:
        return "Matured"
    if next_contribution_date is not None:
        days = (next_contribution_date - today).days
        if days < 0:
            return "Overdue"
        if days <= DUE_SOON_DAYS:
            return "Due soon"
    if maturity_date is not None and maturity_date <= today + timedelta(days=MATURING_SOON_DAYS):
        return "Maturing soon"
    return "Active"
