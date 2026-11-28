# Folio — Personal Multilingual Reading Log

A private, single-user reading log for books in any language and script, backed by **Python (FastAPI) + SQLite** with local cover storage (`covers/<isbn13>.jpg`) and a mobile-first React web interface.

## Phase 1 Included
- **ISBN-10 & ISBN-13 validation & normalization** (check digits, hyphen handling, automatic ISBN-13 conversion)
- **Tier 1 metadata lookup**: Google Books API + Open Library API & Covers API, with resilient gap-filling merge and per-field provenance tracking
- **Title / author fallback search** with candidate edition selection
- **Manual entry** and custom cover photo upload
- **Local cover storage** saved on disk under `covers/<isbn13>.jpg` (never hotlinked)
- **Full Unicode & RTL support** across CJK, Arabic, Hebrew, Persian, Devanagari, Cyrillic, Thai, and Latin scripts

## Quick Start (One Command)

### 1. Set up Python environment & install dependencies
**macOS / Linux:**
```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm install
```

**Windows (PowerShell):**
```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
npm install
```

### 2. Optional API keys
Copy `.env.example` to `.env` and optionally add `GOOGLE_BOOKS_API_KEY` (the app works out of the box without any keys using Open Library and keyless Google Books requests).

### 3. Run locally
```bash
npm run dev
```
This launches both the **FastAPI backend** on `http://127.0.0.1:8765` and the **web UI** on `http://localhost:3000` (proxying `/api/*` and `/covers/*` to FastAPI).

### Running FastAPI standalone (Production)
```bash
npm run build
.venv/bin/uvicorn backend.main:app --host 0.0.0.0 --port 8765
```
When `dist/` is built, FastAPI serves both the API and the frontend directly on port 8765.

## Running Tests
```bash
# Python backend unit & API tests
.venv/bin/pytest

# Frontend utility unit tests
npx tsx --test src/utils/isbn.test.ts
```
