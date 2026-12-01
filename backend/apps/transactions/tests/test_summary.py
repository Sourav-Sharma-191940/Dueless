from datetime import date
from decimal import Decimal

import pytest

from apps.transactions.models import Transaction

URL = "/api/v1/transactions/summary"
pytestmark = pytest.mark.django_db


def add(workspace, day, amount, type_="Expense", category="Housing", month=10, year=2026):
    return Transaction.objects.create(
        workspace=workspace,
        type=type_,
        amount=Decimal(str(amount)),
        description="x",
        category=category,
        date=date(year, month, day),
    )


def get(client, date_from="2026-10-01", date_to="2026-10-31", **extra):
    return client.get(URL, {"date_from": date_from, "date_to": date_to}, **extra)


def test_totals_and_count_for_the_period(auth_client, workspace):
    add(workspace, 2, 1000)
    add(workspace, 3, 500)
    add(workspace, 4, 5000, type_="Income", category="Salary")
    add(workspace, 1, 999, month=9)  # outside the period

    data = get(auth_client).json()["data"]

    assert data["total_expenses"] == 1500
    assert data["total_income"] == 5000
    assert data["net_savings"] == 3500
    assert data["transaction_count"] == 3


def test_previous_period_has_the_same_length_and_comes_just_before(auth_client, workspace):
    add(workspace, 1, 700, month=9, category="Housing")  # inside Sep 1-30
    add(workspace, 10, 300)

    data = get(auth_client, "2026-10-01", "2026-10-30").json()[
        "data"
    ]  # 30 days -> prev is Sep 1-30

    assert data["previous"]["total_expenses"] == 700


def test_expenses_are_grouped_by_category_largest_first(auth_client, workspace):
    add(workspace, 2, 100, category="Travel")
    add(workspace, 3, 900, category="Housing")
    add(workspace, 4, 400, category="Travel")
    add(workspace, 5, 2000, type_="Income", category="Salary")  # income is not spending

    data = get(auth_client).json()["data"]

    assert data["by_category"] == [
        {"category": "Housing", "amount": 900},
        {"category": "Travel", "amount": 500},
    ]


def test_small_categories_are_folded_into_other(auth_client, workspace):
    for index in range(9):  # 9 categories, amounts 900, 800, ... 100
        add(workspace, 2, (9 - index) * 100, category=f"Cat{index}")

    names = [row["category"] for row in get(auth_client).json()["data"]["by_category"]]

    assert names == ["Cat0", "Cat1", "Cat2", "Cat3", "Cat4", "Cat5", "Other"]
    other = get(auth_client).json()["data"]["by_category"][-1]["amount"]
    assert other == 300 + 200 + 100


def test_a_short_period_is_charted_per_day_aligned_with_the_previous_period(auth_client, workspace):
    add(workspace, 1, 10)
    add(workspace, 3, 30)
    add(workspace, 29, 5, month=9)  # Sep 29 lines up with Oct 1 when comparing Oct 1-3 to Sep 28-30

    data = get(auth_client, "2026-10-01", "2026-10-03").json()["data"]

    assert data["granularity"] == "day"
    assert [(p["date"], p["current"], p["previous"]) for p in data["trend"]] == [
        ("2026-10-01", 10, 0),
        ("2026-10-02", 0, 5),
        ("2026-10-03", 30, 0),
    ]


def test_a_long_period_is_charted_per_month(auth_client, workspace):
    add(workspace, 5, 100, month=7)
    add(workspace, 5, 200, month=9)

    data = get(auth_client, "2026-07-01", "2026-09-30").json()["data"]

    assert data["granularity"] == "month"
    assert [(p["date"], p["current"]) for p in data["trend"]] == [
        ("2026-07-01", 100),
        ("2026-08-01", 0),
        ("2026-09-01", 200),
    ]


def test_an_empty_period_returns_zeros_not_an_error(auth_client, workspace):
    data = get(auth_client).json()["data"]

    assert (
        data["total_expenses"] == 0 and data["by_category"] == [] and data["transaction_count"] == 0
    )
    assert len(data["trend"]) == 31


def test_soft_deleted_and_other_workspaces_are_excluded(auth_client, workspace, other_workspace):
    gone = add(workspace, 2, 1000)
    gone.soft_delete()
    add(other_workspace, 2, 777)
    add(workspace, 3, 50)

    data = get(auth_client).json()["data"]

    assert data["total_expenses"] == 50


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"date_from": "2026-10-01"},
        {"date_from": "2026-10-31", "date_to": "2026-10-01"},
        {"date_from": "2020-01-01", "date_to": "2026-10-01"},
        {"date_from": "yesterday", "date_to": "today"},
    ],
)
def test_bad_ranges_are_rejected(auth_client, params):
    assert auth_client.get(URL, params).status_code == 400


def test_summary_respects_the_workspace_header(auth_client, family, user, workspace):
    add(family, 2, 4000)
    add(workspace, 2, 10)

    shared = get(auth_client, HTTP_X_WORKSPACE_ID=str(family.id)).json()["data"]
    personal = get(auth_client).json()["data"]

    assert (shared["total_expenses"], personal["total_expenses"]) == (4000, 10)


def test_summary_runs_a_fixed_number_of_queries(
    auth_client, workspace, django_assert_max_num_queries
):
    for day in range(1, 20):
        add(workspace, day, 10, category=f"c{day % 5}")

    with django_assert_max_num_queries(14):
        assert get(auth_client).status_code == 200
