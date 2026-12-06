/**
 * Query resolution: turn the user's input into a Solana mint address.
 *
 * - A base58 string of 32-44 chars is treated as a mint address directly.
 * - Anything else is treated as a ticker/symbol: we search Solana pools,
 *   group them by base token whose symbol matches, and rank candidate
 *   tokens by their deepest pool's reserve. The winner is used, but the
 *   full candidate list is kept so the memo/CLI can disclose ambiguity —
 *   tickers are not unique on Solana and silently picking one would be a
 *   due-diligence failure of exactly the kind this tool exists to prevent.
 */
import type { ToolRegistry } from './tools.ts';
import type { Pool } from './types.ts';

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function looksLikeAddress(query: string): boolean {
  return BASE58_ADDRESS.test(query.trim());
}

export interface TokenCandidate {
  address: string;
  /** Deepest pool reserve (USD) found for this candidate token. */
  topPoolReserveUsd: number | null;
  poolCount: number;
}

export interface ResolvedToken {
  address: string;
  via: 'address' | 'symbol-search';
  candidates: TokenCandidate[];
  /** True when more than one distinct token matched the ticker. */
  ambiguous: boolean;
}

export async function resolveQuery(
  registry: ToolRegistry,
  query: string,
): Promise<ResolvedToken> {
  const q = query.trim();
  if (looksLikeAddress(q)) {
    return { address: q, via: 'address', candidates: [], ambiguous: false };
  }
  const outcome = await registry.searchPools(q);
  const pools: Pool[] = outcome.data ?? [];
  const wanted = q.toUpperCase();
  const byToken = new Map<string, TokenCandidate>();
  for (const pool of pools) {
    const base = pool.baseTokenAddress;
    if (!base) continue;
    // Pool names are "BASE / QUOTE"; require the base symbol to match the
    // query so a search for a quote-side token doesn't resolve wrongly.
    const baseSymbol = pool.name.split('/')[0]?.trim().toUpperCase();
    if (baseSymbol !== wanted) continue;
    const existing = byToken.get(base);
    if (existing) {
      existing.poolCount += 1;
      if ((pool.reserveUsd ?? 0) > (existing.topPoolReserveUsd ?? 0)) {
        existing.topPoolReserveUsd = pool.reserveUsd;
      }
    } else {
      byToken.set(base, {
        address: base,
        topPoolReserveUsd: pool.reserveUsd,
        poolCount: 1,
      });
    }
  }
  const candidates = [...byToken.values()].sort(
    (a, b) => (b.topPoolReserveUsd ?? 0) - (a.topPoolReserveUsd ?? 0),
  );
  const winner = candidates[0];
  if (!winner) {
    throw new Error(
      `Could not resolve "${q}" to a Solana token. ` +
        'No pool found whose base token symbol matches. ' +
        'Try the token\'s mint (contract) address instead.',
    );
  }
  return {
    address: winner.address,
    via: 'symbol-search',
    candidates,
    ambiguous: candidates.length > 1,
  };
}
