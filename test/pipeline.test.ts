/**
 * Mocked-fetch pipeline tests: resolve → gather → score → memo over
 * fabricated API responses (no network). Covers:
 *  1. the public (no-key) happy path, including ticker resolution with
 *     disclosed ambiguity, market_chart history and category comparables;
 *  2. the Analyst-unavailable degradation path (part of 1, asserted
 *     explicitly);
 *  3. the key-rejected fallback path (configured key gets HTTP 401 from
 *     the Pro API; the run must degrade to the public dataset, not die);
 *  4. the no-category path (token without a CoinGecko coin id states
 *     plainly why no peer comparison is shown, history falls back to
 *     pool OHLCV).
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { gatherFacts } from '../src/gather.ts';
import { renderMemo } from '../src/memo.ts';
import { scoreToken } from '../src/score.ts';
import { ToolRegistry } from '../src/tools.ts';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const OTHER_MINT = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const POOL = 'PoolAddr1111111111111111111111111111111111';
const DAY = 86_400;
const T0 = 1_764_806_400; // fixed base timestamp (2025-12-04T00:00:00Z)

const realFetch = globalThis.fetch;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function installFetch(handler: (url: string) => Response): void {
  globalThis.fetch = (async (input: unknown) =>
    handler(String(input))) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

// ------------------------------------------------------------ fixtures

function corePayload(withCoinId: boolean): unknown {
  return {
    data: {
      attributes: {
        address: MINT,
        name: 'Test Token',
        symbol: 'TEST',
        decimals: 9,
        ...(withCoinId ? { coingecko_coin_id: 'test-token' } : {}),
        price_usd: '0.5',
        fdv_usd: '50000000',
        market_cap_usd: '40000000',
        volume_usd: { h24: '1000000' },
        normalized_total_supply: '80000000',
      },
    },
  };
}

const infoPayload = {
  data: {
    attributes: {
      gt_score: 82.5,
      gt_score_details: { pool: 80, transaction: 85, holders: 75, info: 100, creation: 100 },
      gt_verified: true,
      holders: {
        count: 25000,
        distribution_percentage: { top_10: '30', '11_20': '8', '21_40': '10', rest: '52' },
        last_updated: '2026-12-09T00:00:00Z',
      },
      mint_authority: 'no',
      freeze_authority: 'no',
      is_honeypot: 'unknown',
      websites: ['https://example.com'],
      twitter_handle: null,
      description: null,
    },
  },
};

function poolItem(address: string, name: string, reserve: string, base: string): unknown {
  return {
    attributes: {
      address,
      name,
      reserve_in_usd: reserve,
      volume_usd: { h24: '300000' },
      price_change_percentage: { h24: '3.5' },
      pool_created_at: '2024-06-01T00:00:00Z',
      transactions: { h24: { buys: 120, sells: 100, buyers: 90, sellers: 80 } },
    },
    relationships: {
      base_token: { data: { id: `solana_${base}` } },
      quote_token: { data: { id: 'solana_So11111111111111111111111111111111111111112' } },
      dex: { data: { id: 'raydium' } },
    },
  };
}

const poolsPayload = {
  data: [
    poolItem(POOL, 'TEST / SOL', '2000000', MINT),
    poolItem('PoolAddr2222222222222222222222222222222222', 'TEST / USDC', '400000', MINT),
  ],
};

const searchPayload = {
  data: [
    poolItem(POOL, 'TEST / SOL', '2000000', MINT),
    poolItem('PoolAddr3333333333333333333333333333333333', 'TEST / USDC', '500000', OTHER_MINT),
  ],
};

const ohlcvPayload = {
  data: {
    attributes: {
      ohlcv_list: Array.from({ length: 30 }, (_, i) => {
        const close = 0.4 + i * 0.005;
        return [T0 + i * DAY, close, close * 1.02, close * 0.98, close, 100000];
      }),
    },
  },
};

const tradesPayload = {
  data: [
    { attributes: { kind: 'buy', volume_in_usd: '1200.5' } },
    { attributes: { kind: 'sell', volume_in_usd: '800' } },
    { attributes: { kind: 'buy', volume_in_usd: '300' } },
  ],
};

const marketChartPayload = {
  prices: Array.from({ length: 30 }, (_, i) => [(T0 + i * DAY) * 1000, 0.4 + i * 0.005]),
  market_caps: [],
  total_volumes: [],
};

const coinPayload = {
  categories: ['Meme', 'Solana Ecosystem'],
  categories_details: [
    { id: 'meme-token', name: 'Meme' },
    { id: 'solana-ecosystem', name: 'Solana Ecosystem' },
  ],
};

const categoryDataPayload = [
  { id: 'meme-token', name: 'Meme', market_cap: 1_000_000_000, market_cap_change_24h: 1.2, volume_24h: 5_000_000, top_3_coins: [], top_3_coins_id: [], content: '', updated_at: '' },
  { id: 'solana-ecosystem', name: 'Solana Ecosystem', market_cap: 0, market_cap_change_24h: 0, volume_24h: 0, top_3_coins: [], top_3_coins_id: [], content: '', updated_at: '' },
];

const categoryListPayload = [
  { category_id: 'meme-token', name: 'Meme' },
  { category_id: 'solana-ecosystem', name: 'Solana Ecosystem' },
];

const marketsPayload = [
  { id: 'peer-token', symbol: 'peer', name: 'Peer Token', current_price: 1.2, market_cap: 90_000_000, price_change_percentage_24h: -3.0 },
  { id: 'test-token', symbol: 'test', name: 'Test Token', current_price: 0.5, market_cap: 40_000_000, price_change_percentage_24h: 2.5 },
];

/** Route table for the public transports (GeckoTerminal + CoinGecko public). */
function publicRoutes(url: string, withCoinId: boolean): Response {
  if (url.includes('api.geckoterminal.com')) {
    if (url.includes('/search/pools')) return json(200, searchPayload);
    if (url.includes(`/tokens/${MINT}/info`)) return json(200, infoPayload);
    if (url.includes(`/tokens/${MINT}/pools`)) return json(200, poolsPayload);
    if (url.includes(`/tokens/${MINT}/trades`)) return json(200, tradesPayload);
    if (url.includes(`/tokens/${MINT}`)) return json(200, corePayload(withCoinId));
    if (url.includes('/ohlcv/day')) return json(200, ohlcvPayload);
    return json(404, { error: 'unmocked geckoterminal url' });
  }
  if (url.includes('api.coingecko.com')) {
    if (url.includes('/coins/categories/list')) return json(200, categoryListPayload);
    if (url.includes('/coins/categories')) return json(200, categoryDataPayload);
    if (url.includes('/coins/markets')) return json(200, marketsPayload);
    if (url.includes('/market_chart')) return json(200, marketChartPayload);
    if (url.includes('/coins/test-token')) return json(200, coinPayload);
    return json(404, { error: 'unmocked coingecko url' });
  }
  return json(404, { error: `unmocked url ${url}` });
}

