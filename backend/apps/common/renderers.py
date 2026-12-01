from rest_framework.renderers import JSONRenderer


class EnvelopeJSONRenderer(JSONRenderer):
    """Wrap every successful response as `{ "success": true, "data": ..., "meta": ... }`.

    This is the contract `frontend/src/shared/lib/api/types.ts` expects. Error
    responses (status >= 400) are already shaped by `api_exception_handler`, so
    they pass through untouched.

    Views never return an empty 204: the frontend parses a JSON body from every
    response, so "nothing to return" is `data: null` with status 200.
    """

    def render(self, data, accepted_media_type=None, renderer_context=None):
        response = (renderer_context or {}).get("response")
        if response is None or response.status_code >= 400:
            return super().render(data, accepted_media_type, renderer_context)

        meta = getattr(response, "meta", None)
        return super().render(
            {"success": True, "data": data, "meta": meta},
            accepted_media_type,
            renderer_context,
        )
