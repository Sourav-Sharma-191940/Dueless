import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        user = self.model(email=email.strip().lower(), **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """An account. Signs in with email now; a mobile number is for the phone-OTP login later.

    Email is always stored lowercase (enforced by a database constraint, not just by code),
    so `Ada@x.com` and `ada@x.com` can never be two accounts.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(max_length=254, unique=True, null=True, blank=True)
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    name = models.CharField(max_length=80)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(email__isnull=True) | models.Q(email=Lower("email")),
                name="user_email_is_lowercase",
            ),
            models.CheckConstraint(
                condition=models.Q(email__isnull=False) | models.Q(phone__isnull=False),
                name="user_has_email_or_phone",
            ),
        ]

    def __str__(self) -> str:
        return self.email or self.phone or str(self.id)


class UserSettings(models.Model):
    """One person's preferences and notification choices. Created on first read, with defaults."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="settings")
    currency = models.CharField(max_length=16, default="INR (₹)")
    date_format = models.CharField(max_length=16, default="DD MMM YYYY")
    # Route opened after signing in, e.g. "/" or "/bills".
    landing_page = models.CharField(max_length=32, default="/")
    notify_bills = models.BooleanField(default=True)
    notify_emi = models.BooleanField(default=True)
    notify_reminders = models.BooleanField(default=True)
    notify_renewals = models.BooleanField(default=True)
    notify_documents = models.BooleanField(default=False)
    notify_email = models.BooleanField(default=True)
    notify_push = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "user settings"

    def __str__(self) -> str:
        return f"settings of {self.user_id}"


class UserSession(models.Model):
    """A browser or device signed in to an account: what "Active sessions" lists.

    `session_key` points at Django's own session row. Deleting that row signs the device out.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="device_sessions")
    session_key = models.CharField(max_length=40, unique=True)
    device = models.CharField(max_length=80, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_seen_at = models.DateTimeField(default=timezone.now)

    class Meta:
        indexes = [models.Index(fields=["user", "-last_seen_at"], name="usersession_user_seen_idx")]

    def __str__(self) -> str:
        return f"{self.device or 'device'} of {self.user_id}"
