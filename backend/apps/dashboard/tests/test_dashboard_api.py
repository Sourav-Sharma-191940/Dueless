from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.bills.models import Bill
from apps.common.dates import add_months
from apps.loans import services as loan_services
from apps.subscriptions.models import Subscription
from apps.transactions.models import Transaction

URL = "/api/v1/dashboard"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def first_of_last_month() -> date:
    return add_months(today().replace(day=1), -1)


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


def bill(workspace, name, due, amount=100, frequency="Monthly", **extra):
    return Bill.objects.create(
        workspace=workspace,
        name=name,
        payee=f"{name} Co",
        category="Utilities",
        amount=Decimal(amount),
        frequency=frequency,
        due_date=due,
        anchor_day=due.day,
        **extra,
    )


def subscription(workspace, name, renews, amount=100, **extra):
    return Subscription.objects.create(
        workspace=workspace,
        name=name,
        category="Ent",
        amount=Decimal(amount),
        frequency="Monthly",
        start_date=today() - timedelta(days=200),
        renewal_date=renews,
        anchor_day=renews.day,
        **extra,
    )


def loan(workspace, name="Home Loan", first_due=None, **extra):
    return loan_services.create_loan(
        workspace=workspace,
        user=None,
        name=name,
        lender="HDFC",
        type="Home Loan",
        loan_amount=Decimal("100000"),
        service_charge=Decimal("2000"),
        total_interest=Decimal("6000"),
        emi_amount=Decimal("9000"),
        start_date=today() - timedelta(days=60),
        first_due_date=first_due or today() + timedelta(days=5),
        **extra,
    )


def overview(client, **params):
    response = client.get(URL, params)
    assert response.status_code == 200, response.content
    return response.json()["data"]


# ── basics ──────────────────────────────────────────────────────────────────


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401


def test_an_empty_workspace_gives_zeros_and_empty_lists(auth_client):
    data = overview(auth_client)
    assert data["expenses"] == {"this_month": 0, "change": None}
    assert (
        data["upcoming"]["items"] == []
        and data["upcoming"]["count"] == 0
        and data["upcoming"]["total"] == 0
    )
    assert data["loans"] == {"outstanding": 0, "paid_this_month": 0}
    assert data["subscriptions"] == {"monthly": 0, "renewals_this_week": 0}
    assert data["spending"]["total"] == 0 and data["spending"]["change"] is None
    assert data["categories"] == {"total": 0, "items": []}
    assert data["recent_activity"] == [] and data["document_alerts"] == []


@pytest.mark.parametrize(("period", "months"), [("last_3_months", 3), ("last_6_months", 6)])
def test_the_spending_series_follows_the_chosen_period(auth_client, workspace, period, months):
    txn(workspace, today(), 100)
    assert len(overview(auth_client, period=period)["spending"]["series"]) == months


def test_this_year_runs_from_january(auth_client, workspace):
    txn(workspace, today(), 100)
    assert len(overview(auth_client, period="this_year")["spending"]["series"]) == today().month


def test_an_unknown_period_is_rejected(auth_client):
    assert auth_client.get(URL, {"period": "forever"}).status_code == 400


# ── expenses ────────────────────────────────────────────────────────────────


def test_monthly_expenses_compare_with_the_same_days_of_last_month(auth_client, workspace):
    txn(workspace, today(), 300)
    txn(workspace, first_of_last_month(), 200)  # day 1: always inside "the same days"
    txn(workspace, today(), 5000, "Income", "Salary")  # income is not an expense
    data = overview(auth_client)["expenses"]
    assert data["this_month"] == 300 and data["change"] == 50.0


def test_spending_total_and_change_for_the_period(auth_client, workspace):
    txn(workspace, first_of_last_month(), 400)
    txn(workspace, add_months(first_of_last_month(), -7), 200)  # the equal earlier stretch
    data = overview(auth_client, period="last_6_months")["spending"]
    assert data["total"] == 400 and data["change"] == 100.0
    assert data["series"][-2]["amount"] == 400 and data["series"][-1]["amount"] == 0


def test_categories_show_the_biggest_three_and_fold_the_rest(auth_client, workspace):
    for name, amount in [
        ("Housing", 500),
        ("Food", 400),
        ("Travel", 300),
        ("Fun", 200),
        ("Misc", 100),
    ]:
        txn(workspace, today(), amount, category=name)
    data = overview(auth_client)["categories"]
    assert data["total"] == 1500
    assert [(c["name"], c["amount"]) for c in data["items"]] == [
        ("Housing", 500),
        ("Food", 400),
        ("Travel", 300),
        ("Other", 300),
    ]


def test_recent_activity_is_the_five_newest_across_all_time(auth_client, workspace):
    for day in range(8):
        txn(workspace, today() - timedelta(days=day * 40), 10 + day, description=f"t{day}")
    rows = overview(auth_client)["recent_activity"]
    assert [r["description"] for r in rows] == ["t0", "t1", "t2", "t3", "t4"]
    assert set(rows[0]) == {"id", "description", "source", "category", "date", "type", "amount"}


# ── upcoming payments ───────────────────────────────────────────────────────


