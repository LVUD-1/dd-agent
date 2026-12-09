/**
 * Watchlist monitoring （自选监控）.
 *
 * The user keeps a list of Solana tokens; a "run checks" pass re-runs the
 * full due-diligence pipeline (resolve → gather → score) for each one and
 * reports WHAT CHANGED since the previous check — risk-score delta,
 * top-10 holder-share delta, and mint/freeze authority flips. This is the
 * "agent acts on its own" surface: the CLI form (`npm run dd -- --watch`,
 * or standalone `node src/watchlist.ts`) runs one pass and prints the
 * change table, so any scheduler (cron, Task Scheduler, CI) can drive it.
 * No daemon is built in.
 *
 * Persistence: a plain JSON file at data/watchlist.json (gitignored —
 * it is user state, not source). Each entry keeps its check history
 * (capped) so the diff always has a previous snapshot to compare with.
 * Every figure in a snapshot comes from the same cited pipeline as the
 * memo; the snapshot records which run produced it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, type AppConfig } from './config.ts';
import { gatherFacts, type GatheredFacts } from './gather.ts';
import type { Lang } from './i18n.ts';
import { resolveQuery } from './resolve.ts';
import { scoreToken, type RiskReadout } from './score.ts';
import { ToolRegistry } from './tools.ts';

export const DEFAULT_STORE_PATH = join('data', 'watchlist.json');
const HISTORY_CAP = 20;

export interface WatchSnapshot {
  checkedAt: string;
  score: number;
  top10Pct: number | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
}

export interface WatchEntry {
  /** The query exactly as the user added it (address or ticker). */
  query: string;
  /** Resolved Solana mint address. */
  address: string;
  symbol: string | null;
  name: string | null;
  addedAt: string;
  checks: WatchSnapshot[];
}

export interface WatchStore {
  entries: WatchEntry[];
}

export interface WatchChanges {
  /** True when there was no previous snapshot to compare against. */
  baseline: boolean;
  scoreDelta: number | null;
  /** Percentage-point change in top-10 holder share. */
  top10Delta: number | null;
  mintFlip: { from: string; to: string } | null;
  freezeFlip: { from: string; to: string } | null;
}

export interface WatchRow {
  entry: WatchEntry;
  latest: WatchSnapshot | null;
  previous: WatchSnapshot | null;
  changes: WatchChanges | null;
  /** Set when this check run failed for the token (kept auditable). */
  error: string | null;
}

// ------------------------------------------------------------ store I/O

export function loadStore(path: string = DEFAULT_STORE_PATH): WatchStore {
  if (!existsSync(path)) return { entries: [] };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as WatchStore;
    if (!parsed || !Array.isArray(parsed.entries)) return { entries: [] };
    return parsed;
  } catch {
    return { entries: [] };
  }
}

export function saveStore(store: WatchStore, path: string = DEFAULT_STORE_PATH): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store, null, 2) + '\n', 'utf8');
}

// ------------------------------------------------------------ snapshots

export function extractSnapshot(
  facts: GatheredFacts,
  readout: RiskReadout,
): WatchSnapshot {
  return {
    checkedAt: facts.gatheredAt,
    score: readout.score,
    top10Pct: facts.info?.holderDistribution?.top10Pct ?? null,
    mintAuthority: facts.info?.mintAuthority ?? null,
    freezeAuthority: facts.info?.freezeAuthority ?? null,
  };
}

function authorityFlip(
  prev: string | null,
  next: string | null,
): { from: string; to: string } | null {
  if (prev === null || next === null || prev === next) return null;
  return { from: prev, to: next };
}

export function computeChanges(
  prev: WatchSnapshot | null,
  next: WatchSnapshot,
): WatchChanges {
  if (!prev) {
    return {
      baseline: true,
      scoreDelta: null,
      top10Delta: null,
      mintFlip: null,
      freezeFlip: null,
    };
  }
  return {
    baseline: false,
    scoreDelta: next.score - prev.score,
    top10Delta:
      prev.top10Pct !== null && next.top10Pct !== null
        ? Math.round((next.top10Pct - prev.top10Pct) * 10) / 10
        : null,
    mintFlip: authorityFlip(prev.mintAuthority, next.mintAuthority),
    freezeFlip: authorityFlip(prev.freezeAuthority, next.freezeAuthority),
  };
}

// ------------------------------------------------------------ operations

