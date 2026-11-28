"""Tier 1 lookup orchestration and priority-based field merging with provenance."""
from __future__ import annotations

import asyncio
import time
from typing import Any, Optional

from backend.isbn import detect_script, parse_isbn
from backend.models import BookBase, LookupResult, SearchCandidate, SearchResponse, SourceTrace
from backend.sources import BookSource, SourceBookData
from backend.sources.google_books import GoogleBooksSource
from backend.sources.open_library import OpenLibrarySource

MERGE_FIELDS = (
    "title",
    "title_romanized",
    "title_translated",
    "subtitle",
    "original_title",
    "authors",
    "translators",
    "publisher",
    "publication_date",
    "language",
    "original_language",
    "script",
    "page_count",
    "format",
    "series_name",
    "series_number",
    "subjects",
    "description",
)


def _is_populated(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, dict)):
        return len(value) > 0
    return True


def merge_source_records(
    isbn13: str,
    isbn10: Optional[str],
    ordered_results: list[tuple[str, SourceBookData]],
) -> tuple[Optional[BookBase], list[dict[str, str]]]:
    """Merge multiple SourceBookData hits in priority order, recording field provenance."""
    if not ordered_results:
        return None, []

    merged: dict[str, Any] = {
        "isbn13": isbn13,
        "isbn10": isbn10,
        "authors": [],
        "translators": [],
        "subjects": [],
        "source_ids": {},
        "provenance": {},
        "raw_responses": {},
    }
    cover_candidates: list[dict[str, str]] = []
    seen_cover_urls: set[str] = set()

    for source_id, record in ordered_results:
        if record.source_record_id:
            merged["source_ids"][record.source_id_key] = record.source_record_id
        if record.raw:
            merged["raw_responses"][source_id] = record.raw
        if record.cover_url and record.cover_url not in seen_cover_urls:
            seen_cover_urls.add(record.cover_url)
            cover_candidates.append({"source": source_id, "url": record.cover_url})

        for field_name in MERGE_FIELDS:
            if _is_populated(merged.get(field_name)):
                continue
            val = getattr(record, field_name, None)
            if _is_populated(val):
                merged[field_name] = val
                merged["provenance"][field_name] = source_id

    if not merged.get("title"):
        return None, cover_candidates

    if not merged.get("script"):
        merged["script"] = detect_script(merged["title"])

    return BookBase(**merged), cover_candidates


def get_phase1_sources() -> list[BookSource]:
    return [GoogleBooksSource(), OpenLibrarySource()]


async def _run_source_isbn(
    source: BookSource,
    isbn13: str,
    isbn10: Optional[str],
) -> tuple[SourceTrace, Optional[SourceBookData]]:
    started = time.perf_counter()
    try:
        data = await source.lookup_by_isbn(isbn13, isbn10)
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        if data is None:
            return (
                SourceTrace(
                    source=source.source_id,
                    label=source.label,
                    status="not_found",
                    duration_ms=elapsed_ms,
                ),
                None,
            )
        provided = [f for f in MERGE_FIELDS if _is_populated(getattr(data, f, None))]
        if data.cover_url:
            provided.append("cover")
        return (
            SourceTrace(
                source=source.source_id,
                label=source.label,
                status="found",
                duration_ms=elapsed_ms,
                fields_provided=provided,
            ),
            data,
        )
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return (
            SourceTrace(
                source=source.source_id,
                label=source.label,
                status="error",
                duration_ms=elapsed_ms,
                error=str(exc),
            ),
            None,
        )


async def lookup_isbn(
    raw_isbn: str,
    sources: Optional[list[BookSource]] = None,
) -> LookupResult:
    """Validate ISBN, query Tier 1 sources in parallel with priority ordering, and merge."""
    parsed = parse_isbn(raw_isbn)
    active_sources = sources if sources is not None else get_phase1_sources()

    tasks = [_run_source_isbn(src, parsed.isbn13, parsed.isbn10) for src in active_sources]
    results = await asyncio.gather(*tasks)

    traces: list[SourceTrace] = []
    hits: list[tuple[str, SourceBookData]] = []
    for src, (trace, data) in zip(active_sources, results):
        traces.append(trace)
        if data is not None:
            hits.append((src.source_id, data))

    merged_book, cover_candidates = merge_source_records(parsed.isbn13, parsed.isbn10, hits)

    if merged_book is None:
        return LookupResult(
            found=False,
            isbn13=parsed.isbn13,
            isbn10=parsed.isbn10,
            book=None,
            cover_candidates=[],
            sources_tried=traces,
            message=(
                f"No edition matching ISBN {parsed.isbn13} was found in Google Books or Open Library. "
                "You can enter the book details manually and upload a cover photo."
            ),
        )

    return LookupResult(
        found=True,
        isbn13=parsed.isbn13,
        isbn10=parsed.isbn10,
        book=merged_book,
        cover_candidates=cover_candidates,
        sources_tried=traces,
    )


async def _run_source_search(
    source: BookSource,
    query: str,
    language: Optional[str],
    limit: int,
) -> tuple[SourceTrace, list[SearchCandidate]]:
    started = time.perf_counter()
    try:
        items = await source.search(query, language=language, limit=limit)
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return (
            SourceTrace(
                source=source.source_id,
                label=source.label,
                status="found" if items else "not_found",
                duration_ms=elapsed_ms,
                fields_provided=[f"{len(items)} matches"] if items else [],
            ),
            items,
        )
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return (
            SourceTrace(
                source=source.source_id,
                label=source.label,
                status="error",
                duration_ms=elapsed_ms,
                error=str(exc),
            ),
            [],
        )


async def search_books(
    query: str,
    language: Optional[str] = None,
    limit: int = 8,
    sources: Optional[list[BookSource]] = None,
) -> SearchResponse:
    """Search Google Books and Open Library by title/author and return candidate editions."""
    cleaned = query.strip()
    detected = detect_script(cleaned)
    active_sources = sources if sources is not None else get_phase1_sources()

    tasks = [_run_source_search(src, cleaned, language, limit) for src in active_sources]
    results = await asyncio.gather(*tasks)

    traces: list[SourceTrace] = []
    combined: list[SearchCandidate] = []
    seen_keys: set[str] = set()

    for trace, items in results:
        traces.append(trace)
        for item in items:
            dedup_key = item.isbn13 or f"{item.title.lower()}::{(item.authors[0].name.lower() if item.authors else '')}"
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            combined.append(item)

    return SearchResponse(
        query=cleaned,
        language=language,
        detected_script=detected,
        candidates=combined[: limit * 2],
        sources_tried=traces,
    )
