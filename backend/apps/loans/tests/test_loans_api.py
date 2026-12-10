from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.loans import services
from apps.loans.models import Loan, LoanInstallment

from .helpers import URL, as_role, data_of, make_loan, terms, today

pytestmark = pytest.mark.django_db


# ── create ──────────────────────────────────────────────────────────────────


def test_creating_a_loan_generates_installments_from_the_total_payable(
    auth_client, workspace, user
):
    response = auth_client.post(URL, terms(), format="json")
    assert response.status_code == 201
    data = data_of(response)
    loan = Loan.objects.get(pk=data["id"])
    assert loan.workspace_id == workspace.id and loan.created_by_id == user.id
    installments = list(loan.installments.all())
    assert len(installments) == 12
    assert all(i.total == Decimal("9000") for i in installments)  # no interest worked out
    assert sum(i.total for i in installments) == Decimal("108000")
    assert installments[0].due_date == today() + timedelta(days=5)
    assert installments[-1].balance_after == 0
    assert data["loan_number"] == "HL-2026-001"
    assert data["total_payable"] == 108000
    assert data["outstanding_amount"] == 108000
    assert data["remaining_installments"] == 12
    assert data["next_installment_number"] == 1 and data["next_installment_amount"] == 9000
    assert data["status"] == "Active" and data["progress"] == 0
    assert data["end_date"] == str(installments[-1].due_date)
    assert data["fees_paid"] == 0


def test_a_loan_already_part_way_through_starts_from_what_is_left(auth_client):
    data = data_of(auth_client.post(URL, terms(outstanding_amount=54000), format="json"))
    assert data["remaining_installments"] == 6
    assert data["outstanding_amount"] == 54000
    assert data["progress"] == 50


def test_the_service_charge_and_interest_are_part_of_what_must_be_repaid(auth_client):
    plain = data_of(
        auth_client.post(
            URL, terms(loan_number="A", service_charge=0, total_interest=0), format="json"
        )
    )
    full = data_of(auth_client.post(URL, terms(loan_number="B"), format="json"))
    assert plain["total_payable"] == 100000 and plain["remaining_installments"] == 12
    assert full["total_payable"] == 108000 and full["remaining_installments"] == 12
    assert full["outstanding_amount"] == 108000


def test_service_charge_interest_rate_and_number_are_optional(auth_client):
    minimal = {
        "name": "Car Loan",
        "lender": "Axis Bank",
        "type": "Car Loan",
        "loan_amount": 90000,
        "emi_amount": 30000,
        "tenure_months": 3,
        "start_date": str(today() - timedelta(days=30)),
        "next_due_date": str(today() + timedelta(days=5)),
    }
    data = data_of(auth_client.post(URL, minimal, format="json"))
    assert data["loan_number"] == "" and data["interest_rate"] is None
    assert data["service_charge"] == 0 and data["total_interest"] == 0
    assert data["remaining_installments"] == 3


def test_the_interest_rate_is_stored_but_changes_nothing(auth_client):
    low = data_of(auth_client.post(URL, terms(loan_number="A", interest_rate=1), format="json"))
    high = data_of(auth_client.post(URL, terms(loan_number="B", interest_rate=30), format="json"))
    assert low["interest_rate"] == 1 and high["interest_rate"] == 30
    assert low["remaining_installments"] == high["remaining_installments"] == 12
    assert low["outstanding_amount"] == high["outstanding_amount"]


def test_a_client_cannot_choose_the_workspace_or_owner(
    auth_client, workspace, other_workspace, other_user
):
    response = auth_client.post(
        URL, terms(workspace=str(other_workspace.id), created_by=str(other_user.id)), format="json"
    )
    loan = Loan.objects.get(pk=data_of(response)["id"])
    assert loan.workspace_id == workspace.id and loan.created_by_id != other_user.id


