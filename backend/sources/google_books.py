"""Google Books API v1 metadata source plugin."""
from __future__ import annotations

import os
from typing import Any, Optional

import httpx

from backend.isbn import detect_script, normalize_text, parse_isbn
from backend.models import AuthorEntry, SearchCandidate
from backend.sources import SourceBookData

GOOGLE_BOOKS_ENDPOINT = "https://www.googleapis.com/books/v1/volumes"


def _best_cover_url(image_links: Optional[dict[str, str]]) -> Optional[str]:
    if not image_links:
        return None
    for key in ("extraLarge", "large", "medium", "small", "thumbnail", "smallThumbnail"):
        url = image_links.get(key)
        if url:
            # Prefer HTTPS and remove curled-edge parameter if present
            secure = url.replace("http://", "https://").replace("&edge=curl", "")
            return secure
    return None


def _extract_isbns(identifiers: list[dict[str, str]]) -> tuple[Optional[str], Optional[str]]:
    isbn13: Optional[str] = None
    isbn10: Optional[str] = None
    for ident in identifiers or []:
        kind = ident.get("type", "")
        val = ident.get("identifier", "")
        if kind == "ISBN_13" and val:
            try:
                parsed = parse_isbn(val)
                isbn13 = parsed.isbn13
                isbn10 = isbn10 or parsed.isbn10
            except ValueError:
                pass
        elif kind == "ISBN_10" and val:
            try:
                parsed = parse_isbn(val)
                isbn10 = parsed.isbn10
                isbn13 = isbn13 or parsed.isbn13
            except ValueError:
                pass
    return isbn13, isbn10


class GoogleBooksSource:
    source_id = "google_books"
    label = "Google Books"

    def __init__(self, timeout: float = 8.0) -> None:
        self.timeout = timeout

    def _params_with_key(self, params: dict[str, Any]) -> dict[str, Any]:
        api_key = os.environ.get("GOOGLE_BOOKS_API_KEY", "").strip()
        if api_key:
            params["key"] = api_key
        return params

    def _parse_volume(self, item: dict[str, Any]) -> SourceBookData:
        info = item.get("volumeInfo") or {}
        isbn13, isbn10 = _extract_isbns(info.get("industryIdentifiers") or [])
        title = normalize_text(info.get("title"))
        authors = [
            AuthorEntry(name=normalize_text(name) or name)
            for name in (info.get("authors") or [])
            if name and str(name).strip()
        ]
        subjects = [
            normalize_text(cat) or cat
            for cat in (info.get("categories") or [])
            if cat and str(cat).strip()
        ]
        page_count = info.get("pageCount")
        if not isinstance(page_count, int) or page_count <= 0:
            page_count = None

        return SourceBookData(
            source_id_key="google_books_id",
            source_record_id=item.get("id"),
            isbn13=isbn13,
            isbn10=isbn10,
            title=title,
            subtitle=normalize_text(info.get("subtitle")),
            authors=authors,
            publisher=normalize_text(info.get("publisher")),
            publication_date=normalize_text(info.get("publishedDate")),
            language=(info.get("language") or "").lower().strip() or None,
            script=detect_script(title) if title else None,
            page_count=page_count,
            subjects=subjects,
            description=normalize_text(info.get("description")),
            cover_url=_best_cover_url(info.get("imageLinks")),
            raw=item,
        )

    async def lookup_by_isbn(
        self,
        isbn13: str,
        isbn10: Optional[str] = None,
    ) -> Optional[SourceBookData]:
        user_agent = os.environ.get(
            "FOLIO_USER_AGENT", "FolioReadingLog/1.0 (personal-single-user)"
        )
        params = self._params_with_key({"q": f"isbn:{isbn13}", "maxResults": 3})
        async with httpx.AsyncClient(
            timeout=self.timeout,
            headers={"User-Agent": user_agent},
        ) as client:
            resp = await client.get(GOOGLE_BOOKS_ENDPOINT, params=params)
            if resp.status_code == 429:
                raise RuntimeError("Google Books rate limit reached (set GOOGLE_BOOKS_API_KEY in .env for higher quota).")
            resp.raise_for_status()
            payload = resp.json()
            items = payload.get("items") or []
            if not items and isbn10:
                params10 = self._params_with_key({"q": f"isbn:{isbn10}", "maxResults": 3})
                resp10 = await client.get(GOOGLE_BOOKS_ENDPOINT, params=params10)
                if resp10.status_code == 200:
                    items = resp10.json().get("items") or []
            if not items:
                return None

            # Prefer an item whose industryIdentifiers explicitly matches isbn13
            for item in items:
                parsed = self._parse_volume(item)
                if parsed.isbn13 == isbn13:
                    return parsed
            return self._parse_volume(items[0])

    async def search(
        self,
        query: str,
        language: Optional[str] = None,
        limit: int = 8,
    ) -> list[SearchCandidate]:
        user_agent = os.environ.get(
            "FOLIO_USER_AGENT", "FolioReadingLog/1.0 (personal-single-user)"
        )
        params: dict[str, Any] = {
            "q": query.strip(),
            "maxResults": min(max(limit, 1), 20),
        }
        if language and language.strip():
            params["langRestrict"] = language.strip().lower()[:2]
        params = self._params_with_key(params)

        async with httpx.AsyncClient(
            timeout=self.timeout,
            headers={"User-Agent": user_agent},
        ) as client:
            resp = await client.get(GOOGLE_BOOKS_ENDPOINT, params=params)
            if resp.status_code == 429:
                raise RuntimeError("Google Books rate limit reached.")
            resp.raise_for_status()
            items = resp.json().get("items") or []

        candidates: list[SearchCandidate] = []
        for item in items:
            parsed = self._parse_volume(item)
            if not parsed.title:
                continue
            candidates.append(
                SearchCandidate(
                    source=self.source_id,
                    source_label=self.label,
                    isbn13=parsed.isbn13,
                    isbn10=parsed.isbn10,
                    title=parsed.title,
                    subtitle=parsed.subtitle,
                    authors=parsed.authors,
                    publisher=parsed.publisher,
                    publication_date=parsed.publication_date,
                    language=parsed.language,
                    script=parsed.script,
                    page_count=parsed.page_count,
                    subjects=parsed.subjects,
                    description=parsed.description,
                    cover_url=parsed.cover_url,
                    source_id=parsed.source_record_id,
                )
            )
        return candidates
