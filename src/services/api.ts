// Session token is held strictly in JS runtime memory — NEVER in localStorage or sessionStorage.
let authToken = '';

export function setAuthToken(token: string): void {
  authToken = token;
}

export function getAuthToken(): string {
  return authToken;
}

export function clearAuthToken(): void {
  authToken = '';
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function extractErrorMessage(data: unknown, status: number): string {
  if (typeof data === 'string') {
    const trimmed = data.trim();
    if (!trimmed) return `Permintaan gagal (${status})`;
    if (trimmed.startsWith('<!') || trimmed.startsWith('<html')) {
      return `Server tidak merespons endpoint API (HTTP ${status}). Coba muat ulang halaman.`;
    }
    return trimmed.slice(0, 220);
  }

  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error;
    }
    if (obj.error && typeof obj.error === 'object') {
      const nested = obj.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) {
        return nested.message;
      }
      if (typeof nested.status === 'string' && nested.status.trim()) {
        return `Gagal menghubungi server (${nested.status})`;
      }
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message;
    }
  }

  return `Permintaan gagal (HTTP ${status})`;
}

export async function apiRequest<T>(
  endpoint: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    query?: Record<string, string | number | undefined>;
  } = {}
): Promise<T> {
  const { method = 'GET', body, query } = options;
  let url = endpoint;
  if (query) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v));
      }
    });
    const qs = params.toString();
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  let data: unknown;
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }

  if (!res.ok) {
    const errMsg = extractErrorMessage(data, res.status);
    const errCode =
      typeof data === 'object' && data && 'code' in data
        ? String((data as { code: string }).code)
        : undefined;
    throw new ApiError(errMsg, res.status, errCode);
  }

  return data as T;
}

export async function downloadAuthenticatedFile(endpoint: string, filename: string): Promise<void> {
  const res = await fetch(endpoint, {
    credentials: 'include',
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
  });
  if (!res.ok) {
    throw new ApiError('Gagal mengunduh file backup.', res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}