def test_required_fields_are_reported(auth_client):
    response = auth_client.post(URL, {}, format="json")
    assert set(response.json()["error"]["details"]) == {
        "name",
        "lender",
        "type",
        "loan_amount",
        "emi_amount",
        "tenure_months",
        "start_date",
        "next_due_date",
    }


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"loan_amount": 0}, "loan_amount"),
        ({"service_charge": -1}, "service_charge"),
        ({"total_interest": -1}, "total_interest"),
        ({"outstanding_amount": 0}, "outstanding_amount"),
        ({"outstanding_amount": 108001}, "outstanding_amount"),  # more than is payable
        ({"emi_amount": 0}, "emi_amount"),
        ({"interest_rate": 101}, "interest_rate"),
        ({"tenure_months": 0}, "tenure_months"),
        ({"tenure_months": 481}, "tenure_months"),  # over 40 years
        ({"tenure_months": "five years"}, "tenure_months"),
        ({"interest_rate": -1}, "interest_rate"),
        ({"type": "Pawn Loan"}, "type"),
        ({"next_due_date": "10/10/2026"}, "next_due_date"),
        ({"next_due_date": "2000-01-01"}, "next_due_date"),  # before the start date
        ({"emi_amount": 100}, "emi_amount"),  # 1,080 installments: over 40 years
    ],
)
def test_bad_terms_are_rejected(auth_client, override, field):
    response = auth_client.post(URL, terms(**override), format="json")
    assert response.status_code == 400
    assert field in response.json()["error"]["details"]
    assert Loan.objects.count() == 0


def test_a_failed_create_leaves_no_half_built_loan(auth_client):
    auth_client.post(URL, terms(emi_amount=100), format="json")
    assert Loan.objects.count() == 0 and LoanInstallment.objects.count() == 0


def test_database_refuses_an_outstanding_balance_above_the_total_payable(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        Loan.objects.create(
            workspace=workspace,
            name="x",
            lender="y",
            type="Other",
            loan_amount=100,
            service_charge=10,
            total_interest=5,
            outstanding_amount=116,
            emi_amount=10,
            start_date=today(),
            due_day=1,
        )


# ── loan number ─────────────────────────────────────────────────────────────


def test_a_loan_number_is_unique_within_a_workspace(auth_client):
    assert auth_client.post(URL, terms(), format="json").status_code == 201
    clash = auth_client.post(URL, terms(loan_number="hl-2026-001"), format="json")  # case differs
    assert clash.status_code == 400
    assert "loan_number" in clash.json()["error"]["details"]


def test_two_loans_without_a_number_are_fine(auth_client):
    assert auth_client.post(URL, terms(loan_number=""), format="json").status_code == 201
    assert auth_client.post(URL, terms(loan_number=""), format="json").status_code == 201


def test_another_workspace_may_use_the_same_number(auth_client, other_workspace, other_user):
    make_loan(other_workspace, other_user, loan_number="HL-2026-001")
    assert auth_client.post(URL, terms(), format="json").status_code == 201


def test_a_deleted_loans_number_can_be_used_again(auth_client, workspace):
    loan = make_loan(workspace, loan_number="HL-2026-001")
    auth_client.delete(f"{URL}/{loan.id}")
    assert auth_client.post(URL, terms(), format="json").status_code == 201


def test_database_enforces_the_loan_number_even_if_the_api_is_bypassed(workspace):
    make_loan(workspace, loan_number="X1")
    with pytest.raises(IntegrityError), transaction.atomic():
        make_loan(workspace, loan_number="X1")


# ── read / update / delete ──────────────────────────────────────────────────


def test_list_is_ordered_by_next_due_date(auth_client, workspace):
    make_loan(workspace, name="Later", first_due_date=today() + timedelta(days=20))
    make_loan(workspace, name="Sooner", first_due_date=today() + timedelta(days=2))
    body = auth_client.get(URL).json()
    assert [loan["name"] for loan in body["data"]] == ["Sooner", "Later"]
    assert body["meta"]["pagination"]["total"] == 2


def test_after_a_payment_only_descriptive_fields_can_be_edited(auth_client, workspace, user):
    loan = make_loan(workspace)
    services.pay_emi(loan, user=user, installment_number=1, paid_on=today())
    ok = auth_client.patch(
        f"{URL}/{loan.id}",
        {"name": "Renamed", "notes": "hi", "loan_number": "NEW-1", "interest_rate": 9.5},
        format="json",
    )
    assert ok.status_code == 200
    data = data_of(ok)
    assert (data["name"], data["notes"], data["loan_number"], data["interest_rate"]) == (
        "Renamed",
        "hi",
        "NEW-1",
        9.5,
    )
    locked = auth_client.patch(
        f"{URL}/{loan.id}", {"emi_amount": 1, "service_charge": 1, "loan_amount": 5}, format="json"
    )
    assert locked.status_code == 400
    assert set(locked.json()["error"]["details"]) == {"emi_amount", "service_charge", "loan_amount"}
    assert "payment has been recorded" in locked.json()["error"]["details"]["emi_amount"][0]
    loan.refresh_from_db()
    assert loan.emi_amount == Decimal("9000.00") and loan.service_charge == Decimal("2000.00")


def test_editing_the_number_cannot_clash_with_another_loan_but_may_keep_its_own(
    auth_client, workspace
):
    first = make_loan(workspace, loan_number="A1")
    make_loan(workspace, loan_number="B2")
    assert (
        auth_client.patch(f"{URL}/{first.id}", {"loan_number": "b2"}, format="json").status_code
        == 400
    )
    assert (
        auth_client.patch(f"{URL}/{first.id}", {"loan_number": "A1"}, format="json").status_code
        == 200
    )


def test_put_is_not_allowed(auth_client, workspace):
    loan = make_loan(workspace)
    assert auth_client.put(f"{URL}/{loan.id}", terms(), format="json").status_code == 405


def test_delete_is_soft_and_keeps_the_history(auth_client, workspace):
    loan = make_loan(workspace)
    assert auth_client.delete(f"{URL}/{loan.id}").status_code == 200
    assert auth_client.get(f"{URL}/{loan.id}").status_code == 404
    assert Loan.all_objects.get(pk=loan.pk).deleted_at is not None
    assert LoanInstallment.objects.filter(loan_id=loan.pk).exists()


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, terms(), format="json").status_code == 401


