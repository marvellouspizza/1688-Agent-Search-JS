export interface SearchCandidate {
  readonly id: string;
  readonly offerId: string;
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
  readonly sourceQuery: string;
  readonly sourceIndex: number;
}

export function normalize1688ProductUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
  } catch {
    return null;
  }
  if (!(url.protocol === "http:" || url.protocol === "https:")) return null;
  if (url.hostname.toLowerCase() !== "detail.1688.com") return null;
  const match = url.pathname.match(/^\/offer\/(\d+)\.html$/u);
  const offerId = match?.[1];
  if (!offerId) return null;
  return `https://detail.1688.com/offer/${offerId}.html`;
}

export function candidateIdFromUrl(url: string): string | null {
  const normalized = normalize1688ProductUrl(url);
  const match = normalized?.match(/\/offer\/(\d+)\.html$/u);
  return match?.[1] ? `candidate_${match[1]}` : null;
}

export function candidatesFromSearchResult(payload: unknown, sourceQuery: string): SearchCandidate[] {
  if (!isRecord(payload) || !Array.isArray(payload.results)) return [];
  const candidates: SearchCandidate[] = [];
  for (const [index, raw] of payload.results.entries()) {
    if (!isRecord(raw) || typeof raw.url !== "string") continue;
    const url = normalize1688ProductUrl(raw.url);
    const id = url ? candidateIdFromUrl(url) : null;
    const offerId = id?.slice("candidate_".length);
    if (!url || !id || !offerId) continue;
    candidates.push({
      id,
      offerId,
      title: typeof raw.title === "string" ? raw.title.trim() : "",
      url,
      snippet: typeof raw.snippet === "string" ? raw.snippet.trim() : "",
      sourceQuery,
      sourceIndex: index,
    });
  }
  return candidates;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
