export type BookFormat = 'paperback' | 'hardcover' | 'ebook' | 'audiobook';

export interface AuthorEntry {
  name: string;
  romanized?: string | null;
}

export interface BookBase {
  isbn13?: string | null;
  isbn10?: string | null;
  title: string;
  title_romanized?: string | null;
  title_translated?: string | null;
  subtitle?: string | null;
  original_title?: string | null;
  authors: AuthorEntry[];
  translators: string[];
  publisher?: string | null;
  publication_date?: string | null;
  language?: string | null;
  original_language?: string | null;
  script?: string | null;
  page_count?: number | null;
  format?: BookFormat | null;
  series_name?: string | null;
  series_number?: string | null;
  subjects: string[];
  description?: string | null;
  cover_path?: string | null;
  source_ids: Record<string, string>;
  provenance: Record<string, string>;
  raw_responses: Record<string, unknown>;
}

export interface BookPayload extends BookBase {
  cover_url?: string | null;
}

export interface Book extends BookBase {
  id: number;
  created_at: string;
  updated_at: string;
}

export interface SourceTrace {
  source: string;
  label: string;
  status: 'found' | 'not_found' | 'error' | 'skipped';
  duration_ms: number;
  fields_provided: string[];
  error?: string | null;
}

export interface CoverCandidate {
  source: string;
  url: string;
}

export interface LookupResult {
  found: boolean;
  isbn13: string;
  isbn10?: string | null;
  book?: BookBase | null;
  cover_candidates: CoverCandidate[];
  sources_tried: SourceTrace[];
  message?: string | null;
}

export interface SearchCandidate {
  source: string;
  source_label: string;
  isbn13?: string | null;
  isbn10?: string | null;
  title: string;
  subtitle?: string | null;
  authors: AuthorEntry[];
  publisher?: string | null;
  publication_date?: string | null;
  language?: string | null;
  script?: string | null;
  page_count?: number | null;
  subjects: string[];
  description?: string | null;
  cover_url?: string | null;
  source_id?: string | null;
}

export interface SearchResponse {
  query: string;
  language?: string | null;
  detected_script: string;
  candidates: SearchCandidate[];
  sources_tried: SourceTrace[];
}
