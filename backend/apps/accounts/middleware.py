from . import devices


class DeviceActivityMiddleware:
    """Keeps each device's "last active" time fresh. Runs after authentication."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            devices.touch(request)
        return response
