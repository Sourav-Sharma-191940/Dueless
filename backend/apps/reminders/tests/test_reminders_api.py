from datetime import date, time, timedelta

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.reminders.models import Reminder
from apps.reminders.rules import reminder_status

URL = "/api/v1/reminders"
pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def make_reminder(workspace, user=None, **overrides) -> Reminder:
    due = overrides.pop("due_date", today() + timedelta(days=3))
    fields = {
        "title": "Pay electricity bill",
        "category": "Bills & Payments",
        "created_by": user,
        **overrides,
    }
    return Reminder.objects.create(workspace=workspace, due_date=due, anchor_day=due.day, **fields)


def payload(**overrides) -> dict:
    return {
        "title": "Renew car insurance",
        "description": "Compare quotes first",
        "related": "Insurance",
        "category": "Documents",
        "due_date": str(today() + timedelta(days=20)),
        "due_time": "11:30",
        "priority": "High",
        "repeat": "Yearly",
        "notification": "7 days before",
        "enabled": True,
        "notes": "",
        **overrides,
    }


def data_of(response):
    return response.json()["data"]


# ── derived status (no database) ────────────────────────────────────────────

TODAY = date(2026, 10, 10)


@pytest.mark.parametrize(
    ("completed", "snoozed", "offset", "expected"),
    [
        (date(2026, 10, 1), None, -5, "Completed"),
        (date(2026, 10, 1), date(2026, 10, 20), 5, "Completed"),  # done beats snoozed
        (None, date(2026, 10, 11), -3, "Snoozed"),  # snoozing hides an overdue reminder
        (None, date(2026, 10, 10), -3, "Overdue"),  # the snooze has run out today
        (None, date(2026, 10, 9), 0, "Due today"),
        (None, None, -1, "Overdue"),
        (None, None, 0, "Due today"),
        (None, None, 1, "Upcoming"),
        (None, None, 7, "Upcoming"),
        (None, None, 8, "Pending"),
    ],
)
def test_status_is_derived(completed, snoozed, offset, expected):
    assert reminder_status(completed, snoozed, TODAY + timedelta(days=offset), TODAY) == expected


# ── create / read / update / delete ─────────────────────────────────────────


def test_create_returns_the_record_with_a_derived_status(auth_client, workspace, user):
    response = auth_client.post(URL, payload(), format="json")
    assert response.status_code == 201
    data = data_of(response)
    reminder = Reminder.objects.get(pk=data["id"])
    assert reminder.workspace_id == workspace.id and reminder.created_by_id == user.id
    assert data["status"] == "Pending" and data["due_time"] == "11:30"
    assert reminder.due_time == time(11, 30) and reminder.anchor_day == reminder.due_date.day


def test_a_reminder_without_a_time_is_all_day(auth_client):
    data = data_of(auth_client.post(URL, payload(due_time=None), format="json"))
    assert data["due_time"] is None


def test_optional_fields_default_sensibly(auth_client):
    minimal = {"title": "Call bank", "category": "Personal", "due_date": str(today())}
    data = data_of(auth_client.post(URL, minimal, format="json"))
    assert (data["priority"], data["repeat"], data["notification"]) == (
        "Medium",
        "Does not repeat",
        "1 day before",
    )
    assert data["enabled"] is True and data["status"] == "Due today"


def test_a_client_cannot_choose_the_workspace_owner_or_completion(
    auth_client, workspace, other_workspace, other_user
):
    response = auth_client.post(
        URL,
        payload(
            workspace=str(other_workspace.id),
            created_by=str(other_user.id),
            completed_on="2020-01-01",
            snoozed_until="2999-01-01",
        ),
        format="json",
    )
    reminder = Reminder.objects.get(pk=data_of(response)["id"])
    assert reminder.workspace_id == workspace.id and reminder.created_by_id != other_user.id
    assert reminder.completed_on is None and reminder.snoozed_until is None


def test_required_fields_are_reported(auth_client):
    response = auth_client.post(URL, {}, format="json")
    assert set(response.json()["error"]["details"]) == {"title", "category", "due_date"}


@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"category": "Fun"}, "category"),
        ({"priority": "Urgent"}, "priority"),
        ({"repeat": "Hourly"}, "repeat"),
        ({"notification": "Never"}, "notification"),
        ({"due_date": "5/11/2026"}, "due_date"),
        ({"due_time": "25:99"}, "due_time"),
        ({"title": "   "}, "title"),
    ],
)
def test_bad_input_is_rejected(auth_client, override, field):
    response = auth_client.post(URL, payload(**override), format="json")
    assert response.status_code == 400 and field in response.json()["error"]["details"]


