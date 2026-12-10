from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.common.exceptions import Conflict
from apps.loans import services
from apps.loans.models import LoanPayment

from .helpers import URL, as_role, data_of, make_loan, today

pytestmark = pytest.mark.django_db

D = Decimal


def pay(client, loan, kind="EMI", **fields):
    body = {"kind": kind, "paid_on": str(today()), **fields}
    return client.post(f"{URL}/{loan.id}/payments", body, format="json")


def emi(client, loan, number=1, **extra):
    return pay(client, loan, "EMI", installment_number=number, **extra)


def part(client, loan, amount, mode="reduce_tenure", expected=None, **extra):
    expected = loan.outstanding_amount if expected is None else expected
    return pay(
        client,
        loan,
        "Part payment",
        amount=amount,
        mode=mode,
        expected_outstanding=float(expected),
        **extra,
    )


def full(client, loan, expected=None, **extra):
    expected = loan.outstanding_amount if expected is None else expected
    return pay(client, loan, "Full prepayment", expected_outstanding=float(expected), **extra)


def unpaid(loan):
    return list(loan.installments.filter(paid_on__isnull=True).order_by("number"))


# ── scheduled EMI ───────────────────────────────────────────────────────────


def test_an_emi_payment_pays_the_next_installment_and_lowers_the_balance(
    auth_client, workspace, user
):
    loan = make_loan(workspace, user)
    first = loan.installments.get(number=1)
    response = emi(auth_client, loan, payment_method="UPI", reference="UTR1", notes="on time")
    assert response.status_code == 201
    data = data_of(response)
    first.refresh_from_db()
    assert first.paid_on == today()
    assert data["outstanding_amount"] == 99000  # exactly one EMI off, no interest split
    assert data["next_installment_number"] == 2
    assert data["remaining_installments"] == 11
    assert data["progress"] == 8
    payment = LoanPayment.objects.get(loan=loan)
    assert (payment.kind, payment.amount, payment.fee, payment.installment_id) == (
        "EMI",
        D("9000"),
        D("0"),
        first.id,
    )
    assert (payment.payment_method, payment.reference, payment.notes) == ("UPI", "UTR1", "on time")
    assert payment.outstanding_after == D("99000") and payment.created_by_id == user.id


def test_the_payment_history_lists_newest_first(auth_client, workspace):
    loan = make_loan(workspace)
    emi(auth_client, loan, 1, paid_on=str(today() - timedelta(days=30)))
    emi(auth_client, loan, 2)
    rows = data_of(auth_client.get(f"{URL}/{loan.id}/payments"))
    assert [(r["kind"], r["installment_number"]) for r in rows] == [("EMI", 2), ("EMI", 1)]
    assert rows[0]["outstanding_after"] == 90000


def test_paying_the_same_installment_twice_is_a_conflict_and_changes_nothing(
    auth_client, workspace
):
    loan = make_loan(workspace)
    assert emi(auth_client, loan).status_code == 201
    again = emi(auth_client, loan)
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"
    assert LoanPayment.objects.filter(loan=loan).count() == 1
    loan.refresh_from_db()
    assert loan.outstanding_amount == D("99000")


def test_skipping_ahead_is_refused(auth_client, workspace):
    loan = make_loan(workspace)
    assert emi(auth_client, loan, 3).status_code == 409
    assert LoanPayment.objects.count() == 0


def test_an_emi_needs_its_installment_number_and_takes_no_fee(auth_client, workspace):
    loan = make_loan(workspace)
    missing = pay(auth_client, loan, "EMI")
    assert "installment_number" in missing.json()["error"]["details"]
    fee = emi(auth_client, loan, fee=100)
    assert "fee" in fee.json()["error"]["details"]


def test_the_last_emi_closes_the_loan(auth_client, workspace):
    loan = make_loan(workspace, total_interest=D("0"), service_charge=D("0"), emi_amount=D("50000"))
    emi(auth_client, loan, 1)
    data = data_of(emi(auth_client, loan, 2))
    assert data["status"] == "Closed" and data["outstanding_amount"] == 0
    assert data["next_due_date"] is None and data["remaining_installments"] == 0
    assert data["progress"] == 100
    assert emi(auth_client, loan, 3).status_code == 409


def test_a_payment_date_in_the_future_is_rejected(auth_client, workspace):
    loan = make_loan(workspace)
    response = emi(auth_client, loan, paid_on=str(today() + timedelta(days=3)))
    assert "paid_on" in response.json()["error"]["details"]


def test_unknown_kind_is_rejected(auth_client, workspace):
    loan = make_loan(workspace)
    assert "kind" in pay(auth_client, loan, "Refund").json()["error"]["details"]


# ── part payment ────────────────────────────────────────────────────────────


