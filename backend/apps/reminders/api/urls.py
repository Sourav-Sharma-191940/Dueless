from rest_framework.routers import SimpleRouter

from .views import ReminderViewSet

router = SimpleRouter(trailing_slash=False)
router.register("reminders", ReminderViewSet, basename="reminder")

urlpatterns = router.urls
