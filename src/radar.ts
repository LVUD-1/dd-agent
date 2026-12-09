/**
 * New-token radar （新币雷达）.
 *
 * Discovers the newest Solana pools (megafilter on the keyed transport;
 * the new-pools listing as fallback — the result states which source
 * served), extracts the candidate base tokens, and runs the EXISTING
 * deterministic due-diligence pipeline over at most ~10 of them. The
 * output is a ranked table by risk score; every row links back to the
 * token whose full cited DD memo is one click away, and the score cell
 * carries the citation ids of the calls behind it (one registry serves
 * the whole run, so citation ids are unique across the report).
 *
 * Results are cached server-side (data/radar-cache.json) for at least
 * 30 minutes: screening 10 tokens costs ~120 API calls and new-pool
 * discovery does not change meaningfully minute to minute. The cached
 * result is labelled with its fetch time wherever it is shown.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AppConfig } from './config.ts';
import { gatherFacts, type GatheredFacts } from './gather.ts';
import type { Lang } from './i18n.ts';
import { scoreToken, type RiskReadout } from './score.ts';
import { ToolRegistry, type CallRecord } from './tools.ts';
import type { Pool } from './types.ts';

export const DEFAULT_RADAR_CACHE_PATH = join('data', 'radar-cache.json');
export const RADAR_CACHE_TTL_MS = 30 * 60 * 1000;
export const DEFAULT_RADAR_CAP = 10;

/** Base tokens that are never "new tokens" themselves (quote assets). */
const EXCLUDED_BASES = new Set([
  'So11111111111111111111111111111111111111112', // wrapped SOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
]);

export interface RadarRow {
  address: string;
  symbol: string | null;
  name: string | null;
  score: number | null;
  band: string | null;
  top10Pct: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  totalLiquidityUsd: number | null;
  /** Citation ids (info + pools calls) behind this row's figures. */
  evidenceCallIds: string[];
  error: string | null;
}

export interface RadarResult {
  fetchedAt: string;
  /** Which discovery source actually served the candidate pools. */
  source: 'megafilter' | 'new-pools';
  sourceCallId: string | null;
  /** Why the fallback served, when source is 'new-pools' after a
   * megafilter attempt (null when no key is configured at all). */
  sourceNote: string | null;
  candidateCount: number;
  rows: RadarRow[];
  calls: CallRecord[];
}

/** Pure: candidate mint addresses from discovery pools, in pool order. */
export function extractCandidates(pools: Pool[], cap: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pool of pools) {
    const base = pool.baseTokenAddress;
    if (!base || EXCLUDED_BASES.has(base) || seen.has(base)) continue;
    seen.add(base);
    out.push(base);
    if (out.length >= cap) break;
  }
  return out;
}

/** Pure: one radar row from a completed pipeline run. */
export function rowFromFacts(
  address: string,
  facts: GatheredFacts,
  readout: RiskReadout,
): RadarRow {
  return {
    address,
    symbol: facts.core?.symbol ?? null,
    name: facts.core?.name ?? null,
    score: readout.score,
    band: readout.band,
    top10Pct: facts.info?.holderDistribution?.top10Pct ?? null,
    mintAuthority: facts.info?.mintAuthority ?? null,
    freezeAuthority: facts.info?.freezeAuthority ?? null,
    totalLiquidityUsd:
      facts.pools.length > 0
        ? facts.pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0)
        : null,
    evidenceCallIds: [facts.infoCallId, facts.poolsCallId].filter(
      (x): x is string => x !== null,
    ),
    error: null,
  };
}

export type ScreenFn = (
  registry: ToolRegistry,
  address: string,
) => Promise<{ facts: GatheredFacts; readout: RiskReadout }>;

const defaultScreen: ScreenFn = async (registry, address) => {
  const facts = await gatherFacts(registry, address);
  if (!facts.core) {
    throw new Error('Core market data could not be fetched for this token.');
  }
  return { facts, readout: scoreToken(facts) };
};

export interface GatherRadarOptions {
  cap?: number;
  makeRegistry?: (cfg: AppConfig) => ToolRegistry;
  screen?: ScreenFn;
}