def test_a_part_payment_that_shortens_the_loan_keeps_the_emi(auth_client, workspace):
    loan = make_loan(workspace)
    response = part(auth_client, loan, 18000, "reduce_tenure")
    assert response.status_code == 201
    data = data_of(response)
    assert data["outstanding_amount"] == 90000
    assert data["emi_amount"] == 9000
    assert data["remaining_installments"] == 10  # two EMIs' worth went in one go
    assert data["next_installment_number"] == 1  # the next EMI is still the next one
    assert all(i.total == D("9000") for i in unpaid(loan))
    assert unpaid(loan)[-1].balance_after == 0
    payment = LoanPayment.objects.get(loan=loan)
    assert (payment.kind, payment.amount, payment.outstanding_after) == (
        "Part payment",
        D("18000"),
        D("90000"),
    )


def test_a_part_payment_that_lowers_the_emi_keeps_the_number_of_installments(
    auth_client, workspace
):
    loan = make_loan(workspace)
    data = data_of(part(auth_client, loan, 18000, "reduce_emi"))
    assert data["outstanding_amount"] == 90000
    assert data["remaining_installments"] == 12
    assert data["emi_amount"] == 7500  # 90,000 over 12
    assert all(i.total == D("7500") for i in unpaid(loan))


def test_reducing_the_emi_when_it_does_not_divide_evenly_still_clears_the_balance(
    auth_client, workspace
):
    loan = make_loan(workspace)
    data = data_of(part(auth_client, loan, 8000, "reduce_emi"))  # 1,00,000 over 12
    rows = unpaid(loan)
    assert len(rows) <= 12
    assert sum(i.total for i in rows) == D("100000")
    assert rows[0].total == D(str(data["emi_amount"])) == D("8333.34")
    assert rows[-1].balance_after == 0


def test_a_part_payment_keeps_paid_installments_and_continues_the_numbering(auth_client, workspace):
    loan = make_loan(workspace)
    emi(auth_client, loan, 1)
    emi(auth_client, loan, 2)
    loan.refresh_from_db()
    due_of_third = loan.installments.get(number=3).due_date
    data = data_of(part(auth_client, loan, 18000, "reduce_tenure"))
    assert data["outstanding_amount"] == 72000
    assert data["next_installment_number"] == 3 and data["next_due_date"] == str(due_of_third)
    assert [i.number for i in unpaid(loan)] == list(range(3, 11))  # 8 installments left
    assert loan.installments.filter(paid_on__isnull=False).count() == 2


def test_rebuilt_installments_keep_the_loans_day_of_the_month(auth_client, workspace):
    loan = make_loan(workspace, first_due_date=date(2030, 1, 31))
    part(auth_client, loan, 9000, "reduce_tenure")
    days = [i.due_date.day for i in unpaid(loan)][:4]
    assert days == [31, 28, 31, 30]


def test_the_fee_on_a_part_payment_is_recorded_but_does_not_reduce_the_loan(auth_client, workspace):
    loan = make_loan(workspace)
    data = data_of(part(auth_client, loan, 18000, fee=450))
    assert data["outstanding_amount"] == 90000  # not 89,550
    assert data["fees_paid"] == 450
    assert LoanPayment.objects.get(loan=loan).fee == D("450")


def test_fees_add_up_across_payments(auth_client, workspace):
    loan = make_loan(workspace)
    part(auth_client, loan, 9000, fee=100)
    loan.refresh_from_db()
    data = data_of(part(auth_client, loan, 9000, fee=250))
    assert data["fees_paid"] == 350


@pytest.mark.parametrize("amount", [108000, 200000])
def test_a_part_payment_that_clears_everything_must_be_a_full_prepayment(
    auth_client, workspace, amount
):
    loan = make_loan(workspace)
    response = part(auth_client, loan, amount)
    assert response.status_code == 400 and "amount" in response.json()["error"]["details"]
    assert LoanPayment.objects.count() == 0


def test_a_part_payment_needs_its_amount_mode_and_expected_balance(auth_client, workspace):
    loan = make_loan(workspace)
    response = pay(auth_client, loan, "Part payment")
    assert set(response.json()["error"]["details"]) == {"amount", "mode", "expected_outstanding"}


@pytest.mark.parametrize("amount", [0, -5])
def test_a_part_payment_must_be_positive(auth_client, workspace, amount):
    loan = make_loan(workspace)
    assert "amount" in part(auth_client, loan, amount).json()["error"]["details"]


def test_an_unknown_mode_is_rejected(auth_client, workspace):
    loan = make_loan(workspace)
    assert "mode" in part(auth_client, loan, 1000, mode="shrink").json()["error"]["details"]


def test_a_stale_balance_is_a_conflict_and_changes_nothing(auth_client, workspace):
    loan = make_loan(workspace)
    assert part(auth_client, loan, 18000).status_code == 201
    again = part(auth_client, loan, 18000, expected=D("108000"))  # a double click
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"
    loan.refresh_from_db()
    assert loan.outstanding_amount == D("90000")
    assert LoanPayment.objects.count() == 1


# ── full prepayment ─────────────────────────────────────────────────────────


