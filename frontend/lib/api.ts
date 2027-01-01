
/*
============================================================================
EvalSuite REST API Client
============================================================================

Purpose:
  Provides shared client-side utilities for communicating with the
  EvalSuite REST API.

Responsibilities:
  - Executes same-origin HTTP requests using the session cookie.
  - Supports configurable HTTP methods, request bodies, and abort signals.
  - Serializes JSON request payloads and parses JSON responses.
  - Normalizes HTTP and network failures into ApiError instances.
  - Builds URL query strings while excluding empty parameters.
  - Extracts readable messages from unknown error values.

Authentication:
  Uses same-origin credentials so the browser can include the
  EvalSuite session cookie with API requests.

============================================================================
*/

/*
============================================================================
API Error Representation
============================================================================
*/

// Represents an API request failure with its HTTP status, application
// error code, and human-readable message.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/*
============================================================================
Request Configuration
============================================================================
*/

// Defines optional settings supported by the API request wrapper.
// AbortSignal allows callers to cancel an in-progress request.
type Options = { method?: string; body?: unknown; signal?: AbortSignal };

/*
============================================================================
HTTP Request Utility
============================================================================
*/

// Sends a request to the specified API path and returns the parsed response.
// Defaults to GET, serializes defined request bodies as JSON, and includes
// same-origin credentials. Converts network and HTTP failures into ApiError
// instances while allowing request cancellation errors to propagate.
export async function api<T>(path: string, { method = "GET", body, signal }: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "network", "Cannot reach the server. Check your connection.");
  }
  if (!res.ok) {
    let code = "error";
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      code = data?.error?.code ?? code;
      message = data?.error?.message ?? message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, code, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/*
============================================================================
Query String Utility
============================================================================
*/

// Builds a URL query string from the supplied parameters.
// Excludes undefined, null, and empty-string values while retaining
// valid false and zero values. Returns an empty string when no parameters
// remain after filtering.
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/*
============================================================================
Error Message Utility
============================================================================
*/

// Extracts the message from an Error instance.
// Returns a generic fallback message for non-Error values.
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}
