"""Tracking which devices are signed in: record on sign-in, list, sign out the others."""

import re
from datetime import timedelta

from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.utils import timezone

from .models import User, UserSession

_TOUCH_EVERY = timedelta(minutes=5)

_BROWSERS = [
    ("Edge", re.compile(r"Edg(?:e|A|iOS)?/")),
    ("Opera", re.compile(r"OPR/|Opera")),
    ("Firefox", re.compile(r"Firefox/|FxiOS/")),
    ("Chrome", re.compile(r"Chrome/|CriOS/")),
    ("Safari", re.compile(r"Safari/")),
]
_SYSTEMS = [
    ("iPhone", re.compile(r"iPhone")),
    ("iPad", re.compile(r"iPad")),
    ("Android", re.compile(r"Android")),
    ("Windows", re.compile(r"Windows")),
    ("macOS", re.compile(r"Mac OS X|Macintosh")),
    ("Linux", re.compile(r"Linux|X11")),
]


def device_label(user_agent: str) -> str:
    """ "Chrome on macOS" from a User-Agent string; "Unknown device" when it says nothing."""
    browser = next((name for name, pattern in _BROWSERS if pattern.search(user_agent)), "")
    system = next((name for name, pattern in _SYSTEMS if pattern.search(user_agent)), "")
    if browser and system:
        return f"{browser} on {system}"
    return browser or system or "Unknown device"


def client_ip(request) -> str | None:
    # REMOTE_ADDR only: with no trusted proxy configured, X-Forwarded-For can be forged.
    return request.META.get("REMOTE_ADDR") or None


def record_session(request, user: User) -> None:
    """Remember the session that was just started (call after `login`)."""
    key = request.session.session_key
    if not key:
        return
    UserSession.objects.update_or_create(
        session_key=key,
        defaults={
            "user": user,
            "device": device_label(request.META.get("HTTP_USER_AGENT", "")),
            "ip_address": client_ip(request),
            "created_at": timezone.now(),
            "last_seen_at": timezone.now(),
        },
    )


def ensure_current(request) -> None:
    """Sessions that began before this table existed get a row the first time they are listed."""
    key = request.session.session_key
    if key and not UserSession.objects.filter(session_key=key).exists():
        record_session(request, request.user)


def touch(request) -> None:
    """Note that this device is still in use, at most once every few minutes."""
    key = request.session.session_key
    if not key:
        return
    cache_key = f"usersession-seen:{key}"
    if cache.get(cache_key):
        return
    cache.set(cache_key, 1, int(_TOUCH_EVERY.total_seconds()))
    UserSession.objects.filter(session_key=key).update(last_seen_at=timezone.now())


def list_for(user: User) -> list[UserSession]:
    return list(UserSession.objects.filter(user=user).order_by("-last_seen_at"))


def sign_out_others(user: User, current_key: str | None) -> int:
    """End every session of `user` except `current_key`. Returns how many were ended."""
    keys = set(
        UserSession.objects.filter(user=user)
        .exclude(session_key=current_key)
        .values_list("session_key", flat=True)
    )
    # Sessions from before devices were tracked have no row; find them by who they belong to.
    for session in Session.objects.exclude(session_key=current_key).filter(
        expire_date__gt=timezone.now()
    ):
        if session.get_decoded().get("_auth_user_id") == str(user.pk):
            keys.add(session.session_key)
    Session.objects.filter(session_key__in=keys).delete()
    UserSession.objects.filter(user=user).exclude(session_key=current_key).delete()
    return len(keys)
