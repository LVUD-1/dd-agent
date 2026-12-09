/**
 * Web server (skeleton, Dec 8): serves the static UI from web/ and exposes
 * POST /api/dd { query, lang? } → { memo, readout, calls, resolved,
 * gatheredAt, lang }.
 *
 * The CoinGecko API key stays server-side: it is read from .env by
 * loadConfig() in this process only and is never sent to the browser.
 * The pipeline per request is the same deterministic one the CLI runs
 * (resolve → gather → score → memo) — no model key is involved anywhere.
 *
 * `lang` is 'en' (default) or 'zh' (Simplified Chinese) and only changes
 * the rendered prose. Gathered facts are cached per query for a few
 * minutes, so switching language re-scores and re-renders from the same
 * facts without any new CoinGecko API calls.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { gatherFacts, type GatheredFacts } from './gather.ts';
import { apiError, parseLang, type Lang } from './i18n.ts';
import { renderMemo } from './memo.ts';
import { getRadar } from './radar.ts';
import { scoreToken } from './score.ts';
import { ToolRegistry } from './tools.ts';
import {
  addToWatchlist,
  computeChanges,
  loadStore,
  removeFromWatchlist,
  runWatchChecks,
  saveStore,
  type WatchRow,
} from './watchlist.ts';
import { gatherWallet, renderWalletMemo } from './wallet.ts';

const WEB_DIR = fileURLToPath(new URL('../web/', import.meta.url));
const APP_ROOT = fileURLToPath(new URL('../', import.meta.url));
const WATCHLIST_PATH = join(APP_ROOT, 'data', 'watchlist.json');
const PORT = Number(process.env['PORT'] ?? 8787);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64 * 1024) throw new Error('request body too large');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// ------------------------------------------------------------- run cache
// A language switch must not burn API calls: keep the gathered facts per
// query for a few minutes and re-render from them in the other language.
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 64;

interface CachedRun {
  facts: GatheredFacts;
  keyRejected: boolean;
  expiresAt: number;
}

const runCache = new Map<string, CachedRun>();

function cacheGet(query: string): CachedRun | null {
  const hit = runCache.get(query);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    runCache.delete(query);
    return null;
  }
  return hit;
}

function cachePut(query: string, run: CachedRun): void {
  runCache.set(query, run);
  while (runCache.size > CACHE_MAX_ENTRIES) {
    const oldest = runCache.keys().next().value;
    if (oldest === undefined) break;
    runCache.delete(oldest);
  }
}

async function handleDd(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let query = '';
  let lang: Lang = 'en';
  try {
    const parsed = JSON.parse(await readBody(req)) as {
      query?: unknown;
      lang?: unknown;
    };
    query = typeof parsed.query === 'string' ? parsed.query.trim() : '';
    lang = parseLang(parsed.lang);
  } catch {
    sendJson(res, 400, { error: apiError(lang, 'badJson') });
    return;
  }
  if (!query) {
    sendJson(res, 400, { error: apiError(lang, 'queryRequired') });
    return;
  }

  const cached = cacheGet(query);
  if (cached) {
    sendRun(res, cached.facts, cached.keyRejected, lang);
    return;
  }

  const registry = new ToolRegistry(loadConfig());
  try {
    const facts = await gatherFacts(registry, query);
    if (!facts.core) {
      sendJson(res, 502, {
        error: apiError(lang, 'coreFailed'),
        calls: registry.calls,
      });
      return;
    }
    cachePut(query, {
      facts,
      keyRejected: registry.keyRejected,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    sendRun(res, facts, registry.keyRejected, lang);
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : String(err),
      calls: registry.calls,
    });
  }
}

function sendRun(
  res: ServerResponse,
  facts: GatheredFacts,
  keyRejected: boolean,
  lang: Lang,
): void {
  const readout = scoreToken(facts, Date.now(), lang);
  // Price-history series for the UI chart: aggregated market_chart points
  // when available, otherwise the top pool's daily closes (the same
  // preference order the memo's history section uses).
  const history =
    facts.priceHistory.length >= 2
      ? {
          source: 'market_chart',
          callId: facts.priceHistoryCallId,
          points: facts.priceHistory.map((p) => ({ ts: p.ts, price: p.price })),
        }
      : {
          source: 'pool-ohlcv',
          callId: facts.ohlcvCallId,
          points: facts.ohlcv.map((d) => ({ ts: d.ts, price: d.close })),
        };
  sendJson(res, 200, {
    memo: renderMemo(facts, readout, lang),
    readout,
    calls: facts.calls,
    history,
    resolved: {
      address: facts.resolved.address,
      via: facts.resolved.via,
      ambiguous: facts.resolved.ambiguous,
    },
    gatheredAt: facts.gatheredAt,
    keyRejected,
    lang,
  });
}

// ------------------------------------------------------------- wallet DD
async function handleWallet(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let address = '';
  let lang: Lang = 'en';
  try {
    const parsed = JSON.parse(await readBody(req)) as {
      address?: unknown;
      lang?: unknown;
    };
    address = typeof parsed.address === 'string' ? parsed.address.trim() : '';
    lang = parseLang(parsed.lang);
  } catch {
    sendJson(res, 400, { error: apiError(lang, 'badJson') });
    return;
  }
  if (!address) {
    sendJson(res, 400, { error: apiError(lang, 'queryRequired') });
    return;
  }
  try {
    const registry = new ToolRegistry(loadConfig());
    const facts = await gatherWallet(registry, address);
    sendJson(res, 200, {
      memo: renderWalletMemo(facts, lang),
      calls: facts.calls,
      keyRejected: registry.keyRejected,
      lang,
    });
  } catch (err) {
    sendJson(res, 502, { error: err instanceof Error ? err.message : String(err) });
  }
}

// ------------------------------------------------------------- watchlist
/** The last completed check per entry, reconstructed from stored history
 * (no API calls) so the panel can show the table before a fresh run. */
