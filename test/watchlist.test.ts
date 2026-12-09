/**
 * Watchlist tests: snapshot diffing (pure), store round-trip, and one
 * mocked-fetch check pass proving baseline → delta behaviour end to end.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { ToolRegistry } from '../src/tools.ts';
import {
  computeChanges,
  describeChanges,
  extractSnapshot,
  loadStore,
  renderWatchReport,
  runWatchChecks,
  saveStore,
  type WatchSnapshot,
  type WatchStore,
} from '../src/watchlist.ts';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

const snap = (over: Partial<WatchSnapshot> = {}): WatchSnapshot => ({
  checkedAt: '2026-12-09T00:00:00.000Z',
  score: 80,
  top10Pct: 40.8,
  mintAuthority: 'no',
  freezeAuthority: 'no',
  ...over,
});

test('computeChanges: first check is a baseline', () => {
  const c = computeChanges(null, snap());
  assert.equal(c.baseline, true);
  assert.equal(c.scoreDelta, null);
  assert.match(describeChanges(c, 'en'), /baseline/);
  assert.match(describeChanges(c, 'zh'), /基线/);
});

test('computeChanges: deltas and authority flips', () => {
  const c = computeChanges(
    snap(),
    snap({ score: 55, top10Pct: 52.3, mintAuthority: 'yes' }),
  );
  assert.equal(c.baseline, false);
  assert.equal(c.scoreDelta, -25);
  assert.equal(c.top10Delta, 11.5);
  assert.deepEqual(c.mintFlip, { from: 'no', to: 'yes' });
  assert.equal(c.freezeFlip, null);
  const text = describeChanges(c, 'en');
  assert.match(text, /score -25/);
  assert.match(text, /top-10 \+11\.5pp/);
  assert.match(text, /mint authority no → yes/);
});

test('computeChanges: unchanged snapshot reports no change; null-safe', () => {
  const c = computeChanges(snap(), snap());
  assert.equal(c.scoreDelta, 0);
  assert.equal(describeChanges(c, 'en'), 'no change');
  const c2 = computeChanges(snap({ top10Pct: null }), snap({ top10Pct: 30 }));
  assert.equal(c2.top10Delta, null);
});

test('store round-trips through JSON on disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-watch-'));
  try {
    const path = join(dir, 'watchlist.json');
    const store: WatchStore = {
      entries: [
        {
          query: 'BONK',
          address: MINT,
          symbol: 'BONK',
          name: 'Bonk',
          addedAt: '2026-12-09T00:00:00.000Z',
          checks: [snap()],
        },
      ],
    };
    saveStore(store, path);
    const loaded = loadStore(path);
    assert.equal(loaded.entries.length, 1);
    assert.equal(loaded.entries[0]?.checks[0]?.score, 80);
    assert.deepEqual(loadStore(join(dir, 'missing.json')), { entries: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------ mocked pass

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Minimal public-transport fixtures: enough for a full gather + score. */
function fixtures(top10: string): (url: string) => Response {
  const core = {
    data: {
      attributes: {
        address: MINT, name: 'Bonk', symbol: 'BONK', decimals: 9,
        price_usd: '0.000002', fdv_usd: '150000000', market_cap_usd: '140000000',
        volume_usd: { h24: '900000' }, normalized_total_supply: '90000000000000',
      },
    },
  };
  const info = {
    data: {
      attributes: {
        gt_score: 60,
        holders: {
          count: 1000000,
          distribution_percentage: { top_10: top10, '11_20': '8', '21_40': '10', rest: '41' },
          last_updated: '2026-12-09T00:00:00Z',
        },
        mint_authority: 'no', freeze_authority: 'no', is_honeypot: 'unknown',
        websites: [], twitter_handle: null, description: null,
      },
    },
  };
  const pool = {
    attributes: {
      address: 'PoolAddr1111111111111111111111111111111111', name: 'BONK / SOL',
      reserve_in_usd: '700000', volume_usd: { h24: '500000' },
      price_change_percentage: { h24: '2.0' }, pool_created_at: '2023-01-01T00:00:00Z',
      transactions: { h24: { buys: 10, sells: 9, buyers: 8, sellers: 7 } },
    },
    relationships: {
      base_token: { data: { id: `solana_${MINT}` } },
      quote_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } },
      dex: { data: { id: 'raydium' } },
    },
  };
  const ohlcv = {
    data: {
      attributes: {
        ohlcv_list: Array.from({ length: 30 }, (_, i) => [
          1_764_806_400 + i * 86_400, 0.000002, 0.0000021, 0.0000019, 0.000002, 1000,
        ]),
      },
    },
  };
  return (url: string) => {
    if (url.includes(`/tokens/${MINT}/info`)) return json(200, info);
    if (url.includes(`/tokens/${MINT}/pools`)) return json(200, { data: [pool] });
    if (url.includes(`/tokens/${MINT}/trades`)) return json(200, { data: [] });
    if (url.includes(`/tokens/${MINT}`)) return json(200, core);
    if (url.includes('/ohlcv/day')) return json(200, ohlcv);
    return json(404, { error: `unmocked ${url}` });
  };
}

test('check pass: first run is baseline, second run diffs against it', async () => {
  const cfg = { apiKey: null, keyTier: 'pro' as const };
  const store: WatchStore = {
    entries: [
      { query: MINT, address: MINT, symbol: null, name: null, addedAt: '2026-12-09T00:00:00.000Z', checks: [] },
    ],
  };
  globalThis.fetch = (async (input: unknown) =>
    fixtures('40.8')(String(input))) as typeof fetch;
  const rows1 = await runWatchChecks(store, cfg);
  assert.equal(rows1.length, 1);
  assert.equal(rows1[0]?.error, null);
  assert.equal(rows1[0]?.changes?.baseline, true);
  assert.equal(store.entries[0]?.checks.length, 1);
  assert.equal(store.entries[0]?.symbol, 'BONK');

  // Second pass with a worse top-10 share → the diff must surface it.
  globalThis.fetch = (async (input: unknown) =>
    fixtures('55.0')(String(input))) as typeof fetch;
  const rows2 = await runWatchChecks(store, cfg);
  assert.equal(rows2[0]?.changes?.baseline, false);
  assert.equal(rows2[0]?.changes?.top10Delta, 14.2);
  const report = renderWatchReport(rows2, 'en');
  assert.match(report, /Watchlist check/);
  assert.match(report, /top-10 \+14\.2pp/);
  const reportZh = renderWatchReport(rows2, 'zh');
  assert.match(reportZh, /自选监控检查/);
});

test('extractSnapshot pulls exactly the diffed fields', () => {
  const s = extractSnapshot(
    {
      gatheredAt: '2026-12-09T01:00:00.000Z',
      info: {
        holderDistribution: { top10Pct: 12.5 },
        mintAuthority: 'yes',
        freezeAuthority: null,
      },
    } as never,
    { score: 42 } as never,
  );
  assert.deepEqual(s, {
    checkedAt: '2026-12-09T01:00:00.000Z',
    score: 42,
    top10Pct: 12.5,
    mintAuthority: 'yes',
    freezeAuthority: null,
  });
});
