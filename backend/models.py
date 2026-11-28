"""Pydantic data models for Folio books, authors, and metadata lookups."""
from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

BookFormat = Literal["paperback", "hardcover", "ebook", "audiobook"]


class AuthorEntry(BaseModel):
    name: str = Field(..., min_length=1, max_length=300)
    romanized: Optional[str] = Field(default=None, max_length=300)


class BookBase(BaseModel):
    isbn13: Optional[str] = Field(default=None, max_length=20)
    isbn10: Optional[str] = Field(default=None, max_length=20)
    title: str = Field(..., min_length=1, max_length=500)
    title_romanized: Optional[str] = Field(default=None, max_length=500)
    title_translated: Optional[str] = Field(default=None, max_length=500)
    subtitle: Optional[str] = Field(default=None, max_length=500)
    original_title: Optional[str] = Field(default=None, max_length=500)
    authors: list[AuthorEntry] = Field(default_factory=list)
    translators: list[str] = Field(default_factory=list)
    publisher: Optional[str] = Field(default=None, max_length=300)
    publication_date: Optional[str] = Field(default=None, max_length=64)
    language: Optional[str] = Field(default=None, max_length=16)
    original_language: Optional[str] = Field(default=None, max_length=16)
    script: Optional[str] = Field(default=None, max_length=16)
    page_count: Optional[int] = Field(default=None, ge=1, le=50000)
    format: Optional[BookFormat] = Field(default=None)
    series_name: Optional[str] = Field(default=None, max_length=300)
    series_number: Optional[str] = Field(default=None, max_length=64)
    subjects: list[str] = Field(default_factory=list)
    description: Optional[str] = Field(default=None, max_length=10000)
    cover_path: Optional[str] = Field(default=None, max_length=500)
    source_ids: dict[str, str] = Field(default_factory=dict)
    provenance: dict[str, str] = Field(default_factory=dict)
    raw_responses: dict[str, Any] = Field(default_factory=dict)


class BookCreate(BookBase):
    """Payload to create a new book; cover_url can be passed for server-side download."""
    cover_url: Optional[str] = Field(default=None, max_length=1000)


class BookUpdate(BookBase):
    """Payload to update an existing book."""
    cover_url: Optional[str] = Field(default=None, max_length=1000)


class BookResponse(BookBase):
    id: int
    created_at: str
    updated_at: str


class SourceTrace(BaseModel):
    source: str
    label: str
    status: Literal["found", "not_found", "error", "skipped"]
    duration_ms: int
    fields_provided: list[str] = Field(default_factory=list)
    error: Optional[str] = None


class LookupResult(BaseModel):
    found: bool
    isbn13: str
    isbn10: Optional[str] = None
    book: Optional[BookBase] = None
    cover_candidates: list[dict[str, str]] = Field(default_factory=list)
    sources_tried: list[SourceTrace] = Field(default_factory=list)
    message: Optional[str] = None


class SearchCandidate(BaseModel):
    source: str
    source_label: str
    isbn13: Optional[str] = None
    isbn10: Optional[str] = None
    title: str
    subtitle: Optional[str] = None
    authors: list[AuthorEntry] = Field(default_factory=list)
    publisher: Optional[str] = None
    publication_date: Optional[str] = None
    language: Optional[str] = None
    script: Optional[str] = None
    page_count: Optional[int] = None
    subjects: list[str] = Field(default_factory=list)
    description: Optional[str] = None
    cover_url: Optional[str] = None
    source_id: Optional[str] = None


class SearchResponse(BaseModel):
    query: str
    language: Optional[str] = None
    detected_script: str
    candidates: list[SearchCandidate] = Field(default_factory=list)
    sources_tried: list[SourceTrace] = Field(default_factory=list)
