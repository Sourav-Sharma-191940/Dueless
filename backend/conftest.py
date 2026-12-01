import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

STRONG_PASSWORD = "Tr0ub4dor-horse-staple"


@pytest.fixture(autouse=True)
def _clean_cache():
    """Rate limits and lockouts live in the cache; never let one test affect another."""
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def client() -> APIClient:
    """API client that skips CSRF, like Django's default test client."""
    return APIClient()


@pytest.fixture
def csrf_client() -> APIClient:
    """API client that enforces CSRF exactly as a browser would be held to."""
    return APIClient(enforce_csrf_checks=True)


@pytest.fixture
def signup_payload() -> dict:
    return {"name": "Asha Rao", "email": "asha@example.com", "password": STRONG_PASSWORD}


@pytest.fixture
def user(db):
    from apps.accounts import services

    return services.register_user(
        name="Asha Rao", email="asha@example.com", password=STRONG_PASSWORD
    )


@pytest.fixture
def other_user(db):
    """A second person with their own, separate Personal workspace."""
    from apps.accounts import services

    return services.register_user(
        name="Ravi Iyer", email="ravi@example.com", password=STRONG_PASSWORD
    )


@pytest.fixture
def auth_client(client, user) -> APIClient:
    client.force_login(user)
    return client


@pytest.fixture
def workspace(user):
    """`user`'s Personal workspace."""
    from apps.workspaces.models import Workspace

    return Workspace.objects.get(owner=user, kind="personal")


@pytest.fixture
def other_workspace(other_user):
    from apps.workspaces.models import Workspace

    return Workspace.objects.get(owner=other_user, kind="personal")


@pytest.fixture
def make_member(db):
    """Add `user` to `workspace` with `role`."""
    from apps.workspaces.models import WorkspaceMember

    def _make(workspace, user, role):
        return WorkspaceMember.objects.create(workspace=workspace, user=user, role=role)

    return _make


@pytest.fixture
def family(user, other_user, make_member):
    """A shared workspace owned by `user`. `other_user` is added by each test with a chosen role."""
    from apps.workspaces.models import Workspace, WorkspaceMember

    workspace = Workspace.objects.create(name="Rao Family", kind="family", owner=user)
    WorkspaceMember.objects.create(workspace=workspace, user=user, role="owner")
    return workspace
