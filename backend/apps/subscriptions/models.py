from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Subscription(WorkspaceScopedModel):
    """A recurring payment (Netflix, a gym, cloud storage).

    `status` is what the user sets. "Expiring soon" is not a status: it is derived from the
    renewal date when the record is read.
    """

    class Frequency(models.TextChoices):
        WEEKLY = "Weekly", "Weekly"
        MONTHLY = "Monthly", "Monthly"
        QUARTERLY = "Quarterly", "Quarterly"
        YEARLY = "Yearly", "Yearly"

    class Status(models.TextChoices):
        ACTIVE = "Active", "Active"
        TRIAL = "Trial", "Trial"
        PAUSED = "Paused", "Paused"
        CANCELLED = "Cancelled", "Cancelled"

    class ReminderTiming(models.TextChoices):
        ONE_DAY = "1 day before", "1 day before"
        THREE_DAYS = "3 days before", "3 days before"
        SEVEN_DAYS = "7 days before", "7 days before"
        THIRTY_DAYS = "30 days before", "30 days before"

    name = models.CharField(max_length=120)
    category = models.CharField(max_length=60)
    plan = models.CharField(max_length=80, blank=True)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    frequency = models.CharField(max_length=10, choices=Frequency.choices)
    start_date = models.DateField()
    renewal_date = models.DateField()
    # Day of the month the renewal falls on, so a renewal on the 31st returns to the 31st after a
    # short month instead of drifting to the 28th. Set from `renewal_date`; not exposed.
    anchor_day = models.PositiveSmallIntegerField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    payment_method = models.CharField(max_length=30, blank=True)
    payment_account = models.CharField(max_length=120, blank=True)
    website = models.CharField(max_length=200, blank=True)
    reminder_enabled = models.BooleanField(default=True)
    reminder_timing = models.CharField(
        max_length=20, choices=ReminderTiming.choices, default=ReminderTiming.THREE_DAYS
    )
    notes = models.TextField(blank=True)
    last_paid_on = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="subscription_amount_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(anchor_day__gte=1) & models.Q(anchor_day__lte=31),
                name="subscription_anchor_day_valid",
            ),
        ]
        indexes = [
            models.Index(fields=["workspace", "renewal_date"], name="sub_ws_renewal_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.frequency})"
