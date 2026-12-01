from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Reminder(WorkspaceScopedModel):
    """Something to remember by a date (and optionally a time).

    Status is derived on read from the dates and whether it was completed or snoozed. A repeating
    reminder is not rewritten when completed: it stays as a completed record and the next
    occurrence is created as a new reminder.
    """

    class Category(models.TextChoices):
        BILLS = "Bills & Payments", "Bills & Payments"
        LOANS = "Loans & EMIs", "Loans & EMIs"
        SUBSCRIPTIONS = "Subscriptions", "Subscriptions"
        DOCUMENTS = "Documents", "Documents"
        PERSONAL = "Personal", "Personal"
        OTHER = "Other", "Other"

    class Priority(models.TextChoices):
        HIGH = "High", "High"
        MEDIUM = "Medium", "Medium"
        LOW = "Low", "Low"

    class Repeat(models.TextChoices):
        NEVER = "Does not repeat", "Does not repeat"
        DAILY = "Daily", "Daily"
        WEEKLY = "Weekly", "Weekly"
        MONTHLY = "Monthly", "Monthly"
        YEARLY = "Yearly", "Yearly"

    class Notification(models.TextChoices):
        AT_TIME = "At due time", "At due time"
        THIRTY_MINUTES = "30 minutes before", "30 minutes before"
        ONE_DAY = "1 day before", "1 day before"
        THREE_DAYS = "3 days before", "3 days before"
        SEVEN_DAYS = "7 days before", "7 days before"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    # What it is about, as free text ("Tata Power", "Passport"). Not a link to another record.
    related = models.CharField(max_length=120, blank=True)
    category = models.CharField(max_length=20, choices=Category.choices)
    due_date = models.DateField()
    due_time = models.TimeField(null=True, blank=True)  # null means all day
    # Day of the month it falls on, so a monthly reminder on the 31st returns to the 31st.
    anchor_day = models.PositiveSmallIntegerField()
    priority = models.CharField(max_length=6, choices=Priority.choices, default=Priority.MEDIUM)
    repeat = models.CharField(max_length=20, choices=Repeat.choices, default=Repeat.NEVER)
    # How the user wants to be told. Stored for when notifications are built; nothing is sent yet.
    notification = models.CharField(
        max_length=20, choices=Notification.choices, default=Notification.ONE_DAY
    )
    enabled = models.BooleanField(default=True)
    notes = models.TextField(blank=True)
    completed_on = models.DateField(null=True, blank=True)
    snoozed_until = models.DateField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(anchor_day__gte=1) & models.Q(anchor_day__lte=31),
                name="reminder_anchor_day_valid",
            ),
        ]
        indexes = [models.Index(fields=["workspace", "due_date"], name="reminder_ws_due_idx")]

    def __str__(self) -> str:
        return f"{self.title} ({self.due_date})"
