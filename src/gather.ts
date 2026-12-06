/**
 * Gather orchestration: resolve the query, then run the due-diligence tool
 * set in a fixed order (fixed order = stable citation ids across runs).
 *
 * Core (all tiers): tokenCore, tokenInfo, tokenPools, poolOhlcv (top pool),
 * tokenTrades (best effort).
 * Analyst-only (feature-flagged): topHolders, holdersChart, topTraders —
 * these return an explicit unavailable outcome when no key is configured.
 */
import { resolveQuery, type ResolvedToken } from './resolve.ts';
import { ToolRegistry, type CallRecord, type ToolOutcome } from './tools.ts';
import type {
  OhlcvDay,
  Pool,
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
  trades: RecentTradesSummary | null;
  tradesCallId: string | null;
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

  const tradesOutcome = await registry.tokenTrades(address);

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
    trades: tradesOutcome.data,
    tradesCallId: callId(tradesOutcome),
    analyst,
    calls: registry.calls,
    gatheredAt: new Date().toISOString(),
  };
}