/** Resolve a query and add it to the store (no-op if already present). */
export async function addToWatchlist(
  store: WatchStore,
  cfg: AppConfig,
  query: string,
): Promise<WatchEntry> {
  const registry = new ToolRegistry(cfg);
  const resolved = await resolveQuery(registry, query);
  const existing = store.entries.find((e) => e.address === resolved.address);
  if (existing) return existing;
  const entry: WatchEntry = {
    query: query.trim(),
    address: resolved.address,
    symbol: null,
    name: null,
    addedAt: new Date().toISOString(),
    checks: [],
  };
  store.entries.push(entry);
  return entry;
}

export function removeFromWatchlist(store: WatchStore, address: string): boolean {
  const before = store.entries.length;
  store.entries = store.entries.filter((e) => e.address !== address);
  return store.entries.length !== before;
}

export interface RunChecksOptions {
  /** Registry factory (tests inject a mocked-transport registry). */
  makeRegistry?: (cfg: AppConfig) => ToolRegistry;
  /** Skip the full pipeline for tokens whose core data cannot be fetched —
   * the row records the error instead of a snapshot. Always true in
   * practice; kept explicit so failures are never silent. */
  now?: Date;
}

/**
 * Run one check pass over the whole watchlist. Each token gets a fresh
 * registry (fresh citation ids, fresh key-rejection state). The store is
 * updated in place; the caller persists it.
 */
