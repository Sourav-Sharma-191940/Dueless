from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.loans.rules import (
    MAX_INSTALLMENTS,
    ScheduleError,
    build_schedule,
    emi_for_count,
    installment_status,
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
