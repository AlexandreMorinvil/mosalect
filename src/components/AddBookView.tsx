import { useState, type FormEvent } from 'react';
import { ArrowLeft, BookPlus, Search, Hash, Loader2 } from 'lucide-react';
import type {
  Book,
  BookPayload,
  CoverCandidate,
  LookupResult,
  SearchCandidate,
  SourceTrace,
} from '../types';
import { createBook, lookupByIsbn, searchRemoteBooks } from '../api/client';
import {
  LANGUAGE_OPTIONS,
  formatLanguageLabel,
  formatSourceLabel,
  isRtlBook,
  validateIsbn,
} from '../utils/isbn';
import { BookCover } from './BookCover';
import { BookForm } from './BookForm';

export type AddMode = 'isbn' | 'search' | 'manual';

interface AddBookViewProps {
  initialMode?: AddMode;
  onSaved: (book: Book) => void;
  onCancel: () => void;
}

export function AddBookView({
  initialMode = 'isbn',
  onSaved,
  onCancel,
}: AddBookViewProps) {
  const [mode, setMode] = useState<AddMode>(initialMode);

  // ISBN lookup state
  const [isbnInput, setIsbnInput] = useState('');
  const [isbnError, setIsbnError] = useState<string | null>(null);
  const [isbnLoading, setIsbnLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupResult | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLang, setSearchLang] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchCandidates, setSearchCandidates] = useState<SearchCandidate[]>([]);
  const [searchTraces, setSearchTraces] = useState<SourceTrace[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Review state (populates BookForm before saving)
  const [reviewDraft, setReviewDraft] = useState<{
    data: Partial<BookPayload>;
    covers: CoverCandidate[];
    traces: SourceTrace[];
  } | null>(null);

  const liveIsbnCheck = isbnInput.trim() ? validateIsbn(isbnInput) : null;

  const handleIsbnSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsbnError(null);
    setLookupResult(null);

    const check = validateIsbn(isbnInput);
    if (!check.valid || !check.isbn13) {
      setIsbnError(check.error || 'Please enter a valid ISBN-10 or ISBN-13.');
      return;
    }

    setIsbnLoading(true);
    try {
      const res = await lookupByIsbn(check.isbn13);
      setLookupResult(res);
      if (res.found && res.book) {
        setReviewDraft({
          data: {
            ...res.book,
            isbn13: res.isbn13,
            isbn10: res.isbn10,
            cover_url: res.cover_candidates[0]?.url || null,
          },
          covers: res.cover_candidates,
          traces: res.sources_tried,
        });
      }
    } catch (err) {
      setIsbnError(err instanceof Error ? err.message : 'ISBN lookup failed.');
    } finally {
      setIsbnLoading(false);
    }
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    if (!searchQuery.trim()) {
      setSearchError('Enter a book title or author name to search.');
      return;
    }

    setSearchLoading(true);
    setHasSearched(true);
    try {
      const res = await searchRemoteBooks(searchQuery.trim(), searchLang || undefined);
      setSearchCandidates(res.candidates);
      setSearchTraces(res.sources_tried);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectCandidate = (cand: SearchCandidate) => {
    const sourceIdKey =
      cand.source === 'google_books' ? 'google_books_id' : 'openlibrary_id';
    const provenance: Record<string, string> = {};
    if (cand.title) provenance.title = cand.source;
    if (cand.authors.length) provenance.authors = cand.source;
    if (cand.publisher) provenance.publisher = cand.source;
    if (cand.publication_date) provenance.publication_date = cand.source;
    if (cand.language) provenance.language = cand.source;
    if (cand.page_count) provenance.page_count = cand.source;
    if (cand.description) provenance.description = cand.source;

    setReviewDraft({
      data: {
        isbn13: cand.isbn13,
        isbn10: cand.isbn10,
        title: cand.title,
        subtitle: cand.subtitle,
        authors: cand.authors,
        publisher: cand.publisher,
        publication_date: cand.publication_date,
        language: cand.language,
        script: cand.script,
        page_count: cand.page_count,
        subjects: cand.subjects,
        description: cand.description,
        cover_url: cand.cover_url,
        source_ids: cand.source_id ? { [sourceIdKey]: cand.source_id } : {},
        provenance,
      },
      covers: cand.cover_url ? [{ source: cand.source, url: cand.cover_url }] : [],
      traces: searchTraces,
    });
  };

  const handleSaveBook = async (payload: BookPayload) => {
    const created = await createBook(payload);
    onSaved(created);
  };

  // Step 2: Review & Edit merged metadata before saving
  if (reviewDraft) {
    return (
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4DDD2] dark:border-[#2E2924] pb-5">
          <div>
            <button
              type="button"
              onClick={() => setReviewDraft(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#665E55] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] mb-2 min-h-[36px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to lookup
            </button>
            <h1 className="text-2xl sm:text-3xl font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              Review & Save Edition
            </h1>
            <p className="text-sm text-[#665E55] dark:text-[#A69E93] mt-1">
              Edit any field, add romanized or translated titles, or replace the cover before adding to your library.
            </p>
          </div>
          {reviewDraft.traces.length > 0 ? (
            <div className="text-xs text-[#665E55] dark:text-[#A69E93] font-mono tabular-nums">
              {reviewDraft.traces
                .map((t) => `${t.label}: ${t.status === 'found' ? 'matched' : t.status} (${t.duration_ms}ms)`)
                .join(' · ')}
            </div>
          ) : null}
        </div>

        <BookForm
          initialData={reviewDraft.data}
          coverCandidates={reviewDraft.covers}
          submitLabel="Save to Library"
          onSubmit={handleSaveBook}
          onCancel={() => setReviewDraft(null)}
        />
      </section>
    );
  }

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DDD2] dark:border-[#2E2924] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
            Add a Book
          </h1>
          <p className="text-sm text-[#665E55] dark:text-[#A69E93] mt-1">
            Look up any edition by ISBN or title across Google Books and Open Library, or enter details manually.
          </p>
        </div>

        {/* Interactive segmented mode selector */}
        <div
          role="tablist"
          aria-label="Add book method"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE1] dark:bg-[#221F1C]"
        >
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'isbn'}
            onClick={() => setMode('isbn')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'isbn'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                : 'text-[#5C554E] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            ISBN Lookup
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'search'}
            onClick={() => setMode('search')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'search'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                : 'text-[#5C554E] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Title / Author
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'manual'}
            onClick={() => setMode('manual')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'manual'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                : 'text-[#5C554E] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
            }`}
          >
            <BookPlus className="w-3.5 h-3.5" />
            Manual Entry
          </button>
        </div>
      </div>

      {/* Mode 1: ISBN Lookup */}
      {mode === 'isbn' ? (
        <div className="max-w-2xl space-y-6">
          <form onSubmit={handleIsbnSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="isbn-lookup-input"
                className="block text-xs font-medium text-[#443E38] dark:text-[#CFC8BE] mb-1.5"
              >
                ISBN-10 or ISBN-13 (hyphens optional)
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="isbn-lookup-input"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  value={isbnInput}
                  onChange={(e) => {
                    setIsbnInput(e.target.value);
                    setIsbnError(null);
                  }}
                  placeholder="e.g. 978-0-14-044913-6 or 4-10-101001-3"
                  className="flex-1 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#191614] px-4 py-3 text-base font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB] placeholder:text-[#8C8378] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30 dark:focus:ring-[#60A5FA]/35 focus:border-[#1E3A8A] dark:focus:border-[#60A5FA]"
                />
                <button
                  type="submit"
                  disabled={isbnLoading}
                  className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  {isbnLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Looking up…
                    </>
                  ) : (
                    'Look Up ISBN'
                  )}
                </button>
              </div>

              {liveIsbnCheck ? (
                <p
                  className={`mt-2 text-xs font-mono tabular-nums ${
                    liveIsbnCheck.valid
                      ? 'text-[#166534] dark:text-[#86EFAC]'
                      : 'text-[#8C5E2A] dark:text-[#FCD34D]'
                  }`}
                >
                  {liveIsbnCheck.valid
                    ? `Valid ${liveIsbnCheck.inputType?.toUpperCase()} · Normalized ISBN-13: ${liveIsbnCheck.isbn13}`
                    : liveIsbnCheck.error}
                </p>
              ) : (
                <p className="mt-2 text-xs text-[#665E55] dark:text-[#A69E93]">
                  Accepts ISBN-10 and ISBN-13 with or without hyphens; validates check digits and normalizes to ISBN-13.
                </p>
              )}
            </div>
          </form>

          {isbnError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
            >
              {isbnError}
            </div>
          ) : null}

          {lookupResult && !lookupResult.found ? (
            <div className="rounded-xl border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                  Edition not found in Tier 1 sources
                </h2>
                <p className="text-sm text-[#575049] dark:text-[#B8B0A5]">
                  {lookupResult.message}
                </p>
              </div>
              <div className="text-xs text-[#665E55] dark:text-[#A69E93] font-mono tabular-nums">
                {lookupResult.sources_tried
                  .map((t) => `${t.label}: ${t.status}${t.error ? ` (${t.error})` : ''}`)
                  .join(' · ')}
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setReviewDraft({
                      data: {
                        isbn13: lookupResult.isbn13,
                        isbn10: lookupResult.isbn10,
                        provenance: { title: 'manual' },
                      },
                      covers: [],
                      traces: lookupResult.sources_tried,
                    })
                  }
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0"
                >
                  Enter Manually with This ISBN
                </button>
                <button
                  type="button"
                  onClick={() => setMode('search')}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] text-sm font-medium text-[#443E38] dark:text-[#CFC8BE] hover:bg-[#F1ECE4] dark:hover:bg-[#26221E] transition-colors whitespace-nowrap shrink-0"
                >
                  Try Title Search
                </button>
              </div>
            </div>
          ) : null}

          <div className="pt-2 border-t border-[#E4DDD2] dark:border-[#2E2924]">
            <p className="text-xs text-[#665E55] dark:text-[#A69E93] mb-2">
              Quick test ISBNs across languages:
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'English (Crime & Punishment)', isbn: '9780140449136' },
                { label: 'German (Siddhartha)', isbn: '9783518366592' },
                { label: 'Spanish (Cien años)', isbn: '9788420471839' },
                { label: 'Indonesian (Laskar Pelangi)', isbn: '9789793062792' },
              ].map((sample) => (
                <button
                  key={sample.isbn}
                  type="button"
                  onClick={() => {
                    setIsbnInput(sample.isbn);
                    setIsbnError(null);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#E4DDD2] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-xs text-[#443E38] dark:text-[#CFC8BE] hover:border-[#1E3A8A] dark:hover:border-[#60A5FA] transition-colors whitespace-nowrap shrink-0"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Mode 2: Title / Author Search */}
      {mode === 'search' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleSearchSubmit}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 max-w-4xl"
          >
            <div className="md:col-span-7">
              <label htmlFor="title-search-input" className="sr-only">
                Title or author query
              </label>
              <input
                id="title-search-input"
                type="text"
                dir="auto"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any script — e.g. 村上春樹, نجيب محفوظ, Camus"
                className="w-full rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#191614] px-4 py-3 text-sm text-[#1C1917] dark:text-[#F5F2EB] placeholder:text-[#8C8378] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="search-lang-select" className="sr-only">
                Language filter
              </label>
              <select
                id="search-lang-select"
                value={searchLang}
                onChange={(e) => setSearchLang(e.target.value)}
                className="w-full rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#191614] px-3.5 py-3 text-sm text-[#1C1917] dark:text-[#F5F2EB]"
              >
                <option value="">Any language</option>
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} ({opt.native})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={searchLoading}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Search'}
              </button>
            </div>
          </form>

          {searchError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200 max-w-4xl"
            >
              {searchError}
            </div>
          ) : null}

          {hasSearched && !searchLoading && searchCandidates.length === 0 ? (
            <div className="rounded-xl border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] p-6 max-w-2xl space-y-3">
              <p className="text-sm text-[#443E38] dark:text-[#CFC8BE]">
                No matching editions found for “{searchQuery}”.
              </p>
              <button
                type="button"
                onClick={() => setMode('manual')}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] whitespace-nowrap shrink-0"
              >
                Enter Book Manually
              </button>
            </div>
          ) : null}

          {searchCandidates.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs text-[#665E55] dark:text-[#A69E93] tabular-nums">
                {searchCandidates.length} candidate editions · Select one to review and edit before saving
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {searchCandidates.map((cand, idx) => {
                  const rtl = isRtlBook({
                    language: cand.language,
                    script: cand.script,
                    text: cand.title,
                  });
                  const metaParts = [
                    cand.publisher,
                    cand.publication_date,
                    cand.language ? formatLanguageLabel(cand.language) : null,
                    cand.page_count ? `${cand.page_count} pp` : null,
                    formatSourceLabel(cand.source),
                  ].filter(Boolean);

                  return (
                    <div
                      key={`${cand.source}-${cand.isbn13 || cand.source_id || idx}`}
                      className="flex gap-4 p-4 rounded-xl border border-[#E4DDD2] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] hover:border-[#B9AFA0] dark:hover:border-[#4A433C] transition-colors"
                    >
                      <div className="w-16 shrink-0">
                        <BookCover
                          src={cand.cover_url}
                          title={cand.title}
                          author={cand.authors[0]?.name}
                          language={cand.language}
                          script={cand.script}
                          size="sm"
                        />
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                        <div dir={rtl ? 'rtl' : 'ltr'} className="space-y-1">
                          <h3 className="font-editorial font-semibold text-base text-[#1C1917] dark:text-[#F5F2EB] line-clamp-2">
                            {cand.title}
                          </h3>
                          {cand.authors.length > 0 ? (
                            <p className="text-xs text-[#575049] dark:text-[#B8B0A5] truncate">
                              {cand.authors.map((a) => a.name).join(', ')}
                            </p>
                          ) : null}
                          <p
                            dir="ltr"
                            className="text-xs text-[#665E55] dark:text-[#A69E93] tabular-nums line-clamp-2"
                          >
                            {metaParts.join(' · ')}
                          </p>
                          {cand.isbn13 ? (
                            <p
                              dir="ltr"
                              className="text-[11px] font-mono tabular-nums text-[#787066] dark:text-[#968E83]"
                            >
                              ISBN {cand.isbn13}
                            </p>
                          ) : null}
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => handleSelectCandidate(cand)}
                            className="min-h-[40px] px-4 py-1.5 rounded-lg border border-[#1E3A8A] dark:border-[#60A5FA] text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#1E3A8A] hover:text-white dark:hover:bg-[#3B82F6] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                          >
                            Select Edition
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Mode 3: Manual Entry */}
      {mode === 'manual' ? (
        <BookForm
          initialData={{ provenance: { title: 'manual' } }}
          submitLabel="Save to Library"
          onSubmit={handleSaveBook}
          onCancel={onCancel}
        />
      ) : null}
    </section>
  );
}
