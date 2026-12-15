from rest_framework.routers import SimpleRouter

from .views import PolicyViewSet

router = SimpleRouter(trailing_slash=False)
router.register("insurance", PolicyViewSet, basename="insurance-policy")

urlpatterns = router.urls
