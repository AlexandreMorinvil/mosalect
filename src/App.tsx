/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, Hash, BookPlus } from 'lucide-react';
import type { Book } from './types';
import { fetchBooks } from './api/client';
import { LibraryView } from './components/LibraryView';
import { AddBookView, type AddMode } from './components/AddBookView';
import { BookDetailView } from './components/BookDetailView';

type ActiveRoute =
  | { name: 'library' }
  | { name: 'add'; mode: AddMode }
  | { name: 'detail'; bookId: number };

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>({ name: 'library' });
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('folio-theme') === 'dark';
  });
  const [toast, setToast] = useState<string | null>(null);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('folio-theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('folio-theme', 'light');
    }
  }, [darkMode]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const loadBooks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBooks();
      setBooks(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) {
      if (b.language) set.add(b.language.toLowerCase());
    }
    return Array.from(set).sort();
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (languageFilter && (b.language || '').toLowerCase() !== languageFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        b.title,
        b.title_romanized,
        b.title_translated,
        b.original_title,
        b.subtitle,
        b.publisher,
        b.isbn13,
        b.isbn10,
        ...b.authors.flatMap((a) => [a.name, a.romanized]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [books, searchQuery, languageFilter]);

  const activeBook = useMemo(() => {
    if (route.name !== 'detail') return null;
    return books.find((b) => b.id === route.bookId) || null;
  }, [route, books]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F7F3] text-[#1C1917] dark:bg-[#141210] dark:text-[#F5F2EB] transition-colors">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E4DDD2] dark:border-[#2E2924] bg-[#F9F7F3]/95 dark:bg-[#141210]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setRoute({ name: 'library' })}
            className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded"
          >
            Folio
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#575049] dark:text-[#B8B0A5]"
          >
            <button
              type="button"
              onClick={() => setRoute({ name: 'library' })}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                route.name === 'library'
                  ? 'text-[#1C1917] dark:text-[#F5F2EB] underline underline-offset-8 decoration-[#1E3A8A] dark:decoration-[#60A5FA] decoration-2'
                  : 'hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              Library
            </button>
            <button
              type="button"
              onClick={() => setRoute({ name: 'add', mode: 'isbn' })}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                route.name === 'add' && route.mode === 'isbn'
                  ? 'text-[#1C1917] dark:text-[#F5F2EB] underline underline-offset-8 decoration-[#1E3A8A] dark:decoration-[#60A5FA] decoration-2'
                  : 'hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              ISBN Lookup
            </button>
            <button
              type="button"
              onClick={() => setRoute({ name: 'add', mode: 'search' })}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                route.name === 'add' && route.mode === 'search'
                  ? 'text-[#1C1917] dark:text-[#F5F2EB] underline underline-offset-8 decoration-[#1E3A8A] dark:decoration-[#60A5FA] decoration-2'
                  : 'hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              Title Search
            </button>
            <button
              type="button"
              onClick={() => setRoute({ name: 'add', mode: 'manual' })}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                route.name === 'add' && route.mode === 'manual'
                  ? 'text-[#1C1917] dark:text-[#F5F2EB] underline underline-offset-8 decoration-[#1E3A8A] dark:decoration-[#60A5FA] decoration-2'
                  : 'hover:text-[#1C1917] dark:hover:text-[#F5F2EB]'
              }`}
            >
              Manual Entry
            </button>
          </nav>

          {/* Zone 3: Single primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setRoute({ name: 'add', mode: 'isbn' })}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-medium hover:bg-[#172E6E] dark:hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0"
            >
              Add Book
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-12">
        {route.name === 'library' ? (
          <LibraryView
            books={filteredBooks}
            loading={loading}
            error={error}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            languageFilter={languageFilter}
            onLanguageFilterChange={setLanguageFilter}
            availableLanguages={availableLanguages}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onSelectBook={(book) => setRoute({ name: 'detail', bookId: book.id })}
            onAddBook={() => setRoute({ name: 'add', mode: 'isbn' })}
          />
        ) : null}

        {route.name === 'add' ? (
          <AddBookView
            key={route.mode}
            initialMode={route.mode}
            onSaved={(savedBook) => {
              setBooks((prev) => [savedBook, ...prev.filter((b) => b.id !== savedBook.id)]);
              setRoute({ name: 'detail', bookId: savedBook.id });
              showToast(`Saved “${savedBook.title}” to your library.`);
            }}
            onCancel={() => setRoute({ name: 'library' })}
          />
        ) : null}

        {route.name === 'detail' && activeBook ? (
          <BookDetailView
            book={activeBook}
            onBack={() => setRoute({ name: 'library' })}
            onUpdated={(updated) => {
              setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
              showToast(`Updated “${updated.title}”.`);
            }}
            onDeleted={(deletedId) => {
              setBooks((prev) => prev.filter((b) => b.id !== deletedId));
              setRoute({ name: 'library' });
              showToast('Removed book from your library.');
            }}
          />
        ) : null}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Bar (<= 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[#E4DDD2] dark:border-[#2E2924] bg-[#F9F7F3]/95 dark:bg-[#141210]/95 backdrop-blur-md grid grid-cols-3 items-center"
      >
        <button
          type="button"
          onClick={() => setRoute({ name: 'library' })}
          className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium ${
            route.name === 'library'
              ? 'text-[#1E3A8A] dark:text-[#60A5FA]'
              : 'text-[#665E55] dark:text-[#A69E93]'
          }`}
        >
          <BookMarked className="w-5 h-5" />
          <span>Library</span>
        </button>
        <button
          type="button"
          onClick={() => setRoute({ name: 'add', mode: 'isbn' })}
          className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium ${
            route.name === 'add' && route.mode !== 'manual'
              ? 'text-[#1E3A8A] dark:text-[#60A5FA]'
              : 'text-[#665E55] dark:text-[#A69E93]'
          }`}
        >
          <Hash className="w-5 h-5" />
          <span>Lookup</span>
        </button>
        <button
          type="button"
          onClick={() => setRoute({ name: 'add', mode: 'manual' })}
          className={`flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium ${
            route.name === 'add' && route.mode === 'manual'
              ? 'text-[#1E3A8A] dark:text-[#60A5FA]'
              : 'text-[#665E55] dark:text-[#A69E93]'
          }`}
        >
          <BookPlus className="w-5 h-5" />
          <span>Manual</span>
        </button>
      </nav>

      {/* Quiet Toast Feedback */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 max-w-sm rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#F9F7F3] dark:text-[#141210] px-4 py-3 text-sm shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
