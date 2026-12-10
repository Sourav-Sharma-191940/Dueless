from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings

from .base import Storage, UploadInstruction
from .errors import StorageError


class S3Storage(Storage):
    """Files in a private S3 bucket. The browser sends and fetches them directly through short-lived
    presigned links, so file bytes never pass through Dueless's servers."""

    name = "s3"

    def __init__(self, client=None):
        self._client = client

    @property
    def client(self):
        if self._client is None:
            import boto3

            self._client = boto3.client(
                "s3",
                region_name=settings.AWS_S3_REGION_NAME,
                config=Config(signature_version="s3v4"),
            )
        return self._client

    @property
    def bucket(self) -> str:
        return settings.AWS_STORAGE_BUCKET_NAME

    def key_for(self, document) -> str:
        return f"documents/{document.workspace_id}/{document.id}"

    def upload_instruction(self, document) -> UploadInstruction:
        # Length and type are part of the signature, so S3 refuses any other upload to this link.
        url = self.client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.bucket,
                "Key": document.storage_key,
                "ContentType": document.content_type,
                "ContentLength": document.size_bytes,
            },
            ExpiresIn=settings.DOCUMENT_URL_TTL_SECONDS,
        )
        return UploadInstruction(
            mode="direct", method="PUT", url=url, headers={"Content-Type": document.content_type}
        )

    def size_in_storage(self, document) -> int | None:
        try:
            return self.client.head_object(Bucket=self.bucket, Key=document.storage_key)[
                "ContentLength"
            ]
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                return None
            raise StorageError from None
        except BotoCoreError:
            raise StorageError from None

    def direct_url(self, document, filename: str, inline: bool) -> str | None:
        disposition = "inline" if inline else "attachment"
        safe = filename.replace('"', "")
        return self.client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.bucket,
                "Key": document.storage_key,
                "ResponseContentType": document.content_type,
                "ResponseContentDisposition": f'{disposition}; filename="{safe}"',
            },
            ExpiresIn=settings.DOCUMENT_URL_TTL_SECONDS,
        )

    def delete(self, document) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=document.storage_key)
        except (ClientError, BotoCoreError):
            raise StorageError from None
