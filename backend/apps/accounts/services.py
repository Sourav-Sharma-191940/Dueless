from django.contrib.auth import authenticate, login, logout
from django.db import IntegrityError, transaction

from apps.workspaces.services import create_personal_workspace

from . import lockout
from .models import User

_BACKEND = "django.contrib.auth.backends.ModelBackend"


class EmailAlreadyRegistered(Exception):
    pass


class PhoneAlreadyRegistered(Exception):
    pass


class InvalidCredentials(Exception):
    pass


def register_user(*, name: str, email: str, password: str, phone: str = "") -> User:
    """Create an account and its Personal workspace, atomically. `phone` is optional ("")."""
    try:
        with transaction.atomic():
            user = User.objects.create_user(
                email=email, password=password, name=name, phone=phone or None
            )
            create_personal_workspace(user)
    except IntegrityError as exc:
        # Two signups for one email or number at the same moment: the database constraint decides.
        if phone and User.objects.filter(phone=phone).exists():
            raise PhoneAlreadyRegistered from exc
        raise EmailAlreadyRegistered from exc
    return user


def start_session(request, user: User) -> None:
    """Sign `user` in. Django issues a new session key, which prevents session fixation."""
    login(request, user, backend=_BACKEND)


def authenticate_credentials(request, *, email: str, password: str, ip: str) -> User:
    """Check an email and password, applying the failed-attempt lockout.

    Every failure raises the same `InvalidCredentials`, whether the email is unknown, the
    password is wrong, or the account is disabled, so callers cannot learn which emails exist.
    """
    lockout.ensure_not_locked(email, ip)
    # Django hashes a dummy password for unknown emails, so timing does not reveal them either.
    user = authenticate(request, username=email, password=password)
    if user is None:
        lockout.record_failure(email, ip)
        raise InvalidCredentials
    lockout.reset(email, ip)
    return user


def end_session(request) -> None:
    logout(request)
