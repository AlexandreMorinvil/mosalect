import { LayoutGrid, List, Search, Sun, Moon, BookOpen } from 'lucide-react';
import type { Book } from '../types';
import { formatLanguageLabel, isRtlBook } from '../utils/isbn';
import { BookCover } from './BookCover';

interface LibraryViewProps {
  books: Book[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  languageFilter: string;
  onLanguageFilterChange: (lang: string) => void;
  availableLanguages: string[];
  viewMode: 'grid' | 'list';
  onViewModeChange: (mode: 'grid' | 'list') => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSelectBook: (book: Book) => void;
  onAddBook: () => void;
}

export function LibraryView({
  books,
  loading,
  error,
  searchQuery,
  onSearchChange,
  languageFilter,
  onLanguageFilterChange,
  availableLanguages,
  viewMode,
  onViewModeChange,
  darkMode,
  onToggleDarkMode,
  onSelectBook,
  onAddBook,
}: LibraryViewProps) {
  return (
    <section className="space-y-8">
      {/* Editorial Header & Library Summary */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E4DDD2] dark:border-[#2E2924] pb-6">
        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-editorial font-semibold tracking-tight text-[#1C1917] dark:text-[#F5F2EB]">
            Reading Library
          </h1>
          <p className="text-sm text-[#665E55] dark:text-[#A69E93] tabular-nums">
            {books.length} {books.length === 1 ? 'edition' : 'editions'} cataloged
            {availableLanguages.length > 0
              ? ` · ${availableLanguages.length} ${availableLanguages.length === 1 ? 'language' : 'languages'}`
              : ''}
          </p>
        </div>

        {/* Workspace toolbar: view mode + reading lamp toggle */}
        <div className="flex items-center gap-2 self-start md:self-auto">
          <div
            role="group"
            aria-label="Library layout"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFEAE1] dark:bg-[#221F1C]"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-pressed={viewMode === 'grid'}
              aria-label="Cover grid view"
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                  : 'text-[#5C554E] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-pressed={viewMode === 'list'}
              aria-label="Catalog list view"
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#F5F2EB] shadow-xs'
                  : 'text-[#5C554E] dark:text-[#A69E93] hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to archival paper light theme' : 'Switch to reading lamp dark theme'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#1E1B18] text-[#443E38] dark:text-[#E7E1D6] hover:bg-[#F1ECE4] dark:hover:bg-[#2A2521] transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Search & Language Filter Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative w-full md:max-w-md">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[#787066] dark:text-[#968E83] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <label htmlFor="library-search" className="sr-only">
            Filter library by title, romanization, author, or ISBN
          </label>
          <input
            id="library-search"
            type="search"
            dir="auto"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by title, romanization, author, or ISBN…"
            className="w-full rounded-lg border border-[#DCD4C8] dark:border-[#342F2A] bg-white dark:bg-[#191614] pl-10 pr-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F2EB] placeholder:text-[#8C8378] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30 dark:focus:ring-[#60A5FA]/35"
          />
        </div>

        {availableLanguages.length > 0 ? (
          <div
            role="group"
            aria-label="Filter by language"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0"
          >
            <button
              type="button"
              onClick={() => onLanguageFilterChange('')}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                languageFilter === ''
                  ? 'bg-[#1C1917] dark:bg-[#F5F2EB] text-white dark:text-[#141210]'
                  : 'text-[#5C554E] dark:text-[#A69E93] hover:bg-[#EFEAE1] dark:hover:bg-[#221F1C]'
              }`}
            >
              All languages
            </button>
            {availableLanguages.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onLanguageFilterChange(lang)}
                className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  languageFilter === lang
                    ? 'bg-[#1C1917] dark:bg-[#F5F2EB] text-white dark:text-[#141210]'
                    : 'text-[#5C554E] dark:text-[#A69E93] hover:bg-[#EFEAE1] dark:hover:bg-[#221F1C]'
                }`}
              >
                {formatLanguageLabel(lang)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Error State */}
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      ) : null}

      {/* Loading State */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="space-y-3 animate-pulse">
              <div className="aspect-[2/3] rounded-md bg-[#EAE4DA] dark:bg-[#24201C]" />
              <div className="h-4 w-3/4 rounded bg-[#EAE4DA] dark:bg-[#24201C]" />
              <div className="h-3 w-1/2 rounded bg-[#EAE4DA] dark:bg-[#24201C]" />
            </div>
          ))}
        </div>
      ) : books.length === 0 ? (
        /* Empty State */
        <div className="rounded-xl border border-[#E4DDD2] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] py-16 px-6 text-center space-y-4">
          <BookOpen className="w-8 h-8 mx-auto text-[#8C8378]" aria-hidden="true" />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-xl font-editorial font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              {searchQuery || languageFilter ? 'No matching books' : 'Your shelf is empty'}
            </h2>
            <p className="text-sm text-[#665E55] dark:text-[#A69E93]">
              {searchQuery || languageFilter
                ? 'Try clearing your search or language filter.'
                : 'Add your first book by ISBN, title search, or manual entry in any language and script.'}
            </p>
          </div>
          {!searchQuery && !languageFilter ? (
            <button
              type="button"
              onClick={onAddBook}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-sm font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0"
            >
              Add Your First Book
            </button>
          ) : null}
        </div>
      ) : viewMode === 'grid' ? (
        /* Cover Grid View */
        <div
          data-testid="books-grid"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-9"
        >
          {books.map((book) => {
            const rtl = isRtlBook({
              language: book.language,
              script: book.script,
              text: book.title,
            });
            const primaryAuthor = book.authors[0]?.name || '';
            const secondaryTitle = book.title_romanized || book.title_translated;
            const metaLine = [
              book.language ? formatLanguageLabel(book.language) : null,
              book.publication_date ? book.publication_date.slice(0, 4) : null,
              book.page_count ? `${book.page_count} pp` : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelectBook(book)}
                className="group flex flex-col justify-start self-start text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#60A5FA] rounded-lg"
              >
                <div className="transition-transform duration-200 ease-out group-hover:-translate-y-1">
                  <BookCover
                    src={book.cover_path}
                    title={book.title}
                    author={primaryAuthor}
                    language={book.language}
                    script={book.script}
                    className="shadow-xs group-hover:shadow-md transition-shadow"
                  />
                </div>
                <div className="mt-3 space-y-1">
                  <h2
                    dir={rtl ? 'rtl' : 'ltr'}
                    className={`font-editorial font-semibold text-base text-[#1C1917] dark:text-[#F5F2EB] leading-snug line-clamp-2 group-hover:text-[#1E3A8A] dark:group-hover:text-[#93C5FD] transition-colors ${
                      rtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {book.title}
                  </h2>
                  {secondaryTitle && secondaryTitle !== book.title ? (
                    <p className="text-xs italic text-[#665E55] dark:text-[#A69E93] truncate">
                      {secondaryTitle}
                    </p>
                  ) : null}
                  {primaryAuthor ? (
                    <p
                      dir={rtl ? 'rtl' : 'ltr'}
                      className={`text-xs text-[#443E38] dark:text-[#CFC8BE] truncate ${
                        rtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {primaryAuthor}
                    </p>
                  ) : null}
                  {metaLine ? (
                    <p className="text-xs text-[#787066] dark:text-[#968E83] tabular-nums truncate">
                      {metaLine}
                    </p>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Catalog List View */
        <div
          data-testid="books-list"
          className="divide-y divide-[#E4DDD2] dark:divide-[#2E2924] border-y border-[#E4DDD2] dark:border-[#2E2924]"
        >
          {books.map((book) => {
            const rtl = isRtlBook({
              language: book.language,
              script: book.script,
              text: book.title,
            });
            const authorsLine = book.authors
              .map((a) => (a.romanized ? `${a.name} (${a.romanized})` : a.name))
              .join(', ');
            const metaParts = [
              book.language ? formatLanguageLabel(book.language) : null,
              book.publisher,
              book.publication_date,
              book.page_count ? `${book.page_count} pp` : null,
            ].filter(Boolean);

            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelectBook(book)}
                className="w-full py-4 px-2 flex items-center gap-4 text-left hover:bg-[#F1ECE4]/70 dark:hover:bg-[#1E1B18] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
              >
                <div className="w-12 shrink-0">
                  <BookCover
                    src={book.cover_path}
                    title={book.title}
                    author={book.authors[0]?.name}
                    language={book.language}
                    script={book.script}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h2
                      dir={rtl ? 'rtl' : 'ltr'}
                      className="font-editorial font-semibold text-base text-[#1C1917] dark:text-[#F5F2EB]"
                    >
                      {book.title}
                    </h2>
                    {book.title_romanized ? (
                      <span className="text-xs italic text-[#665E55] dark:text-[#A69E93]">
                        {book.title_romanized}
                      </span>
                    ) : null}
                    {book.title_translated && book.title_translated !== book.title_romanized ? (
                      <span className="text-xs text-[#665E55] dark:text-[#A69E93]">
                        / {book.title_translated}
                      </span>
                    ) : null}
                  </div>
                  {authorsLine ? (
                    <p
                      dir={rtl ? 'rtl' : 'ltr'}
                      className="text-xs text-[#443E38] dark:text-[#CFC8BE] truncate"
                    >
                      {authorsLine}
                    </p>
                  ) : null}
                  <p className="text-xs text-[#787066] dark:text-[#968E83] tabular-nums">
                    {metaParts.join(' · ')}
                  </p>
                </div>
                {book.isbn13 ? (
                  <span className="hidden sm:inline font-mono text-xs tabular-nums text-[#787066] dark:text-[#968E83] shrink-0">
                    {book.isbn13}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
