"""ISBN validation, normalization, script detection, and Unicode helpers."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Optional

RTL_LANGUAGES = {"ar", "he", "fa", "ur", "ps", "yi", "sd", "ug", "dv"}
RTL_SCRIPTS = {"Arab", "Hebr", "Syrc", "Thaa"}


@dataclass(frozen=True)
class NormalizedISBN:
    isbn13: str
    isbn10: Optional[str]
    input_type: str  # "isbn10" | "isbn13"


def normalize_text(value: Optional[str]) -> Optional[str]:
    """Normalize Unicode strings to NFC and trim surrounding whitespace."""
    if value is None:
        return None
    cleaned = unicodedata.normalize("NFC", value).strip()
    return cleaned if cleaned else None


def clean_isbn(raw: str) -> str:
    """Strip hyphens, spaces, and optional 'ISBN' prefix; uppercase trailing X."""
    if not raw:
        return ""
    stripped = re.sub(r"^isbn(?:[-:\s]*(?:10|13))?[-:\s]*", "", raw.strip(), flags=re.IGNORECASE)
    return re.sub(r"[-\s\u2010-\u2015]", "", stripped).upper()


def is_valid_isbn10(isbn: str) -> bool:
    """Validate an ISBN-10 check digit (modulus 11, 'X' == 10)."""
    cleaned = clean_isbn(isbn)
    if len(cleaned) != 10:
        return False
    if not re.match(r"^\d{9}[\dX]$", cleaned):
        return False
    total = 0
    for idx, ch in enumerate(cleaned):
        digit = 10 if ch == "X" else int(ch)
        total += (10 - idx) * digit
    return total % 11 == 0


def compute_isbn13_check_digit(prefix12: str) -> str:
    """Compute the EAN-13 / ISBN-13 check digit for a 12-digit prefix."""
    if len(prefix12) != 12 or not prefix12.isdigit():
        raise ValueError("ISBN-13 prefix must be exactly 12 digits.")
    total = sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(prefix12))
    return str((10 - (total % 10)) % 10)


def is_valid_isbn13(isbn: str) -> bool:
    """Validate an ISBN-13 check digit and 978/979 Bookland prefix."""
    cleaned = clean_isbn(isbn)
    if len(cleaned) != 13 or not cleaned.isdigit():
        return False
    if not (cleaned.startswith("978") or cleaned.startswith("979")):
        return False
    return compute_isbn13_check_digit(cleaned[:12]) == cleaned[12]


def isbn10_to_isbn13(isbn10: str) -> str:
    """Convert a valid ISBN-10 into its normalized ISBN-13 form."""
    cleaned = clean_isbn(isbn10)
    if not is_valid_isbn10(cleaned):
        raise ValueError(f"Invalid ISBN-10: {isbn10}")
    prefix12 = "978" + cleaned[:9]
    return prefix12 + compute_isbn13_check_digit(prefix12)


def isbn13_to_isbn10(isbn13: str) -> Optional[str]:
    """Convert a 978-prefix ISBN-13 into ISBN-10. Returns None for 979-prefix ISBNs."""
    cleaned = clean_isbn(isbn13)
    if not is_valid_isbn13(cleaned):
        raise ValueError(f"Invalid ISBN-13: {isbn13}")
    if not cleaned.startswith("978"):
        return None
    body = cleaned[3:12]
    total = sum((10 - idx) * int(d) for idx, d in enumerate(body))
    remainder = (11 - (total % 11)) % 11
    check = "X" if remainder == 10 else str(remainder)
    return body + check


def parse_isbn(raw: str) -> NormalizedISBN:
    """Validate either ISBN-10 or ISBN-13 and return normalized ISBN-13 (+ ISBN-10 if 978)."""
    cleaned = clean_isbn(raw)
    if len(cleaned) == 10:
        if not is_valid_isbn10(cleaned):
            raise ValueError("Invalid ISBN-10 check digit.")
        return NormalizedISBN(
            isbn13=isbn10_to_isbn13(cleaned),
            isbn10=cleaned,
            input_type="isbn10",
        )
    if len(cleaned) == 13:
        if not is_valid_isbn13(cleaned):
            raise ValueError("Invalid ISBN-13 check digit or prefix (must start with 978 or 979).")
        return NormalizedISBN(
            isbn13=cleaned,
            isbn10=isbn13_to_isbn10(cleaned),
            input_type="isbn13",
        )
    raise ValueError("ISBN must contain 10 or 13 digits (hyphens and spaces are allowed).")


def detect_script(text: Optional[str]) -> str:
    """Detect the dominant ISO 15924 script code of a title or text sample."""
    if not text:
        return "Latn"

    counts: dict[str, int] = {
        "Arab": 0,
        "Hebr": 0,
        "Jpan": 0,
        "Hang": 0,
        "Hani": 0,
        "Cyrl": 0,
        "Deva": 0,
        "Thai": 0,
        "Grek": 0,
        "Latn": 0,
    }
    has_kana = False

    for ch in text:
        cp = ord(ch)
        if 0x0600 <= cp <= 0x06FF or 0x0750 <= cp <= 0x077F or 0x08A0 <= cp <= 0x08FF or 0xFB50 <= cp <= 0xFDFF or 0xFE70 <= cp <= 0xFEFF:
            counts["Arab"] += 1
        elif 0x0590 <= cp <= 0x05FF:
            counts["Hebr"] += 1
        elif 0x3040 <= cp <= 0x30FF or 0x31F0 <= cp <= 0x31FF:
            counts["Jpan"] += 2
            has_kana = True
        elif 0xAC00 <= cp <= 0xD7AF or 0x1100 <= cp <= 0x11FF or 0x3130 <= cp <= 0x318F:
            counts["Hang"] += 2
        elif 0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF or 0xF900 <= cp <= 0xFAFF:
            counts["Hani"] += 1
        elif 0x0400 <= cp <= 0x052F:
            counts["Cyrl"] += 1
        elif 0x0900 <= cp <= 0x097F:
            counts["Deva"] += 1
        elif 0x0E00 <= cp <= 0x0E7F:
            counts["Thai"] += 1
        elif 0x0370 <= cp <= 0x03FF:
            counts["Grek"] += 1
        elif ch.isalpha() and cp < 0x0250:
            counts["Latn"] += 1

    # Japanese text often combines Kanji (Hani) and Hiragana/Katakana
    if has_kana:
        return "Jpan"

    best_script = max(counts, key=lambda k: counts[k])
    if counts[best_script] == 0:
        return "Latn"
    return best_script


def is_rtl(language: Optional[str] = None, script: Optional[str] = None, text: Optional[str] = None) -> bool:
    """Return True if the book's language, script, or title uses a right-to-left writing system."""
    if language and language.split("-")[0].lower() in RTL_LANGUAGES:
        return True
    if script and script in RTL_SCRIPTS:
        return True
    if text:
        detected = detect_script(text)
        return detected in RTL_SCRIPTS
    return False
