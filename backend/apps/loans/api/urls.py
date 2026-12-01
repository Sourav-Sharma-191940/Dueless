from rest_framework.routers import SimpleRouter

from .views import LoanViewSet

router = SimpleRouter(trailing_slash=False)
router.register("loans", LoanViewSet, basename="loan")

urlpatterns = router.urls
