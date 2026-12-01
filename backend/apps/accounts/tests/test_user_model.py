import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User

pytestmark = pytest.mark.django_db


def test_database_rejects_an_uppercase_email_even_if_code_forgets_to_lowercase():
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.bulk_create([User(email="Upper@Example.com", name="X")])


def test_database_rejects_a_user_with_neither_email_nor_phone():
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.bulk_create([User(name="Nobody")])


def test_database_enforces_unique_email():
    User.objects.create_user(email="a@example.com", password="Abcdefg1x", name="A")

    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create_user(email="a@example.com", password="Abcdefg1x", name="B")


def test_two_users_may_both_have_no_phone():
    User.objects.create_user(email="a@example.com", password="Abcdefg1x", name="A")
    User.objects.create_user(email="b@example.com", password="Abcdefg1x", name="B")

    assert User.objects.filter(phone__isnull=True).count() == 2