# ── schedule ────────────────────────────────────────────────────────────────


def test_schedule_lists_every_installment_with_a_derived_status(auth_client, workspace, user):
    from apps.loans import services

    loan = make_loan(workspace, first_due_date=today() - timedelta(days=40))
    services.pay_emi(loan, user=user, installment_number=1, paid_on=today())
    rows = data_of(auth_client.get(f"{URL}/{loan.id}/schedule"))
    assert [r["number"] for r in rows] == list(range(1, 13))
    assert rows[0]["status"] == "Paid"  # paid, though it was due 40 days ago
    assert rows[1]["status"] == "Overdue"
    assert rows[2]["status"] == "Upcoming"
    assert set(rows[0]) == {
        "id",
        "number",
        "due_date",
        "total",
        "balance_after",
        "paid_on",
        "status",
    }


def test_installment_status_boundaries_in_the_schedule(auth_client, workspace):
    loan = make_loan(workspace, first_due_date=today() + timedelta(days=3))
    rows = data_of(auth_client.get(f"{URL}/{loan.id}/schedule"))
    assert rows[0]["status"] == "Due soon" and rows[-1]["status"] == "Upcoming"


# ── summary and upcoming ────────────────────────────────────────────────────


def test_summary_totals_cover_this_workspace_only(auth_client, workspace, other_workspace, user):
    from apps.loans import services

    make_loan(workspace, name="A")  # 1,08,000 outstanding, EMI 9,000
    done = make_loan(
        workspace,
        name="B",
        loan_amount=Decimal("50000"),
        service_charge=Decimal("0"),
        total_interest=Decimal("0"),
        emi_amount=Decimal("50000"),
    )
    services.pay_emi(done, user=user, installment_number=1, paid_on=today())
    make_loan(other_workspace, name="Secret")
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data["active_loans"] == 1
    assert Decimal(str(data["total_outstanding"])) == Decimal("108000")
    assert Decimal(str(data["monthly_emi"])) == Decimal("9000")
    assert Decimal(str(data["total_repaid"])) == Decimal("50000")  # only B has paid anything


def test_deleted_loans_drop_out_of_the_summary_and_upcoming(auth_client, workspace):
    loan = make_loan(workspace)
    auth_client.delete(f"{URL}/{loan.id}")
    summary = data_of(auth_client.get(f"{URL}/summary"))
    assert summary["active_loans"] == 0 and summary["upcoming_count"] == 0
    assert data_of(auth_client.get(f"{URL}/upcoming")) == []


