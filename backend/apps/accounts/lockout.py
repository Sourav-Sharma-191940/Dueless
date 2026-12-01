"""Temporary lockout after repeated failed sign-ins.

Counts failures per (email, client IP) pair, not per email alone. A per-email lockout would
let anyone lock a victim out of their own account just by guessing wrong passwords for it.
A per-IP request throttle on the login endpoint covers an attacker trying many emails.

Counters live in the Django cache. With the default in-process cache they are per worker;
point CACHE_URL at Redis before running more than one worker, so the limit is shared.
"""

import hashlib
import time

from django.core.cache import cache
from rest_framework.exceptions import Throttled

MAX_FAILURES = 5
WINDOW_SECONDS = 15 * 60


def _key(email: str, ip: str) -> str:
    digest = hashlib.sha256(f"{email}|{ip}".encode()).hexdigest()
    return f"login-failures:{digest}"


def ensure_not_locked(email: str, ip: str) -> None:
    """Raise `Throttled` (429) if this email+IP has used up its failed attempts."""
    state = cache.get(_key(email, ip))
    if not state:
        return
    count, started = state
    if count >= MAX_FAILURES:
        wait = max(1, int(started + WINDOW_SECONDS - time.time()))
        raise Throttled(wait=wait)


def record_failure(email: str, ip: str) -> None:
    key = _key(email, ip)
    now = time.time()
    state = cache.get(key)
    if state and state[1] + WINDOW_SECONDS > now:
        count, started = state
        cache.set(key, (count + 1, started), timeout=max(1, int(started + WINDOW_SECONDS - now)))
    else:
        cache.set(key, (1, now), timeout=WINDOW_SECONDS)


def reset(email: str, ip: str) -> None:
    cache.delete(_key(email, ip))
