/**
 * Web server (skeleton, Dec 8): serves the static UI from web/ and exposes
 * POST /api/dd { query } → { memo, readout, calls, resolved, gatheredAt }.
 *
 * The CoinGecko API key stays server-side: it is read from .env by
 * loadConfig() in this process only and is never sent to the browser.
 * The pipeline per request is the same deterministic one the CLI runs
 * (resolve → gather → score → memo) — no model key is involved anywhere.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { gatherFacts } from './gather.ts';
import { renderMemo } from './memo.ts';
import { scoreToken } from './score.ts';
import { ToolRegistry } from './tools.ts';

const WEB_DIR = fileURLToPath(new URL('../web/', import.meta.url));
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

async function handleDd(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let query = '';
  try {
    const parsed = JSON.parse(await readBody(req)) as { query?: unknown };
    query = typeof parsed.query === 'string' ? parsed.query.trim() : '';
  } catch {
    sendJson(res, 400, { error: 'Request body must be JSON: { "query": "..." }' });
    return;
  }
  if (!query) {
    sendJson(res, 400, { error: 'Field "query" (mint address or ticker) is required.' });
    return;
  }

  const registry = new ToolRegistry(loadConfig());
  try {
    const facts = await gatherFacts(registry, query);
    if (!facts.core) {
      sendJson(res, 502, {
        error: 'Core market data could not be fetched for that query.',
        calls: registry.calls,
      });
      return;
    }
    const readout = scoreToken(facts);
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
      memo: renderMemo(facts, readout),
      readout,
      calls: facts.calls,
      history,
      resolved: {
        address: facts.resolved.address,
        via: facts.resolved.via,
        ambiguous: facts.resolved.ambiguous,
      },
      gatheredAt: facts.gatheredAt,
      keyRejected: registry.keyRejected,
    });
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : String(err),
      calls: registry.calls,
    });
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
