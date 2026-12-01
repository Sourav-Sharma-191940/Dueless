"""Loans stop calculating interest: amounts are entered as the lender states them.

Renames the principal fields, adds the loan number / service charge / total interest, moves paid
installments into a payments ledger, and drops the per-installment principal/interest split.
Existing loans are converted: their total interest is the sum of the old schedule's interest, and
what is still to repay is the sum of their unpaid installments.
"""

import uuid
from decimal import Decimal

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def convert_existing_loans(apps, schema_editor):
    Loan = apps.get_model("loans", "Loan")
    Installment = apps.get_model("loans", "LoanInstallment")
    Payment = apps.get_model("loans", "LoanPayment")
    for loan in Loan.objects.all():
        installments = list(Installment.objects.filter(loan=loan).order_by("number"))
        if not installments:
            loan.due_day = loan.start_date.day
            loan.save(update_fields=["due_day"])
            continue
        loan.due_day = installments[0].due_date.day
        loan.total_interest = sum((i.interest for i in installments), Decimal("0"))
        loan.outstanding_amount = sum((i.total for i in installments if i.paid_on is None), Decimal("0"))
        loan.save(update_fields=["due_day", "total_interest", "outstanding_amount"])
        Payment.objects.bulk_create(
            Payment(
                loan=loan,
                kind="EMI",
                amount=i.total,
                paid_on=i.paid_on,
                installment=i,
                payment_method=i.payment_method,
                reference=i.reference,
                notes=i.payment_notes,
                outstanding_after=i.balance_after,
            )
            for i in installments
            if i.paid_on is not None
        )


class Migration(migrations.Migration):
    dependencies = [
        ("loans", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveConstraint(model_name="loan", name="loan_original_positive"),
        migrations.RemoveConstraint(model_name="loan", name="loan_outstanding_within_original"),
        migrations.RemoveConstraint(model_name="loan", name="loan_emi_positive"),
        migrations.RemoveConstraint(model_name="loan", name="loan_rate_percent"),
        migrations.RenameField(model_name="loan", old_name="original_principal", new_name="loan_amount"),
        migrations.RenameField(
            model_name="loan", old_name="outstanding_principal", new_name="outstanding_amount"
        ),
        migrations.AddField(
            model_name="loan",
            name="loan_number",
            field=models.CharField(blank=True, default="", max_length=50),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="loan",
            name="service_charge",
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14),
        ),
        migrations.AddField(
            model_name="loan",
            name="total_interest",
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14),
        ),
        migrations.AddField(
            model_name="loan",
            name="due_day",
            field=models.PositiveSmallIntegerField(default=1),
            preserve_default=False,
        ),
        migrations.AlterField(
            model_name="loan",
            name="interest_rate",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=5, null=True),
        ),
        migrations.CreateModel(
            name="LoanPayment",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    "kind",
                    models.CharField(
                        choices=[
                            ("EMI", "EMI"),
                            ("Part payment", "Part payment"),
                            ("Full prepayment", "Full prepayment"),
                        ],
                        max_length=20,
                    ),
                ),
                ("amount", models.DecimalField(decimal_places=2, max_digits=14)),
                ("fee", models.DecimalField(decimal_places=2, default=0, max_digits=14)),
                ("paid_on", models.DateField()),
                ("payment_method", models.CharField(blank=True, max_length=30)),
                ("reference", models.CharField(blank=True, max_length=100)),
                ("notes", models.TextField(blank=True)),
                ("outstanding_after", models.DecimalField(decimal_places=2, max_digits=14)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "installment",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to="loans.loaninstallment",
                    ),
                ),
                (
                    "loan",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="payments",
                        to="loans.loan",
                    ),
                ),
            ],
            options={"ordering": ["-paid_on", "-created_at"]},
        ),
        migrations.RunPython(convert_existing_loans, migrations.RunPython.noop),
        migrations.RemoveField(model_name="loaninstallment", name="principal"),
        migrations.RemoveField(model_name="loaninstallment", name="interest"),
        migrations.RemoveField(model_name="loaninstallment", name="payment_method"),
        migrations.RemoveField(model_name="loaninstallment", name="reference"),
        migrations.RemoveField(model_name="loaninstallment", name="payment_notes"),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(("loan_amount__gt", 0)), name="loan_amount_positive"
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(("service_charge__gte", 0), ("total_interest__gte", 0)),
                name="loan_extras_not_negative",
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("outstanding_amount__gte", 0),
                    (
                        "outstanding_amount__lte",
                        models.F("loan_amount") + models.F("service_charge") + models.F("total_interest"),
                    ),
                ),
                name="loan_outstanding_within_total",
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(("emi_amount__gt", 0)), name="loan_emi_positive"
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("interest_rate__isnull", True),
                    models.Q(("interest_rate__gte", 0), ("interest_rate__lte", 100)),
                    _connector="OR",
                ),
                name="loan_rate_percent",
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.CheckConstraint(
                condition=models.Q(("due_day__gte", 1), ("due_day__lte", 31)), name="loan_due_day_valid"
            ),
        ),
        migrations.AddConstraint(
            model_name="loan",
            constraint=models.UniqueConstraint(
                condition=models.Q(models.Q(("loan_number", ""), _negated=True), ("deleted_at__isnull", True)),
                fields=("workspace", "loan_number"),
                name="uniq_loan_number_per_workspace",
            ),
        ),
        migrations.AddIndex(
            model_name="loanpayment",
            index=models.Index(fields=["loan", "-paid_on"], name="loanpay_loan_paid_idx"),
        ),
        migrations.AddConstraint(
            model_name="loanpayment",
            constraint=models.CheckConstraint(
                condition=models.Q(("amount__gt", 0)), name="loan_payment_amount_positive"
            ),
        ),
        migrations.AddConstraint(
            model_name="loanpayment",
            constraint=models.CheckConstraint(
                condition=models.Q(("fee__gte", 0)), name="loan_payment_fee_not_negative"
            ),
        ),
    ]
