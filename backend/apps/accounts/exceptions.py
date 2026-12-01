from rest_framework import exceptions, status


class InvalidCredentialsError(exceptions.APIException):
    """Wrong email or password. One message for every cause, so emails cannot be probed."""

    status_code = status.HTTP_401_UNAUTHORIZED
    default_code = "invalid_credentials"
    default_detail = "Incorrect email or password."
