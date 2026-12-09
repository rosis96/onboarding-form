/**
 * Thin fetch wrapper for the Laravel API. All requests are same-origin (Next rewrites /api and /sanctum to
 * the backend), use cookie credentials and send the XSRF token on mutating requests. Never put credentials
 * or tokens in localStorage — the session lives in HttpOnly cookies.
 */

export type ApiErrorBody = {
  message?: string;
  code?: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
};

export class ApiError extends Error {
  status: number;
  code: string;
  errors: Record<string, string[]>;
  body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message || defaultMessage(status));
    this.name = "ApiError";
    this.status = status;
    this.code = body.code || "error";
    this.errors = body.errors || {};
    this.body = body;
  }

  /** First validation message for a field, if any. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0];
  }
}

function defaultMessage(status: number): string {
  if (status === 0) return "We could not reach the server. Check your connection and try again.";
  if (status === 401) return "Your session has ended. Please sign in again.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "That item could not be found.";
  if (status === 419) return "Your session expired. Please try again.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "The request could not be completed.";
}

const API_BASE = "/api/v1";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

let csrfPromise: Promise<void> | null = null;

/** Ensures the XSRF-TOKEN cookie exists (Sanctum). */
export async function ensureCsrf(force = false): Promise<void> {
  if (!force && readCookie("XSRF-TOKEN")) return;
  if (!csrfPromise) {
    csrfPromise = fetch("/sanctum/csrf-cookie", { credentials: "include", headers: { Accept: "application/json" } })
      .then(() => undefined)
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Set false to skip the automatic redirect-to-login on 401 (e.g. for /auth/me probing). */
  redirectOn401?: boolean;
};

export function buildQuery(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      value.forEach((v) => params.append(`${key}[]`, String(v)));
    } else if (typeof value === "boolean") {
      params.set(key, value ? "1" : "0");
    } else {
      params.set(key, String(value));
    }
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

let unauthorizedHandler: (() => void) | null = null;
export function onUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export async function request<T = unknown>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? "POST" : "GET");
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (method !== "GET") await ensureCsrf();

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Requested-With": "XMLHttpRequest",
    ...options.headers,
  };
  if (!isForm && options.body !== undefined) headers["Content-Type"] = "application/json";
  const xsrf = readCookie("XSRF-TOKEN");
  if (xsrf && method !== "GET") headers["X-XSRF-TOKEN"] = xsrf;

  const url = (path.startsWith("/api/") || path.startsWith("http") ? path : `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`) + buildQuery(options.query);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "include",
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, {});
  }

  if (response.status === 419 && !retried) {
    await ensureCsrf(true);
    return request<T>(path, options, true);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const body = (json && typeof json === "object" ? json : {}) as ApiErrorBody;
    if (response.status === 401 && body.code === "unauthenticated" && options.redirectOn401 !== false) {
      unauthorizedHandler?.();
    }
    throw new ApiError(response.status, body);
  }
  return json as T;
}

export const api = {
  get: <T = unknown>(path: string, query?: Query, opts: Omit<RequestOptions, "method" | "query"> = {}) =>
    request<T>(path, { ...opts, method: "GET", query }),
  post: <T = unknown>(path: string, body?: unknown, opts: Omit<RequestOptions, "method" | "body"> = {}) =>
    request<T>(path, { ...opts, method: "POST", body: body ?? {} }),
  put: <T = unknown>(path: string, body?: unknown, opts: Omit<RequestOptions, "method" | "body"> = {}) =>
    request<T>(path, { ...opts, method: "PUT", body: body ?? {} }),
  patch: <T = unknown>(path: string, body?: unknown, opts: Omit<RequestOptions, "method" | "body"> = {}) =>
    request<T>(path, { ...opts, method: "PATCH", body: body ?? {} }),
  delete: <T = unknown>(path: string, body?: unknown, opts: Omit<RequestOptions, "method" | "body"> = {}) =>
    request<T>(path, { ...opts, method: "DELETE", body }),
};

/** Standard response envelopes. */
export type Envelope<T> = { data: T };
export type PageMeta = { current_page: number; last_page: number; per_page?: number; total: number; [key: string]: unknown };
export type Paginated<T, M = Record<string, unknown>> = { data: T[]; meta: PageMeta & M };

/** Human-readable error message for toasts. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof ApiError) {
    if (error.code === "validation_failed" || error.status === 422) {
      const first = Object.values(error.errors)[0]?.[0];
      return first || error.message;
    }
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/**
 * Applies Laravel validation errors to a react-hook-form instance.
 * Keys use dot paths (e.g. services.0.name), which RHF understands.
 */
export function applyFieldErrors(
  error: unknown,
  setError: (name: never, error: { type: string; message: string }) => void,
): boolean {
  if (!(error instanceof ApiError) || !Object.keys(error.errors).length) return false;
  for (const [key, messages] of Object.entries(error.errors)) {
    setError(key as never, { type: "server", message: messages[0] });
  }
  return true;
}