def test_upcoming_lists_each_loans_next_emi_within_thirty_days(auth_client, workspace):
    make_loan(workspace, name="Soon", first_due_date=today() + timedelta(days=3))
    make_loan(workspace, name="Late", first_due_date=today() - timedelta(days=2))
    make_loan(workspace, name="Far", first_due_date=today() + timedelta(days=45))
    rows = data_of(auth_client.get(f"{URL}/upcoming"))
    assert [(r["loan_name"], r["status"]) for r in rows] == [
        ("Late", "Overdue"),
        ("Soon", "Due soon"),
    ]
    assert data_of(auth_client.get(f"{URL}/summary"))["upcoming_count"] == 2


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_loans_are_invisible_everywhere(auth_client, other_workspace, other_user):
    theirs = make_loan(other_workspace, other_user)
    assert data_of(auth_client.get(URL)) == []
    payment = {"kind": "EMI", "installment_number": 1, "paid_on": str(today())}
    for method, suffix, body in [
        ("get", "", None),
        ("patch", "", {"name": "x"}),
        ("delete", "", None),
        ("get", "/schedule", None),
        ("get", "/payments", None),
        ("post", "/payments", payment),
    ]:
        call = getattr(auth_client, method)
        path = f"{URL}/{theirs.id}{suffix}"
        response = call(path) if body is None else call(path, body, format="json")
        assert response.status_code == 404, (method, suffix)
        assert response.json()["error"]["code"] == "not_found"
        assert str(theirs.id) not in response.content.decode()
    theirs.refresh_from_db()
    assert theirs.deleted_at is None and theirs.outstanding_amount == Decimal("108000.00")
    assert not theirs.installments.filter(paid_on__isnull=False).exists()
    assert theirs.payments.count() == 0


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_the_workspace_header_selects_a_shared_workspace(auth_client, family, user):
    make_loan(family, user, name="Family car")
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))
    assert [loan["name"] for loan in data_of(response)] == ["Family car"]
    assert data_of(auth_client.get(URL)) == []


# ── roles in a shared workspace ─────────────────────────────────────────────


def test_a_viewer_can_read_but_not_write(auth_client, family, user, other_user, make_member):
    loan = make_loan(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.get(f"{URL}/{loan.id}/schedule", **headers).status_code == 200
    assert auth_client.get(f"{URL}/{loan.id}/payments", **headers).status_code == 200
    assert auth_client.post(URL, terms(), format="json", **headers).status_code == 403
    assert (
        auth_client.patch(f"{URL}/{loan.id}", {"name": "x"}, format="json", **headers).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{loan.id}", **headers).status_code == 403


def test_a_member_changes_only_their_own_loans(auth_client, family, user, other_user, make_member):
    owners = make_loan(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "member")
    mine = data_of(auth_client.post(URL, terms(), format="json", **headers))["id"]
    assert (
        auth_client.patch(f"{URL}/{mine}", {"name": "mine"}, format="json", **headers).status_code
        == 200
    )
    forbidden = auth_client.patch(f"{URL}/{owners.id}", {"name": "x"}, format="json", **headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "permission_denied"


# ── query counts ────────────────────────────────────────────────────────────


def test_list_query_count_does_not_grow_with_loans(
    auth_client, workspace, django_assert_max_num_queries
):
    for i in range(12):
        make_loan(workspace, name=f"Loan {i}")
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(URL, {"page_size": 12}))) == 12


def test_schedule_is_one_query_regardless_of_length(
    auth_client, workspace, django_assert_max_num_queries
):
    loan = make_loan(workspace, emi_amount=Decimal("1080"))  # 100 installments
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(f"{URL}/{loan.id}/schedule"))) == 100


def test_the_tenure_is_returned_as_stated(auth_client):
    data = data_of(auth_client.post(URL, terms(tenure_months=60), format="json"))
    assert data["tenure_months"] == 60
    # 1,08,000 at 9,000 a month is still 12 EMIs: nothing is recalculated from the tenure
    assert data["remaining_installments"] == 12


