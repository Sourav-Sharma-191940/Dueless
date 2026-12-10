from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from apps.loans import services

URL = "/api/v1/loans"


def today():
    return timezone.localdate()


def make_loan(workspace, user=None, **overrides):
    """A 1,00,000 loan + 2,000 service charge + 6,000 interest: 1,08,000 in 12 EMIs of 9,000
    (tenure 12 months)."""
    data = {
        "name": "Home Loan",
        "lender": "HDFC Bank",
        "type": "Home Loan",
        "loan_amount": Decimal("100000"),
        "service_charge": Decimal("2000"),
        "total_interest": Decimal("6000"),
        "emi_amount": Decimal("9000"),
        "tenure_months": 12,
        "start_date": today() - timedelta(days=90),
        "first_due_date": today() + timedelta(days=5),
        **overrides,
    }
    return services.create_loan(workspace=workspace, user=user, **data)


def terms(**overrides) -> dict:
    """The same loan as API input."""
    return {
        "loan_number": "HL-2026-001",
        "name": "Home Loan",
        "lender": "HDFC Bank",
        "type": "Home Loan",
        "loan_amount": 100000,
        "service_charge": 2000,
        "total_interest": 6000,
        "interest_rate": 12,
        "emi_amount": 9000,
        "tenure_months": 12,
        "start_date": str(today() - timedelta(days=90)),
        "next_due_date": str(today() + timedelta(days=5)),
        "notes": "",
        **overrides,
    }


def data_of(response):
    return response.json()["data"]


def as_role(client, other_user, family, make_member, role):
    make_member(family, other_user, role)
    client.force_login(other_user)
    return {"HTTP_X_WORKSPACE_ID": str(family.id)}
