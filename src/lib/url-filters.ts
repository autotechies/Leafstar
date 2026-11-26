/**
 * Safe URL query parameter parsing, allowlisting, and relative-URL serialization for filterable views.
 */

export const MAX_FILTER_QUERY_LENGTH = 100;

/** Extracts a single raw string value from Next.js searchParams or URLSearchParams. */
export function pickParam(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
  key: string,
): string {
  if (params instanceof URLSearchParams) {
    return params.get(key) ?? "";
  }
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Strips ASCII control characters and clamps search input length to prevent oversized URLs or UI abuse. */
export function sanitizeSearchQuery(raw: unknown, maxLength = MAX_FILTER_QUERY_LENGTH): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, "");
  return cleaned.slice(0, maxLength);
}

/** Strips control characters and trims a filter token value. */
export function sanitizeFilterToken(raw: unknown, maxLength = MAX_FILTER_QUERY_LENGTH): string {
  return sanitizeSearchQuery(raw, maxLength).trim();
}

/** Returns raw if it is in the allowed list, otherwise returns fallback. */
export function pickAllowedValue<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof raw !== "string") return fallback;
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/**
 * Builds a same-origin relative URL from a validated pathname and non-empty allowlisted entries.
 * Never produces protocol-relative (`//`) or external URLs.
 */
export function buildFilterUrl(pathname: string, entries: Array<[string, string]>): string {
  const safePath = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/";
  const qs = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value) qs.set(key, value);
  }
  const query = qs.toString();
  return query ? `${safePath}?${query}` : safePath;
}

/** Updates the browser URL in-place without adding history entries or triggering server navigation. */
export function replaceBrowserUrl(nextUrl: string): void {
  if (typeof window === "undefined") return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current !== nextUrl) {
    window.history.replaceState(null, "", nextUrl);
  }
}
