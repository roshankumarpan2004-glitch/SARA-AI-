import type { WebSearchData, WebSearchSource } from "../types";

export const MAX_SEARCH_SOURCES = 6;

export function sanitizeSearchUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractDomainLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function normalizeSearchSources(
  rawSources: Array<{ title?: unknown; url?: unknown; uri?: unknown }>
): WebSearchSource[] {
  const seen = new Set<string>();
  const normalized: WebSearchSource[] = [];

  for (const item of rawSources) {
    if (!item) continue;
    const safeUrl = sanitizeSearchUrl(item.url ?? item.uri);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);

    const domain = extractDomainLabel(safeUrl);
    const rawTitle =
      typeof item.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "";
    const title = rawTitle || domain || "Web Source";

    normalized.push({
      title: title.slice(0, 120),
      url: safeUrl,
      domain: domain || undefined,
    });

    if (normalized.length >= MAX_SEARCH_SOURCES) {
      break;
    }
  }

  return normalized;
}

export function mergeWebSearchData(
  a?: WebSearchData | null,
  b?: WebSearchData | null
): WebSearchData | undefined {
  const queries = Array.from(
    new Set([...(a?.queries ?? []), ...(b?.queries ?? [])].map((q) => q.trim()).filter(Boolean))
  ).slice(0, 4);

  const sources = normalizeSearchSources([
    ...(a?.sources ?? []),
    ...(b?.sources ?? []),
  ]);

  if (queries.length === 0 && sources.length === 0) {
    return undefined;
  }

  return { queries, sources };
}

export function isConnectivityFailureMessage(raw: unknown): boolean {
  const msg = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  if (!msg) return false;
  return /\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|INTERNET_UNAVAILABLE)\b|fetch failed|failed to fetch|networkerror|network error|offline|internet.*(?:fail|unavailable|disconnected)/i.test(
    msg
  );
}