def test_upcoming_merges_loans_bills_and_subscriptions_soonest_first(auth_client, workspace):
    loan(workspace, first_due=today() + timedelta(days=10))
    bill(workspace, "Electricity", today() + timedelta(days=2), 1500)
    subscription(workspace, "Netflix", today() + timedelta(days=5), 650)
    bill(workspace, "Rent", today() - timedelta(days=1), 18000)
    data = overview(auth_client)["upcoming"]
    assert [(i["kind"], i["title"]) for i in data["items"]] == [
        ("Bill", "Rent"),
        ("Bill", "Electricity"),
        ("Subscription", "Netflix"),
        ("Loan EMI", "Home Loan EMI"),
    ]
    assert [i["status"] for i in data["items"]] == ["Overdue", "Due soon", "Due soon", "Upcoming"]
    assert data["count"] == 4 and data["total"] == 18000 + 1500 + 650 + 9000
    assert data["items"][3]["meta"] == "HDFC"


def test_things_beyond_thirty_days_and_finished_things_are_left_out(auth_client, workspace, user):
    bill(workspace, "Far", today() + timedelta(days=45))
    done = bill(workspace, "Paid once", today() + timedelta(days=2), frequency="One-time")
    from apps.bills import services as bill_services

    bill_services.mark_paid(done, user=user, due_date=done.due_date, paid_on=today())
    subscription(workspace, "Paused", today() + timedelta(days=2), status="Paused")
    subscription(workspace, "Cancelled", today() + timedelta(days=2), status="Cancelled")
    assert overview(auth_client)["upcoming"]["items"] == []


def test_only_six_are_listed_but_the_total_and_count_cover_all(auth_client, workspace):
    for index in range(9):
        bill(workspace, f"Bill {index}", today() + timedelta(days=index + 1), 100)
    data = overview(auth_client)["upcoming"]
    assert len(data["items"]) == 6 and data["count"] == 9 and data["total"] == 900
    assert data["items"][0]["title"] == "Bill 0"


# ── loans and subscriptions ─────────────────────────────────────────────────


def test_loans_outstanding_and_paid_this_month(auth_client, workspace, user):
    made = loan(workspace)
    loan_services.pay_emi(made, user=user, installment_number=1, paid_on=today())
    loan_services.part_payment(
        made,
        user=user,
        amount=Decimal("6000"),
        mode="reduce_tenure",
        expected_outstanding=Decimal("99000"),
        paid_on=today(),
        fee=Decimal("500"),
    )
    data = overview(auth_client)["loans"]
    assert data == {"outstanding": 93000, "paid_this_month": 15000}  # the fee is not "paid off"


def test_a_closed_loan_adds_nothing_to_outstanding(auth_client, workspace, user):
    made = loan(workspace)
    loan_services.full_prepayment(
        made, user=user, expected_outstanding=Decimal("108000"), paid_on=today()
    )
    assert overview(auth_client)["loans"]["outstanding"] == 0


def test_subscription_monthly_cost_and_renewals_this_week(auth_client, workspace):
    subscription(workspace, "Soon", today() + timedelta(days=3), 600)
    subscription(workspace, "Later", today() + timedelta(days=20), 400)
    subscription(workspace, "Paused", today() + timedelta(days=3), 999, status="Paused")
    assert overview(auth_client)["subscriptions"] == {"monthly": 1000, "renewals_this_week": 1}


# ── documents ───────────────────────────────────────────────────────────────


def test_document_alerts_list_expired_and_expiring_documents(
    auth_client, workspace, settings, tmp_path
):
    from apps.documents.models import Document

    settings.DOCUMENT_LOCAL_ROOT = tmp_path

    def doc(name, days):
        return Document.objects.create(
            workspace=workspace,
            name=name,
            category="Insurance",
            original_filename=f"{name}.pdf",
            content_type="application/pdf",
            size_bytes=10,
            storage_provider="local",
            upload_status="ready",
            expires_on=today() + timedelta(days=days),
        )

    doc("Passport", -3)
    doc("Car insurance", 20)
    doc("Far away", 200)
    alerts = overview(auth_client)["document_alerts"]
    assert [(a["title"], a["days"], a["status"]) for a in alerts] == [
        ("Passport", -3, "Expired"),
        ("Car insurance", 20, "Expiring soon"),
    ]


# ── isolation, roles, efficiency ────────────────────────────────────────────


def test_another_workspaces_data_never_appears(auth_client, workspace, other_workspace):
    txn(other_workspace, today(), 99999, description="Secret")
    bill(other_workspace, "Secret bill", today() + timedelta(days=1), 99999)
    loan(other_workspace, name="Secret loan")
    subscription(other_workspace, "Secret sub", today() + timedelta(days=1), 99999)
    data = overview(auth_client)
    assert "Secret" not in str(data)
    assert data["expenses"]["this_month"] == 0 and data["loans"]["outstanding"] == 0


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_a_viewer_can_see_the_dashboard(auth_client, family, user, other_user, make_member):
    txn(family, today(), 100)
    make_member(family, other_user, "viewer")
    auth_client.force_login(other_user)
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))
    assert response.status_code == 200 and response.json()["data"]["expenses"]["this_month"] == 100


def test_the_number_of_queries_does_not_grow_with_the_data(
    auth_client, workspace, django_assert_max_num_queries
):
    for index in range(15):
        txn(workspace, today() - timedelta(days=index), 10 + index, category=f"C{index % 6}")
        bill(workspace, f"B{index}", today() + timedelta(days=index + 1))
        subscription(workspace, f"S{index}", today() + timedelta(days=index + 1))
        loan(workspace, name=f"L{index}")
    with django_assert_max_num_queries(22):
        assert auth_client.get(URL).status_code == 200