export async function runWatchChecks(
  store: WatchStore,
  cfg: AppConfig,
  opts: RunChecksOptions = {},
): Promise<WatchRow[]> {
  const makeRegistry = opts.makeRegistry ?? ((c) => new ToolRegistry(c));
  const rows: WatchRow[] = [];
  for (const entry of store.entries) {
    const previous = entry.checks[entry.checks.length - 1] ?? null;
    try {
      const registry = makeRegistry(cfg);
      const facts = await gatherFacts(registry, entry.address);
      if (!facts.core) {
        rows.push({
          entry,
          latest: previous,
          previous,
          changes: null,
          error: 'Core market data could not be fetched for this token.',
        });
        continue;
      }
      entry.symbol = facts.core.symbol;
      entry.name = facts.core.name;
      const readout = scoreToken(facts);
      const snapshot = extractSnapshot(facts, readout);
      const changes = computeChanges(previous, snapshot);
      entry.checks.push(snapshot);
      if (entry.checks.length > HISTORY_CAP) {
        entry.checks = entry.checks.slice(-HISTORY_CAP);
      }
      rows.push({ entry, latest: snapshot, previous, changes, error: null });
    } catch (err) {
      rows.push({
        entry,
        latest: previous,
        previous,
        changes: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return rows;
}

// ------------------------------------------------------------ rendering

const STR = {
  en: {
    title: 'Watchlist check',
    empty: '_Watchlist is empty. Add a token address or ticker first._',
    header: '| Token | Score | Top-10 holders | Mint | Freeze | Last checked |',
    baseline: 'baseline (first check)',
    noChange: 'no change',
    scoreDelta: (d: number) => `score ${d > 0 ? '+' : ''}${d}`,
    top10Delta: (d: number) => `top-10 ${d > 0 ? '+' : ''}${d.toFixed(1)}pp`,
    mintFlip: (f: string, t: string) => `⚠ mint authority ${f} → ${t}`,
    freezeFlip: (f: string, t: string) => `⚠ freeze authority ${f} → ${t}`,
    changesLabel: 'Changes since previous check',
    failed: (e: string) => `check failed: ${e}`,
    never: 'never',
    na: 'n/a',
  },
  zh: {
    title: '自选监控检查',
    empty: '_自选列表为空。先添加一个代币地址或代码。_',
    header: '| 代币 | 风险分 | 前 10 持币 % | 铸币权限 | 冻结权限 | 上次检查 |',
    baseline: '基线（首次检查）',
    noChange: '无变化',
    scoreDelta: (d: number) => `分数 ${d > 0 ? '+' : ''}${d}`,
    top10Delta: (d: number) => `前 10 持币 ${d > 0 ? '+' : ''}${d.toFixed(1)} 个百分点`,
    mintFlip: (f: string, t: string) => `⚠ 铸币权限 ${f} → ${t}`,
    freezeFlip: (f: string, t: string) => `⚠ 冻结权限 ${f} → ${t}`,
    changesLabel: '较上次检查的变化',
    failed: (e: string) => `检查失败：${e}`,
    never: '从未',
    na: '无数据',
  },
} as const;

function fmtPct(v: number | null, na: string): string {
  return v === null ? na : `${v.toFixed(1)}%`;
}

function fmtAuthority(v: string | null, na: string): string {
  return v === null ? na : v;
}

export function describeChanges(changes: WatchChanges, lang: Lang): string {
  const s = STR[lang];
  if (changes.baseline) return s.baseline;
  const parts: string[] = [];
  if (changes.scoreDelta !== null && changes.scoreDelta !== 0) {
    parts.push(s.scoreDelta(changes.scoreDelta));
  }
  if (changes.top10Delta !== null && changes.top10Delta !== 0) {
    parts.push(s.top10Delta(changes.top10Delta));
  }
  if (changes.mintFlip) parts.push(s.mintFlip(changes.mintFlip.from, changes.mintFlip.to));
  if (changes.freezeFlip) {
    parts.push(s.freezeFlip(changes.freezeFlip.from, changes.freezeFlip.to));
  }
  return parts.length > 0 ? parts.join(' · ') : s.noChange;
}

/** Render the check-pass result as a markdown table + per-token change lines. */
export function renderWatchReport(rows: WatchRow[], lang: Lang = 'en'): string {
  const s = STR[lang];
  const lines: string[] = [`## ${s.title}`, ''];
  if (rows.length === 0) {
    lines.push(s.empty);
    return lines.join('\n');
  }
  lines.push(s.header);
  lines.push('|---|---|---|---|---|---|');
  for (const row of rows) {
    const snap = row.latest;
    const label = row.entry.symbol
      ? `${row.entry.name ?? row.entry.symbol} (${row.entry.symbol})`
      : row.entry.address;
    lines.push(
      `| ${label} | ${snap ? `${snap.score}/100` : s.na} | ` +
        `${snap ? fmtPct(snap.top10Pct, s.na) : s.na} | ` +
        `${snap ? fmtAuthority(snap.mintAuthority, s.na) : s.na} | ` +
        `${snap ? fmtAuthority(snap.freezeAuthority, s.na) : s.na} | ` +
        `${snap ? snap.checkedAt : s.never} |`,
    );
  }
  lines.push('');
  lines.push(`**${s.changesLabel}:**`);
  for (const row of rows) {
    const label = row.entry.symbol ?? row.entry.address;
    if (row.error) {
      lines.push(`- ${label}: ${s.failed(row.error)}`);
    } else if (row.changes) {
      const prevNote = row.previous
        ? ` (vs ${row.previous.checkedAt})`
        : '';
      lines.push(`- ${label}: ${describeChanges(row.changes, lang)}${row.changes.baseline ? '' : prevNote}`);
    }
  }
  return lines.join('\n');
}

// ------------------------------------------------------------ standalone CLI
// `node src/watchlist.ts [--add <query>] [--remove <address>] [--list]`
// Default action: run one check pass, print the report, persist snapshots.
// (cli.ts --watch delegates here too; this entry exists so schedulers can
// call the module directly without going through the memo CLI.)

export async function watchMain(argv: string[]): Promise<number> {
  const cfg = loadConfig();
  const storePath = process.env['DD_WATCHLIST_PATH'] ?? DEFAULT_STORE_PATH;
  const store = loadStore(storePath);
  const addIdx = argv.indexOf('--add');
  const removeIdx = argv.indexOf('--remove');
  if (addIdx >= 0) {
    const query = argv[addIdx + 1];
    if (!query) {
      console.error('Usage: --add <mint-address-or-ticker>');
      return 2;
    }
    const entry = await addToWatchlist(store, cfg, query);
    saveStore(store, storePath);
    console.log(`Watching ${entry.address} (added via "${entry.query}").`);
    return 0;
  }
  if (removeIdx >= 0) {
    const address = argv[removeIdx + 1];
    if (!address) {
      console.error('Usage: --remove <mint-address>');
      return 2;
    }
    const removed = removeFromWatchlist(store, address);
    saveStore(store, storePath);
    console.log(removed ? `Removed ${address}.` : `Not on the watchlist: ${address}`);
    return 0;
  }
  if (argv.includes('--list')) {
    for (const e of store.entries) {
      const last = e.checks[e.checks.length - 1];
      console.log(
        `${e.address}  ${e.symbol ?? ''}  ${last ? `score ${last.score}/100 @ ${last.checkedAt}` : 'never checked'}`,
      );
    }
    if (store.entries.length === 0) console.log('(watchlist is empty)');
    return 0;
  }
  const rows = await runWatchChecks(store, cfg);
  saveStore(store, storePath);
  console.log(renderWatchReport(rows, 'en'));
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  watchMain(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`[dd-agent] Watchlist fatal: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    },
  );
}
