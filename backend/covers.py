"""Local disk cover storage with SSRF protection, image validation, and path confinement."""
from __future__ import annotations

import io
import ipaddress
import os
import re
import socket
import uuid
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

import httpx
from PIL import Image, UnidentifiedImageError

MAX_COVER_BYTES = 5 * 1024 * 1024  # 5 MB
MIN_IMAGE_DIMENSION = 40  # reject 1x1 placeholder pixels from Open Library / Google

ALLOWED_COVER_HOSTS = {
    "books.google.com",
    "books.googleusercontent.com",
    "covers.openlibrary.org",
    "archive.org",
}
ALLOWED_COVER_HOST_SUFFIXES = (
    ".googleusercontent.com",
    ".openlibrary.org",
    ".archive.org",
)

SAFE_FILENAME_RE = re.compile(r"^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$")


def get_covers_dir() -> Path:
    path = Path(os.environ.get("FOLIO_COVERS_DIR", "covers")).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path


def _is_host_allowed(url: str) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        return False
    hostname = (parsed.hostname or "").lower()
    if not hostname:
        return False
    if hostname in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):
        return False
    if not (
        hostname in ALLOWED_COVER_HOSTS
        or any(hostname.endswith(suffix) for suffix in ALLOWED_COVER_HOST_SUFFIXES)
    ):
        return False
    # Resolve DNS and block private/loopback/link-local addresses
    try:
        for info in socket.getaddrinfo(hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
    except socket.gaierror:
        return False
    return True


def _validate_and_encode_jpeg(raw_bytes: bytes) -> bytes:
    """Validate real image bytes via Pillow and normalize to clean RGB JPEG."""
    if not raw_bytes or len(raw_bytes) > MAX_COVER_BYTES:
        raise ValueError("Cover image is empty or exceeds the 5 MB limit.")
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            width, height = img.size
            if width < MIN_IMAGE_DIMENSION or height < MIN_IMAGE_DIMENSION:
                raise ValueError("Cover image is too small (likely a placeholder).")
            if img.mode not in ("RGB", "L"):
                # Composite transparency on archival white paper
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (255, 255, 255))
                background.paste(rgba, mask=rgba.split()[3])
                out_img = background
            else:
                out_img = img.convert("RGB")
            # Cap oversized uploads cleanly while keeping sharp cover resolution
            out_img.thumbnail((1200, 1800), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            out_img.save(buf, format="JPEG", quality=88, optimize=True)
            return buf.getvalue()
    except UnidentifiedImageError as exc:
        raise ValueError("File is not a valid image (JPEG, PNG, or WebP required).") from exc


def resolve_cover_file(filename: str) -> Path:
    """Resolve a cover filename strictly inside the covers directory."""
    if not SAFE_FILENAME_RE.match(filename):
        raise ValueError("Invalid cover filename.")
    base_dir = get_covers_dir()
    resolved = (base_dir / filename).resolve()
    if resolved.parent != base_dir:
        raise ValueError("Path traversal rejected.")
    return resolved


def save_cover_bytes(raw_bytes: bytes, isbn13: Optional[str] = None) -> str:
    """Validate and save cover bytes to covers/<isbn13>.jpg (or manual-<id>.jpg)."""
    jpeg_bytes = _validate_and_encode_jpeg(raw_bytes)
    if isbn13 and re.match(r"^\d{13}$", isbn13):
        filename = f"{isbn13}.jpg"
    else:
        filename = f"manual-{uuid.uuid4().hex[:12]}.jpg"
    target = resolve_cover_file(filename)
    target.write_bytes(jpeg_bytes)
    return f"/covers/{filename}"


async def download_cover_to_disk(
    cover_url: str,
    isbn13: Optional[str] = None,
    timeout: float = 8.0,
) -> Optional[str]:
    """Download an allowlisted remote cover URL and persist it locally as JPEG."""
    if not cover_url or not _is_host_allowed(cover_url):
        return None
    user_agent = os.environ.get(
        "FOLIO_USER_AGENT", "FolioReadingLog/1.0 (personal-single-user)"
    )
    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=True,
            headers={"User-Agent": user_agent},
        ) as client:
            response = await client.get(cover_url)
            if response.status_code != 200:
                return None
            # Verify final redirect destination is still allowlisted
            if not _is_host_allowed(str(response.url)):
                return None
            content_type = response.headers.get("content-type", "").lower()
            if not content_type.startswith("image/"):
                return None
            if len(response.content) > MAX_COVER_BYTES:
                return None
            return save_cover_bytes(response.content, isbn13=isbn13)
    except (httpx.HTTPError, ValueError):
        return None


async def download_best_cover(
    candidate_urls: list[str],
    isbn13: Optional[str] = None,
) -> Optional[str]:
    """Try candidate cover URLs in priority order, saving the first valid cover."""
    for url in candidate_urls:
        saved = await download_cover_to_disk(url, isbn13=isbn13)
        if saved:
            return saved
    return None