function storedRows(): WatchRow[] {
  const store = loadStore(WATCHLIST_PATH);
  return store.entries.map((entry) => {
    const latest = entry.checks[entry.checks.length - 1] ?? null;
    const previous = entry.checks[entry.checks.length - 2] ?? null;
    return {
      entry,
      latest,
      previous,
      changes: latest ? computeChanges(previous, latest) : null,
      error: null,
    };
  });
}

function sendWatchlistState(res: ServerResponse): void {
  const store = loadStore(WATCHLIST_PATH);
  sendJson(res, 200, { entries: store.entries, lastResults: storedRows() });
}

async function handleWatchlistMutate(
  req: IncomingMessage,
  res: ServerResponse,
  action: 'add' | 'remove',
): Promise<void> {
  let address = '';
  try {
    const parsed = JSON.parse(await readBody(req)) as { address?: unknown };
    address = typeof parsed.address === 'string' ? parsed.address.trim() : '';
  } catch {
    sendJson(res, 400, { error: 'Request body must be JSON: { "address": "..." }' });
    return;
  }
  if (!address) {
    sendJson(res, 400, { error: 'Field "address" is required.' });
    return;
  }
  try {
    const store = loadStore(WATCHLIST_PATH);
    if (action === 'add') await addToWatchlist(store, loadConfig(), address);
    else removeFromWatchlist(store, address);
    saveStore(store, WATCHLIST_PATH);
    sendWatchlistState(res);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
  }
}

async function handleWatchlistRun(res: ServerResponse): Promise<void> {
  try {
    const store = loadStore(WATCHLIST_PATH);
    const results = await runWatchChecks(store, loadConfig());
    saveStore(store, WATCHLIST_PATH);
    sendJson(res, 200, {
      results,
      checkedAt: results.find((r) => r.latest)?.latest?.checkedAt ?? new Date().toISOString(),
      entries: store.entries,
    });
  } catch (err) {
    sendJson(res, 502, { error: err instanceof Error ? err.message : String(err) });
  }
}

// ------------------------------------------------------------- radar
async function handleRadar(url: URL, res: ServerResponse): Promise<void> {
  try {
    const { result, cached } = await getRadar(loadConfig(), {
      force: url.searchParams.get('force') === '1',
      cachePath: join(APP_ROOT, 'data', 'radar-cache.json'),
    });
    sendJson(res, 200, { result, cached });
  } catch (err) {
    sendJson(res, 502, { error: err instanceof Error ? err.message : String(err) });
  }
}

async function handleStatic(pathname: string, res: ServerResponse): Promise<void> {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = normalize(join(WEB_DIR, rel));
  if (!filePath.startsWith(normalize(WEB_DIR))) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api/dd') {
    void handleDd(req, res);
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/wallet') {
    void handleWallet(req, res);
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/watchlist') {
    sendWatchlistState(res);
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/watchlist/add') {
    void handleWatchlistMutate(req, res, 'add');
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/watchlist/remove') {
    void handleWatchlistMutate(req, res, 'remove');
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/watchlist/run') {
    void handleWatchlistRun(res);
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/radar') {
    void handleRadar(url, res);
    return;
  }
  if (req.method === 'GET') {
    void handleStatic(url.pathname, res);
    return;
  }
  res.writeHead(405, { 'content-type': 'text/plain' });
  res.end('Method not allowed');
});

server.listen(PORT, () => {
  console.error(`[dd-agent] Web UI on http://localhost:${PORT} (API key stays server-side)`);
});
