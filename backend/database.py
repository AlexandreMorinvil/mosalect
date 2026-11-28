"""SQLite persistence layer for Folio (edition-level books + metadata)."""
from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from backend.isbn import detect_script, normalize_text, parse_isbn
from backend.models import AuthorEntry, BookCreate, BookResponse, BookUpdate

DEFAULT_DB_PATH = Path(os.environ.get("FOLIO_DB_PATH", "data/folio.db"))


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_db_path() -> Path:
    return Path(os.environ.get("FOLIO_DB_PATH", str(DEFAULT_DB_PATH)))


@contextmanager
def get_connection(db_path: Optional[Path] = None) -> Iterator[sqlite3.Connection]:
    path = db_path or get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    isbn13 TEXT UNIQUE,
    isbn10 TEXT,
    title TEXT NOT NULL,
    title_romanized TEXT,
    title_translated TEXT,
    subtitle TEXT,
    original_title TEXT,
    authors_json TEXT NOT NULL DEFAULT '[]',
    translators_json TEXT NOT NULL DEFAULT '[]',
    publisher TEXT,
    publication_date TEXT,
    language TEXT,
    original_language TEXT,
    script TEXT,
    page_count INTEGER,
    format TEXT,
    series_name TEXT,
    series_number TEXT,
    subjects_json TEXT NOT NULL DEFAULT '[]',
    description TEXT,
    cover_path TEXT,
    source_ids_json TEXT NOT NULL DEFAULT '{}',
    provenance_json TEXT NOT NULL DEFAULT '{}',
    raw_responses_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_books_isbn13 ON books(isbn13);