def test_moving_the_date_clears_a_snooze_and_moves_the_anchor(auth_client, workspace, user):
    reminder = make_reminder(workspace, user, due_date=date(2030, 1, 31))
    auth_client.post(f"{URL}/{reminder.id}/snooze", {"days": 5}, format="json")
    auth_client.patch(f"{URL}/{reminder.id}", {"due_date": "2030-03-15"}, format="json")
    reminder.refresh_from_db()
    assert reminder.snoozed_until is None and reminder.anchor_day == 15


def test_update_and_delete(auth_client, workspace, user):
    reminder = make_reminder(workspace, user)
    patched = auth_client.patch(
        f"{URL}/{reminder.id}", {"priority": "Low", "enabled": False}, format="json"
    )
    assert data_of(patched)["priority"] == "Low" and data_of(patched)["enabled"] is False
    assert auth_client.delete(f"{URL}/{reminder.id}").status_code == 200
    assert auth_client.get(f"{URL}/{reminder.id}").status_code == 404
    assert Reminder.all_objects.get(pk=reminder.pk).deleted_at is not None


def test_list_is_ordered_by_due_date_then_time_with_paging_meta(auth_client, workspace):
    make_reminder(workspace, title="Later", due_date=today() + timedelta(days=9))
    make_reminder(
        workspace, title="Evening", due_date=today() + timedelta(days=2), due_time=time(20, 0)
    )
    make_reminder(
        workspace, title="Morning", due_date=today() + timedelta(days=2), due_time=time(8, 0)
    )
    body = auth_client.get(URL).json()
    assert [r["title"] for r in body["data"]] == ["Morning", "Evening", "Later"]
    assert body["meta"]["pagination"]["total"] == 3


def test_database_refuses_a_bad_anchor_day(workspace):
    with pytest.raises(IntegrityError), transaction.atomic():
        Reminder.objects.create(
            workspace=workspace, title="x", category="Other", due_date=today(), anchor_day=0
        )


def test_unauthenticated_requests_are_refused(client):
    assert client.get(URL).status_code == 401
    assert client.post(URL, payload(), format="json").status_code == 401


# ── complete ────────────────────────────────────────────────────────────────


def complete(client, reminder, due=None):
    return client.post(
        f"{URL}/{reminder.id}/complete", {"due_date": str(due or reminder.due_date)}, format="json"
    )


def test_completing_a_one_off_reminder_just_marks_it_done(auth_client, workspace):
    reminder = make_reminder(workspace)
    data = data_of(complete(auth_client, reminder))
    assert data["status"] == "Completed" and data["completed_on"] == str(today())
    assert data["next"] is None
    assert Reminder.objects.filter(workspace=workspace).count() == 1


@pytest.mark.parametrize(
    ("repeat", "start", "expected"),
    [
        ("Daily", date(2031, 1, 10), date(2031, 1, 11)),
        ("Weekly", date(2031, 1, 10), date(2031, 1, 17)),
        ("Monthly", date(2031, 1, 31), date(2031, 2, 28)),
        ("Yearly", date(2031, 3, 1), date(2032, 3, 1)),
    ],
)
def test_completing_a_repeating_reminder_creates_the_next_occurrence(
    auth_client, workspace, user, repeat, start, expected
):
    reminder = make_reminder(
        workspace,
        user,
        repeat=repeat,
        due_date=start,
        due_time=time(9, 0),
        priority="High",
        notes="n",
    )
    data = data_of(complete(auth_client, reminder))
    assert data["status"] == "Completed"
    following = data["next"]
    assert following["due_date"] == str(expected) and following["status"] in {"Pending", "Upcoming"}
    assert (
        following["title"],
        following["priority"],
        following["due_time"],
        following["repeat"],
    ) == (
        reminder.title,
        "High",
        "09:00",
        repeat,
    )
    assert following["completed_on"] is None and following["id"] != data["id"]
    created = Reminder.objects.get(pk=following["id"])
    assert created.workspace_id == workspace.id and created.created_by_id == user.id


def test_a_monthly_reminder_on_the_31st_returns_to_the_31st(auth_client, workspace):
    reminder = make_reminder(workspace, repeat="Monthly", due_date=date(2031, 1, 31))
    second = Reminder.objects.get(pk=data_of(complete(auth_client, reminder))["next"]["id"])
    third = data_of(complete(auth_client, second))["next"]
    assert third["due_date"] == "2031-03-31"


