/**
 * Gather orchestration: resolve the query, then run the due-diligence tool
 * set in a fixed order (fixed order = stable citation ids across runs).
 *
 * Core (all tiers): tokenCore, tokenInfo, tokenPools, poolOhlcv (top pool),
 * marketChart (aggregated history, when a CoinGecko coin id resolves),
 * tokenTrades (best effort), comparables (coin categories → category
 * markets, when a category resolves).
 * Analyst-only (feature-flagged): topHolders, holdersChart, topTraders —
 * these return an explicit unavailable outcome when no key is configured.
 */
import { resolveQuery, type ResolvedToken } from './resolve.ts';
import { ToolRegistry, type CallRecord, type ToolOutcome } from './tools.ts';
import type {
  CoinCategory,
  ComparableToken,
  OhlcvDay,
  Pool,
  PricePoint,
  RecentTradesSummary,
  TokenCore,
  TokenInfo,
  TopHolder,
} from './types.ts';

export interface AnalystSection {
  status: 'ok' | 'needs-key' | 'failed';
  note: string | null;
  topHolders: TopHolder[] | null;
  topHoldersCallId: string | null;
  holdersChart: { points: number; first: number | null; last: number | null } | null;
  holdersChartCallId: string | null;
  topTraders: { count: number; addresses: string[] } | null;
  topTradersCallId: string | null;
}

export interface ComparablesSection {
  status: 'ok' | 'no-category' | 'failed';
  /** Plain-language reason when status is not 'ok'. */
  note: string | null;
  /** Every category CoinGecko reports for the coin (may be empty). */
  categories: CoinCategory[];
  /** The category the peer table was built from (narrowest by category
   * market cap among the coin's categories — see gatherComparables). */
  category: CoinCategory | null;
  /** Total market cap of the chosen category, when known. */
  categoryMarketCapUsd: number | null;
  tokens: ComparableToken[];
  categoriesCallId: string | null;
  categoryDataCallId: string | null;
  marketsCallId: string | null;
}

export interface GatheredFacts {
  query: string;
  resolved: ResolvedToken;
  core: TokenCore | null;
  coreCallId: string | null;
  info: TokenInfo | null;
  infoCallId: string | null;
  pools: Pool[];
  poolsCallId: string | null;
  topPool: Pool | null;
  ohlcv: OhlcvDay[];
  ohlcvCallId: string | null;
  /** Aggregated daily prices from market_chart (preferred history source). */
  priceHistory: PricePoint[];
  priceHistoryCallId: string | null;
  trades: RecentTradesSummary | null;
  tradesCallId: string | null;
  comparables: ComparablesSection;
  analyst: AnalystSection;
  calls: CallRecord[];
  gatheredAt: string;
}

function callId<T>(outcome: ToolOutcome<T>): string | null {
  return outcome.call?.ok ? outcome.call.id : null;
}

export async function gatherFacts(
  registry: ToolRegistry,
  query: string,
): Promise<GatheredFacts> {
  const resolved = await resolveQuery(registry, query);
  const address = resolved.address;

  const core = await registry.tokenCore(address);
  const info = await registry.tokenInfo(address);
  const poolsOutcome = await registry.tokenPools(address);
  const pools = poolsOutcome.data ?? [];
  const topPool = pools[0] ?? null;

  let ohlcv: OhlcvDay[] = [];
  let ohlcvCallId: string | null = null;
  if (topPool) {
    const ohlcvOutcome = await registry.poolOhlcv(topPool.address, 30);
    ohlcv = ohlcvOutcome.data ?? [];
    ohlcvCallId = callId(ohlcvOutcome);
  }

  // Aggregated price history via market_chart when the token carries a
  // CoinGecko coin id; the pool-OHLCV series above stays as the fallback.
  let priceHistory: PricePoint[] = [];
  let priceHistoryCallId: string | null = null;
  const coinId = core.data?.coinId ?? null;
  if (coinId) {
    const chartOutcome = await registry.marketChart(coinId, 30);
    priceHistory = chartOutcome.data ?? [];
    priceHistoryCallId = callId(chartOutcome);
  }

  const tradesOutcome = await registry.tokenTrades(address);

  const comparables = await gatherComparables(registry, coinId);

  // Analyst-only sections: dormant (explicitly unavailable) without a key.
  const holdersOutcome = await registry.topHolders(address);
  const chartOutcome = await registry.holdersChart(address);
  const tradersOutcome = await registry.topTraders(address);
  const anyUnavailable =
    holdersOutcome.unavailable ?? chartOutcome.unavailable ?? tradersOutcome.unavailable;
  const analyst: AnalystSection = {
    status: anyUnavailable
      ? 'needs-key'
      : holdersOutcome.data || chartOutcome.data || tradersOutcome.data
        ? 'ok'
        : 'failed',
    note: anyUnavailable,
    topHolders: holdersOutcome.data,
    topHoldersCallId: callId(holdersOutcome),
    holdersChart: chartOutcome.data,
    holdersChartCallId: callId(chartOutcome),
    topTraders: tradersOutcome.data,
    topTradersCallId: callId(tradersOutcome),
  };

  return {
    query,
    resolved,
    core: core.data,
    coreCallId: callId(core),
    info: info.data,
    infoCallId: callId(info),
    pools,
    poolsCallId: callId(poolsOutcome),
    topPool,
    ohlcv,
    ohlcvCallId,
    priceHistory,
    priceHistoryCallId,
    trades: tradesOutcome.data,
    tradesCallId: callId(tradesOutcome),
    comparables,
    analyst,
    calls: registry.calls,
    gatheredAt: new Date().toISOString(),
  };
}

