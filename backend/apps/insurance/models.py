import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class InsurancePolicy(WorkspaceScopedModel):
    """One insurance policy: who is covered, what it pays out, and when the premium is next due.

    Paying a premium records a `PremiumPayment` and moves `next_premium_due` on. Its status
    (Active / Due soon / Overdue / Expiring soon / Expired / Matured) is derived on read.
    """

    class Kind(models.TextChoices):
        HEALTH = "Health", "Health"
        TERM = "Term life", "Term life"
        LIFE = "Life / endowment", "Life / endowment"
        VEHICLE = "Vehicle", "Vehicle"
        HOME = "Home", "Home"
        TRAVEL = "Travel", "Travel"
        OTHER = "Other", "Other"

    class Frequency(models.TextChoices):
        MONTHLY = "Monthly", "Monthly"
        QUARTERLY = "Quarterly", "Quarterly"
        HALF_YEARLY = "Half-yearly", "Half-yearly"
        YEARLY = "Yearly", "Yearly"
        SINGLE = "Single", "Single premium"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    insurer = models.CharField(max_length=120)
    plan_name = models.CharField(max_length=120, blank=True)
    policy_number = models.CharField(max_length=60, blank=True)
    # Free text, like "who is this for" on subscriptions: "Self, Spouse, Mother".
    insured = models.CharField(max_length=200, blank=True)
    policyholder = models.CharField(max_length=120, blank=True)
    nominee = models.CharField(max_length=120, blank=True)
    sum_assured = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    premium = models.DecimalField(max_digits=14, decimal_places=2)
    premium_frequency = models.CharField(max_length=12, choices=Frequency.choices)
    # Null for a single-premium policy, and once every premium has been paid.
    next_premium_due = models.DateField(null=True, blank=True)
    # Day of the month premiums fall on (see `Bill.anchor_day`). Not exposed.
    anchor_day = models.PositiveSmallIntegerField(default=1)
    # Last date a premium is payable (term plans pay for fewer years than the cover lasts).
    premium_end_date = models.DateField(null=True, blank=True)
    start_date = models.DateField(null=True, blank=True)
    # Cover valid until: the renewal date of a health or vehicle policy, or maturity of a life one.
    end_date = models.DateField(null=True, blank=True)
    payment_method = models.CharField(max_length=30, blank=True)
    reminder_enabled = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(premium__gt=0), name="policy_premium_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(anchor_day__gte=1) & models.Q(anchor_day__lte=31),
                name="policy_anchor_day_valid",
            ),
        ]
        indexes = [models.Index(fields=["workspace", "next_premium_due"], name="policy_ws_due_idx")]

    def __str__(self) -> str:
        return f"{self.insurer} {self.kind}"


class PremiumPayment(models.Model):
    """One premium paid. Reached only through its policy, which is workspace-scoped."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    policy = models.ForeignKey(InsurancePolicy, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_on = models.DateField()
    # The due date this payment settled (the policy's next due date moves on afterwards).
    for_due_date = models.DateField(null=True, blank=True)
    payment_method = models.CharField(max_length=30, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="premium_payment_amount_positive"
            ),
        ]
        indexes = [models.Index(fields=["policy", "-paid_on"], name="prempay_policy_paid_idx")]

    def __str__(self) -> str:
        return f"{self.policy_id} paid {self.amount} on {self.paid_on}"
