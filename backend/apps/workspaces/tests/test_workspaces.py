import pytest
from django.db import IntegrityError, transaction

from apps.workspaces.models import Workspace, WorkspaceMember
from apps.workspaces.selectors import memberships_for

pytestmark = pytest.mark.django_db


def test_a_user_cannot_have_two_personal_workspaces(user):
    with pytest.raises(IntegrityError), transaction.atomic():
        Workspace.objects.create(name="Second", kind="personal", owner=user)


def test_a_user_can_own_a_family_workspace_as_well(user):
    Workspace.objects.create(name="Rao Family", kind="family", owner=user)

    assert Workspace.objects.filter(owner=user).count() == 2


def test_a_user_cannot_be_added_to_a_workspace_twice(user):
    workspace = Workspace.objects.get(owner=user)

    with pytest.raises(IntegrityError), transaction.atomic():
        WorkspaceMember.objects.create(workspace=workspace, user=user, role="member")


def test_memberships_load_in_a_fixed_number_of_queries(user, django_assert_num_queries):
    Workspace.objects.create(name="Rao Family", kind="family", owner=user)

    with django_assert_num_queries(1):
        list(m.workspace.name for m in memberships_for(user))
