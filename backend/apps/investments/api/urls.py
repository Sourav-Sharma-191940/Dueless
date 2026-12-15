from rest_framework.routers import SimpleRouter

from .views import HoldingViewSet

router = SimpleRouter(trailing_slash=False)
router.register("investments", HoldingViewSet, basename="holding")

urlpatterns = router.urls