/**
 * Comparables: the coin's CoinGecko categories → the top tokens of one
 * category (choice rule documented at the selection code below). No
 * category is ever guessed: when the coin has no CoinGecko id, no
 * categories, or no resolvable category id, the section reports exactly
 * that and the memo says so plainly.
 */
async function gatherComparables(
  registry: ToolRegistry,
  coinId: string | null,
): Promise<ComparablesSection> {
  const empty: ComparablesSection = {
    status: 'no-category',
    note: null,
    categories: [],
    category: null,
    categoryMarketCapUsd: null,
    tokens: [],
    categoriesCallId: null,
    categoryDataCallId: null,
    marketsCallId: null,
  };
  if (!coinId) {
    return {
      ...empty,
      note:
        'The token\'s onchain record carries no CoinGecko coin id, so its ' +
        'categories could not be looked up.',
    };
  }
  const catOutcome = await registry.coinCategories(coinId);
  const categoriesCallId = callId(catOutcome);
  if (!catOutcome.data) {
    return {
      ...empty,
      status: 'failed',
      categoriesCallId,
      note: 'The coin\'s category lookup failed (see Sources).',
    };
  }
  const categories = catOutcome.data;
  if (categories.length === 0) {
    return {
      ...empty,
      categoriesCallId,
      note:
        'CoinGecko lists no category for this token, so no peer comparison ' +
        'is shown rather than guessing one.',
    };
  }

  // Category choice rule (deterministic, disclosed in the memo): among the
  // coin's categories with a known id, prefer the one with the SMALLEST
  // positive category market cap per /coins/categories — the narrowest real
  // peer group. Chain "Ecosystem" categories report a market cap of 0 in
  // that endpoint (a bridged token collects many of them), so they never
  // win over a thematic category; if none has a positive cap, fall back to
  // the first category with a known id.
  const dataOutcome = await registry.categoryData();
  const categoryDataCallId = callId(dataOutcome);
  const capById = new Map<string, number | null>(
    (dataOutcome.data ?? []).map((c) => [c.id, c.marketCapUsd]),
  );
  let chosen: CoinCategory | null = null;
  let chosenCap: number | null = null;
  for (const c of categories) {
    if (!c.id) continue;
    const cap = capById.get(c.id) ?? null;
    if (cap !== null && cap > 0 && (chosenCap === null || cap < chosenCap)) {
      chosen = c;
      chosenCap = cap;
    }
  }
  if (!chosen) chosen = categories.find((c) => c.id !== null) ?? null;
  if (!chosen) {
    // No ids at all (names only): resolve the first match via the list.
    const listOutcome = await registry.categoryList();
    const list = listOutcome.data ?? [];
    for (const c of categories) {
      const hit = list.find(
        (l) => l.name.toLowerCase() === c.name.toLowerCase(),
      );
      if (hit) {
        chosen = { id: hit.id, name: c.name };
        break;
      }
    }
  }
  if (!chosen || !chosen.id) {
    return {
      ...empty,
      categories,
      categoriesCallId,
      categoryDataCallId,
      note:
        'None of the categories CoinGecko lists for this token could be ' +
        'matched to a category id, so no peer comparison is shown.',
    };
  }
  if (chosenCap === null) {
    const cap = capById.get(chosen.id);
    chosenCap = cap !== null && cap !== undefined && cap > 0 ? cap : null;
  }

  const marketsOutcome = await registry.categoryMarkets(chosen.id, 10);
  const marketsCallId = callId(marketsOutcome);
  if (!marketsOutcome.data) {
    return {
      ...empty,
      status: 'failed',
      categories,
      category: chosen,
      categoryMarketCapUsd: chosenCap,
      categoriesCallId,
      categoryDataCallId,
      marketsCallId,
      note: 'The category market data call failed (see Sources).',
    };
  }
  return {
    status: 'ok',
    note: null,
    categories,
    category: chosen,
    categoryMarketCapUsd: chosenCap,
    tokens: marketsOutcome.data,
    categoriesCallId,
    categoryDataCallId,
    marketsCallId,
  };
}
