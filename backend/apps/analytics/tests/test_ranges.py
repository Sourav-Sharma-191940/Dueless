from datetime import date

import pytest

from apps.analytics import ranges
from apps.analytics.ranges import Period, RangeError
from apps.analytics.selectors import percent_change

TODAY = date(2026, 11, 15)


@pytest.mark.parametrize(
    ("key", "start", "end"),
    [
        ("this_month", date(2026, 11, 1), date(2026, 11, 15)),
        ("last_month", date(2026, 10, 1), date(2026, 10, 31)),
        ("last_3_months", date(2026, 9, 1), date(2026, 11, 15)),
        ("last_6_months", date(2026, 6, 1), date(2026, 11, 15)),
        ("this_year", date(2026, 1, 1), date(2026, 11, 15)),
    ],
)
def test_named_ranges(key, start, end):
    assert ranges.resolve(key, TODAY) == Period(start, end)


def test_last_month_in_january_is_december_of_the_year_before():
    assert ranges.resolve("last_month", date(2027, 1, 20)) == Period(
        date(2026, 12, 1), date(2026, 12, 31)
    )


def test_last_month_handles_short_months():
    assert ranges.resolve("last_month", date(2028, 3, 10)) == Period(
        date(2028, 2, 1), date(2028, 2, 29)
    )


def test_custom_range():
    assert ranges.resolve("custom", TODAY, date(2026, 3, 5), date(2026, 4, 9)) == Period(
        date(2026, 3, 5), date(2026, 4, 9)
    )


@pytest.mark.parametrize(
    ("date_from", "date_to", "message"),
    [
        (None, None, "start and an end"),
        (date(2026, 3, 1), None, "start and an end"),
        (date(2026, 4, 1), date(2026, 3, 1), "on or after"),
        (date(2025, 1, 1), date(2026, 3, 1), "one year"),
    ],
)
def test_bad_custom_ranges(date_from, date_to, message):
    with pytest.raises(RangeError, match=message):
        ranges.resolve("custom", TODAY, date_from, date_to)


def test_a_full_year_is_allowed_but_not_a_day_more():
    assert ranges.resolve("custom", TODAY, date(2026, 1, 1), date(2026, 12, 31)).days == 365
    assert ranges.resolve("custom", TODAY, date(2024, 1, 1), date(2024, 12, 31)).days == 366
    with pytest.raises(RangeError):
        ranges.resolve("custom", TODAY, date(2024, 1, 1), date(2025, 1, 1))


def test_unknown_range_is_refused():
    with pytest.raises(RangeError):
        ranges.resolve("last_decade", TODAY)


def test_a_custom_range_compares_with_the_same_length_just_before():
    period = ranges.resolve("custom", TODAY, date(2026, 9, 1), date(2026, 11, 15))  # 76 days
    earlier = ranges.previous(period)
    assert earlier.days == period.days
    assert earlier.end == date(2026, 8, 31)


@pytest.mark.parametrize(
    ("key", "start", "end"),
    [
        ("this_month", date(2026, 10, 1), date(2026, 10, 15)),  # the same days of last month
        ("last_month", date(2026, 9, 1), date(2026, 9, 30)),  # the whole month before
        ("last_3_months", date(2026, 6, 1), date(2026, 8, 15)),
        ("last_6_months", date(2025, 12, 1), date(2026, 5, 15)),
        ("this_year", date(2025, 1, 1), date(2025, 11, 15)),  # last year over the same dates
    ],
)
def test_calendar_ranges_compare_with_the_matching_earlier_calendar_stretch(key, start, end):
    earlier = ranges.previous(ranges.resolve(key, TODAY))
    assert (earlier.start, earlier.end) == (start, end)


def test_the_comparison_clamps_to_a_shorter_month():
    earlier = ranges.previous(ranges.resolve("this_month", date(2026, 3, 31)))
    assert (earlier.start, earlier.end) == (date(2026, 2, 1), date(2026, 2, 28))


def test_the_comparison_for_january_reaches_back_into_december():
    earlier = ranges.previous(ranges.resolve("this_month", date(2027, 1, 20)))
    assert (earlier.start, earlier.end) == (date(2026, 12, 1), date(2026, 12, 20))


def test_month_starts_cover_every_month_across_a_year_end():
    assert ranges.month_starts(date(2026, 11, 20), date(2027, 2, 3)) == [
        date(2026, 11, 1),
        date(2026, 12, 1),
        date(2027, 1, 1),
        date(2027, 2, 1),
    ]


def test_labels():
    assert ranges.month_label(date(2026, 6, 1)) == "Jun"
    assert ranges.month_label(date(2026, 6, 1), with_year=True) == "Jun 26"
    assert ranges.period_label(Period(date(2025, 12, 1), date(2026, 5, 31))) == "Dec 2025–May 2026"
    assert ranges.period_label(Period(date(2026, 5, 1), date(2026, 5, 31))) == "May 2026"


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [
        (120, 100, 20.0),
        (80, 100, -20.0),
        (100, 100, 0.0),
        (50, 0, None),  # a rise from nothing is not a percentage
        (0, 0, None),
        (-50, -100, 50.0),  # savings can be negative: less of a deficit is an improvement
    ],
)
def test_percent_change(current, previous, expected):
    from decimal import Decimal

    assert percent_change(Decimal(current), Decimal(previous)) == expected