/** Run a fresh radar pass (no cache). */
export async function gatherRadar(
  cfg: AppConfig,
  opts: GatherRadarOptions = {},
): Promise<RadarResult> {
  const cap = opts.cap ?? DEFAULT_RADAR_CAP;
  const makeRegistry = opts.makeRegistry ?? ((c) => new ToolRegistry(c));
  const screen = opts.screen ?? defaultScreen;
  const registry = makeRegistry(cfg);

  // Discovery: megafilter first (keyed), new-pools as the fallback. The
  // recorded calls make the choice auditable; sourceNote explains it.
  let pools: Pool[] = [];
  let source: RadarResult['source'] = 'new-pools';
  let sourceCallId: string | null = null;
  let sourceNote: string | null = null;
  const mega = await registry.megafilterPools();
  if (mega.data && mega.data.length > 0) {
    pools = mega.data;
    source = 'megafilter';
    sourceCallId = mega.call?.ok ? mega.call.id : null;
  } else {
    if (mega.unavailable) {
      sourceNote = mega.unavailable;
    } else if (mega.call && !mega.call.ok) {
      sourceNote =
        `megafilter was attempted but returned no usable data ` +
        `(HTTP ${mega.call.status ?? '?'}) — the new-pools listing served instead.`;
    } else {
      sourceNote = 'megafilter returned no pools — the new-pools listing served instead.';
    }
    const fresh = await registry.newPools();
    pools = fresh.data ?? [];
    sourceCallId = fresh.call?.ok ? fresh.call.id : null;
  }

  const candidates = extractCandidates(pools, cap);
  const rows: RadarRow[] = [];
  for (const address of candidates) {
    try {
      const { facts, readout } = await screen(registry, address);
      rows.push(rowFromFacts(address, facts, readout));
    } catch (err) {
      rows.push({
        address,
        symbol: null,
        name: null,
        score: null,
        band: null,
        top10Pct: null,
        mintAuthority: null,
        freezeAuthority: null,
        totalLiquidityUsd: null,
        evidenceCallIds: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return {
    fetchedAt: new Date().toISOString(),
    source,
    sourceCallId,
    sourceNote,
    candidateCount: candidates.length,
    rows,
    calls: registry.calls,
  };
}

// ------------------------------------------------------------ cache

export function loadRadarCache(
  path: string = DEFAULT_RADAR_CACHE_PATH,
): RadarResult | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as RadarResult;
    if (!parsed || typeof parsed.fetchedAt !== 'string' || !Array.isArray(parsed.rows)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveRadarCache(
  result: RadarResult,
  path: string = DEFAULT_RADAR_CACHE_PATH,
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(result, null, 2) + '\n', 'utf8');
}

export interface GetRadarOptions extends GatherRadarOptions {
  cachePath?: string;
  maxAgeMs?: number;
  force?: boolean;
  runRadar?: (cfg: AppConfig, opts: GatherRadarOptions) => Promise<RadarResult>;
}

/** Serve the cached radar when fresh (< maxAgeMs, default 30 min). */
export async function getRadar(
  cfg: AppConfig,
  opts: GetRadarOptions = {},
): Promise<{ result: RadarResult; cached: boolean }> {
  const cachePath = opts.cachePath ?? DEFAULT_RADAR_CACHE_PATH;
  const maxAgeMs = opts.maxAgeMs ?? RADAR_CACHE_TTL_MS;
  if (!opts.force) {
    const cached = loadRadarCache(cachePath);
    if (cached) {
      const age = Date.now() - Date.parse(cached.fetchedAt);
      if (Number.isFinite(age) && age >= 0 && age < maxAgeMs) {
        return { result: cached, cached: true };
      }
    }
  }
  const run = opts.runRadar ?? ((c, o) => gatherRadar(c, o));
  const result = await run(cfg, opts);
  saveRadarCache(result, cachePath);
  return { result, cached: false };
}

// ------------------------------------------------------------ rendering

const STR = {
  en: {
    title: 'New-token radar',
    fetched: (at: string, source: string, id: string | null) =>
      `Fetched ${at} · discovery source: ${source}${id ? ` [${id}]` : ''} (see Sources).`,
    screened: (n: number) =>
      `${n} candidate token(s) screened with the standard due-diligence pipeline, ranked by risk score. Open a token for its full cited memo.`,
    header: '| Token | Score | Top-10 holders | Mint | Freeze | Liquidity | Mint address |',
    na: 'n/a',
    failed: 'screen failed',
    empty: '_No candidate tokens were discovered in this pass._',
    footer:
      '_Scores are DD Agent\'s deterministic computation (rules in `src/score.ts`) over CoinGecko data — not a CoinGecko field. Radar results are cached for 30 minutes and labelled with their fetch time._',
  },
  zh: {
    title: '新币雷达',
    fetched: (at: string, source: string, id: string | null) =>
      `获取时间 ${at} · 发现来源：${source}${id ? ` [${id}]` : ''}（见数据来源）。`,
    screened: (n: number) =>
      `已用标准尽调流程筛查 ${n} 个候选代币，按风险分排序。点开任意代币可查看其完整的带引用备忘录。`,
    header: '| 代币 | 风险分 | 前 10 持币 % | 铸币权限 | 冻结权限 | 流动性 | 合约地址 |',
    na: '无数据',
    failed: '筛查失败',
    empty: '_本次未发现候选代币。_',
    footer:
      '_分数是 DD Agent 基于 CoinGecko 数据的确定性计算（规则见 `src/score.ts`），不是 CoinGecko 的字段。雷达结果缓存 30 分钟，并标注获取时间。_',
  },
} as const;

export function renderRadarReport(result: RadarResult, lang: Lang = 'en'): string {
  const s = STR[lang];
  const lines: string[] = [`## ${s.title}`, ''];
  lines.push(s.fetched(result.fetchedAt, result.source, result.sourceCallId));
  if (result.sourceNote) lines.push(`_${result.sourceNote}_`);
  lines.push(s.screened(result.candidateCount));
  lines.push('');
  if (result.rows.length === 0) {
    lines.push(s.empty);
    return lines.join('\n');
  }
  lines.push(s.header);
  lines.push('|---|---|---|---|---|---|---|');
  for (const row of result.rows) {
    const label = row.symbol
      ? `${row.name ?? row.symbol} (${row.symbol})`
      : row.address;
    const score =
      row.score === null
        ? s.failed
        : `${row.score}/100${row.evidenceCallIds.length > 0 ? ` [${row.evidenceCallIds.join('] [')}]` : ''}`;
    lines.push(
      `| ${label} | ${score} | ` +
        `${row.top10Pct === null ? s.na : `${row.top10Pct.toFixed(1)}%`} | ` +
        `${row.mintAuthority ?? s.na} | ${row.freezeAuthority ?? s.na} | ` +
        `${row.totalLiquidityUsd === null ? s.na : `$${Math.round(row.totalLiquidityUsd).toLocaleString('en-US')}`} | ` +
        `\`${row.address}\` |`,
    );
  }
  lines.push('');
  lines.push(s.footer);
  return lines.join('\n');
}
