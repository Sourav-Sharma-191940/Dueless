import django_filters
from django.db.models import Q

from ..models import Transaction


class TransactionFilter(django_filters.FilterSet):
    search = django_filters.CharFilter(method="filter_search")
    date_from = django_filters.DateFilter(field_name="date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="date", lookup_expr="lte")
    ordering = django_filters.OrderingFilter(
        fields=(("date", "date"), ("amount", "amount"), ("created_at", "created_at")),
    )

    class Meta:
        model = Transaction
        fields = ["type", "category", "payment_method"]

    def filter_search(self, queryset, name, value):
        value = value.strip()
        if not value:
            return queryset
        return queryset.filter(
            Q(description__icontains=value)
            | Q(merchant__icontains=value)
            | Q(category__icontains=value)
        )
