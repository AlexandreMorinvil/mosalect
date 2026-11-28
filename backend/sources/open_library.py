"""Open Library Books API & Covers API source plugin (no API key required)."""
from __future__ import annotations

import os
from typing import Any, Optional

import httpx

from backend.isbn import detect_script, normalize_text, parse_isbn
from backend.models import AuthorEntry, SearchCandidate
from backend.sources import SourceBookData

OPEN_LIBRARY_BASE = "https://openlibrary.org"
OPEN_LIBRARY_COVERS = "https://covers.openlibrary.org"

# Map common ISO 639-2/B codes used by Open Library to ISO 639-1 two-letter codes
ISO639_2_TO_1 = {
    "eng": "en",
    "fre": "fr",
    "fra": "fr",
    "spa": "es",
    "por": "pt",
    "ger": "de",
    "deu": "de",
    "jpn": "ja",
    "ind": "id",
    "chi": "zh",
    "zho": "zh",
    "kor": "ko",
    "ara": "ar",
    "hin": "hi",
    "rus": "ru",
    "ita": "it",
    "tur": "tr",
    "per": "fa",
    "fas": "fa",
    "vie": "vi",
    "tha": "th",
    "dut": "nl",
    "nld": "nl",
    "pol": "pl",
    "swe": "sv",
    "fin": "fi",
    "nor": "no",
    "dan": "da",
    "heb": "he",
    "may": "ms",
    "msa": "ms",
    "tgl": "tl",
    "urd": "ur",
}


def _map_ol_language(languages: Optional[list[Any]]) -> Optional[str]:
    if not languages:
        return None
    first = languages[0]
    code = ""
    if isinstance(first, dict) and first.get("key"):
        code = str(first["key"]).rsplit("/", 1)[-1].lower()
    elif isinstance(first, str):
        code = first.rsplit("/", 1)[-1].lower()
    if not code:
        return None
    return ISO639_2_TO_1.get(code, code[:2] if len(code) >= 2 else code)


def _extract_description(raw_desc: Any) -> Optional[str]:
    if isinstance(raw_desc, str):
        return normalize_text(raw_desc)
    if isinstance(raw_desc, dict) and isinstance(raw_desc.get("value"), str):
        return normalize_text(raw_desc["value"])
    return None


def _normalize_format(physical_format: Optional[str]) -> Optional[str]:
    if not physical_format:
        return None
    low = physical_format.lower()
    if "hardcover" in low or "hardback" in low or "cloth" in low:
        return "hardcover"
    if "paperback" in low or "softcover" in low or "pocket" in low or "bunko" in low:
        return "paperback"
    if "ebook" in low or "e-book" in low or "kindle" in low or "epub" in low:
        return "ebook"
    if "audio" in low:
        return "audiobook"
    return None


