from datetime import date, timedelta

EXPIRING_SOON_DAYS = 30


def document_status(expires_on: date | None, today: date) -> str:
    """Valid, Expiring soon or Expired. A document with no expiry date is always Valid."""
    if expires_on is None:
        return "Valid"
    if expires_on < today:
        return "Expired"
    if expires_on <= today + timedelta(days=EXPIRING_SOON_DAYS):
        return "Expiring soon"
    return "Valid"