// ------------------------------------------------------------ tests

test('public pipeline: ticker resolves with disclosed ambiguity; memo fully cited', async () => {
  installFetch((url) => publicRoutes(url, true));
  const registry = new ToolRegistry({ apiKey: null, keyTier: 'pro' });
  const facts = await gatherFacts(registry, 'TEST');

  assert.equal(facts.resolved.address, MINT);
  assert.equal(facts.resolved.ambiguous, true);
  assert.ok(facts.core);
  assert.equal(facts.core?.symbol, 'TEST');

  // market_chart served the history (30 daily points), cited.
  assert.equal(facts.priceHistory.length, 30);
  assert.ok(facts.priceHistoryCallId);

  // Comparables: narrowest positive-mcap category wins (Meme, not the
  // zero-cap Solana Ecosystem entry).
  assert.equal(facts.comparables.status, 'ok');
  assert.equal(facts.comparables.category?.name, 'Meme');
  assert.equal(facts.comparables.categoryMarketCapUsd, 1_000_000_000);
  assert.ok(facts.comparables.tokens.some((t) => t.coinId === 'peer-token'));

  const readout = scoreToken(facts);
  assert.equal(readout.score, 100);
  assert.equal(readout.counts.fail, 0);

  const memo = renderMemo(facts, readout);
  assert.match(memo, /# Due-Diligence Memo — Test Token \(TEST\)/);
  assert.match(memo, /Ticker ambiguity/);
  assert.match(memo, /aggregated daily prices from CoinGecko market_chart \[c\d+\]/);
  assert.match(memo, /## Comparables \(same category\)/);
  assert.match(memo, /Peer Token \(PEER\)/);
  assert.match(memo, /Test Token \(TEST\) ◆ this token/);
  assert.match(memo, /Risk readout: 100\/100/);
});

test('analyst sections degrade explicitly when no key is configured', async () => {
  installFetch((url) => publicRoutes(url, true));
  const registry = new ToolRegistry({ apiKey: null, keyTier: 'pro' });
  const facts = await gatherFacts(registry, MINT);

  assert.equal(facts.analyst.status, 'needs-key');
  assert.match(facts.analyst.note ?? '', /COINGECKO_API_KEY is not set/);
  assert.equal(facts.analyst.topHolders, null);

  const memo = renderMemo(facts, scoreToken(facts));
  assert.match(memo, /require a working CoinGecko Analyst-plan key and were not fetched/);
});

test('key-rejected path: Pro API 401 degrades to the public dataset, run survives', async () => {
  installFetch((url) => {
    if (url.includes('pro-api.coingecko.com')) {
      return json(401, {
        status: { error_code: 10002, error_message: 'API Key Missing' },
      });
    }
    return publicRoutes(url, true);
  });
  const registry = new ToolRegistry({ apiKey: 'definitely-invalid-key', keyTier: 'pro' });
  const facts = await gatherFacts(registry, MINT);

  assert.equal(registry.keyRejected, true);
  assert.ok(facts.core, 'core data must be served by the fallback');
  assert.equal(facts.core?.symbol, 'TEST');
  assert.ok(
    facts.calls.some((c) => c.ok && c.via.includes('fallback')),
    'at least one source line must disclose the fallback transport',
  );
  // Analyst gate reports the rejection as its reason.
  assert.equal(facts.analyst.status, 'needs-key');
  assert.match(facts.analyst.note ?? '', /rejected/);

  const memo = renderMemo(facts, scoreToken(facts));
  assert.match(memo, /fallback — configured CoinGecko key rejected/);
});

test('no coin id: comparables state the gap plainly; history falls back to pool OHLCV', async () => {
  installFetch((url) => publicRoutes(url, false));
  const registry = new ToolRegistry({ apiKey: null, keyTier: 'pro' });
  const facts = await gatherFacts(registry, MINT);

  assert.equal(facts.core?.coinId, null);
  assert.equal(facts.priceHistory.length, 0);
  assert.equal(facts.comparables.status, 'no-category');
  assert.match(facts.comparables.note ?? '', /no CoinGecko coin id/);
  // No CoinGecko main-API call may be attempted without a coin id.
  assert.ok(!facts.calls.some((c) => c.endpoint.includes('/coins/')));

  const memo = renderMemo(facts, scoreToken(facts));
  assert.match(memo, /daily candles of the largest pool/);
  assert.match(memo, /no CoinGecko coin id, so its categories could not be looked up/);
});
