from abc import ABC, abstractmethod
from collections.abc import Iterator
from dataclasses import dataclass, field


@dataclass(frozen=True)
class UploadInstruction:
    """How the client should send the file.

    "api": POST it as multipart form data (field `file`) to `url`, a path on Dueless's own API.
    "direct": PUT the raw bytes to `url` with `headers`; the provider (S3) receives them directly
    and the client then confirms.
    """

    mode: str
    url: str
    method: str = "POST"
    headers: dict = field(default_factory=dict)


class Storage(ABC):
    """Where document files live. One implementation per provider; a document remembers which."""

    name: str

    def key_for(self, document) -> str:
        """The key a document's file will have, when it can be known before the upload."""
        return ""

    @abstractmethod
    def upload_instruction(self, document) -> UploadInstruction: ...

    def store(self, document, uploaded_file) -> None:
        """Receive the bytes (providers that use `mode="api"`). Sets `document.storage_key`."""
        raise NotImplementedError

    @abstractmethod
    def size_in_storage(self, document) -> int | None:
        """Size of the stored file, or None when it is not there."""

    def open(self, document) -> Iterator[bytes]:
        """The file's bytes (providers that serve through Dueless)."""
        raise NotImplementedError

    def direct_url(self, document, filename: str, inline: bool) -> str | None:
        """A short-lived link the browser can fetch from the provider itself, if there is one."""
        return None

    @abstractmethod
    def delete(self, document) -> None: ...