def test_an_overdue_repeating_reminder_skips_the_occurrences_that_were_missed(
    auth_client, workspace
):
    reminder = make_reminder(workspace, repeat="Weekly", due_date=today() - timedelta(days=30))
    following = data_of(complete(auth_client, reminder))["next"]
    assert date.fromisoformat(following["due_date"]) > today()
    assert date.fromisoformat(following["due_date"]) <= today() + timedelta(days=7)


def test_completing_twice_is_a_conflict_and_creates_nothing_more(auth_client, workspace):
    reminder = make_reminder(workspace, repeat="Weekly", due_date=date(2031, 1, 10))
    assert complete(auth_client, reminder).status_code == 200
    again = complete(auth_client, reminder)
    assert again.status_code == 409 and again.json()["error"]["code"] == "conflict"
    assert Reminder.objects.filter(workspace=workspace).count() == 2  # the original and one next


def test_completing_the_wrong_occurrence_is_refused(auth_client, workspace):
    reminder = make_reminder(workspace)
    assert complete(auth_client, reminder, due=today() + timedelta(days=99)).status_code == 409
    reminder.refresh_from_db()
    assert reminder.completed_on is None


def test_completing_needs_the_due_date(auth_client, workspace):
    reminder = make_reminder(workspace)
    response = auth_client.post(f"{URL}/{reminder.id}/complete", {}, format="json")
    assert "due_date" in response.json()["error"]["details"]


# ── snooze ──────────────────────────────────────────────────────────────────


def test_snoozing_hides_an_overdue_reminder_until_the_snooze_ends(auth_client, workspace):
    reminder = make_reminder(workspace, due_date=today() - timedelta(days=2))
    assert data_of(auth_client.get(f"{URL}/{reminder.id}"))["status"] == "Overdue"
    data = data_of(auth_client.post(f"{URL}/{reminder.id}/snooze", {"days": 3}, format="json"))
    assert data["status"] == "Snoozed" and data["snoozed_until"] == str(today() + timedelta(days=3))


def test_snoozing_defaults_to_one_day(auth_client, workspace):
    reminder = make_reminder(workspace)
    data = data_of(auth_client.post(f"{URL}/{reminder.id}/snooze", {}, format="json"))
    assert data["snoozed_until"] == str(today() + timedelta(days=1))


@pytest.mark.parametrize("days", [0, -1, 31])
def test_snooze_length_is_limited(auth_client, workspace, days):
    reminder = make_reminder(workspace)
    response = auth_client.post(f"{URL}/{reminder.id}/snooze", {"days": days}, format="json")
    assert response.status_code == 400 and "days" in response.json()["error"]["details"]


def test_a_completed_reminder_cannot_be_snoozed(auth_client, workspace):
    reminder = make_reminder(workspace)
    complete(auth_client, reminder)
    assert auth_client.post(f"{URL}/{reminder.id}/snooze", {}, format="json").status_code == 400


def test_an_expired_snooze_shows_the_real_status_again(auth_client, workspace):
    reminder = make_reminder(workspace, due_date=today() - timedelta(days=2), snoozed_until=today())
    assert data_of(auth_client.get(f"{URL}/{reminder.id}"))["status"] == "Overdue"


# ── summary ─────────────────────────────────────────────────────────────────


def test_summary_counts_each_state_for_this_workspace_only(auth_client, workspace, other_workspace):
    make_reminder(workspace, due_date=today() - timedelta(days=1))
    make_reminder(workspace, due_date=today())
    make_reminder(workspace, due_date=today())
    make_reminder(workspace, due_date=today() + timedelta(days=5))
    make_reminder(workspace, due_date=today() + timedelta(days=40))
    make_reminder(
        workspace, due_date=today() - timedelta(days=9), snoozed_until=today() + timedelta(days=2)
    )
    make_reminder(workspace, completed_on=today())
    make_reminder(other_workspace, due_date=today())
    data = data_of(auth_client.get(f"{URL}/summary"))
    assert data == {
        "completed": 1,
        "snoozed": 1,
        "overdue": 1,
        "due_today": 2,
        "upcoming": 1,
        "pending": 1,
        "active": 6,
    }


