from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.loans.rules import (
    MAX_INSTALLMENTS,
    ScheduleError,
    build_schedule,
    emi_for_count,
    installment_status,
    planned_last_emi,
)

D = Decimal


def test_the_schedule_splits_what_is_owed_into_emis_with_no_interest_added():
    plan = build_schedule(D("108000"), D("9000"), date(2026, 1, 15), 15)
    assert len(plan) == 12
    assert all(row.total == D("9000") for row in plan)
    assert sum(row.total for row in plan) == D("108000")  # nothing added on top
    assert plan[0].balance_after == D("99000")
    assert plan[-1].balance_after == D("0.00")


def test_the_last_installment_is_the_remainder():
    plan = build_schedule(D("100000"), D("9000"), date(2026, 1, 15), 15)
    assert len(plan) == 12
    assert [row.total for row in plan[:-1]] == [D("9000")] * 11
    assert plan[-1].total == D("1000")
    assert plan[-1].balance_after == D("0.00")


@pytest.mark.parametrize(
    ("total", "emi", "tenure", "last"),
    [
        ("592740", "16465", 36, "16465"),  # divides evenly
        ("592715", "16465", 36, "16440"),  # lender rounded the EMI up: last is smaller
        ("592790", "16465", 36, "16515"),  # rounded down: last is larger
        ("592740", "20000", 36, None),  # tenure too long for this EMI
        ("592740", "1000", 36, None),  # far too short: not rounding, figures disagree
        ("32929", "16465", 2, "16464"),
        ("49395", "16465", 2, None),  # last would be exactly 2 EMIs
        ("5000", "5000", 1, "5000"),
    ],
)
def test_planned_last_emi_is_what_the_other_emis_leave(total, emi, tenure, last):
    assert planned_last_emi(D(total), D(emi), tenure) == (D(last) if last else None)


def test_no_tenure_means_no_planned_last_emi():
    assert planned_last_emi(D("1000"), D("100"), None) is None


@pytest.mark.parametrize("last", ["16440", "16515"])
def test_the_lenders_last_emi_ends_the_schedule_at_the_stated_tenure(last):
    total = D("16465") * 35 + D(last)
    plan = build_schedule(total, D("16465"), date(2026, 1, 5), 5, last=D(last))
    assert len(plan) == 36
    assert [row.total for row in plan[:-1]] == [D("16465")] * 35
    assert plan[-1].total == D(last)
    assert plan[-1].balance_after == 0


def test_a_few_rupees_left_over_do_not_become_an_extra_tiny_emi():
    # Without the lender's last EMI, ₹50 over 36 EMIs used to make a 37th installment of ₹50.
    total = D("16465") * 36 + D("50")
    plan = build_schedule(total, D("16465"), date(2026, 1, 5), 5, last=D("16515"))
    assert len(plan) == 36
    assert build_schedule(total, D("16465"), date(2026, 1, 5), 5)[-1].total == D("50")


def test_a_part_repaid_loan_still_on_plan_keeps_its_last_emi():
    owed = D("16465") * 10 + D("16440")  # 11 EMIs left
    plan = build_schedule(owed, D("16465"), date(2026, 1, 5), 5, start_number=26, last=D("16440"))
    assert [row.number for row in (plan[0], plan[-1])] == [26, 36]
    assert plan[-1].total == D("16440")


def test_off_plan_balances_fall_back_to_the_remainder():
    plan = build_schedule(D("100000"), D("9000"), date(2026, 1, 15), 15, last=D("8500"))
    assert len(plan) == 12
    assert plan[-1].total == D("1000")


def test_an_emi_larger_than_the_balance_makes_one_installment():
    plan = build_schedule(D("500"), D("9000"), date(2026, 1, 15), 15)
    assert [(row.total, row.balance_after) for row in plan] == [(D("500"), D("0"))]


def test_nothing_owed_means_no_installments():
    assert build_schedule(D("0"), D("9000"), date(2026, 1, 15), 15) == []


def test_installments_can_continue_numbering_from_a_later_number():
    plan = build_schedule(D("3000"), D("1000"), date(2026, 1, 1), 1, start_number=7)
    assert [row.number for row in plan] == [7, 8, 9]


def test_due_dates_keep_their_day_of_the_month_through_short_months():
    plan = build_schedule(D("4000"), D("1000"), date(2026, 1, 31), 31)
    assert [row.due_date for row in plan] == [
        date(2026, 1, 31),
        date(2026, 2, 28),
        date(2026, 3, 31),
        date(2026, 4, 30),
    ]


def test_a_schedule_that_would_run_past_the_cap_is_refused():
    with pytest.raises(ScheduleError, match="40 years"):
        build_schedule(D("100000"), D("100"), date(2026, 1, 1), 1)  # 1,000 installments


def test_the_cap_itself_is_allowed():
    plan = build_schedule(D(MAX_INSTALLMENTS), D("1"), date(2026, 1, 1), 1)
    assert len(plan) == MAX_INSTALLMENTS


@pytest.mark.parametrize(("owed", "count"), [("90000", 12), ("100000", 7), ("1", 3), ("0.05", 3)])
def test_emi_for_count_clears_the_balance_in_at_most_that_many_installments(owed, count):
    emi = emi_for_count(D(owed), count)
    plan = build_schedule(D(owed), emi, date(2026, 1, 1), 1)
    assert 1 <= len(plan) <= count
    assert sum(row.total for row in plan) == D(owed)


def test_emi_for_count_rounds_up_to_the_paisa():
    assert emi_for_count(D("100"), 3) == D("33.34")


@pytest.mark.parametrize(
    ("paid_on", "offset_days", "expected"),
    [
        (date(2026, 1, 1), 30, "Paid"),
        (None, -1, "Overdue"),
        (None, 0, "Due soon"),
        (None, 7, "Due soon"),
        (None, 8, "Upcoming"),
    ],
)
def test_installment_status_is_derived_from_dates(paid_on, offset_days, expected):
    today = date(2026, 10, 10)
    assert installment_status(paid_on, today + timedelta(days=offset_days), today) == expected