def test_the_tenure_cannot_be_changed_after_a_payment(auth_client):
    loan = data_of(auth_client.post(URL, terms(), format="json"))
    auth_client.post(
        f"{URL}/{loan['id']}/payments",
        {"kind": "EMI", "installment_number": 1, "paid_on": str(today())},
        format="json",
    )
    response = auth_client.patch(f"{URL}/{loan['id']}", {"tenure_months": 24}, format="json")
    assert response.status_code == 400
    assert set(response.json()["error"]["details"]) == {"tenure_months"}


def test_loans_added_before_tenure_existed_fall_back_to_the_schedule(auth_client, workspace, user):
    from .helpers import make_loan

    loan = make_loan(workspace, user, tenure_months=None)
    data = data_of(auth_client.get(f"{URL}/{loan.pk}"))
    assert data["tenure_months"] is not None


@pytest.mark.parametrize(("total_interest", "last"), [(5500, 8500), (6500, 9500)])
def test_the_last_emi_settles_the_difference_within_the_stated_tenure(
    auth_client, total_interest, last
):
    # 1,07,500 or 1,08,500 at 9,000 a month over 12 months: 11 EMIs of 9,000, then the rest.
    data = data_of(auth_client.post(URL, terms(total_interest=total_interest), format="json"))
    assert data["remaining_installments"] == 12
    rows = data_of(auth_client.get(f"{URL}/{data['id']}/schedule"))
    assert [row["total"] for row in rows[:-1]] == [9000] * 11
    assert rows[-1]["total"] == last


def test_a_part_repaid_loan_on_plan_keeps_the_larger_last_emi(auth_client):
    # Total 1,08,500 over 12: the plan ends with 9,500. With 4 EMIs left, 36,500 is still owed.
    data = data_of(
        auth_client.post(URL, terms(total_interest=6500, outstanding_amount=36500), format="json")
    )
    rows = data_of(auth_client.get(f"{URL}/{data['id']}/schedule"))
    assert [row["total"] for row in rows] == [9000, 9000, 9000, 9500]


# ── correcting the terms before the first payment ───────────────────────────


def test_terms_are_editable_until_the_first_payment(auth_client, workspace, user):
    loan = make_loan(workspace)
    assert data_of(auth_client.get(f"{URL}/{loan.id}"))["terms_editable"] is True
    services.pay_emi(loan, user=user, installment_number=1, paid_on=today())
    assert data_of(auth_client.get(f"{URL}/{loan.id}"))["terms_editable"] is False


def test_correcting_the_terms_rebuilds_the_schedule(auth_client):
    loan = data_of(auth_client.post(URL, terms(), format="json"))
    new_due = today() + timedelta(days=9)
    response = auth_client.patch(
        f"{URL}/{loan['id']}",
        {
            "name": "Fixed",
            "total_interest": 6500,
            "emi_amount": 9000,
            "tenure_months": 12,
            "next_due_date": str(new_due),
        },
        format="json",
    )
    assert response.status_code == 200
    data = data_of(response)
    # a loan entered as just started keeps owing its whole new total
    assert data["name"] == "Fixed" and data["outstanding_amount"] == 108500
    assert data["next_due_date"] == str(new_due) and data["remaining_installments"] == 12
    rows = data_of(auth_client.get(f"{URL}/{loan['id']}/schedule"))
    assert [row["number"] for row in rows] == list(range(1, 13))
    assert rows[-1]["total"] == 9500 and rows[-1]["balance_after"] == 0
    assert Loan.objects.get(pk=loan["id"]).due_day == new_due.day


def test_a_part_repaid_balance_is_kept_unless_changed(auth_client):
    loan = data_of(auth_client.post(URL, terms(outstanding_amount=54000), format="json"))
    data = data_of(auth_client.patch(f"{URL}/{loan['id']}", {"emi_amount": 6000}, format="json"))
    assert data["outstanding_amount"] == 54000 and data["remaining_installments"] == 9
    data = data_of(
        auth_client.patch(f"{URL}/{loan['id']}", {"outstanding_amount": None}, format="json")
    )
    assert data["outstanding_amount"] == 108000


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"outstanding_amount": 200000}, "outstanding_amount"),
        ({"next_due_date": "2000-01-01"}, "next_due_date"),
        ({"emi_amount": 1}, "emi_amount"),
        ({"tenure_months": 0}, "tenure_months"),
    ],
)
def test_corrected_terms_are_checked_like_new_ones(auth_client, change, field):
    loan = data_of(auth_client.post(URL, terms(), format="json"))
    response = auth_client.patch(f"{URL}/{loan['id']}", change, format="json")
    assert response.status_code == 400
    assert field in response.json()["error"]["details"]
    assert len(data_of(auth_client.get(f"{URL}/{loan['id']}/schedule"))) == 12  # untouched


