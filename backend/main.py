"""FastAPI application entry point for Folio — Personal Multilingual Reading Log."""
from __future__ import annotations

import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.covers import (
    MAX_COVER_BYTES,
    download_cover_to_disk,
    get_covers_dir,
    resolve_cover_file,
    save_cover_bytes,
)
from backend.database import (
    create_book,
    delete_book,
    get_book,
    get_book_by_isbn13,
    init_db,
    list_books,
    update_book,
    update_book_cover_path,
)
from backend.isbn import parse_isbn
from backend.lookup import lookup_isbn, search_books
from backend.models import BookCreate, BookResponse, BookUpdate, LookupResult, SearchResponse

load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db(seed_starter=True)
    get_covers_dir()
    yield


app = FastAPI(
    title="Folio — Personal Multilingual Reading Log",
    version="0.1.0",
    lifespan=lifespan,
)


@app.get("/api/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "phase": 1,
        "google_books_key_configured": bool(os.environ.get("GOOGLE_BOOKS_API_KEY", "").strip()),
    }


@app.get("/api/lookup/isbn", response_model=LookupResult)
async def api_lookup_isbn(
    isbn: str = Query(..., min_length=10, max_length=32, description="ISBN-10 or ISBN-13"),
) -> LookupResult:
    try:
        parse_isbn(isbn)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return await lookup_isbn(isbn)


@app.get("/api/lookup/search", response_model=SearchResponse)
async def api_lookup_search(
    q: str = Query(..., min_length=1, max_length=200),
    language: Optional[str] = Query(default=None, max_length=16),
    limit: int = Query(default=8, ge=1, le=20),
) -> SearchResponse:
    return await search_books(query=q, language=language, limit=limit)


@app.get("/api/books", response_model=list[BookResponse])
def api_list_books(
    q: Optional[str] = Query(default=None, max_length=200),
    language: Optional[str] = Query(default=None, max_length=16),
) -> list[BookResponse]:
    return list_books(q=q, language=language)


@app.get("/api/books/{book_id}", response_model=BookResponse)
def api_get_book(book_id: int) -> BookResponse:
    book = get_book(book_id)
    if not book:
        raise HTTPException(status_code=404, detail="Book not found.")
    return book


@app.post("/api/books", response_model=BookResponse, status_code=201)
async def api_create_book(payload: BookCreate) -> BookResponse:
    # Normalize ISBN first so we can check for duplicates and name the local cover file
    normalized_isbn13: Optional[str] = None
    raw_isbn = payload.isbn13 or payload.isbn10
    if raw_isbn and raw_isbn.strip():
        try:
            parsed = parse_isbn(raw_isbn)
            normalized_isbn13 = parsed.isbn13
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        existing = get_book_by_isbn13(normalized_isbn13)
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"A book with ISBN-13 {normalized_isbn13} is already in your library (id={existing.id}).",
            )

    cover_path = payload.cover_path
    if not cover_path and payload.cover_url:
        saved = await download_cover_to_disk(payload.cover_url, isbn13=normalized_isbn13)
        if saved:
            cover_path = saved

    data_to_save = payload.model_copy(update={"cover_path": cover_path})
    try:
        return create_book(data_to_save)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="A book with this ISBN already exists.") from exc


@app.put("/api/books/{book_id}", response_model=BookResponse)
async def api_update_book(book_id: int, payload: BookUpdate) -> BookResponse:
    existing = get_book(book_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Book not found.")

    normalized_isbn13 = existing.isbn13
    raw_isbn = payload.isbn13 or payload.isbn10
    if raw_isbn and raw_isbn.strip():
        try:
            normalized_isbn13 = parse_isbn(raw_isbn).isbn13
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    cover_path = payload.cover_path
    if payload.cover_url and (not cover_path or cover_path == existing.cover_path):
        saved = await download_cover_to_disk(payload.cover_url, isbn13=normalized_isbn13)
        if saved:
            cover_path = saved

    data_to_save = payload.model_copy(update={"cover_path": cover_path})
    try:
        updated = update_book(book_id, data_to_save)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Another book already uses that ISBN-13.") from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Book not found.")
    return updated


@app.delete("/api/books/{book_id}")
def api_delete_book(book_id: int) -> dict[str, bool]:
    deleted = delete_book(book_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Book not found.")
    return {"deleted": True}


@app.post("/api/covers/upload")
async def api_upload_cover(
    file: UploadFile = File(...),
    isbn13: Optional[str] = Query(default=None, max_length=20),
) -> dict[str, str]:
    normalized_isbn13: Optional[str] = None
    if isbn13 and isbn13.strip():
        try:
            normalized_isbn13 = parse_isbn(isbn13).isbn13
        except ValueError:
            normalized_isbn13 = None

    raw = await file.read(MAX_COVER_BYTES + 1)
    if len(raw) > MAX_COVER_BYTES:
        raise HTTPException(status_code=413, detail="Cover image exceeds the 5 MB size limit.")
    try:
        cover_path = save_cover_bytes(raw, isbn13=normalized_isbn13)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"cover_path": cover_path}


@app.post("/api/books/{book_id}/cover", response_model=BookResponse)
async def api_upload_book_cover(
    book_id: int,
    file: UploadFile = File(...),
) -> BookResponse:
    book = get_book(book_id)
    if not book:
        raise HTTPException(status_code=404, detail="Book not found.")

    raw = await file.read(MAX_COVER_BYTES + 1)
    if len(raw) > MAX_COVER_BYTES:
        raise HTTPException(status_code=413, detail="Cover image exceeds the 5 MB size limit.")
    try:
        cover_path = save_cover_bytes(raw, isbn13=book.isbn13)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    updated = update_book_cover_path(book_id, cover_path)
    if not updated:
        raise HTTPException(status_code=404, detail="Book not found.")
    return updated


@app.get("/covers/{filename:path}")
def serve_cover(filename: str) -> FileResponse:
    try:
        target = resolve_cover_file(filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Cover not found.")
    return FileResponse(str(target), media_type="image/jpeg")


# Standalone production serving: if `dist/` exists, FastAPI serves the built SPA directly
DIST_DIR = Path("dist")
if DIST_DIR.is_dir() and (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str) -> FileResponse:
        if full_path.startswith("api/") or full_path.startswith("covers/") or full_path in ("api", "covers"):
            raise HTTPException(status_code=404, detail="Not found.")
        candidate = (DIST_DIR / full_path).resolve()
        if candidate.is_file() and str(candidate).startswith(str(DIST_DIR.resolve()) + os.sep):
            return FileResponse(str(candidate))
        return FileResponse(str(DIST_DIR / "index.html"))
