from django.urls import path
from rest_framework.routers import SimpleRouter

from .storage_views import (
    GoogleCallbackView,
    GoogleConnectView,
    GoogleDisconnectView,
    StorageSettingsView,
)
from .views import DocumentViewSet

router = SimpleRouter(trailing_slash=False)
router.register("documents", DocumentViewSet, basename="document")

urlpatterns = [
    path("storage", StorageSettingsView.as_view()),
    path("storage/google/connect", GoogleConnectView.as_view()),
    path("storage/google/callback", GoogleCallbackView.as_view()),
    path("storage/google/disconnect", GoogleDisconnectView.as_view()),
    *router.urls,
]
