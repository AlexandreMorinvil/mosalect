import { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Trash2, Upload } from 'lucide-react';
import type { Book, BookPayload } from '../types';
import { deleteBook, updateBook, uploadBookCover } from '../api/client';
import { formatLanguageLabel, formatSourceLabel, isRtlBook } from '../utils/isbn';
import { BookCover } from './BookCover';
import { BookForm } from './BookForm';

interface BookDetailViewProps {
  book: Book;
  onBack: () => void;
  onUpdated: (book: Book) => void;
  onDeleted: (id: number) => void;
}

export function BookDetailView({
  book,
  onBack,
  onUpdated,
  onDeleted,
}: BookDetailViewProps) {
  const [editing, setEditing] = useState(false);
  const [showProvenance, setShowProvenance] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rtl = isRtlBook({
    language: book.language,
    script: book.script,
    text: book.title,
  });

  const handleUpdate = async (payload: BookPayload) => {
    const saved = await updateBook(book.id, payload);
    setEditing(false);
    onUpdated(saved);
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteBook(book.id);
      onDeleted(book.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete book.');
      setDeleting(false);
    }
  };

  const handleCoverReplace = async (file: File) => {
    setUploadingCover(true);
    setError(null);
    try {
      const updated = await uploadBookCover(book.id, file);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload cover.');
    } finally {
      setUploadingCover(false);
    }
  };

  if (editing) {
    return (
      <section className="space-y-6">
        <div className="border-b border-[#E4DDD2] dark:border-[#2E2924] pb-5">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#665E55] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] mb-2 min-h-[36px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to edition details
          </button>
          <h1 className="text-2xl sm:text-3xl font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
            Edit Edition
          </h1>
        </div>

        <BookForm
          initialData={book}
          submitLabel="Save Changes"
          onSubmit={handleUpdate}
          onCancel={() => setEditing(false)}
        />
      </section>
    );
  }

  const provenanceEntries = Object.entries(book.provenance || {});
  const sourceIdEntries = Object.entries(book.source_ids || {});

  return (
    <article className="space-y-8">
      {/* Top navigation & actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4DDD2] dark:border-[#2E2924] pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[40px] text-sm font-medium text-[#575049] dark:text-[#B8B0A5] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Library
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB] hover:bg-[#F1ECE4] dark:hover:bg-[#2A2521] transition-colors whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit Book
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${book.title}`}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] text-xs font-medium text-[#665E55] dark:text-[#A69E93] hover:text-red-700 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="min-h-[42px] px-3.5 py-2 rounded-lg bg-red-700 text-white text-xs font-medium hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] text-xs font-medium text-[#575049] dark:text-[#B8B0A5] whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      ) : null}

      {/* Main Museum Accession Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left: Cover & quick upload */}
        <div className="lg:col-span-4 space-y-4">
          <div className="max-w-[260px] mx-auto lg:mx-0">
            <BookCover
              src={book.cover_path}
              title={book.title}
              author={book.authors[0]?.name}
              language={book.language}
              script={book.script}
              size="lg"
              className="shadow-sm"
            />
          </div>

          <div className="max-w-[260px] mx-auto lg:mx-0 space-y-2">
            <label className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] text-xs font-medium text-[#443E38] dark:text-[#CFC8BE] hover:bg-[#F1ECE4] dark:hover:bg-[#2A2521] cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingCover ? 'Uploading…' : book.cover_path ? 'Replace cover photo' : 'Upload cover photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploadingCover}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleCoverReplace(f);
                  e.target.value = '';
                }}
              />
            </label>
            {book.cover_path ? (
              <p className="text-[11px] font-mono text-[#787066] dark:text-[#968E83] truncate">
                Local file: {book.cover_path}
              </p>
            ) : null}
          </div>
        </div>

        {/* Right: Bibliographic dossier */}
        <div className="lg:col-span-8 space-y-8">
          <header className="space-y-3">
            <div className="text-xs text-[#665E55] dark:text-[#A69E93] tabular-nums">
              {[
                book.language ? formatLanguageLabel(book.language) : null,
                book.script ? `Script ${book.script}${rtl ? ' (RTL)' : ''}` : null,
                book.format ? book.format : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>

            <div dir={rtl ? 'rtl' : 'ltr'} className="space-y-1.5">
              <h1
                data-testid="book-detail-title"
                className="text-3xl sm:text-4xl font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB] leading-tight"
              >
                {book.title}
              </h1>
              {book.subtitle ? (
                <p className="text-lg font-editorial text-[#443E38] dark:text-[#CFC8BE]">
                  {book.subtitle}
                </p>
              ) : null}
            </div>

            {(book.title_romanized || book.title_translated) ? (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[#575049] dark:text-[#B8B0A5]">
                {book.title_romanized ? (
                  <span className="italic">{book.title_romanized}</span>
                ) : null}
                {book.title_translated && book.title_translated !== book.title_romanized ? (
                  <span>/ {book.title_translated}</span>
                ) : null}
              </div>
            ) : null}

            {book.authors.length > 0 ? (
              <div dir={rtl ? 'rtl' : 'ltr'} className="pt-1 space-y-0.5">
                <p className="text-base font-medium text-[#292524] dark:text-[#E7E1D6]">
                  {book.authors.map((a) => a.name).join(' · ')}
                </p>
                {book.authors.some((a) => a.romanized) ? (
                  <p dir="ltr" className="text-xs text-[#665E55] dark:text-[#A69E93]">
                    {book.authors
                      .map((a) => a.romanized)
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
              </div>
            ) : null}
          </header>

          {/* Description */}
          {book.description ? (
            <div className="max-w-prose">
              <p
                dir={rtl ? 'rtl' : 'ltr'}
                className="text-[15px] leading-relaxed text-[#292524] dark:text-[#DDD6CC] whitespace-pre-line"
              >
                {book.description}
              </p>
            </div>
          ) : null}

          {/* Accession Metadata Definition List */}
          <dl className="divide-y divide-[#E4DDD2] dark:divide-[#2E2924] border-y border-[#E4DDD2] dark:border-[#2E2924] text-sm">
            {book.isbn13 ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">ISBN-13 / ISBN-10</dt>
                <dd className="sm:col-span-2 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                  {book.isbn13}
                  {book.isbn10 ? ` · ${book.isbn10}` : ''}
                </dd>
              </div>
            ) : null}

            {(book.publisher || book.publication_date) ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Publication</dt>
                <dd
                  dir={rtl ? 'rtl' : 'ltr'}
                  className="sm:col-span-2 text-[#1C1917] dark:text-[#F5F2EB] tabular-nums"
                >
                  {[book.publisher, book.publication_date].filter(Boolean).join(' · ')}
                </dd>
              </div>
            ) : null}

            {(book.original_title || book.original_language) ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Original Work</dt>
                <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#F5F2EB]">
                  {[
                    book.original_title,
                    book.original_language ? formatLanguageLabel(book.original_language) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </dd>
              </div>
            ) : null}

            {book.translators.length > 0 ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Translators</dt>
                <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#F5F2EB]">
                  {book.translators.join(', ')}
                </dd>
              </div>
            ) : null}

            {book.page_count ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Length</dt>
                <dd className="sm:col-span-2 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                  {book.page_count} pages
                </dd>
              </div>
            ) : null}

            {book.series_name ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Series</dt>
                <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#F5F2EB]">
                  {book.series_name}
                  {book.series_number ? ` #${book.series_number}` : ''}
                </dd>
              </div>
            ) : null}

            {book.subjects.length > 0 ? (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                <dt className="text-xs text-[#665E55] dark:text-[#A69E93]">Subjects</dt>
                <dd className="sm:col-span-2 text-[#1C1917] dark:text-[#F5F2EB]">
                  {book.subjects.join(' · ')}
                </dd>
              </div>
            ) : null}
          </dl>

          {/* Source Provenance Disclosure */}
          {(provenanceEntries.length > 0 || sourceIdEntries.length > 0) ? (
            <div className="pt-1">
              <button
                type="button"
                aria-expanded={showProvenance}
                onClick={() => setShowProvenance((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#575049] dark:text-[#B8B0A5] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] min-h-[38px]"
              >
                {showProvenance ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
                Field provenance & source identifiers
              </button>

              {showProvenance ? (
                <div className="mt-3 rounded-lg border border-[#E4DDD2] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] p-4 space-y-3 text-xs">
                  {provenanceEntries.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
                      {provenanceEntries.map(([field, src]) => (
                        <div key={field}>
                          <span className="text-[#787066] dark:text-[#968E83]">{field}: </span>
                          <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                            {formatSourceLabel(src)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {sourceIdEntries.length > 0 ? (
                    <div className="pt-2 border-t border-[#EFEAE1] dark:border-[#2A2521] font-mono text-[11px] text-[#665E55] dark:text-[#A69E93] flex flex-wrap gap-x-4 gap-y-1">
                      {sourceIdEntries.map(([key, val]) => (
                        <span key={key}>
                          {key}={val}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
