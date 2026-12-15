from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.investments.models import Holding, InvestmentTransaction
from apps.investments.rules import gain, gain_percent, holding_status, totals

URL = "/api/v1/investments"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_holding(workspace, user=None, **overrides) -> Holding:
    fields = {"kind": "Mutual fund", "name": "Index fund", "created_by": user, **overrides}
    return Holding.objects.create(workspace=workspace, **fields)


def add(holding, kind, amount, on=None):
    return InvestmentTransaction.objects.create(
        holding=holding, kind=kind, amount=Decimal(amount), date=on or today()
    )


def payload(**overrides) -> dict:
    return {"kind": "Fixed deposit", "name": "SBI FD", "interest_rate": 7.1, **overrides}


def data_of(response):
    return response.json()["data"]


def test_totals_gain_and_percent():
    t = totals([("Invest", Decimal("1000")), ("SIP", Decimal("500")), ("Income", Decimal("50"))])
    assert t == {"invested": 1500, "withdrawn": 0, "income": 50}
    g = gain(Decimal("1700"), t)
    assert g == 250 and gain_percent(g, t["invested"]) == 16.7
    assert gain_percent(g, Decimal("0")) is None


TODAY = date(2026, 10, 10)


@pytest.mark.parametrize(
    ("closed", "maturity", "nxt", "expected"),
    [
        (None, None, None, "Active"),
        (date(2026, 1, 1), None, None, "Closed"),
        (None, date(2026, 9, 1), date(2026, 9, 1), "Matured"),
        (None, None, date(2026, 10, 1), "Overdue"),
        (None, None, date(2026, 10, 12), "Due soon"),
        (None, date(2026, 10, 30), date(2026, 12, 1), "Maturing soon"),
    ],
)
def test_status_is_derived(closed, maturity, nxt, expected):
    assert holding_status(closed, maturity, nxt, TODAY) == expected


def test_create_with_no_value_uses_cost(auth_client):
    data = data_of(auth_client.post(URL, payload(), format="json"))
    assert data["value"] == 0 and data["current_value"] is None and data["status"] == "Active"


def test_entering_a_value_stamps_the_as_of_date(auth_client, workspace, user):
    holding = make_holding(workspace, user)
    data = data_of(auth_client.patch(f"{URL}/{holding.id}", {"current_value": 1200}, format="json"))
    assert data["value"] == 1200 and data["value_as_of"] == str(today())
    cleared = data_of(
        auth_client.patch(f"{URL}/{holding.id}", {"current_value": None}, format="json")
    )
    assert cleared["value_as_of"] is None


def test_ledger_drives_invested_and_gain(auth_client, workspace, user):
    holding = make_holding(workspace, user, current_value=Decimal("1300"))
    body = {"kind": "Invest", "amount": 1000, "date": str(today())}
    data = data_of(auth_client.post(f"{URL}/{holding.id}/transactions", body, format="json"))
    assert data["invested"] == 1000 and data["gain"] == 300 and data["gain_percent"] == 30.0
    rows = data_of(auth_client.get(f"{URL}/{holding.id}/transactions"))
    assert len(rows) == 1 and rows[0]["kind"] == "Invest"


def test_withdrawals_count_as_money_back(workspace, user, auth_client):
    holding = make_holding(workspace, user, current_value=Decimal("600"))
    add(holding, "Invest", "1000")
    add(holding, "Withdraw", "500")
    data = data_of(auth_client.get(f"{URL}/{holding.id}"))
    assert data["withdrawn"] == 500 and data["gain"] == 100


def test_transaction_validation(auth_client, workspace, user):
    holding = make_holding(workspace, user)
    url = f"{URL}/{holding.id}/transactions"
    future = str(today() + timedelta(days=10))
    assert (
        auth_client.post(
            url, {"kind": "Invest", "amount": 0, "date": str(today())}, format="json"
        ).status_code
        == 400
    )
    assert (
        auth_client.post(
            url, {"kind": "Invest", "amount": 5, "date": future}, format="json"
        ).status_code
        == 400
    )
    assert (
        auth_client.post(
            url, {"kind": "Gift", "amount": 5, "date": str(today())}, format="json"
        ).status_code
        == 400
    )


def test_closed_holding_refuses_new_lines(auth_client, workspace, user):
    holding = make_holding(workspace, user, closed_on=today())
    body = {"kind": "Invest", "amount": 5, "date": str(today())}
    assert (
        auth_client.post(f"{URL}/{holding.id}/transactions", body, format="json").status_code == 409
    )


