import { useState, type FormEvent } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import type { AuthorEntry, BookFormat, BookPayload, CoverCandidate } from '../types';
import {
  LANGUAGE_OPTIONS,
  detectScript,
  formatSourceLabel,
  isRtlBook,
  validateIsbn,
} from '../utils/isbn';
import { uploadCoverFile } from '../api/client';
import { BookCover } from './BookCover';

interface BookFormProps {
  initialData: Partial<BookPayload>;
  coverCandidates?: CoverCandidate[];
  submitLabel: string;
  onSubmit: (payload: BookPayload) => Promise<void>;
  onCancel: () => void;
}

const SCRIPT_OPTIONS = [
  { code: 'Latn', label: 'Latin (Latn)' },
  { code: 'Jpan', label: 'Japanese (Jpan)' },
  { code: 'Hani', label: 'Han / Chinese (Hani)' },
  { code: 'Hang', label: 'Hangul / Korean (Hang)' },
  { code: 'Arab', label: 'Arabic / Persian / Urdu (Arab · RTL)' },
  { code: 'Hebr', label: 'Hebrew (Hebr · RTL)' },
  { code: 'Cyrl', label: 'Cyrillic (Cyrl)' },
  { code: 'Deva', label: 'Devanagari (Deva)' },
  { code: 'Thai', label: 'Thai (Thai)' },
  { code: 'Grek', label: 'Greek (Grek)' },
];