def test_a_full_prepayment_closes_the_loan_and_removes_the_remaining_installments(
    auth_client, workspace
):
    loan = make_loan(workspace)
    emi(auth_client, loan, 1)
    loan.refresh_from_db()
    response = full(auth_client, loan, fee=1800, payment_method="Bank transfer", reference="FC-77")
    assert response.status_code == 201
    data = data_of(response)
    assert data["status"] == "Closed" and data["outstanding_amount"] == 0
    assert data["remaining_installments"] == 0 and data["next_due_date"] is None
    assert data["progress"] == 100 and data["fees_paid"] == 1800
    assert loan.installments.count() == 1  # only the paid one is left
    payment = LoanPayment.objects.filter(loan=loan, kind="Full prepayment").get()
    assert (payment.amount, payment.fee, payment.outstanding_after) == (
        D("99000"),
        D("1800"),
        D("0"),
    )
    assert payment.reference == "FC-77"


def test_a_full_prepayment_on_an_untouched_loan_leaves_no_installments(auth_client, workspace):
    loan = make_loan(workspace)
    data = data_of(full(auth_client, loan))
    assert data["status"] == "Closed" and data["end_date"] is None
    assert data["tenure_months"] == 12  # the stated term stays
    assert loan.installments.count() == 0


def test_a_closed_loan_takes_no_more_payments(auth_client, workspace):
    loan = make_loan(workspace)
    full(auth_client, loan)
    loan.refresh_from_db()
    assert full(auth_client, loan, expected=D("0")).status_code == 409
    assert (
        part(auth_client, loan, 100, expected=D("0")).status_code == 400
    )  # nothing left to part-pay
    assert emi(auth_client, loan, 1).status_code == 409
    assert LoanPayment.objects.filter(loan=loan).count() == 1


def test_a_full_prepayment_with_a_stale_balance_is_refused(auth_client, workspace):
    loan = make_loan(workspace)
    emi(auth_client, loan, 1)
    stale = full(auth_client, loan, expected=D("108000"))
    assert stale.status_code == 409
    loan.refresh_from_db()
    assert loan.outstanding_amount == D("99000")


def test_a_full_prepayment_needs_the_expected_balance(auth_client, workspace):
    loan = make_loan(workspace)
    assert (
        "expected_outstanding"
        in pay(auth_client, loan, "Full prepayment").json()["error"]["details"]
    )


# ── concurrency guard ───────────────────────────────────────────────────────


def test_the_service_refuses_a_second_payment_for_the_same_installment(workspace, user):
    loan = make_loan(workspace, user)
    services.pay_emi(loan, user=user, installment_number=1, paid_on=today())
    with pytest.raises(Conflict):
        services.pay_emi(loan, user=user, installment_number=1, paid_on=today())


# ── roles ───────────────────────────────────────────────────────────────────


def test_a_viewer_cannot_record_payments(auth_client, family, user, other_user, make_member):
    loan = make_loan(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    body = {"kind": "EMI", "installment_number": 1, "paid_on": str(today())}
    assert (
        auth_client.post(f"{URL}/{loan.id}/payments", body, format="json", **headers).status_code
        == 403
    )


def test_a_member_cannot_pay_someone_elses_loan_but_an_admin_can(
    auth_client, family, user, other_user, make_member
):
    loan = make_loan(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "member")
    body = {"kind": "EMI", "installment_number": 1, "paid_on": str(today())}
    assert (
        auth_client.post(f"{URL}/{loan.id}/payments", body, format="json", **headers).status_code
        == 403
    )
    from apps.workspaces.models import WorkspaceMember

    WorkspaceMember.objects.filter(workspace=family, user=other_user).update(role="admin")
    assert (
        auth_client.post(f"{URL}/{loan.id}/payments", body, format="json", **headers).status_code
        == 201
    )


# ── query counts ────────────────────────────────────────────────────────────


def test_the_payment_history_is_one_query_however_long(
    auth_client, workspace, django_assert_max_num_queries
):
    loan = make_loan(workspace, emi_amount=D("1080"))
    for number in range(1, 16):
        emi(auth_client, loan, number)
    with django_assert_max_num_queries(8):
        assert len(data_of(auth_client.get(f"{URL}/{loan.id}/payments"))) == 15


def test_several_emis_can_be_paid_in_advance(auth_client, workspace):
    loan = make_loan(workspace)
    response = pay(auth_client, loan, installment_number=1, installment_count=3)
    assert response.status_code == 201
    data = data_of(response)
    assert data["next_installment_number"] == 4 and data["remaining_installments"] == 9
    assert data["outstanding_amount"] == 108000 - 3 * 9000
    assert loan.payments.filter(kind="EMI").count() == 3


def test_paying_more_emis_than_are_left_is_refused(auth_client, workspace):
    loan = make_loan(workspace)
    response = pay(auth_client, loan, installment_number=1, installment_count=13)
    assert response.status_code == 400
    assert "installment_count" in response.json()["error"]["details"]
    assert loan.payments.count() == 0


def test_only_emis_are_paid_by_count(auth_client, workspace):
    loan = make_loan(workspace)
    response = pay(
        auth_client, loan, "Full prepayment", expected_outstanding=108000, installment_count=2
    )
    assert response.status_code == 400
