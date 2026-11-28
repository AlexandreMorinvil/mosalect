/**
 * Pure client-side ISBN validation, normalization, script detection, and RTL helpers.
 */

export const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'yi', 'sd', 'ug', 'dv']);
export const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Syrc', 'Thaa']);

export interface ParsedIsbn {
  valid: boolean;
  isbn13?: string;
  isbn10?: string | null;
  inputType?: 'isbn10' | 'isbn13';
  error?: string;
}

export function cleanIsbn(raw: string): string {
  if (!raw) return '';
  const withoutPrefix = raw.trim().replace(/^isbn(?:[-:\s]*(?:10|13))?[-:\s]*/i, '');
  return withoutPrefix.replace(/[-\s\u2010-\u2015]/g, '').toUpperCase();
}

export function computeIsbn13CheckDigit(prefix12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(prefix12[i]);
    sum += digit * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidIsbn10(raw: string): boolean {
  const cleaned = cleanIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(cleaned)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const digit = cleaned[i] === 'X' ? 10 : Number(cleaned[i]);
    sum += (10 - i) * digit;
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(raw: string): boolean {
  const cleaned = cleanIsbn(raw);
  if (!/^(978|979)\d{10}$/.test(cleaned)) return false;
  return computeIsbn13CheckDigit(cleaned.slice(0, 12)) === cleaned[12];
}

export function isbn10ToIsbn13(isbn10: string): string {
  const cleaned = cleanIsbn(isbn10);
  const prefix12 = `978${cleaned.slice(0, 9)}`;
  return prefix12 + computeIsbn13CheckDigit(prefix12);
}

export function isbn13ToIsbn10(isbn13: string): string | null {
  const cleaned = cleanIsbn(isbn13);
  if (!cleaned.startsWith('978')) return null;
  const body = cleaned.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += (10 - i) * Number(body[i]);
  }
  const rem = (11 - (sum % 11)) % 11;
  const check = rem === 10 ? 'X' : String(rem);
  return body + check;
}

export function validateIsbn(raw: string): ParsedIsbn {
  const cleaned = cleanIsbn(raw);
  if (!cleaned) {
    return { valid: false, error: 'Enter an ISBN-10 or ISBN-13.' };
  }
  if (cleaned.length === 10) {
    if (!isValidIsbn10(cleaned)) {
      return { valid: false, error: 'Invalid ISBN-10 check digit.' };
    }
    return {
      valid: true,
      isbn13: isbn10ToIsbn13(cleaned),
      isbn10: cleaned,
      inputType: 'isbn10',
    };
  }
  if (cleaned.length === 13) {
    if (!isValidIsbn13(cleaned)) {
      return {
        valid: false,
        error: 'Invalid ISBN-13 check digit or prefix (must start with 978 or 979).',
      };
    }
    return {
      valid: true,
      isbn13: cleaned,
      isbn10: isbn13ToIsbn10(cleaned),
      inputType: 'isbn13',
    };
  }
  return {
    valid: false,
    error: `Expected 10 or 13 digits (got ${cleaned.length}).`,
  };
}

export function detectScript(text?: string | null): string {
  if (!text) return 'Latn';
  let arab = 0;
  let hebr = 0;
  let jpan = 0;
  let hang = 0;
  let hani = 0;
  let cyrl = 0;
  let deva = 0;
  let thai = 0;
  let latn = 0;

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if ((cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0x0750 && cp <= 0x077f) || (cp >= 0xfb50 && cp <= 0xfdff)) {
      arab++;
    } else if (cp >= 0x0590 && cp <= 0x05ff) {
      hebr++;
    } else if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff)) {
      jpan += 2;
    } else if ((cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff)) {
      hang += 2;
    } else if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf)) {
      hani++;
    } else if (cp >= 0x0400 && cp <= 0x052f) {
      cyrl++;
    } else if (cp >= 0x0900 && cp <= 0x097f) {
      deva++;
    } else if (cp >= 0x0e00 && cp <= 0x0e7f) {
      thai++;
    } else if ((cp >= 0x0041 && cp <= 0x007a) || (cp >= 0x00c0 && cp <= 0x024f)) {
      latn++;
    }
  }

  if (jpan > 0) return 'Jpan';
  const pairs: Array<[string, number]> = [
    ['Arab', arab],
    ['Hebr', hebr],
    ['Hang', hang],
    ['Hani', hani],
    ['Cyrl', cyrl],
    ['Deva', deva],
    ['Thai', thai],
    ['Latn', latn],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  return pairs[0][1] > 0 ? pairs[0][0] : 'Latn';
}

export function isRtlBook(params: {
  language?: string | null;
  script?: string | null;
  text?: string | null;
}): boolean {
  const langBase = params.language?.split('-')[0]?.toLowerCase();
  if (langBase && RTL_LANGUAGES.has(langBase)) return true;
  if (params.script && RTL_SCRIPTS.has(params.script)) return true;
  if (params.text) {
    return RTL_SCRIPTS.has(detectScript(params.text));
  }
  return false;
}

export const LANGUAGE_OPTIONS: Array<{ code: string; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'pt', label: 'Portuguese', native: 'Português' },
  { code: 'de', label: 'German', native: 'Deutsch' },
  { code: 'ja', label: 'Japanese', native: '日本語' },
  { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'zh', label: 'Chinese', native: '中文' },
  { code: 'ko', label: 'Korean', native: '한국어' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
  { code: 'he', label: 'Hebrew', native: 'עברית' },
  { code: 'fa', label: 'Persian', native: 'فارسی' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'ru', label: 'Russian', native: 'Русский' },
  { code: 'it', label: 'Italian', native: 'Italiano' },
  { code: 'nl', label: 'Dutch', native: 'Nederlands' },
  { code: 'pl', label: 'Polish', native: 'Polski' },
  { code: 'sv', label: 'Swedish', native: 'Svenska' },
  { code: 'fi', label: 'Finnish', native: 'Suomi' },
  { code: 'no', label: 'Norwegian', native: 'Norsk' },
  { code: 'tr', label: 'Turkish', native: 'Türkçe' },
  { code: 'vi', label: 'Vietnamese', native: 'Tiếng Việt' },
  { code: 'th', label: 'Thai', native: 'ไทย' },
  { code: 'ms', label: 'Malay', native: 'Bahasa Melayu' },
  { code: 'tl', label: 'Tagalog / Filipino', native: 'Filipino' },
];

export function formatLanguageLabel(code?: string | null): string {
  if (!code) return 'Unknown language';
  const base = code.split('-')[0].toLowerCase();
  const match = LANGUAGE_OPTIONS.find((item) => item.code === base);
  return match ? match.label : code.toUpperCase();
}

export const SOURCE_LABELS: Record<string, string> = {
  google_books: 'Google Books',
  open_library: 'Open Library',
  manual: 'Manual',
  manual_seed: 'Starter Shelf',
};

export function formatSourceLabel(sourceId?: string | null): string {
  if (!sourceId) return '';
  return SOURCE_LABELS[sourceId] || sourceId;
}
