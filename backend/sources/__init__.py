"""Common protocol and normalized record structure for book metadata sources."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional, Protocol

from backend.models import AuthorEntry, SearchCandidate


@dataclass
class SourceBookData:
    source_id_key: str  # e.g. "google_books_id", "openlibrary_id"
    source_record_id: Optional[str] = None
    isbn13: Optional[str] = None
    isbn10: Optional[str] = None
    title: Optional[str] = None
    title_romanized: Optional[str] = None
    title_translated: Optional[str] = None
    subtitle: Optional[str] = None
    original_title: Optional[str] = None
    authors: list[AuthorEntry] = field(default_factory=list)
    translators: list[str] = field(default_factory=list)
    publisher: Optional[str] = None
    publication_date: Optional[str] = None
    language: Optional[str] = None
    original_language: Optional[str] = None
    script: Optional[str] = None
    page_count: Optional[int] = None
    format: Optional[str] = None
    series_name: Optional[str] = None
    series_number: Optional[str] = None
    subjects: list[str] = field(default_factory=list)
    description: Optional[str] = None
    cover_url: Optional[str] = None
    raw: dict[str, Any] = field(default_factory=dict)


class BookSource(Protocol):
    source_id: str
    label: str

    async def lookup_by_isbn(self, isbn13: str, isbn10: Optional[str] = None) -> Optional[SourceBookData]:
        ...

    async def search(self, query: str, language: Optional[str] = None, limit: int = 8) -> list[SearchCandidate]:
        ...