export function BookForm({
  initialData,
  coverCandidates = [],
  submitLabel,
  onSubmit,
  onCancel,
}: BookFormProps) {
  const [isbn, setIsbn] = useState(initialData.isbn13 || initialData.isbn10 || '');
  const [title, setTitle] = useState(initialData.title || '');
  const [titleRomanized, setTitleRomanized] = useState(initialData.title_romanized || '');
  const [titleTranslated, setTitleTranslated] = useState(initialData.title_translated || '');
  const [subtitle, setSubtitle] = useState(initialData.subtitle || '');
  const [originalTitle, setOriginalTitle] = useState(initialData.original_title || '');
  const [authors, setAuthors] = useState<AuthorEntry[]>(
    initialData.authors && initialData.authors.length > 0
      ? initialData.authors
      : [{ name: '', romanized: '' }],
  );
  const [translatorsText, setTranslatorsText] = useState(
    (initialData.translators || []).join(', '),
  );
  const [publisher, setPublisher] = useState(initialData.publisher || '');
  const [publicationDate, setPublicationDate] = useState(initialData.publication_date || '');
  const [language, setLanguage] = useState(initialData.language || '');
  const [originalLanguage, setOriginalLanguage] = useState(initialData.original_language || '');
  const [script, setScript] = useState(
    initialData.script || (initialData.title ? detectScript(initialData.title) : ''),
  );
  const [pageCount, setPageCount] = useState(
    initialData.page_count ? String(initialData.page_count) : '',
  );
  const [format, setFormat] = useState<BookFormat | ''>(initialData.format || '');
  const [seriesName, setSeriesName] = useState(initialData.series_name || '');
  const [seriesNumber, setSeriesNumber] = useState(initialData.series_number || '');
  const [subjectsText, setSubjectsText] = useState((initialData.subjects || []).join(', '));
  const [description, setDescription] = useState(initialData.description || '');

  const [coverPath, setCoverPath] = useState<string | null>(initialData.cover_path || null);
  const [selectedCoverUrl, setSelectedCoverUrl] = useState<string | null>(
    initialData.cover_url || coverCandidates[0]?.url || null,
  );
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const provenance = initialData.provenance || {};
  const rtl = isRtlBook({ language, script, text: title });

  const renderProvenanceHint = (field: string) => {
    const src = provenance[field];
    if (!src) return null;
    return (
      <span className="ml-2 text-xs font-normal text-[#665E55] dark:text-[#A69E93]">
        · {formatSourceLabel(src)}
      </span>
    );
  };

  const handleAuthorChange = (idx: number, key: 'name' | 'romanized', value: string) => {
    setAuthors((prev) => prev.map((a, i) => (i === idx ? { ...a, [key]: value } : a)));
  };

  const handleAddAuthor = () => {
    setAuthors((prev) => [...prev, { name: '', romanized: '' }]);
  };

  const handleRemoveAuthor = (idx: number) => {
    setAuthors((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : [{ name: '', romanized: '' }]));
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    setError(null);
    try {
      const parsed = isbn.trim() ? validateIsbn(isbn) : { valid: false };
      const res = await uploadCoverFile(file, parsed.valid ? parsed.isbn13 : null);
      setCoverPath(res.cover_path);
      setSelectedCoverUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    let normalizedIsbn13: string | null = null;
    let normalizedIsbn10: string | null = null;
    if (isbn.trim()) {
      const check = validateIsbn(isbn);
      if (!check.valid) {
        setError(check.error || 'Invalid ISBN.');
        return;
      }
      normalizedIsbn13 = check.isbn13 || null;
      normalizedIsbn10 = check.isbn10 || null;
    }

    const parsedPages = pageCount.trim() ? Number(pageCount.trim()) : null;
    if (parsedPages !== null && (!Number.isInteger(parsedPages) || parsedPages < 1)) {
      setError('Page count must be a positive whole number.');
      return;
    }

    const cleanedAuthors = authors
      .map((a) => ({
        name: a.name.trim(),
        romanized: a.romanized?.trim() || null,
      }))
      .filter((a) => a.name.length > 0);

    const translators = translatorsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const subjects = subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const effectiveScript = script.trim() || detectScript(title);

    const payload: BookPayload = {
      isbn13: normalizedIsbn13,
      isbn10: normalizedIsbn10,
      title: title.trim(),
      title_romanized: titleRomanized.trim() || null,
      title_translated: titleTranslated.trim() || null,
      subtitle: subtitle.trim() || null,
      original_title: originalTitle.trim() || null,
      authors: cleanedAuthors,
      translators,
      publisher: publisher.trim() || null,
      publication_date: publicationDate.trim() || null,
      language: language.trim() || null,
      original_language: originalLanguage.trim() || null,
      script: effectiveScript,
      page_count: parsedPages,
      format: format || null,
      series_name: seriesName.trim() || null,
      series_number: seriesNumber.trim() || null,
      subjects,
      description: description.trim() || null,
      cover_path: coverPath,
      cover_url: coverPath ? null : selectedCoverUrl,
      source_ids: initialData.source_ids || {},
      provenance: initialData.provenance || { title: 'manual' },
      raw_responses: initialData.raw_responses || {},
    };

    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save book.');
    } finally {
      setSaving(false);
    }
  };

  const activeCoverPreview = coverPath || selectedCoverUrl;
  const inputClass =
    'w-full rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#191614] px-3.5 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F2EB] placeholder:text-[#8C8378] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30 dark:focus:ring-[#60A5FA]/35 focus:border-[#1E3A8A] dark:focus:border-[#60A5FA] transition-colors';
  const labelClass = 'block text-xs font-medium text-[#443E38] dark:text-[#CFC8BE] mb-1.5';

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Cover preview & upload column */}
        <div className="lg:col-span-4 space-y-4">
          <div className="max-w-[220px] mx-auto lg:mx-0">
            <BookCover
              src={activeCoverPreview}
              title={title || 'Untitled Edition'}
              author={authors[0]?.name}
              language={language}
              script={script}
              size="lg"
            />
          </div>

          <div className="space-y-3">
            <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] text-sm font-medium text-[#1C1917] dark:text-[#F5F2EB] hover:bg-[#F1ECE4] dark:hover:bg-[#2A2521] cursor-pointer transition-colors">
              <Upload className="w-4 h-4 shrink-0" />
              <span>{uploadingCover ? 'Uploading cover…' : 'Upload cover photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploadingCover}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleCoverUpload(f);
                  e.target.value = '';
                }}
              />
            </label>

            {coverPath ? (
              <p className="text-xs text-[#665E55] dark:text-[#A69E93] font-mono break-all">
                Saved locally: {coverPath}
              </p>
            ) : selectedCoverUrl ? (
              <p className="text-xs text-[#665E55] dark:text-[#A69E93]">
                Remote cover will be downloaded to disk when saved.
              </p>
            ) : (
              <p className="text-xs text-[#665E55] dark:text-[#A69E93]">
                No cover image yet. Upload one or save with the archival cloth cover.
              </p>
            )}

            {coverCandidates.length > 1 ? (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-medium text-[#443E38] dark:text-[#CFC8BE]">
                  Available source covers
                </p>
                <div className="flex flex-wrap gap-2">
                  {coverCandidates.map((cand) => {
                    const active = !coverPath && selectedCoverUrl === cand.url;
                    return (
                      <button
                        key={cand.url}
                        type="button"
                        onClick={() => {
                          setCoverPath(null);
                          setSelectedCoverUrl(cand.url);
                        }}
                        className={`px-3 py-1.5 min-h-[40px] rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-[#1E3A8A] dark:border-[#60A5FA] bg-[#1E3A8A]/10 dark:bg-[#60A5FA]/15 text-[#1E3A8A] dark:text-[#93C5FD]'
                            : 'border-[#DCD4C8] dark:border-[#342F2A] text-[#575049] dark:text-[#B8B0A5] hover:bg-[#F1ECE4] dark:hover:bg-[#26221E]'
                        }`}
                      >
                        {formatSourceLabel(cand.source)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Metadata fields column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Titles & Scripts */}
          <fieldset className="space-y-4">
            <legend className="text-base font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB] pb-2 border-b border-[#E4DDD2] dark:border-[#2E2924] w-full">
              Title & Script
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="book-title" className={labelClass}>
                  Title (original script) *
                  {renderProvenanceHint('title')}
                </label>
                <input
                  id="book-title"
                  type="text"
                  required
                  dir={rtl ? 'rtl' : 'auto'}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (!initialData.script) {
                      setScript(detectScript(e.target.value));
                    }
                  }}
                  placeholder="e.g. こころ, أولاد حارتنا, L'Étranger"
                  className={`${inputClass} font-editorial text-base`}
                />
              </div>

              <div>
                <label htmlFor="book-title-romanized" className={labelClass}>
                  Romanized / transliterated title
                  {renderProvenanceHint('title_romanized')}
                </label>
                <input
                  id="book-title-romanized"
                  type="text"
                  value={titleRomanized}
                  onChange={(e) => setTitleRomanized(e.target.value)}
                  placeholder="e.g. Kokoro, Awlad Haratina"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="book-title-translated" className={labelClass}>
                  Translated title
                  {renderProvenanceHint('title_translated')}
                </label>
                <input
                  id="book-title-translated"
                  type="text"
                  value={titleTranslated}
                  onChange={(e) => setTitleTranslated(e.target.value)}
                  placeholder="e.g. Children of Gebelawi"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="book-subtitle" className={labelClass}>
                  Subtitle
                  {renderProvenanceHint('subtitle')}
                </label>
                <input
                  id="book-subtitle"
                  type="text"
                  dir={rtl ? 'rtl' : 'auto'}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="book-original-title" className={labelClass}>
                  Original work title (if translation)
                  {renderProvenanceHint('original_title')}
                </label>
                <input
                  id="book-original-title"
                  type="text"
                  dir="auto"
                  value={originalTitle}
                  onChange={(e) => setOriginalTitle(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </fieldset>

          {/* Authors & Translators */}
          <fieldset className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4DDD2] dark:border-[#2E2924] pb-2">
              <legend className="text-base font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Authors & Translators
                {renderProvenanceHint('authors')}
              </legend>
              <button
                type="button"
                onClick={handleAddAuthor}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 min-h-[36px] px-2"
              >
                <Plus className="w-3.5 h-3.5" />
                Add author
              </button>
            </div>

            <div className="space-y-3">
              {authors.map((author, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-6">
                    <label htmlFor={`author-name-${idx}`} className={labelClass}>
                      Author {idx + 1} (original script)
                    </label>
                    <input
                      id={`author-name-${idx}`}
                      type="text"
                      dir={rtl ? 'rtl' : 'auto'}
                      value={author.name}
                      onChange={(e) => handleAuthorChange(idx, 'name', e.target.value)}
                      placeholder="e.g. 夏目 漱石, نجيب محفوظ"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label htmlFor={`author-rom-${idx}`} className={labelClass}>
                      Romanized name (optional)
                    </label>
                    <input
                      id={`author-rom-${idx}`}
                      type="text"
                      value={author.romanized || ''}
                      onChange={(e) => handleAuthorChange(idx, 'romanized', e.target.value)}
                      placeholder="e.g. Natsume Sōseki"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveAuthor(idx)}
                      aria-label={`Remove author ${idx + 1}`}
                      className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] text-[#665E55] dark:text-[#A69E93] hover:text-red-700 dark:hover:text-red-400 hover:bg-[#F1ECE4] dark:hover:bg-[#26221E] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="book-translators" className={labelClass}>
                Translators (comma-separated)
              </label>
              <input
                id="book-translators"
                type="text"
                value={translatorsText}
                onChange={(e) => setTranslatorsText(e.target.value)}
                placeholder="e.g. Gregory Rabassa"
                className={inputClass}
              />
            </div>
          </fieldset>

          {/* Edition & Language Details */}
          <fieldset className="space-y-4">
            <legend className="text-base font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB] pb-2 border-b border-[#E4DDD2] dark:border-[#2E2924] w-full">
              Edition Metadata
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="book-isbn" className={labelClass}>
                  ISBN-10 or ISBN-13
                </label>
                <input
                  id="book-isbn"
                  type="text"
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                  placeholder="978-..."
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="book-language" className={labelClass}>
                  Edition language
                  {renderProvenanceHint('language')}
                </label>
                <select
                  id="book-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Select language…</option>
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label} ({opt.native})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="book-original-language" className={labelClass}>
                  Original language
                </label>
                <select
                  id="book-original-language"
                  value={originalLanguage}
                  onChange={(e) => setOriginalLanguage(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Same / unspecified</option>
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label} ({opt.native})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="book-script" className={labelClass}>
                  Writing script (ISO 15924)
                </label>
                <select
                  id="book-script"
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Auto-detect</option>
                  {SCRIPT_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="book-publisher" className={labelClass}>
                  Publisher
                  {renderProvenanceHint('publisher')}
                </label>
                <input
                  id="book-publisher"
                  type="text"
                  dir={rtl ? 'rtl' : 'auto'}
                  value={publisher}
                  onChange={(e) => setPublisher(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="book-pub-date" className={labelClass}>
                  Publication date
                  {renderProvenanceHint('publication_date')}
                </label>
                <input
                  id="book-pub-date"
                  type="text"
                  value={publicationDate}
                  onChange={(e) => setPublicationDate(e.target.value)}
                  placeholder="YYYY or YYYY-MM-DD"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="book-pages" className={labelClass}>
                  Page count
                  {renderProvenanceHint('page_count')}
                </label>
                <input
                  id="book-pages"
                  type="number"
                  min={1}
                  max={50000}
                  value={pageCount}
                  onChange={(e) => setPageCount(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="book-format" className={labelClass}>
                  Format
                  {renderProvenanceHint('format')}
                </label>
                <select
                  id="book-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as BookFormat | '')}
                  className={inputClass}
                >
                  <option value="">Unspecified</option>
                  <option value="paperback">Paperback</option>
                  <option value="hardcover">Hardcover</option>
                  <option value="ebook">E-book</option>
                  <option value="audiobook">Audiobook</option>
                </select>
              </div>

              <div>
                <label htmlFor="book-series" className={labelClass}>
                  Series & number
                </label>
                <div className="flex gap-2">
                  <input
                    id="book-series"
                    type="text"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    placeholder="Series"
                    className={inputClass}
                  />
                  <input
                    aria-label="Series number"
                    type="text"
                    value={seriesNumber}
                    onChange={(e) => setSeriesNumber(e.target.value)}
                    placeholder="#"
                    className={`${inputClass} w-20 font-mono`}
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="book-subjects" className={labelClass}>
                Subjects / genres (comma-separated)
                {renderProvenanceHint('subjects')}
              </label>
              <input
                id="book-subjects"
                type="text"
                value={subjectsText}
                onChange={(e) => setSubjectsText(e.target.value)}
                placeholder="Fiction, Literary classics, History"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="book-description" className={labelClass}>
                Description / synopsis
                {renderProvenanceHint('description')}
              </label>
              <textarea
                id="book-description"
                rows={4}
                dir={rtl ? 'rtl' : 'auto'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`${inputClass} leading-relaxed`}
              />
            </div>
          </fieldset>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#E4DDD2] dark:border-[#2E2924]">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-5 py-2 rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] text-sm font-medium text-[#443E38] dark:text-[#CFC8BE] hover:bg-[#F1ECE4] dark:hover:bg-[#26221E] transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving…' : submitLabel}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
