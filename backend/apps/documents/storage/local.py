import os
from collections.abc import Iterator
from pathlib import Path

from django.conf import settings

from .base import Storage, UploadInstruction
from .errors import StorageError

CHUNK = 64 * 1024


class LocalStorage(Storage):
    """Files on this server's disk. For development; production uses S3."""

    name = "local"

    def _root(self) -> Path:
        return Path(settings.DOCUMENT_LOCAL_ROOT).resolve()

    def key_for(self, document) -> str:
        return f"{document.workspace_id}/{document.id}"

    def _path(self, document) -> Path:
        path = (self._root() / document.storage_key).resolve()
        # The key is built from ids, but never trust a stored string to stay inside the root.
        if self._root() not in path.parents:
            raise StorageError("The stored file location is not valid.")
        return path

    def upload_instruction(self, document) -> UploadInstruction:
        return UploadInstruction(mode="api", url=f"/documents/{document.id}/content")

    def store(self, document, uploaded_file) -> None:
        path = self._path(document)
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with open(path, "wb") as out:
                for chunk in uploaded_file.chunks(CHUNK):
                    out.write(chunk)
        except OSError:
            raise StorageError from None

    def size_in_storage(self, document) -> int | None:
        try:
            return self._path(document).stat().st_size
        except FileNotFoundError:
            return None

    def open(self, document) -> Iterator[bytes]:
        try:
            handle = open(self._path(document), "rb")  # noqa: SIM115 - closed by the generator
        except FileNotFoundError:
            raise StorageError("The file is missing from storage.") from None

        def chunks():
            with handle:
                while block := handle.read(CHUNK):
                    yield block

        return chunks()

    def delete(self, document) -> None:
        try:
            os.remove(self._path(document))
        except FileNotFoundError:
            pass