class OpenLibrarySource:
    source_id = "open_library"
    label = "Open Library"

    def __init__(self, timeout: float = 8.0) -> None:
        self.timeout = timeout

    def _headers(self) -> dict[str, str]:
        ua = os.environ.get(
            "FOLIO_USER_AGENT", "FolioReadingLog/1.0 (personal-single-user)"
        )
        return {"User-Agent": ua, "Accept": "application/json"}

    async def lookup_by_isbn(
        self,
        isbn13: str,
        isbn10: Optional[str] = None,
    ) -> Optional[SourceBookData]:
        async with httpx.AsyncClient(
            timeout=self.timeout,
            follow_redirects=True,
            headers=self._headers(),
        ) as client:
            edition_data: Optional[dict[str, Any]] = None
            for candidate_isbn in [i for i in (isbn13, isbn10) if i]:
                resp = await client.get(f"{OPEN_LIBRARY_BASE}/isbn/{candidate_isbn}.json")
                if resp.status_code == 200:
                    edition_data = resp.json()
                    break
                if resp.status_code != 404:
                    resp.raise_for_status()

            if not edition_data:
                return None

            raw_bundle: dict[str, Any] = {"edition": edition_data}

            # Fetch parent work if available for description & subjects
            work_data: dict[str, Any] = {}
            works = edition_data.get("works") or []
            if works and isinstance(works[0], dict) and works[0].get("key"):
                work_key = works[0]["key"]
                try:
                    w_resp = await client.get(f"{OPEN_LIBRARY_BASE}{work_key}.json")
                    if w_resp.status_code == 200:
                        work_data = w_resp.json()
                        raw_bundle["work"] = work_data
                except httpx.HTTPError:
                    pass

            # Resolve author names from author keys (up to 5 authors)
            authors: list[AuthorEntry] = []
            author_refs = edition_data.get("authors") or []
            if not author_refs and work_data.get("authors"):
                author_refs = [
                    a.get("author") for a in work_data.get("authors", []) if isinstance(a, dict) and a.get("author")
                ]

            for ref in author_refs[:5]:
                key = ref.get("key") if isinstance(ref, dict) else None
                if not key:
                    continue
                try:
                    a_resp = await client.get(f"{OPEN_LIBRARY_BASE}{key}.json")
                    if a_resp.status_code == 200:
                        a_json = a_resp.json()
                        name = normalize_text(a_json.get("name") or a_json.get("personal_name"))
                        if name:
                            authors.append(AuthorEntry(name=name))
                except httpx.HTTPError:
                    continue

            if not authors and edition_data.get("by_statement"):
                by_clean = normalize_text(edition_data.get("by_statement"))
                if by_clean:
                    authors.append(AuthorEntry(name=by_clean))

            title = normalize_text(edition_data.get("title") or work_data.get("title"))
            subtitle = normalize_text(edition_data.get("subtitle"))
            publishers = edition_data.get("publishers") or []
            publisher = normalize_text(publishers[0]) if publishers else None
            pub_date = normalize_text(edition_data.get("publish_date"))
            language = _map_ol_language(edition_data.get("languages"))

            page_count = edition_data.get("number_of_pages")
            if not isinstance(page_count, int) or page_count <= 0:
                page_count = None

            subjects_raw = edition_data.get("subjects") or work_data.get("subjects") or []
            subjects = [
                normalize_text(s) or s
                for s in subjects_raw[:8]
                if isinstance(s, str) and s.strip()
            ]
            description = _extract_description(edition_data.get("description")) or _extract_description(
                work_data.get("description")
            )

            # Determine cover URL via covers ID or ISBN Covers API
            cover_url: Optional[str] = None
            covers = edition_data.get("covers") or work_data.get("covers") or []
            valid_covers = [c for c in covers if isinstance(c, int) and c > 0]
            if valid_covers:
                cover_url = f"{OPEN_LIBRARY_COVERS}/b/id/{valid_covers[0]}-L.jpg"
            else:
                cover_url = f"{OPEN_LIBRARY_COVERS}/b/isbn/{isbn13}-L.jpg?default=false"

            series_list = edition_data.get("series") or []
            series_name = normalize_text(series_list[0]) if series_list and isinstance(series_list[0], str) else None

            ol_id = (edition_data.get("key") or "").rsplit("/", 1)[-1] or None

            return SourceBookData(
                source_id_key="openlibrary_id",
                source_record_id=ol_id,
                isbn13=isbn13,
                isbn10=isbn10,
                title=title,
                subtitle=subtitle,
                authors=authors,
                publisher=publisher,
                publication_date=pub_date,
                language=language,
                script=detect_script(title) if title else None,
                page_count=page_count,
                format=_normalize_format(edition_data.get("physical_format")),
                series_name=series_name,
                subjects=subjects,
                description=description,
                cover_url=cover_url,
                raw=raw_bundle,
            )

    async def search(
        self,
        query: str,
        language: Optional[str] = None,
        limit: int = 8,
    ) -> list[SearchCandidate]:
        params: dict[str, Any] = {
            "q": query.strip(),
            "limit": min(max(limit, 1), 20),
            "fields": "key,title,subtitle,author_name,publisher,first_publish_year,isbn,language,number_of_pages_median,cover_i,subject",
        }
        if language and language.strip():
            # Open Library search uses 3-letter codes for language filter; map reverse if needed
            lang2 = language.strip().lower()[:2]
            rev_map = {v: k for k, v in ISO639_2_TO_1.items()}
            if lang2 in rev_map:
                params["language"] = rev_map[lang2]

        async with httpx.AsyncClient(
            timeout=self.timeout,
            follow_redirects=True,
            headers=self._headers(),
        ) as client:
            resp = await client.get(f"{OPEN_LIBRARY_BASE}/search.json", params=params)
            resp.raise_for_status()
            docs = resp.json().get("docs") or []

        candidates: list[SearchCandidate] = []
        for doc in docs:
            title = normalize_text(doc.get("title"))
            if not title:
                continue
            isbn13: Optional[str] = None
            isbn10: Optional[str] = None
            for raw_isbn in (doc.get("isbn") or [])[:10]:
                try:
                    parsed = parse_isbn(str(raw_isbn))
                    isbn13 = parsed.isbn13
                    isbn10 = parsed.isbn10
                    break
                except ValueError:
                    continue

            authors = [
                AuthorEntry(name=normalize_text(a) or a)
                for a in (doc.get("author_name") or [])[:4]
                if a and str(a).strip()
            ]
            publishers = doc.get("publisher") or []
            publisher = normalize_text(publishers[0]) if publishers else None
            year = doc.get("first_publish_year")
            pub_date = str(year) if year else None
            lang = _map_ol_language(doc.get("language"))
            cover_i = doc.get("cover_i")
            cover_url = f"{OPEN_LIBRARY_COVERS}/b/id/{cover_i}-L.jpg" if cover_i else None
            pages = doc.get("number_of_pages_median")
            page_count = pages if isinstance(pages, int) and pages > 0 else None
            subjects = [
                normalize_text(s) or s
                for s in (doc.get("subject") or [])[:6]
                if isinstance(s, str) and s.strip()
            ]
            ol_key = (doc.get("key") or "").rsplit("/", 1)[-1] or None

            candidates.append(
                SearchCandidate(
                    source=self.source_id,
                    source_label=self.label,
                    isbn13=isbn13,
                    isbn10=isbn10,
                    title=title,
                    subtitle=normalize_text(doc.get("subtitle")),
                    authors=authors,
                    publisher=publisher,
                    publication_date=pub_date,
                    language=lang,
                    script=detect_script(title),
                    page_count=page_count,
                    subjects=subjects,
                    cover_url=cover_url,
                    source_id=ol_key,
                )
            )
        return candidates