CREATE INDEX IF NOT EXISTS idx_books_language ON books(language);
CREATE INDEX IF NOT EXISTS idx_books_updated ON books(updated_at DESC);
"""


STARTER_BOOKS: list[dict[str, Any]] = [
    {
        "isbn13": "9784101010014",
        "isbn10": "4101010013",
        "title": "こころ",
        "title_romanized": "Kokoro",
        "title_translated": "Kokoro",
        "original_title": "こころ",
        "authors": [{"name": "夏目 漱石", "romanized": "Natsume Sōseki"}],
        "translators": [],
        "publisher": "新潮社",
        "publication_date": "1952",
        "language": "ja",
        "original_language": "ja",
        "script": "Jpan",
        "page_count": 318,
        "format": "paperback",
        "subjects": ["Japanese literature", "Modern classics", "Meiji era"],
        "description": "明治の終焉とともに移りゆく時代の中で、先生と「私」の静かな交友と孤独な告白を描く夏目漱石の代表作。",
        "source_ids": {"openlibrary_id": "OL26342188M"},
        "provenance": {
            "title": "manual_seed",
            "authors": "manual_seed",
            "publisher": "manual_seed",
            "language": "manual_seed",
        },
    },
    {
        "isbn13": "9789770916735",
        "isbn10": "9770916730",
        "title": "أولاد حارتنا",
        "title_romanized": "Awlad Haratina",
        "title_translated": "Children of Gebelawi",
        "original_title": "أولاد حارتنا",
        "authors": [{"name": "نجيب محفوظ", "romanized": "Naguib Mahfouz"}],
        "translators": [],
        "publisher": "دار الشروق",
        "publication_date": "2006",
        "language": "ar",
        "original_language": "ar",
        "script": "Arab",
        "page_count": 552,
        "format": "paperback",
        "subjects": ["Arabic fiction", "Allegory", "Cairo"],
        "description": "ملحمة روائية تستعيد حكاية الحارة المصرية عبر أجيال متعاقبة من أبناء الجبلاوي في بحثهم عن العدل والمعنى.",
        "source_ids": {},
        "provenance": {
            "title": "manual_seed",
            "authors": "manual_seed",
            "publisher": "manual_seed",
            "language": "manual_seed",
        },
    },
    {
        "isbn13": "9782070360024",
        "isbn10": "2070360024",
        "title": "L'Étranger",
        "title_romanized": None,
        "title_translated": "The Stranger",
        "original_title": "L'Étranger",
        "authors": [{"name": "Albert Camus", "romanized": None}],
        "translators": [],
        "publisher": "Gallimard",
        "publication_date": "1972",
        "language": "fr",
        "original_language": "fr",
        "script": "Latn",
        "page_count": 186,
        "format": "paperback",
        "series_name": "Folio",
        "series_number": "2",
        "subjects": ["French literature", "Absurdism", "Philosophical fiction"],
        "description": "Aujourd'hui, maman est morte. Ou peut-être hier, je ne sais pas. Un récit dépouillé sur l'indifférence au monde et la lucidité face à l'absurde.",
        "source_ids": {"openlibrary_id": "OL24218229M"},
        "provenance": {
            "title": "manual_seed",
            "authors": "manual_seed",
            "publisher": "manual_seed",
            "language": "manual_seed",
        },
    },
    {
        "isbn13": "9780141439518",
        "isbn10": "0141439513",
        "title": "Pride and Prejudice",
        "title_romanized": None,
        "title_translated": None,
        "original_title": "Pride and Prejudice",
        "authors": [{"name": "Jane Austen", "romanized": None}],
        "translators": [],
        "publisher": "Penguin Classics",
        "publication_date": "2003",
        "language": "en",
        "original_language": "en",
        "script": "Latn",
        "page_count": 480,
        "format": "paperback",
        "series_name": "Penguin Classics",
        "subjects": ["English literature", "Regency fiction", "Satire"],
        "description": "Elizabeth Bennet and Fitzwilliam Darcy navigate family pride, social expectation, and sharp wit in Regency England.",
        "source_ids": {"openlibrary_id": "OL7353617M"},
        "provenance": {
            "title": "manual_seed",
            "authors": "manual_seed",
            "publisher": "manual_seed",
            "language": "manual_seed",
        },
    },
]


def init_db(db_path: Optional[Path] = None, seed_starter: bool = True) -> None:
    """Create tables and optionally seed the initial multilingual shelf once."""
    with get_connection(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        if not seed_starter:
            return
        row = conn.execute("SELECT value FROM app_meta WHERE key = 'seeded_v1'").fetchone()
        if row is not None:
            return
        count = conn.execute("SELECT COUNT(*) FROM books").fetchone()[0]
        if count == 0:
            now = _utc_now()
            for item in STARTER_BOOKS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO books (
                        isbn13, isbn10, title, title_romanized, title_translated,
                        subtitle, original_title, authors_json, translators_json,
                        publisher, publication_date, language, original_language,
                        script, page_count, format, series_name, series_number,
                        subjects_json, description, cover_path, source_ids_json,
                        provenance_json, raw_responses_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["isbn13"],
                        item["isbn10"],
                        normalize_text(item["title"]),
                        normalize_text(item.get("title_romanized")),
                        normalize_text(item.get("title_translated")),
                        normalize_text(item.get("subtitle")),
                        normalize_text(item.get("original_title")),
                        json.dumps(item["authors"], ensure_ascii=False),
                        json.dumps(item.get("translators", []), ensure_ascii=False),
                        normalize_text(item.get("publisher")),
                        normalize_text(item.get("publication_date")),
                        item.get("language"),
                        item.get("original_language"),
                        item.get("script"),
                        item.get("page_count"),
                        item.get("format"),
                        normalize_text(item.get("series_name")),
                        normalize_text(item.get("series_number")),
                        json.dumps(item.get("subjects", []), ensure_ascii=False),
                        normalize_text(item.get("description")),
                        None,
                        json.dumps(item.get("source_ids", {}), ensure_ascii=False),
                        json.dumps(item.get("provenance", {}), ensure_ascii=False),
                        json.dumps({}, ensure_ascii=False),
                        now,
                        now,
                    ),
                )
        conn.execute(
            "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_v1', ?)",
            (_utc_now(),),
        )


def _row_to_book(row: sqlite3.Row) -> BookResponse:
    authors_raw = json.loads(row["authors_json"] or "[]")
    authors = [
        AuthorEntry(**a) if isinstance(a, dict) else AuthorEntry(name=str(a))
        for a in authors_raw
    ]
    return BookResponse(
        id=row["id"],
        isbn13=row["isbn13"],
        isbn10=row["isbn10"],
        title=row["title"],
        title_romanized=row["title_romanized"],
        title_translated=row["title_translated"],
        subtitle=row["subtitle"],
        original_title=row["original_title"],
        authors=authors,
        translators=json.loads(row["translators_json"] or "[]"),
        publisher=row["publisher"],
        publication_date=row["publication_date"],
        language=row["language"],
        original_language=row["original_language"],
        script=row["script"],
        page_count=row["page_count"],
        format=row["format"],
        series_name=row["series_name"],
        series_number=row["series_number"],
        subjects=json.loads(row["subjects_json"] or "[]"),
        description=row["description"],
        cover_path=row["cover_path"],
        source_ids=json.loads(row["source_ids_json"] or "{}"),
        provenance=json.loads(row["provenance_json"] or "{}"),
        raw_responses=json.loads(row["raw_responses_json"] or "{}"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def _prepare_book_fields(payload: BookCreate | BookUpdate) -> dict[str, Any]:
    isbn13: Optional[str] = None
    isbn10: Optional[str] = None
    raw_isbn = payload.isbn13 or payload.isbn10
    if raw_isbn and raw_isbn.strip():
        parsed = parse_isbn(raw_isbn)
        isbn13 = parsed.isbn13
        isbn10 = parsed.isbn10
    elif payload.isbn10 and payload.isbn10.strip():
        parsed = parse_isbn(payload.isbn10)
        isbn13 = parsed.isbn13
        isbn10 = parsed.isbn10

    title = normalize_text(payload.title)
    if not title:
        raise ValueError("Title cannot be empty.")

    authors = [
        {
            "name": normalize_text(a.name) or a.name,
            "romanized": normalize_text(a.romanized),
        }
        for a in payload.authors
        if a.name and a.name.strip()
    ]
    translators = [normalize_text(t) for t in payload.translators if t and t.strip()]
    subjects = [normalize_text(s) for s in payload.subjects if s and s.strip()]
    script = payload.script or detect_script(title)

    return {
        "isbn13": isbn13,
        "isbn10": isbn10,
        "title": title,
        "title_romanized": normalize_text(payload.title_romanized),
        "title_translated": normalize_text(payload.title_translated),
        "subtitle": normalize_text(payload.subtitle),
        "original_title": normalize_text(payload.original_title),
        "authors_json": json.dumps(authors, ensure_ascii=False),
        "translators_json": json.dumps([t for t in translators if t], ensure_ascii=False),
        "publisher": normalize_text(payload.publisher),
        "publication_date": normalize_text(payload.publication_date),
        "language": payload.language.lower().strip() if payload.language else None,
        "original_language": payload.original_language.lower().strip() if payload.original_language else None,
        "script": script,
        "page_count": payload.page_count,
        "format": payload.format,
        "series_name": normalize_text(payload.series_name),
        "series_number": normalize_text(payload.series_number),
        "subjects_json": json.dumps([s for s in subjects if s], ensure_ascii=False),
        "description": normalize_text(payload.description),
        "cover_path": payload.cover_path,
        "source_ids_json": json.dumps(payload.source_ids or {}, ensure_ascii=False),
        "provenance_json": json.dumps(payload.provenance or {}, ensure_ascii=False),
        "raw_responses_json": json.dumps(payload.raw_responses or {}, ensure_ascii=False),
    }


def list_books(
    q: Optional[str] = None,
    language: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> list[BookResponse]:
    with get_connection(db_path) as conn:
        clauses: list[str] = []
        params: list[Any] = []
        if language and language.strip():
            clauses.append("LOWER(language) = ?")
            params.append(language.strip().lower())
        if q and q.strip():
            needle = f"%{normalize_text(q).lower()}%"
            clauses.append(
                "("
                "LOWER(title) LIKE ? OR "
                "LOWER(COALESCE(title_romanized, '')) LIKE ? OR "
                "LOWER(COALESCE(title_translated, '')) LIKE ? OR "
                "LOWER(COALESCE(original_title, '')) LIKE ? OR "
                "LOWER(authors_json) LIKE ? OR "
                "LOWER(COALESCE(isbn13, '')) LIKE ? OR "
                "LOWER(COALESCE(publisher, '')) LIKE ?"
                ")"
            )
            params.extend([needle] * 7)

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = conn.execute(
            f"SELECT * FROM books {where} ORDER BY updated_at DESC, id DESC",
            params,
        ).fetchall()
        return [_row_to_book(r) for r in rows]


def get_book(book_id: int, db_path: Optional[Path] = None) -> Optional[BookResponse]:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return _row_to_book(row) if row else None


def get_book_by_isbn13(isbn13: str, db_path: Optional[Path] = None) -> Optional[BookResponse]:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM books WHERE isbn13 = ?", (isbn13,)).fetchone()
        return _row_to_book(row) if row else None


def create_book(payload: BookCreate, db_path: Optional[Path] = None) -> BookResponse:
    fields = _prepare_book_fields(payload)
    now = _utc_now()
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO books (
                isbn13, isbn10, title, title_romanized, title_translated,
                subtitle, original_title, authors_json, translators_json,
                publisher, publication_date, language, original_language,
                script, page_count, format, series_name, series_number,
                subjects_json, description, cover_path, source_ids_json,
                provenance_json, raw_responses_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                fields["isbn13"],
                fields["isbn10"],
                fields["title"],
                fields["title_romanized"],
                fields["title_translated"],
                fields["subtitle"],
                fields["original_title"],
                fields["authors_json"],
                fields["translators_json"],
                fields["publisher"],
                fields["publication_date"],
                fields["language"],
                fields["original_language"],
                fields["script"],
                fields["page_count"],
                fields["format"],
                fields["series_name"],
                fields["series_number"],
                fields["subjects_json"],
                fields["description"],
                fields["cover_path"],
                fields["source_ids_json"],
                fields["provenance_json"],
                fields["raw_responses_json"],
                now,
                now,
            ),
        )
        book_id = cursor.lastrowid
        row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return _row_to_book(row)


def update_book(
    book_id: int,
    payload: BookUpdate,
    db_path: Optional[Path] = None,
) -> Optional[BookResponse]:
    fields = _prepare_book_fields(payload)
    now = _utc_now()
    with get_connection(db_path) as conn:
        existing = conn.execute("SELECT id FROM books WHERE id = ?", (book_id,)).fetchone()
        if not existing:
            return None
        conn.execute(
            """
            UPDATE books SET
                isbn13 = ?, isbn10 = ?, title = ?, title_romanized = ?, title_translated = ?,
                subtitle = ?, original_title = ?, authors_json = ?, translators_json = ?,
                publisher = ?, publication_date = ?, language = ?, original_language = ?,
                script = ?, page_count = ?, format = ?, series_name = ?, series_number = ?,
                subjects_json = ?, description = ?, cover_path = ?, source_ids_json = ?,
                provenance_json = ?, raw_responses_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                fields["isbn13"],
                fields["isbn10"],
                fields["title"],
                fields["title_romanized"],
                fields["title_translated"],
                fields["subtitle"],
                fields["original_title"],
                fields["authors_json"],
                fields["translators_json"],
                fields["publisher"],
                fields["publication_date"],
                fields["language"],
                fields["original_language"],
                fields["script"],
                fields["page_count"],
                fields["format"],
                fields["series_name"],
                fields["series_number"],
                fields["subjects_json"],
                fields["description"],
                fields["cover_path"],
                fields["source_ids_json"],
                fields["provenance_json"],
                fields["raw_responses_json"],
                now,
                book_id,
            ),
        )
        row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return _row_to_book(row)


def update_book_cover_path(
    book_id: int,
    cover_path: Optional[str],
    db_path: Optional[Path] = None,
) -> Optional[BookResponse]:
    now = _utc_now()
    with get_connection(db_path) as conn:
        conn.execute(
            "UPDATE books SET cover_path = ?, updated_at = ? WHERE id = ?",
            (cover_path, now, book_id),
        )
        row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return _row_to_book(row) if row else None


def delete_book(book_id: int, db_path: Optional[Path] = None) -> bool:
    with get_connection(db_path) as conn:
        cur = conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
        return cur.rowcount > 0
