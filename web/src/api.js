// Small fetch wrapper: JSON in, JSON out, and a thrown Error (with the
// server's message) for any non-2xx response, so screens never show an
// error body as if it were data.
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error || (data.errors && data.errors.join(' ')) || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}
