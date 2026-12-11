// Hibrit hafıza araması (sözcüksel + anlamsal) için Reciprocal Rank Fusion (RRF) yardımcıları.
// SQL'deki cloud_search_memory birleştirme mantığının saf TypeScript karşılığıdır.

export const RRF_K = 60;
export const DEFAULT_MIN_SIMILARITY = 0.55;
export const ALIAS_RRF_BOOST = 0.015;
export const MAX_CHANNEL_CANDIDATES = 20;
export const MAX_FUSED_RESULTS = 12;

export interface HybridCandidate {
  id: string;
  updatedAt?: string | null;
}

export interface RrfOptions {
  k?: number;
  minSimilarity?: number;
  maxResults?: number;
}

export type RrfResult<T> = T & {
  rrfScore: number;
  lexRank?: number;
  semRank?: number;
};

interface FusedEntry<T extends { id: string }> {
  item: T;
  lexRank?: number;
  semRank?: number;
  aliasHit: boolean;
}

function getUpdatedAtMs(item: unknown): number {
  if (!item || typeof item !== 'object') return Number.NEGATIVE_INFINITY;
  const rec = item as { updatedAt?: unknown; updated_at?: unknown };
  const raw =
    typeof rec.updatedAt === 'string'
      ? rec.updatedAt
      : typeof rec.updated_at === 'string'
        ? rec.updated_at
        : '';
  if (!raw) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function mergeCandidate<T extends { id: string }>(primary: T, secondary: T): T {
  const merged = { ...primary } as Record<string, unknown>;
  for (const [key, value] of Object.entries(secondary as Record<string, unknown>)) {
    if (merged[key] === undefined && value !== undefined) {
      merged[key] = value;
    }
  }
  return merged as T;
}

/**
 * Sözcüksel ve anlamsal arama sonuçlarını Reciprocal Rank Fusion (RRF) ile birleştirir.
 * Her iki kanal da eşik/filtre sonrası boşsa [] döndürür (abstain).
 */
export function rrfFuse<T extends { id: string }>(
  lexical: ReadonlyArray<T & { aliasHit?: boolean }>,
  semantic: ReadonlyArray<T & { similarity: number }>,
  options?: RrfOptions,
): Array<RrfResult<T>> {
  const k =
    typeof options?.k === 'number' && Number.isFinite(options.k) && options.k > 0
      ? options.k
      : RRF_K;
  const minSimRaw =
    typeof options?.minSimilarity === 'number' && Number.isFinite(options.minSimilarity)
      ? options.minSimilarity
      : DEFAULT_MIN_SIMILARITY;
  const minSim = Math.min(1, Math.max(0, minSimRaw));
  const maxResults =
    typeof options?.maxResults === 'number' && Number.isFinite(options.maxResults)
      ? Math.min(MAX_FUSED_RESULTS, Math.max(0, Math.floor(options.maxResults)))
      : 6;

  if (maxResults === 0) return [];

  const byId = new Map<string, FusedEntry<T>>();

  if (Array.isArray(lexical)) {
    let lexRank = 0;
    for (const entry of lexical) {
      if (lexRank >= MAX_CHANNEL_CANDIDATES) break;
      if (!entry || typeof entry.id !== 'string' || !entry.id) continue;
      if (byId.has(entry.id)) continue;
      lexRank += 1;
      byId.set(entry.id, {
        item: entry,
        lexRank,
        aliasHit: Boolean(entry.aliasHit),
      });
    }
  }

  if (Array.isArray(semantic)) {
    const filteredSemantic = semantic
      .filter(
        (entry) =>
          entry &&
          typeof entry.id === 'string' &&
          Boolean(entry.id) &&
          Number.isFinite(entry.similarity) &&
          entry.similarity >= minSim,
      )
      .sort((a, b) => b.similarity - a.similarity);

    const seenSemIds = new Set<string>();
    let semRank = 0;
    for (const entry of filteredSemantic) {
      if (semRank >= MAX_CHANNEL_CANDIDATES) break;
      if (seenSemIds.has(entry.id)) continue;
      seenSemIds.add(entry.id);
      semRank += 1;

      const existing = byId.get(entry.id);
      if (existing) {
        existing.semRank = semRank;
        existing.item = mergeCandidate(existing.item, entry);
      } else {
        byId.set(entry.id, {
          item: entry,
          semRank,
          aliasHit: false,
        });
      }
    }
  }

  if (byId.size === 0) return [];

  const scored: Array<{ entry: FusedEntry<T>; rrfScore: number }> = [];
  for (const entry of byId.values()) {
    const lexScore = entry.lexRank !== undefined ? 1 / (k + entry.lexRank) : 0;
    const semScore = entry.semRank !== undefined ? 1 / (k + entry.semRank) : 0;
    const aliasBoost = entry.aliasHit ? ALIAS_RRF_BOOST : 0;
    scored.push({
      entry,
      rrfScore: lexScore + semScore + aliasBoost,
    });
  }

  scored.sort((a, b) => {
    if (b.rrfScore !== a.rrfScore) {
      return b.rrfScore - a.rrfScore;
    }
    const bTime = getUpdatedAtMs(b.entry.item);
    const aTime = getUpdatedAtMs(a.entry.item);
    if (bTime !== aTime) {
      return bTime > aTime ? 1 : -1;
    }
    return 0;
  });

  return scored.slice(0, maxResults).map(({ entry, rrfScore }) => ({
    ...entry.item,
    rrfScore,
    ...(entry.lexRank !== undefined ? { lexRank: entry.lexRank } : {}),
    ...(entry.semRank !== undefined ? { semRank: entry.semRank } : {}),
  }));
}
