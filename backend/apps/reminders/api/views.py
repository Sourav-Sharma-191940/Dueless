from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.workspaces.api.viewsets import WorkspaceScopedViewSet

from .. import selectors, services
from ..models import Reminder
from .serializers import CompleteSerializer, ReminderSerializer, SnoozeSerializer


class ReminderViewSet(WorkspaceScopedViewSet):
    queryset = Reminder.objects.order_by("due_date", "due_time", "title")
    serializer_class = ReminderSerializer

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        """Mark done. A repeating reminder also gets its next occurrence, returned as `next`."""
        reminder = self.get_object()
        serializer = CompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        done, following = services.complete(
            reminder,
            due_date=serializer.validated_data["due_date"],
            completed_on=timezone.localdate(),
        )
        context = self.get_serializer_context()
        return Response(
            {
                **ReminderSerializer(done, context=context).data,
                "next": ReminderSerializer(following, context=context).data if following else None,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def snooze(self, request, pk=None):
        """Hide from "needs attention" for `days` (default 1)."""
        reminder = self.get_object()
        serializer = SnoozeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        snoozed = services.snooze(
            reminder, days=serializer.validated_data["days"], today=timezone.localdate()
        )
        return Response(ReminderSerializer(snoozed, context=self.get_serializer_context()).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """How many reminders are in each state, for the stat cards."""
        return Response(selectors.summarize(self.workspace_context.workspace, timezone.localdate()))