def test_instalment_needs_amount_frequency_and_date_together(auth_client):
    assert auth_client.post(URL, payload(contribution=500), format="json").status_code == 400
    assert (
        auth_client.post(URL, payload(contribution_frequency="Monthly"), format="json").status_code
        == 400
    )
    both = payload(contribution=500, contribution_frequency="Monthly")
    assert auth_client.post(URL, both, format="json").status_code == 400  # no next date
    ok = payload(**both, next_contribution_date=str(today() + timedelta(days=5)))
    assert auth_client.post(URL, ok, format="json").status_code == 201


def test_contributing_adds_a_line_and_moves_the_date(auth_client, workspace, user):
    nxt = today() + timedelta(days=2)
    holding = make_holding(
        workspace,
        user,
        kind="Recurring deposit",
        contribution=Decimal("2000"),
        contribution_frequency="Monthly",
        next_contribution_date=nxt,
        anchor_day=nxt.day,
    )
    response = auth_client.post(
        f"{URL}/{holding.id}/contribute", {"due_date": str(nxt)}, format="json"
    )
    assert response.status_code == 200
    holding.refresh_from_db()
    assert holding.next_contribution_date > nxt
    line = InvestmentTransaction.objects.get(holding=holding)
    assert line.kind == "SIP" and line.amount == 2000
    repeat = auth_client.post(
        f"{URL}/{holding.id}/contribute", {"due_date": str(nxt)}, format="json"
    )
    assert repeat.status_code == 409


def test_contributing_stops_at_maturity(auth_client, workspace, user):
    nxt = today() + timedelta(days=2)
    holding = make_holding(
        workspace,
        user,
        contribution=Decimal("500"),
        contribution_frequency="Monthly",
        next_contribution_date=nxt,
        anchor_day=nxt.day,
        maturity_date=nxt + timedelta(days=10),
    )
    auth_client.post(f"{URL}/{holding.id}/contribute", {"due_date": str(nxt)}, format="json")
    holding.refresh_from_db()
    assert holding.next_contribution_date is None


def test_summary_totals_and_allocation(auth_client, workspace, user):
    fund = make_holding(workspace, user, current_value=Decimal("1500"))
    add(fund, "Invest", "1000")
    fd = make_holding(workspace, user, kind="Fixed deposit", name="FD")
    add(fd, "Invest", "2000")  # no value entered: counted at cost
    closed = make_holding(
        workspace, user, name="Old", closed_on=today(), current_value=Decimal("9")
    )
    add(closed, "Invest", "50")
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data["holding_count"] == 2
    assert Decimal(str(data["invested"])) == 3000 and Decimal(str(data["current_value"])) == 3500
    assert Decimal(str(data["gain"])) == 500
    kinds = [row["kind"] for row in data["allocation"]]
    assert kinds == ["Fixed deposit", "Mutual fund"]


def test_upcoming_lists_instalments_due_soon(auth_client, workspace, user):
    make_holding(
        workspace,
        user,
        name="Soon",
        contribution=Decimal("1"),
        contribution_frequency="Monthly",
        next_contribution_date=today() + timedelta(days=3),
    )
    make_holding(
        workspace,
        user,
        name="Far",
        contribution=Decimal("1"),
        contribution_frequency="Monthly",
        next_contribution_date=today() + timedelta(days=90),
    )
    assert [r["name"] for r in data_of(auth_client.get(f"{URL}/upcoming"))] == ["Soon"]


def test_database_refuses_a_non_positive_line(workspace):
    holding = make_holding(workspace)
    with pytest.raises(IntegrityError), transaction.atomic():
        add(holding, "Invest", "0")


def test_another_workspace_cannot_see_a_holding(auth_client, other_workspace, other_user):
    holding = make_holding(other_workspace, other_user)
    assert auth_client.get(f"{URL}/{holding.id}").status_code == 404
    assert auth_client.get(URL).json()["meta"]["pagination"]["total"] == 0


def test_delete_is_a_soft_delete(auth_client, workspace, user):
    holding = make_holding(workspace, user)
    assert auth_client.delete(f"{URL}/{holding.id}").status_code == 200
    assert Holding.all_objects.get(pk=holding.pk).deleted_at is not None


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
