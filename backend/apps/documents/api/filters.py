import django_filters
from django.db.models import Q

from ..models import Document


class DocumentFilter(django_filters.FilterSet):
    search = django_filters.CharFilter(method="filter_search")
    ordering = django_filters.OrderingFilter(
        fields=(("created_at", "created_at"), ("name", "name"), ("expires_on", "expires_on")),
    )

    class Meta:
        model = Document
        fields = ["category", "loan", "insurance_policy"]

    def filter_search(self, queryset, name, value):
        value = value.strip()
        if not value:
            return queryset
        return queryset.filter(
            Q(name__icontains=value)
            | Q(original_filename__icontains=value)
            | Q(notes__icontains=value)
        )
