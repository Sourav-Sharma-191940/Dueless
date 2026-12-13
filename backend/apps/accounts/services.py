import logging

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError

from apps.workspaces.models import Workspace, WorkspaceMember
from apps.workspaces.services import create_personal_workspace

from . import devices, lockout
from .models import User, UserSession, UserSettings

log = logging.getLogger(__name__)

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
    devices.record_session(request, user)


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
    key = request.session.session_key
    if key:
        UserSession.objects.filter(session_key=key).delete()
    logout(request)


class PhoneInUse(Exception):
    pass


class EmailInUse(Exception):
    pass


class WrongPassword(Exception):
    pass


class SharedWorkspaceOwner(Exception):
    """The user owns a shared workspace that other people still use."""


def get_settings(user: User) -> UserSettings:
    settings, _ = UserSettings.objects.get_or_create(user=user)
    return settings


def update_profile(user: User, *, name: str, email: str, phone: str) -> User:
    """Change name, email and mobile number. Email and phone must stay unique."""
    if User.objects.exclude(pk=user.pk).filter(email=email).exists():
        raise EmailInUse
    if phone and User.objects.exclude(pk=user.pk).filter(phone=phone).exists():
        raise PhoneInUse
    email_changed = email != user.email
    user.name = name
    user.email = email
    user.phone = phone or None
    if email_changed:
        user.email_verified_at = None
    try:
        user.save()
    except IntegrityError as exc:  # lost a race with someone taking it at the same moment
        if phone and User.objects.exclude(pk=user.pk).filter(phone=phone).exists():
            raise PhoneInUse from exc
        raise EmailInUse from exc
    return user


def change_password(request, user: User, *, current_password: str, new_password: str) -> int:
    """Set a new password and sign out every other device. This device stays signed in.

    Returns how many other devices were signed out.
    """
    if not user.check_password(current_password):
        raise WrongPassword
    user.set_password(new_password)
    user.save(update_fields=["password"])
    update_session_auth_hash(request, user)  # keeps this session valid; the rest stop working
    request.session.save()
    # `update_session_auth_hash` may have rotated the key: point this device's row at it.
    devices.record_session(request, user)
    return devices.sign_out_others(user, request.session.session_key)


def _wipe_workspace(workspace: Workspace) -> None:
    """Delete everything a workspace holds, then the workspace. Stored files go first."""
    from apps.documents.models import Document
    from apps.documents.services import remove

    for document in Document.all_objects.filter(workspace=workspace, deleted_at__isnull=True):
        remove(document)  # deletes the stored file; a failure is logged, not fatal

    models = [
        related.related_model
        # include_hidden: business models declare related_name="+", which the plain list skips.
        for related in Workspace._meta.get_fields(include_hidden=True)
        if related.auto_created and (related.one_to_many or related.one_to_one)
        if related.related_model is not WorkspaceMember
    ]
    # Models reference each other (a loan has instalments), so retry until the order works out.
    pending = list(models)
    for _ in range(len(pending) + 2):
        still = []
        for model in pending:
            try:
                model._base_manager.filter(workspace=workspace).delete()
            except ProtectedError:
                still.append(model)
        if not still:
            break
        pending = still
    else:
        raise RuntimeError(f"could not clear {[m.__name__ for m in pending]}")
    WorkspaceMember.objects.filter(workspace=workspace).delete()
    workspace.delete()


@transaction.atomic
def delete_account(user: User) -> None:
    """Permanently delete the account and the data only it can see.

    A workspace shared with other people is refused until the user leaves it or hands it on:
    deleting it would destroy someone else's records.
    """
    owned = list(Workspace.objects.filter(owner=user))
    for workspace in owned:
        others = WorkspaceMember.objects.filter(workspace=workspace).exclude(user=user).exists()
        if others:
            raise SharedWorkspaceOwner
    for workspace in owned:
        _wipe_workspace(workspace)
    # Sessions go with the user (UserSession cascades); remove Django's own rows too.
    devices.sign_out_others(user, None)
    user.delete()
