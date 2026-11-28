"""Phase 1 unit and FastAPI integration tests for Folio."""
from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Optional

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.covers import _is_host_allowed, resolve_cover_file, save_cover_bytes
from backend.database import create_book, delete_book, get_book, init_db, list_books, update_book
from backend.isbn import (
    clean_isbn,
    detect_script,
    is_rtl,
    is_valid_isbn10,
    is_valid_isbn13,
    isbn10_to_isbn13,
    isbn13_to_isbn10,
    parse_isbn,
)
from backend.lookup import merge_source_records
from backend.main import app
from backend.models import AuthorEntry, BookCreate, BookUpdate
from backend.sources import SourceBookData


def _make_jpeg_bytes(width: int = 120, height: int = 180) -> bytes:
    img = Image.new("RGB", (width, height), color=(30, 58, 138))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


# --- ISBN validation & normalization tests ---


def test_isbn10_validation_and_conversion():
    assert is_valid_isbn10("0-14-143951-3")
    assert is_valid_isbn10("0306406152")
    assert is_valid_isbn10("0-8044-2957-X")  # X check digit
    assert not is_valid_isbn10("0141439514")  # bad check digit
    assert isbn10_to_isbn13("0-14-143951-3") == "9780141439518"


def test_isbn13_validation_and_conversion():
    assert is_valid_isbn13("978-0-14-143951-8")
    assert is_valid_isbn13("9784101010014")
    assert is_valid_isbn13("979-10-323-0569-0")
    assert not is_valid_isbn13("9780141439510")  # bad check digit
    assert not is_valid_isbn13("9770141439518")  # invalid prefix
    assert isbn13_to_isbn10("9780141439518") == "0141439513"
    assert isbn13_to_isbn10("9791032305690") is None


def test_parse_isbn_accepts_prefixes_and_hyphens():
    parsed = parse_isbn("ISBN-10: 4-10-101001-3")
    assert parsed.isbn13 == "9784101010014"
    assert parsed.isbn10 == "4101010013"
    assert clean_isbn("ISBN 978-2-07-036002-4") == "9782070360024"

    with pytest.raises(ValueError):
        parse_isbn("12345")


# --- Script & RTL detection tests ---


def test_script_and_rtl_detection():
    assert detect_script("こころ") == "Jpan"
    assert detect_script("夏目漱石のこころ") == "Jpan"
    assert detect_script("三体") == "Hani"
    assert detect_script("채식주의자") == "Hang"
    assert detect_script("أولاد حارتنا") == "Arab"
    assert detect_script("Мастер и Маргарита") == "Cyrl"
    assert detect_script("गोदान") == "Deva"
    assert detect_script("L'Étranger") == "Latn"

    assert is_rtl(language="ar")
    assert is_rtl(language="he")
    assert is_rtl(language="fa")
    assert is_rtl(script="Arab")
    assert is_rtl(text="أولاد حارتنا")
    assert not is_rtl(language="ja", text="こころ")
    assert not is_rtl(language="en", text="Pride and Prejudice")


# --- Field merging & provenance tests ---


def test_merge_source_records_priority_and_gap_filling():
    gb = SourceBookData(
        source_id_key="google_books_id",
        source_record_id="gb_123",
        isbn13="9784101010014",
        title="こころ",
        authors=[AuthorEntry(name="夏目漱石")],
        language="ja",
        cover_url="https://books.google.com/cover1.jpg",
    )
    ol = SourceBookData(
        source_id_key="openlibrary_id",
        source_record_id="OL123M",
        isbn13="9784101010014",
        title="Kokoro (OL)",
        publisher="新潮社",
        page_count=318,
        description="Classic Meiji novel",
        cover_url="https://covers.openlibrary.org/b/id/123-L.jpg",
    )

    merged, covers = merge_source_records(
        "9784101010014",
        "4101010013",
        [("google_books", gb), ("open_library", ol)],
    )
    assert merged is not None
    assert merged.title == "こころ"
    assert merged.publisher == "新潮社"
    assert merged.page_count == 318
    assert merged.provenance["title"] == "google_books"
    assert merged.provenance["publisher"] == "open_library"
    assert merged.provenance["page_count"] == "open_library"
    assert merged.source_ids == {"google_books_id": "gb_123", "openlibrary_id": "OL123M"}
    assert len(covers) == 2


# --- Cover security & path confinement tests ---


