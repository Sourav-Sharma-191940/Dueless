import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Bill(WorkspaceScopedModel):
    """Something to pay by a due date: rent, electricity, a card statement.

    A repeating bill keeps one record. Paying it records a `BillPayment` and moves `due_date`
    to the next cycle. Its status (Paid / Due soon / Upcoming / Overdue) is derived on read.
    """

    class Frequency(models.TextChoices):
        ONE_TIME = "One-time", "One-time"
        WEEKLY = "Weekly", "Weekly"
        MONTHLY = "Monthly", "Monthly"
        QUARTERLY = "Quarterly", "Quarterly"
        HALF_YEARLY = "Half-yearly", "Half-yearly"
        YEARLY = "Yearly", "Yearly"

    name = models.CharField(max_length=120)
    payee = models.CharField(max_length=120)
    category = models.CharField(max_length=60)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    due_date = models.DateField()
    # Day of the month the bill is due on, so a bill due on the 31st returns to the 31st after a
    # short month instead of drifting to the 28th. Set from `due_date`; not exposed.
    anchor_day = models.PositiveSmallIntegerField()
    frequency = models.CharField(max_length=12, choices=Frequency.choices)
    payment_method = models.CharField(max_length=30, blank=True)
    payment_account = models.CharField(max_length=120, blank=True)
    reminder_enabled = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="bill_amount_positive"),
            models.CheckConstraint(
                condition=models.Q(anchor_day__gte=1) & models.Q(anchor_day__lte=31),
                name="bill_anchor_day_valid",
            ),
        ]
        indexes = [models.Index(fields=["workspace", "due_date"], name="bill_ws_due_idx")]

    def __str__(self) -> str:
        return f"{self.name} ({self.payee})"


class BillPayment(models.Model):
    """One payment of a bill. Reached only through its bill, which is workspace-scoped."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_on = models.DateField()
    # The due date this payment settled (the bill's due date moves on afterwards).
    for_due_date = models.DateField()
    payment_method = models.CharField(max_length=30, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="bill_payment_amount_positive"
            ),
        ]
        indexes = [models.Index(fields=["bill", "-paid_on"], name="billpay_bill_paid_idx")]

    def __str__(self) -> str:
        return f"{self.bill_id} paid {self.amount} on {self.paid_on}"
