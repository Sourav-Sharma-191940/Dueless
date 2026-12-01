from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.common.dates import add_months
from apps.transactions.models import Transaction

URL = "/api/v1/analytics"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def last_month_day(day: int) -> date:
    return add_months(today().replace(day=1), -1).replace(day=day)


def month_before_last_day(day: int) -> date:
    return add_months(today().replace(day=1), -2).replace(day=day)


def txn(workspace, when, amount, type_="Expense", category="Food", **extra):
    return Transaction.objects.create(
        workspace=workspace,
        type=type_,
        amount=Decimal(str(amount)),
        description=extra.pop("description", f"{type_} {amount}"),
        merchant=extra.pop("merchant", "Shop"),
        category=category,
        date=when,
        **extra,
    )


def report(client, **params):
    response = client.get(URL, {"range": "last_month", **params})
    assert response.status_code == 200, response.content
    return response.json()["data"]


# ── empty and validation ────────────────────────────────────────────────────


def test_a_range_with_nothing_recorded_returns_null_not_an_error(auth_client):
    response = auth_client.get(URL, {"range": "last_month"})
    assert response.status_code == 200 and response.json()["data"] is None


def test_the_default_range_is_the_last_six_months(auth_client, workspace):
    txn(workspace, today(), 100)
    data = auth_client.get(URL).json()["data"]
    assert len(data["monthly"]) == 6


@pytest.mark.parametrize(
    "params",
    [
        {"range": "forever"},
        {"range": "custom"},
        {"range": "custom", "date_from": "2026-05-01"},
        {"range": "custom", "date_from": "2026-05-01", "date_to": "2026-04-01"},
        {"range": "custom", "date_from": "2024-01-01", "date_to": "2026-04-01"},
        {"range": "custom", "date_from": "01/05/2026", "date_to": "2026-06-01"},
    ],
)
def test_bad_ranges_are_rejected(auth_client, params):
    assert auth_client.get(URL, params).status_code == 400


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401


# ── the numbers ─────────────────────────────────────────────────────────────


def test_monthly_totals_categories_and_activity_for_a_month(auth_client, workspace):
    txn(workspace, last_month_day(5), 50000, "Income", "Salary", description="Salary")
    txn(workspace, last_month_day(7), 8000, "Expense", "Housing")
    txn(workspace, last_month_day(9), 2000, "Expense", "Food")
    txn(workspace, last_month_day(20), 1000, "Expense", "Food")
    data = report(auth_client)
    assert data["monthly"] == [
        {"month": last_month_day(1).strftime("%b"), "income": 50000, "expenses": 11000}
    ]
    assert [(s["name"], s["amount"]) for s in data["spending"]] == [
        ("Housing", 8000),
        ("Food", 3000),
    ]
    assert [(s["name"], s["amount"]) for s in data["income_sources"]] == [("Salary", 50000)]
    assert "change" not in data["income_sources"][0]
    assert [a["description"] for a in data["activity"]][0] == "Expense 1000"  # newest first
    assert data["activity"][0]["type"] == "Expense" and data["activity"][0]["source"] == "Shop"


def test_changes_compare_with_the_period_before(auth_client, workspace):
    txn(workspace, last_month_day(5), 60000, "Income", "Salary")
    txn(workspace, last_month_day(6), 20000, "Expense", "Housing")
    txn(workspace, month_before_last_day(5), 50000, "Income", "Salary")
    txn(workspace, month_before_last_day(6), 10000, "Expense", "Housing")
    data = report(auth_client)
    # income 60k vs 50k, expenses 20k vs 10k, savings 40k vs 40k, rate 66.7% vs 80%
    assert data["changes"] == {
        "income": 20.0,
        "expenses": 100.0,
        "savings": 0.0,
        "savings_rate": -13.3,
    }
    assert data["spending"][0]["change"] == 100.0
    earlier = add_months(today().replace(day=1), -2)
    assert data["compared_with"] == earlier.strftime("%b %Y")


def test_changes_are_null_when_there_is_nothing_to_compare_with(auth_client, workspace):
    txn(workspace, last_month_day(5), 1000, "Income", "Salary")
    txn(workspace, last_month_day(6), 400, "Expense", "Food")
    data = report(auth_client)
    assert data["changes"] == {
        "income": None,
        "expenses": None,
        "savings": None,
        "savings_rate": None,
    }
    assert data["spending"][0]["change"] is None


def test_a_category_new_this_period_has_no_change(auth_client, workspace):
    txn(workspace, last_month_day(6), 400, "Expense", "Travel")
    txn(workspace, month_before_last_day(6), 900, "Expense", "Food")
    spending = {s["name"]: s["change"] for s in report(auth_client)["spending"]}
    assert spending == {"Travel": None}


def test_small_categories_fold_into_other(auth_client, workspace):
    for index in range(10):
        txn(workspace, last_month_day(6), 1000 - index * 10, "Expense", f"Cat{index}")
    rows = report(auth_client)["spending"]
    assert [r["name"] for r in rows[:7]] == [f"Cat{i}" for i in range(7)]
    assert rows[7]["name"] == "Other" and rows[7]["amount"] == 930 + 920 + 910  # Cat7..Cat9
    assert len(rows) == 8


def test_a_real_category_called_other_joins_the_folded_row_not_a_second_one(auth_client, workspace):
    for index in range(8):
        txn(workspace, last_month_day(6), 1000 - index * 10, "Expense", f"Cat{index}")
    txn(workspace, last_month_day(6), 5000, "Expense", "Other")
    names = [r["name"] for r in report(auth_client)["spending"]]
    assert names.count("Other") == 1


def test_savings_target_is_not_invented(auth_client, workspace):
    txn(workspace, last_month_day(6), 100, "Expense")
    assert report(auth_client)["savings_target"] is None


