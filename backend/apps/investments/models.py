import uuid

from django.conf import settings
from django.db import models

from apps.workspaces.base import WorkspaceScopedModel


class Holding(WorkspaceScopedModel):
    """Something the household has put money into: a mutual fund, an FD, PPF, gold, a chit fund.

    Money in and out is a ledger of `InvestmentTransaction`s. The **current value is entered by
    the user** (with an "as of" date): Dueless has no price feed and never guesses one. Totals,
    gain and status are derived on read.
    """

    class Kind(models.TextChoices):
        MUTUAL_FUND = "Mutual fund", "Mutual fund"
        STOCK = "Stock", "Stock"
        ETF = "ETF", "ETF"
        FD = "Fixed deposit", "Fixed deposit"
        RD = "Recurring deposit", "Recurring deposit"
        PPF = "PPF", "PPF"
        EPF = "EPF", "EPF"
        NPS = "NPS", "NPS"
        BOND = "Bond / SGB", "Bond / SGB"
        GOLD = "Gold", "Gold"
        CHIT = "Chit fund", "Chit fund"
        REAL_ESTATE = "Real estate", "Real estate"
        OTHER = "Other", "Other"

    class Frequency(models.TextChoices):
        MONTHLY = "Monthly", "Monthly"
        QUARTERLY = "Quarterly", "Quarterly"
        HALF_YEARLY = "Half-yearly", "Half-yearly"
        YEARLY = "Yearly", "Yearly"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    name = models.CharField(max_length=120)
    institution = models.CharField(max_length=120, blank=True)
    # Folio, account or certificate number. Never a card number (see the design notes).
    reference = models.CharField(max_length=60, blank=True)
    # Whose it is: free text with chips, like "who is this for" on subscriptions.
    owner = models.CharField(max_length=60, blank=True)
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    start_date = models.DateField(null=True, blank=True)
    maturity_date = models.DateField(null=True, blank=True)
    # Entered by the user; None until they enter one.
    current_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    value_as_of = models.DateField(null=True, blank=True)
    # A SIP, RD instalment, PPF deposit or chit instalment that repeats.
    contribution = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    contribution_frequency = models.CharField(max_length=12, choices=Frequency.choices, blank=True)
    next_contribution_date = models.DateField(null=True, blank=True)
    # Day of the month contributions fall on (see `Bill.anchor_day`). Not exposed.
    anchor_day = models.PositiveSmallIntegerField(default=1)
    reminder_enabled = models.BooleanField(default=True)
    closed_on = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(current_value__isnull=True) | models.Q(current_value__gte=0),
                name="holding_value_not_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(anchor_day__gte=1) & models.Q(anchor_day__lte=31),
                name="holding_anchor_day_valid",
            ),
        ]
        indexes = [models.Index(fields=["workspace", "kind"], name="holding_ws_kind_idx")]

    def __str__(self) -> str:
        return f"{self.name} ({self.kind})"


class InvestmentTransaction(models.Model):
    """Money in or out of a holding. Reached only through its holding, which is workspace-scoped."""

    class Kind(models.TextChoices):
        INVEST = "Invest", "Invest"  # a lump-sum purchase or deposit
        SIP = "SIP", "SIP / instalment"  # a repeating contribution
        WITHDRAW = "Withdraw", "Withdraw / sell"
        MATURITY = "Maturity", "Maturity payout"
        INCOME = "Income", "Dividend / interest"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    holding = models.ForeignKey(Holding, on_delete=models.CASCADE, related_name="transactions")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    date = models.DateField()
    units = models.DecimalField(max_digits=16, decimal_places=4, null=True, blank=True)
    note = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="investment_txn_amount_positive"
            ),
        ]
        indexes = [models.Index(fields=["holding", "-date"], name="invtxn_holding_date_idx")]

    def __str__(self) -> str:
        return f"{self.holding_id} {self.kind} {self.amount} on {self.date}"