def test_a_payment_recorded_meanwhile_stops_the_rebuild(workspace, user):
    from apps.common.exceptions import Conflict

    loan = make_loan(workspace, user)
    services.pay_emi(loan, user=user, installment_number=1, paid_on=today())
    with pytest.raises(Conflict):
        services.update_loan_terms(
            loan,
            first_due_date=today(),
            loan_amount=Decimal("1000"),
            service_charge=Decimal("0"),
            total_interest=Decimal("0"),
            emi_amount=Decimal("100"),
            tenure_months=10,
            outstanding_amount=Decimal("1000"),
            start_date=today(),
        )
    assert loan.installments.count() == 12


# ── EMIs already paid when the loan is added ────────────────────────────────


def test_emis_paid_before_adding_are_listed_as_paid(auth_client):
    next_due = today() + timedelta(days=5)
    data = data_of(
        auth_client.post(
            URL,
            terms(installments_paid=3, outstanding_amount=81000, next_due_date=str(next_due)),
            format="json",
        )
    )
    assert data["remaining_installments"] == 9 and data["next_installment_number"] == 4
    assert data["next_due_date"] == str(next_due) and data["terms_editable"] is True
    rows = data_of(auth_client.get(f"{URL}/{data['id']}/schedule"))
    assert [row["number"] for row in rows] == list(range(1, 13))
    assert [row["status"] for row in rows[:3]] == ["Paid"] * 3
    assert rows[2]["balance_after"] == 81000 and rows[3]["status"] != "Paid"
    assert rows[0]["due_date"] < rows[2]["due_date"] < str(next_due)


def test_a_balance_off_plan_lands_on_the_latest_paid_emi(auth_client):
    data = data_of(
        auth_client.post(URL, terms(installments_paid=3, outstanding_amount=80000), format="json")
    )
    rows = data_of(auth_client.get(f"{URL}/{data['id']}/schedule"))
    assert [row["total"] for row in rows[:3]] == [9000, 9000, 10000]


def test_a_balance_too_high_for_the_emis_paid_is_refused(auth_client):
    response = auth_client.post(
        URL, terms(installments_paid=3, outstanding_amount=95000), format="json"
    )
    assert response.status_code == 400
    assert "outstanding_amount" in response.json()["error"]["details"]


def test_every_emi_paid_is_refused(auth_client):
    response = auth_client.post(
        URL, terms(installments_paid=12, outstanding_amount=1), format="json"
    )
    assert "installments_paid" in response.json()["error"]["details"]


def test_correcting_the_emis_paid_rebuilds_the_history(auth_client):
    loan = data_of(auth_client.post(URL, terms(), format="json"))
    data = data_of(
        auth_client.patch(
            f"{URL}/{loan['id']}",
            {"installments_paid": 2, "outstanding_amount": 90000},
            format="json",
        )
    )
    assert data["next_installment_number"] == 3 and data["remaining_installments"] == 10


def test_advance_credit_lowers_the_next_emi(auth_client):
    # 3 EMIs plus 2,000 towards the 4th: the paid ones are plain EMIs, the 4th is 7,000.
    data = data_of(
        auth_client.post(
            URL,
            terms(installments_paid=3, outstanding_amount=79000, paid_in_advance=True),
            format="json",
        )
    )
    rows = data_of(auth_client.get(f"{URL}/{data['id']}/schedule"))
    assert [row["total"] for row in rows[:5]] == [9000, 9000, 9000, 7000, 9000]
    assert rows[2]["balance_after"] == 81000 and rows[3]["balance_after"] == 72000
    assert data["next_installment_amount"] == 7000 and data["outstanding_amount"] == 79000


def test_advance_credit_of_a_whole_emi_is_refused(auth_client):
    response = auth_client.post(
        URL,
        terms(installments_paid=3, outstanding_amount=70000, paid_in_advance=True),
        format="json",
    )
    assert response.status_code == 400
