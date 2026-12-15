from datetime import date, timedelta
from decimal import Decimal

from .models import Holding, InvestmentTransaction
from .rules import ZERO, gain, holding_value, totals

UPCOMING_WINDOW_DAYS = 30
UPCOMING_LIMIT = 50
PER_YEAR = {"Monthly": 12, "Quarterly": 4, "Half-yearly": 2, "Yearly": 1}


def holdings(workspace):
    return Holding.objects.filter(workspace=workspace).order_by("name")


def ledger_totals(holding_ids) -> dict:
    """{holding_id: totals} for many holdings in one query."""
    rows: dict = {}
    pairs = InvestmentTransaction.objects.filter(holding_id__in=holding_ids).values_list(
        "holding_id", "kind", "amount"
    )
    grouped: dict = {}
    for holding_id, kind, amount in pairs:
        grouped.setdefault(holding_id, []).append((kind, amount))
    for holding_id, items in grouped.items():
        rows[holding_id] = totals(items)
    return rows


def upcoming(workspace, today: date):
    """Contributions due within 30 days, plus any already late, on holdings still open."""
    return (
        holdings(workspace)
        .filter(
            closed_on__isnull=True,
            next_contribution_date__isnull=False,
            next_contribution_date__lte=today + timedelta(days=UPCOMING_WINDOW_DAYS),
        )
        .order_by("next_contribution_date", "name")[:UPCOMING_LIMIT]
    )


def summarize(workspace, today: date) -> dict:
    """Totals across open holdings, and how the value splits by kind."""
    open_ = list(holdings(workspace).filter(closed_on__isnull=True))
    by_holding = ledger_totals([h.id for h in open_])
    zero = {"invested": ZERO, "withdrawn": ZERO, "income": ZERO}
    invested = value = gained = ZERO
    allocation: dict[str, Decimal] = {}
    for h in open_:
        t = by_holding.get(h.id, zero)
        v = holding_value(h.current_value, t["invested"], t["withdrawn"])
        invested += t["invested"] - t["withdrawn"] if h.current_value is None else t["invested"]
        value += v
        gained += gain(v, t)
        allocation[h.kind] = allocation.get(h.kind, ZERO) + v
    window = today + timedelta(days=UPCOMING_WINDOW_DAYS)
    maturing = sorted(
        (h for h in open_ if h.maturity_date and today <= h.maturity_date <= window),
        key=lambda h: h.maturity_date,
    )
    monthly_commitment = sum(
        (
            (h.contribution or ZERO)
            * {"Monthly": 12, "Quarterly": 4, "Half-yearly": 2, "Yearly": 1}.get(
                h.contribution_frequency, 0
            )
            / 12
            for h in open_
        ),
        ZERO,
    )
    return {
        "holding_count": len(open_),
        "invested": invested,
        "current_value": value,
        "gain": gained,
        "gain_percent": None if invested <= 0 else round(float(gained / invested * 100), 1),
        "monthly_commitment": monthly_commitment.quantize(Decimal("0.01")),
        "maturing_soon": len(maturing),
        "allocation": [
            {"kind": kind, "value": amount}
            for kind, amount in sorted(allocation.items(), key=lambda pair: -pair[1])
            if amount > 0
        ],
    }
