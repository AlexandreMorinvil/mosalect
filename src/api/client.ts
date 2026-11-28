import type { Book, BookPayload, LookupResult, SearchResponse } from '../types';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') {
        message = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        message = body.detail[0].msg;
      }
    } catch {
      // keep status message
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchBooks(params?: { q?: string; language?: string }): Promise<Book[]> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.language?.trim()) qs.set('language', params.language.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`/api/books${suffix}`);
  return handleResponse<Book[]>(res);
}

export async function fetchBook(id: number): Promise<Book> {
  const res = await fetch(`/api/books/${id}`);
  return handleResponse<Book>(res);
}

export async function createBook(payload: BookPayload): Promise<Book> {
  const res = await fetch('/api/books', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<Book>(res);
}

export async function updateBook(id: number, payload: BookPayload): Promise<Book> {
  const res = await fetch(`/api/books/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<Book>(res);
}

export async function deleteBook(id: number): Promise<{ deleted: boolean }> {
  const res = await fetch(`/api/books/${id}`, { method: 'DELETE' });
  return handleResponse<{ deleted: boolean }>(res);
}

export async function lookupByIsbn(isbn: string): Promise<LookupResult> {
  const qs = new URLSearchParams({ isbn });
  const res = await fetch(`/api/lookup/isbn?${qs.toString()}`);
  return handleResponse<LookupResult>(res);
}

export async function searchRemoteBooks(query: string, language?: string): Promise<SearchResponse> {
  const qs = new URLSearchParams({ q: query });
  if (language) qs.set('language', language);
  const res = await fetch(`/api/lookup/search?${qs.toString()}`);
  return handleResponse<SearchResponse>(res);
}

export async function uploadCoverFile(file: File, isbn13?: string | null): Promise<{ cover_path: string }> {
  const form = new FormData();
  form.append('file', file);
  const qs = isbn13 ? `?isbn13=${encodeURIComponent(isbn13)}` : '';
  const res = await fetch(`/api/covers/upload${qs}`, {
    method: 'POST',
    body: form,
  });
  return handleResponse<{ cover_path: string }>(res);
}

export async function uploadBookCover(bookId: number, file: File): Promise<Book> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`/api/books/${bookId}/cover`, {
    method: 'POST',
    body: form,
  });
  return handleResponse<Book>(res);
}
