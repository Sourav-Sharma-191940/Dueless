from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Transaction(WorkspaceScopedModel):
    """One income or expense. Amounts are in the workspace's currency."""

    class Type(models.TextChoices):
        # The values are the labels the UI shows, so there is one vocabulary end to end.
        EXPENSE = "Expense", "Expense"
        INCOME = "Income", "Income"

    type = models.CharField(max_length=7, choices=Type.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    description = models.CharField(max_length=200)
    merchant = models.CharField(max_length=120, blank=True)
    category = models.CharField(max_length=60)
    payment_method = models.CharField(max_length=30, blank=True)
    date = models.DateField()
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="transaction_amount_positive"
            ),
        ]
        indexes = [
            # The list page: newest first, within one workspace.
            models.Index(fields=["workspace", "-date", "-created_at"], name="txn_ws_date_idx"),
            # Summaries and filters by type and period.
            models.Index(fields=["workspace", "type", "date"], name="txn_ws_type_date_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.type} {self.amount} {self.description}"
