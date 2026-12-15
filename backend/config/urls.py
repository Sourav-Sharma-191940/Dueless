from django.urls import include, path

urlpatterns = [
    path("api/v1/", include("apps.common.api.urls")),
    path("api/v1/", include("apps.accounts.api.urls")),
    path("api/v1/", include("apps.transactions.api.urls")),
    path("api/v1/", include("apps.loans.api.urls")),
    path("api/v1/", include("apps.subscriptions.api.urls")),
    path("api/v1/", include("apps.bills.api.urls")),
    path("api/v1/", include("apps.insurance.api.urls")),
    path("api/v1/", include("apps.investments.api.urls")),
    path("api/v1/", include("apps.documents.api.urls")),
    path("api/v1/", include("apps.reminders.api.urls")),
    path("api/v1/", include("apps.analytics.api.urls")),
    path("api/v1/", include("apps.dashboard.api.urls")),
]

handler404 = "apps.common.views.not_found"
handler500 = "apps.common.views.server_error"
