"""Database connection rules shared by the settings modules (no Django imports here)."""

LOCAL_HOSTS = frozenset({"", "localhost", "127.0.0.1", "::1"})
ENCRYPTED_SSL_MODES = frozenset({"require", "verify-ca", "verify-full"})


def ssl_mode(host: str | None, explicit: str | None) -> str:
    """The libpq `sslmode` to use. An explicit value wins (from the URL's ?sslmode= or
    DB_SSLMODE); otherwise a database on this machine may skip encryption and any other
    database must be encrypted."""
    if explicit:
        return explicit
    return "prefer" if (host or "") in LOCAL_HOSTS else "require"
