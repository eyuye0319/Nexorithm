// Thin fetch wrapper. Cookies carry the session (httpOnly). The custom header is part of CSRF defence.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let onUnauthenticated = () => {};
export function setUnauthenticatedHandler(fn) { onUnauthenticated = fn; }

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const headers = { 'X-SafeHer-Request': '1' };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin', signal, cache: 'no-store' });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network_error');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && data?.error === 'not_authenticated') onUnauthenticated();
    throw new ApiError(res.status, data?.error || 'server_error', data?.message, data?.details);
  }
  return data;
}

/** Map validation details to { 'field.path': message }. */
export function fieldErrors(err) {
  if (!(err instanceof ApiError) || !err.details) return {};
  return Object.fromEntries(err.details.map((d) => [d.path, d.message]));
}