def test_summary_agrees_with_the_statuses_the_list_shows(auth_client, workspace):
    for offset in (-3, -1, 0, 0, 2, 7, 8, 30):
        make_reminder(workspace, due_date=today() + timedelta(days=offset))
    make_reminder(workspace, completed_on=today())
    shown = [r["status"] for r in data_of(auth_client.get(URL))]
    summary = data_of(auth_client.get(f"{URL}/summary"))
    assert shown.count("Overdue") == summary["overdue"]
    assert shown.count("Due today") == summary["due_today"]
    assert shown.count("Upcoming") == summary["upcoming"]
    assert shown.count("Pending") == summary["pending"]
    assert shown.count("Completed") == summary["completed"]


def test_deleted_reminders_leave_the_summary(auth_client, workspace):
    reminder = make_reminder(workspace, due_date=today())
    auth_client.delete(f"{URL}/{reminder.id}")
    assert data_of(auth_client.get(f"{URL}/summary"))["due_today"] == 0


# ── tenant isolation ────────────────────────────────────────────────────────


def test_another_users_reminders_are_invisible_everywhere(auth_client, other_workspace, other_user):
    theirs = make_reminder(other_workspace, other_user)
    assert data_of(auth_client.get(URL)) == []
    for method, suffix, body in [
        ("get", "", None),
        ("patch", "", {"title": "x"}),
        ("delete", "", None),
        ("post", "/complete", {"due_date": str(theirs.due_date)}),
        ("post", "/snooze", {"days": 2}),
    ]:
        call = getattr(auth_client, method)
        path = f"{URL}/{theirs.id}{suffix}"
        response = call(path) if body is None else call(path, body, format="json")
        assert response.status_code == 404, (method, suffix)
        assert response.json()["error"]["code"] == "not_found"
        assert str(theirs.id) not in response.content.decode()
    theirs.refresh_from_db()
    assert (
        theirs.deleted_at is None and theirs.completed_on is None and theirs.snoozed_until is None
    )


def test_a_workspace_you_do_not_belong_to_is_404(auth_client, other_workspace):
    assert auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(other_workspace.id)).status_code == 404


def test_the_workspace_header_selects_a_shared_workspace(auth_client, family, user):
    make_reminder(family, user, title="Family dinner")
    response = auth_client.get(URL, HTTP_X_WORKSPACE_ID=str(family.id))
    assert [r["title"] for r in data_of(response)] == ["Family dinner"]
    assert data_of(auth_client.get(URL)) == []


# ── roles ───────────────────────────────────────────────────────────────────


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}


def test_a_viewer_can_read_but_not_change_anything(
    auth_client, family, user, other_user, make_member
):
    reminder = make_reminder(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "viewer")
    assert auth_client.get(URL, **headers).status_code == 200
    assert auth_client.post(URL, payload(), format="json", **headers).status_code == 403
    body = {"due_date": str(reminder.due_date)}
    assert (
        auth_client.post(
            f"{URL}/{reminder.id}/complete", body, format="json", **headers
        ).status_code
        == 403
    )
    assert (
        auth_client.post(f"{URL}/{reminder.id}/snooze", {}, format="json", **headers).status_code
        == 403
    )
    assert auth_client.delete(f"{URL}/{reminder.id}", **headers).status_code == 403


def test_a_member_changes_only_their_own(auth_client, family, user, other_user, make_member):
    owners = make_reminder(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "member")
    mine = data_of(auth_client.post(URL, payload(), format="json", **headers))["id"]
    assert (
        auth_client.patch(f"{URL}/{mine}", {"title": "x"}, format="json", **headers).status_code
        == 200
    )
    forbidden = auth_client.post(f"{URL}/{owners.id}/snooze", {}, format="json", **headers)
    assert forbidden.status_code == 403 and forbidden.json()["error"]["code"] == "permission_denied"


def test_an_admin_changes_anyones(auth_client, family, user, other_user, make_member):
    owners = make_reminder(family, user)
    headers = as_role(auth_client, other_user, family, make_member, "admin")
    body = {"due_date": str(owners.due_date)}
    assert (
        auth_client.post(f"{URL}/{owners.id}/complete", body, format="json", **headers).status_code
        == 200
    )


# ── query counts ────────────────────────────────────────────────────────────


def test_list_query_count_does_not_grow_with_rows(
    auth_client, workspace, django_assert_max_num_queries
):
    for i in range(25):
        make_reminder(workspace, title=f"R{i}")
    with django_assert_max_num_queries(7):
        assert len(data_of(auth_client.get(URL, {"page_size": 25}))) == 25