def test_savings_rate_inputs_when_there_is_no_income(auth_client, workspace):
    txn(workspace, last_month_day(6), 100, "Expense")
    data = report(auth_client)
    assert data["monthly"][0]["income"] == 0 and data["income_sources"] == []


def test_activity_is_the_ten_newest_in_the_range(auth_client, workspace):
    for day in range(1, 16):
        txn(workspace, last_month_day(min(day, 28)), 10 + day, description=f"t{day}")
    data = report(auth_client)
    assert len(data["activity"]) == 10
    assert (
        data["activity"][0]["description"] == "t15"
        or data["activity"][0]["date"] >= data["activity"][-1]["date"]
    )


def test_transactions_outside_the_range_are_ignored(auth_client, workspace):
    txn(workspace, last_month_day(6), 100)
    txn(workspace, add_months(today().replace(day=1), -3), 999999)
    txn(workspace, today(), 888888)
    data = report(auth_client)
    assert sum(m["expenses"] for m in data["monthly"]) == 100


def test_the_trend_is_twelve_months_ending_in_the_range(auth_client, workspace):
    txn(workspace, last_month_day(6), 700)
    txn(workspace, add_months(today().replace(day=1), -13), 123)  # 13 months back: outside
    trend = report(auth_client)["trend"]
    assert len(trend) == 12 and trend[-1]["amount"] == 700
    assert all(point["amount"] == 0 for point in trend[:-1])


def test_a_range_across_a_year_end_labels_months_with_the_year(auth_client, workspace):
    txn(workspace, date(2025, 12, 20), 100)
    txn(workspace, date(2026, 2, 3), 200)
    data = auth_client.get(
        URL, {"range": "custom", "date_from": "2025-12-01", "date_to": "2026-02-28"}
    ).json()["data"]
    assert [m["month"] for m in data["monthly"]] == ["Dec 25", "Jan 26", "Feb 26"]
    assert [m["expenses"] for m in data["monthly"]] == [100, 0, 200]


def test_a_custom_range_is_inclusive_of_both_ends(auth_client, workspace):
    txn(workspace, date(2026, 3, 1), 10)
    txn(workspace, date(2026, 3, 31), 20)
    txn(workspace, date(2026, 4, 1), 40)
    data = auth_client.get(
        URL, {"range": "custom", "date_from": "2026-03-01", "date_to": "2026-03-31"}
    ).json()["data"]
    assert data["monthly"][0]["expenses"] == 30


# ── commitments come from the other features ────────────────────────────────


def test_commitments_summarise_loans_subscriptions_and_bills(auth_client, workspace):
    from apps.bills.models import Bill
    from apps.loans import services as loan_services
    from apps.subscriptions.models import Subscription

    txn(workspace, last_month_day(6), 100)
    loan_services.create_loan(
        workspace=workspace,
        user=None,
        name="Home",
        lender="HDFC",
        type="Home Loan",
        loan_amount=Decimal("100000"),
        service_charge=Decimal("2000"),
        total_interest=Decimal("6000"),
        emi_amount=Decimal("9000"),
        start_date=today(),
        first_due_date=today() + timedelta(days=5),
    )
    soon = today() + timedelta(days=4)
    Subscription.objects.create(
        workspace=workspace,
        name="Netflix",
        category="Ent",
        amount=Decimal("1200"),
        frequency="Monthly",
        start_date=today(),
        renewal_date=soon,
        anchor_day=soon.day,
    )
    Bill.objects.create(
        workspace=workspace,
        name="Water",
        payee="City",
        category="Utilities",
        amount=Decimal("650"),
        frequency="Monthly",
        due_date=soon,
        anchor_day=soon.day,
    )
    late = today() - timedelta(days=3)
    Bill.objects.create(
        workspace=workspace,
        name="Gas",
        payee="Indane",
        category="Utilities",
        amount=Decimal("500"),
        frequency="Monthly",
        due_date=late,
        anchor_day=late.day,
    )
    data = report(auth_client)["commitments"]
    assert data["loans"] == {"count": 1, "outstanding": 108000, "monthly_emi": 9000}
    assert data["subscriptions"] == {"count": 1, "monthly": 1200}
    assert data["bills"]["overdue"] == 1
    assert data["bills"]["upcoming"] == 650  # the overdue one is counted as overdue, not upcoming
    assert data["bills"]["paid_this_month"] == 0


# ── isolation ───────────────────────────────────────────────────────────────


def test_another_workspaces_data_never_appears(auth_client, workspace, other_workspace):
    txn(workspace, last_month_day(6), 100, "Expense", "Mine")
    txn(other_workspace, last_month_day(6), 99999, "Expense", "Secret", description="Secret thing")
    data = report(auth_client)
    assert [s["name"] for s in data["spending"]] == ["Mine"]
    assert "Secret" not in str(data)


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_a_viewer_can_see_the_report(auth_client, family, user, other_user, make_member):
    txn(family, last_month_day(6), 100)
    make_member(family, other_user, "viewer")
    auth_client.force_login(other_user)
    response = auth_client.get(URL, {"range": "last_month"}, HTTP_X_WORKSPACE_ID=str(family.id))
    assert response.status_code == 200 and response.json()["data"] is not None


# ── efficiency ──────────────────────────────────────────────────────────────


def test_the_number_of_queries_does_not_grow_with_the_data(
    auth_client, workspace, django_assert_max_num_queries
):
    for day in range(1, 28):
        txn(workspace, last_month_day(day), 100 + day, category=f"Cat{day % 12}")
    with django_assert_max_num_queries(24):
        assert auth_client.get(URL, {"range": "last_6_months"}).status_code == 200