def test_cover_ssrf_and_path_traversal_guards(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FOLIO_COVERS_DIR", str(tmp_path))

    assert not _is_host_allowed("http://127.0.0.1:8000/secret")
    assert not _is_host_allowed("http://localhost/admin")
    assert not _is_host_allowed("http://169.254.169.254/latest/meta-data/")
    assert not _is_host_allowed("file:///etc/passwd")
    assert not _is_host_allowed("https://evil.example.com/cover.jpg")

    with pytest.raises(ValueError):
        resolve_cover_file("../secrets.jpg")
    with pytest.raises(ValueError):
        resolve_cover_file("foo/bar.jpg")

    saved_path = save_cover_bytes(_make_jpeg_bytes(), isbn13="9784101010014")
    assert saved_path == "/covers/9784101010014.jpg"
    assert (tmp_path / "9784101010014.jpg").is_file()


# --- SQLite CRUD & FastAPI API tests ---


def test_sqlite_crud_unicode_nfc(tmp_path: Path):
    db_file = tmp_path / "test.db"
    init_db(db_path=db_file, seed_starter=False)

    # NFD decomposed French e + acute accent should be normalized to NFC
    decomposed_title = "L'E\u0301tranger"
    created = create_book(
        BookCreate(
            isbn13="978-2-07-036002-4",
            title=decomposed_title,
            title_translated="The Stranger",
            authors=[AuthorEntry(name="Albert Camus")],
            language="fr",
            page_count=186,
        ),
        db_path=db_file,
    )
    assert created.title == "L'Étranger"
    assert created.isbn13 == "9782070360024"
    assert created.isbn10 == "2070360024"

    fetched = get_book(created.id, db_path=db_file)
    assert fetched is not None
    assert fetched.title == "L'Étranger"

    updated = update_book(
        created.id,
        BookUpdate(
            isbn13=created.isbn13,
            title=created.title,
            title_translated=created.title_translated,
            page_count=192,
            publisher="Gallimard",
            authors=created.authors,
            language="fr",
        ),
        db_path=db_file,
    )
    assert updated is not None
    assert updated.page_count == 192
    assert updated.publisher == "Gallimard"

    found_list = list_books(q="Stranger", db_path=db_file)
    assert len(found_list) == 1

    assert delete_book(created.id, db_path=db_file)
    assert get_book(created.id, db_path=db_file) is None


def test_fastapi_endpoints_end_to_end(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "api.db"
    covers_dir = tmp_path / "covers"
    monkeypatch.setenv("FOLIO_DB_PATH", str(db_file))
    monkeypatch.setenv("FOLIO_COVERS_DIR", str(covers_dir))

    with TestClient(app) as client:
        # Health check
        health_resp = client.get("/api/health")
        assert health_resp.status_code == 200
        assert health_resp.json()["status"] == "ok"

        # Invalid ISBN returns 400
        bad_isbn = client.get("/api/lookup/isbn", params={"isbn": "9780141439510"})
        assert bad_isbn.status_code == 400

        # Upload cover photo
        upload_resp = client.post(
            "/api/covers/upload",
            params={"isbn13": "9788126703197"},
            files={"file": ("cover.jpg", _make_jpeg_bytes(), "image/jpeg")},
        )
        assert upload_resp.status_code == 200
        cover_path = upload_resp.json()["cover_path"]
        assert cover_path == "/covers/9788126703197.jpg"

        # Serve uploaded cover back
        cover_get = client.get(cover_path)
        assert cover_get.status_code == 200
        assert cover_get.headers["content-type"] == "image/jpeg"

        # Create Hindi (Devanagari) book
        create_resp = client.post(
            "/api/books",
            json={
                "isbn13": "978-81-267-0319-7",
                "title": "गोदान",
                "title_romanized": "Godaan",
                "title_translated": "The Gift of a Cow",
                "authors": [{"name": "प्रेमचंद", "romanized": "Premchand"}],
                "language": "hi",
                "page_count": 344,
                "cover_path": cover_path,
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        assert created["script"] == "Deva"
        assert created["isbn13"] == "9788126703197"

        # Duplicate ISBN returns 409
        dup_resp = client.post(
            "/api/books",
            json={
                "isbn13": "9788126703197",
                "title": "Duplicate",
            },
        )
        assert dup_resp.status_code == 409

        # Path traversal rejected
        trav = client.get("/covers/..%2Fsecret.jpg")
        assert trav.status_code in (400, 404)
