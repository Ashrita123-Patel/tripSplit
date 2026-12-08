export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

interface ApiErrorPayload {
  error?: string;
}

/**
 * Perform a JSON API request and throw an ApiClientError on non-2xx responses.
 */
export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: HeadersInit;
    fallbackError?: string;
  } = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const serverMessage =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as ApiErrorPayload).error
        : undefined;
    throw new ApiClientError(
      serverMessage || options.fallbackError || `Request failed (${res.status})`,
      res.status
    );
  }

  return parsed as T;
}

export function getErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
