from django.http import JsonResponse

# Plain Django views (outside DRF) used for errors DRF never sees: unknown URLs,
# crashes, and CSRF failures raised by the middleware.


def _json_error(status: int, code: str, message: str) -> JsonResponse:
    return JsonResponse(
        {"success": False, "error": {"code": code, "message": message}}, status=status
    )


def not_found(request, exception=None):
    return _json_error(404, "not_found", "That resource was not found.")


def server_error(request):
    return _json_error(500, "server_error", "Something went wrong on our side. Please try again.")


def csrf_failure(request, reason=""):
    return _json_error(
        403,
        "csrf_failed",
        "Your session could not be verified. Refresh the page and try again.",
    )
