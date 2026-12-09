/**
 * Radar tests: candidate extraction (pure), discovery-source selection
 * (megafilter preferred, new-pools fallback, both disclosed), a full
 * mocked-fetch screening pass with ranking, and the 30-minute cache.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { ToolRegistry } from '../src/tools.ts';
import type { Pool } from '../src/types.ts';
import {
  extractCandidates,
  gatherRadar,
  getRadar,
  renderRadarReport,
  type RadarResult,
} from '../src/radar.ts';

const A = 'TokenA1111111111111111111111111111111111111';
const B = 'TokenB2222222222222222222222222222222222222';
const WSOL = 'So11111111111111111111111111111111111111112';

const pool = (base: string, address: string): Pool => ({
  address,
  name: 'X / SOL',
  dexId: 'raydium',
  baseTokenAddress: base,
  quoteTokenAddress: WSOL,
  reserveUsd: 1000,
  volume24hUsd: 100,
  priceChange24hPct: 1,
  createdAt: '2026-12-09T00:00:00Z',
  txns24h: null,
});

test('extractCandidates: order kept, quote assets excluded, deduped, capped', () => {
  const pools = [
    pool(WSOL, 'p0'),
    pool(A, 'p1'),
    pool(A, 'p2'),
    pool(B, 'p3'),
    pool('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'p4'),
  ];
  assert.deepEqual(extractCandidates(pools, 10), [A, B]);
  assert.deepEqual(extractCandidates(pools, 1), [A]);
});

test('source selection: megafilter data wins and is disclosed', async () => {
  let newPoolsCalled = false;
  const stub = {
    calls: [],
    async megafilterPools() {
      return {
        data: [pool(A, 'p1')],
        call: { id: 'c1', ok: true },
        unavailable: null,
      };
    },
    async newPools() {
      newPoolsCalled = true;
      return { data: [], call: null, unavailable: null };
    },
  };
  const result = await gatherRadar(
    { apiKey: 'k', keyTier: 'pro' },
    {
      makeRegistry: () => stub as never,
      screen: async () => {
        throw new Error('screening disabled in this test');
      },
    },
  );
  assert.equal(result.source, 'megafilter');
  assert.equal(result.sourceCallId, 'c1');
  assert.equal(newPoolsCalled, false);
  assert.equal(result.candidateCount, 1);
  assert.equal(result.rows[0]?.error, 'screening disabled in this test');
});

test('source selection: megafilter unavailable → new-pools fallback with note', async () => {
  const stub = {
    calls: [],
    async megafilterPools() {
      return { data: null, call: null, unavailable: 'megafilter requires a key' };
    },
    async newPools() {
      return {
        data: [pool(B, 'p9')],
        call: { id: 'c1', ok: true },
        unavailable: null,
      };
    },
  };
  const result = await gatherRadar(
    { apiKey: null, keyTier: 'pro' },
    {
      makeRegistry: () => stub as never,
      screen: async () => {
        throw new Error('nope');
      },
    },
  );
  assert.equal(result.source, 'new-pools');
  assert.match(result.sourceNote ?? '', /requires a key/);
  assert.equal(result.candidateCount, 1);
});

// ------------------------------------------------------------ full pass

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

function tokenFixtures(mint: string, symbol: string, mintAuthority: string) {
  const core = {
    data: {
      attributes: {
        address: mint, name: `${symbol} Token`, symbol, decimals: 9,
        price_usd: '0.5', fdv_usd: '5000000', market_cap_usd: '4000000',
        volume_usd: { h24: '100000' }, normalized_total_supply: '8000000',
      },
    },
  };
  const info = {
    data: {
      attributes: {
        gt_score: 60,
        holders: {
          count: 9000,
          distribution_percentage: { top_10: '30', '11_20': '8', '21_40': '10', rest: '52' },
          last_updated: '2026-12-09T00:00:00Z',
        },
        mint_authority: mintAuthority, freeze_authority: 'no', is_honeypot: 'unknown',
        websites: [], twitter_handle: null, description: null,
      },
    },
  };
  const poolItem = {
    attributes: {
      address: `PoolFor${symbol}11111111111111111111111111111`, name: `${symbol} / SOL`,
      reserve_in_usd: '500000', volume_usd: { h24: '50000' },
      price_change_percentage: { h24: '2.0' }, pool_created_at: '2025-06-01T00:00:00Z',
      transactions: { h24: { buys: 10, sells: 9, buyers: 8, sellers: 7 } },
    },
    relationships: {
      base_token: { data: { id: `solana_${mint}` } },
      quote_token: { data: { id: `solana_${WSOL}` } },
      dex: { data: { id: 'raydium' } },
    },
  };
  const ohlcv = {
    data: {
      attributes: {
        ohlcv_list: Array.from({ length: 30 }, (_, i) => [
          1_764_806_400 + i * 86_400, 0.5, 0.51, 0.49, 0.5, 1000,
        ]),
      },
    },
  };
  return { core, info, pools: { data: [poolItem] }, ohlcv };
}

test('full pass (no key): new-pools discovery, both tokens screened and ranked', async () => {
  const fa = tokenFixtures(A, 'AAA', 'no');
  const fb = tokenFixtures(B, 'BBB', 'yes'); // live mint authority → -25
  const newPoolsPayload = {
    data: [
      { ...fa.pools.data[0] },
      { ...fb.pools.data[0] },
    ],
  };
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    if (url.includes('/new_pools')) return json(200, newPoolsPayload);
    for (const [mint, f] of [[A, fa], [B, fb]] as const) {
      if (url.includes(`/tokens/${mint}/info`)) return json(200, f.info);
      if (url.includes(`/tokens/${mint}/pools`)) return json(200, f.pools);
      if (url.includes(`/tokens/${mint}/trades`)) return json(200, { data: [] });
      if (url.includes(`/tokens/${mint}`)) return json(200, f.core);
    }
    if (url.includes('/ohlcv/day')) return json(200, fa.ohlcv);
    return json(404, { error: `unmocked ${url}` });
  }) as typeof fetch;

  const result = await gatherRadar(
    { apiKey: null, keyTier: 'pro' },
    { makeRegistry: (c) => new ToolRegistry(c) },
  );
  assert.equal(result.source, 'new-pools');
  assert.equal(result.candidateCount, 2);
  assert.equal(result.rows.length, 2);
  // AAA (clean) must outrank BBB (live mint authority).
  assert.equal(result.rows[0]?.symbol, 'AAA');
  assert.equal(result.rows[1]?.symbol, 'BBB');
  assert.ok((result.rows[0]?.score ?? 0) > (result.rows[1]?.score ?? 0));
  assert.ok(result.rows.every((r) => r.error === null));
  assert.ok(result.rows[0]?.evidenceCallIds.length === 2);

  const report = renderRadarReport(result, 'en');
  assert.match(report, /New-token radar/);
  assert.match(report, /discovery source: new-pools/);
  const reportZh = renderRadarReport(result, 'zh');
  assert.match(reportZh, /新币雷达/);
});

test('cache: fresh result is served without re-running; force bypasses', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-radar-'));
  try {
    const cachePath = join(dir, 'radar-cache.json');
    let runs = 0;
    const fake: RadarResult = {
      fetchedAt: new Date().toISOString(),
      source: 'new-pools',
      sourceCallId: 'c1',
      sourceNote: null,
      candidateCount: 0,
      rows: [],
      calls: [],
    };
    const runRadar = async () => {
      runs += 1;
      return fake;
    };
    const cfg = { apiKey: null, keyTier: 'pro' as const };
    const first = await getRadar(cfg, { cachePath, runRadar });
    assert.equal(first.cached, false);
    const second = await getRadar(cfg, { cachePath, runRadar });
    assert.equal(second.cached, true);
    assert.equal(runs, 1);
    const third = await getRadar(cfg, { cachePath, runRadar, force: true });
    assert.equal(third.cached, false);
    assert.equal(runs, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
