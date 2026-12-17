const API_BASE = import.meta.env.VITE_API_URL || '/api';

const TOKEN_STORAGE_KEY = 'aether_access_token';
const GUEST_SESSION_KEY = 'aether_guest_session_id';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getGuestSessionId(): string {
  let id = localStorage.getItem(GUEST_SESSION_KEY);
  if (!id) {
    id = `guest_${crypto.randomUUID()}`;
    localStorage.setItem(GUEST_SESSION_KEY, id);
  }
  return id;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  data?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown, data?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.data = data;
  }
}

export interface ApiResponseMeta {
  idempotentReplay: boolean;
  cacheStatus: string | null;
}

function getCsrfTokenFromCookie(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<{ data: T; meta: ApiResponseMeta }> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else {
    headers.set('X-Guest-Session', getGuestSessionId());
  }
  const csrfToken = getCsrfTokenFromCookie();
  if (csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const json = await response.json().catch(() => ({}));
  const meta: ApiResponseMeta = {
    idempotentReplay: response.headers.get('X-Idempotent-Replay') === 'true',
    cacheStatus: response.headers.get('X-Cache'),
  };

  if (!response.ok) {
    throw new ApiError(
      response.status,
      json?.error?.code ?? 'API_ERROR',
      json?.error?.message ?? `Request failed with status ${response.status}`,
      json?.error?.details,
      json?.data
    );
  }

  return { data: json.data as T, meta };
}
