from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from ..models import LoanPayment
from .serializers import (
    InstallmentSerializer,
    LoanCreateSerializer,
    LoanPaymentCreateSerializer,
    LoanPaymentSerializer,
    LoanSerializer,
    LoanUpdateSerializer,
)

Kind = LoanPayment.Kind


class LoanViewSet(WorkspaceScopedViewSet):
    queryset = selectors.loans_with_schedule_facts()
    serializer_class = LoanSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def _read(self, pk) -> dict:
        """The loan as the API shows it, with its derived facts (re-read after a write)."""
        return LoanSerializer(self.get_queryset().get(pk=pk)).data

    def create(self, request, *args, **kwargs):
        serializer = LoanCreateSerializer(data=request.data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        loan = services.create_loan(
            workspace=self.workspace_context.workspace,
            user=request.user,
            **serializer.validated_data,
        )
        return Response(self._read(loan.pk), status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        loan = self.get_object()
        serializer = LoanUpdateSerializer(
            data=request.data,
            partial=True,
            context={**self.get_serializer_context(), "loan": loan},
        )
        serializer.is_valid(raise_exception=True)
        details = dict(serializer.validated_data)
        terms = details.pop("terms", None)
        with transaction.atomic():
            if terms is not None:
                loan = services.update_loan_terms(loan, **terms)
            for field, value in details.items():
                setattr(loan, field, value)
            if details:
                loan.save(update_fields=[*details, "updated_at"])
        return Response(self._read(loan.pk))

    @action(detail=True, methods=["get"])
    def schedule(self, request, pk=None):
        """Every installment of the loan, in order, with its status."""
        loan = self.get_object()
        return Response(InstallmentSerializer(loan.installments.all(), many=True).data)

    @action(detail=True, methods=["get", "post"])
    def payments(self, request, pk=None):
        """GET: payments made so far. POST: record an EMI, part payment or full prepayment."""
        loan = self.get_object()
        if request.method == "GET":
            rows = loan.payments.select_related("installment")
            return Response(LoanPaymentSerializer(rows, many=True).data)

        serializer = LoanPaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        kind = data.pop("kind")
        if kind == Kind.EMI:
            services.pay_emis(loan, user=request.user, **data)
        elif kind == Kind.PART:
            services.part_payment(loan, user=request.user, **data)
        else:
            services.full_prepayment(loan, user=request.user, **data)
        return Response(self._read(loan.pk), status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Totals for the stat cards."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))

    @action(detail=False, methods=["get"])
    def upcoming(self, request):
        """Each open loan's next EMI due within 30 days, soonest first."""
        return Response(
            selectors.upcoming_emis(self.workspace_context.workspace, timezone.localdate())
        )
