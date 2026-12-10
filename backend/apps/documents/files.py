"""What files Dueless accepts, and how it decides. The client's own claims (content type, size) are
hints only: the server fixes the content type from the extension and checks the real bytes."""

import os
import re

from rest_framework.exceptions import ValidationError

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# extension -> the one content type we serve it as
ALLOWED = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".docx": DOCX,
    ".xlsx": XLSX,
    ".txt": "text/plain",
    ".csv": "text/csv",
}
# Safe to display in the browser. Everything else is downloaded.
INLINE_TYPES = {"application/pdf", "image/png", "image/jpeg", "image/webp"}

_SIGNATURES = {
    "application/pdf": (b"%PDF-",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
    DOCX: (b"PK\x03\x04",),
    XLSX: (b"PK\x03\x04",),
}


def extension_of(filename: str) -> str:
    return os.path.splitext(filename)[1].lower()


def clean_filename(filename: str) -> str:
    """The bare file name: no folders, no control characters, at most 255 characters."""
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip()
    return name[-255:] if len(name) > 255 else name


def file_type_label(filename: str) -> str:
    return extension_of(filename).lstrip(".").upper()


def content_type_for(filename: str) -> str:
    return ALLOWED[extension_of(filename)]


def check_declared(filename: str, size: int, max_bytes: int) -> str:
    """Validate what the client says it will upload. Returns the cleaned file name."""
    name = clean_filename(filename)
    if not name or extension_of(name) not in ALLOWED:
        allowed = ", ".join(sorted(e.lstrip(".") for e in ALLOWED))
        raise ValidationError(
            {"filename": f"This file type is not supported. Use one of: {allowed}."}
        )
    if size < 1:
        raise ValidationError({"size_bytes": "The file is empty."})
    if size > max_bytes:
        raise ValidationError(
            {"size_bytes": f"The file is too large. The limit is {max_bytes // (1024 * 1024)} MB."}
        )
    return name


def check_content(filename: str, head: bytes) -> None:
    """Make sure the bytes are what the extension says (a renamed .exe is not a PDF)."""
    content_type = content_type_for(filename)
    if content_type == "image/webp":
        ok = head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    elif content_type in _SIGNATURES:
        ok = any(head.startswith(sig) for sig in _SIGNATURES[content_type])
    else:  # plain text and CSV have no signature: just refuse binary data
        ok = b"\x00" not in head
    if not ok:
        raise ValidationError(
            {"file": "The file does not match its type. Check that it is not damaged."}
        )
