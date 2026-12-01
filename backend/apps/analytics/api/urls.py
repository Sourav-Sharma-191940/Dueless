from django.urls import path

from .views import AnalyticsReportView

urlpatterns = [path("analytics", AnalyticsReportView.as_view())]
