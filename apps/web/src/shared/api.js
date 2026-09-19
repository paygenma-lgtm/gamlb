// Общие обёртки над fetch к /api: JSON-запросы и загрузка файлов.
// При 401 уводим на главную — сессия истекла.
export async function apiFetch(path, options = {}) {
  const res = await fetch('/api' + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (res.status === 401) {
    window.location.href = '/';
    throw new Error('UNAUTHENTICATED');
  }
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || ('HTTP_' + res.status));
    err.body = body;
    throw err;
  }
  return body;
}

export async function apiUpload(path, file, extraFields = {}) {
  const form = new FormData();
  form.append('file', file);
  Object.entries(extraFields).forEach(([k, v]) => { if (v != null) form.append(k, v); });
  const res = await fetch('/api' + path, { method: 'POST', credentials: 'include', body: form });
  if (res.status === 401) { window.location.href = '/'; throw new Error('UNAUTHENTICATED'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || ('HTTP_' + res.status)); err.body = body; throw err; }
  return body;
}
