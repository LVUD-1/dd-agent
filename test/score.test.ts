/**
 * Smoke tests for the deterministic scorer — fabricated facts, no network.
 * Full mocked-fetch pipeline tests land with the Dec 9 build step.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatheredFacts } from '../src/gather.ts';
import { scoreToken } from '../src/score.ts';

function baseFacts(): GatheredFacts {
  return {
    query: 'TEST',
    resolved: { address: 'So11111111111111111111111111111111111111112', via: 'address', candidates: [], ambiguous: false },
    core: null,
    coreCallId: 'c1',
    info: {
      gtScore: 90,
      gtScoreDetails: null,
      gtVerified: true,
      holderCount: 100000,
      holderDistribution: { top10Pct: 20, pct11to20: 5, pct21to40: 5, restPct: 70, lastUpdated: null },
      mintAuthority: 'no',
      freezeAuthority: 'no',
      isHoneypot: 'unknown',
      websites: [],
      twitterHandle: null,
      description: null,
    },
    infoCallId: 'c2',
    pools: [
      {
        address: 'pool1',
        name: 'TEST / SOL',
        dexId: 'raydium',
        baseTokenAddress: null,
        quoteTokenAddress: null,
        reserveUsd: 5_000_000,
        volume24hUsd: 500_000,
        priceChange24hPct: 2,
        createdAt: '2024-01-01T00:00:00Z',
        txns24h: null,
      },
      {
        address: 'pool2',
        name: 'TEST / USDC',
        dexId: 'orca',
        baseTokenAddress: null,
        quoteTokenAddress: null,
        reserveUsd: 1_000_000,
        volume24hUsd: 100_000,
        priceChange24hPct: 2,
        createdAt: '2024-01-01T00:00:00Z',
        txns24h: null,
      },
    ],
    poolsCallId: 'c3',
    topPool: null,
    ohlcv: [],
    ohlcvCallId: null,
    priceHistory: [],
    priceHistoryCallId: null,
    trades: null,
    tradesCallId: null,
    comparables: {
      status: 'no-category',
      note: null,
      categories: [],
      category: null,
      categoryMarketCapUsd: null,
      tokens: [],
      categoriesCallId: null,
      categoryDataCallId: null,
      marketsCallId: null,
    },
    analyst: {
      status: 'needs-key',
      note: null,
      topHolders: null,
      topHoldersCallId: null,
      holdersChart: null,
      holdersChartCallId: null,
      topTraders: null,
      topTradersCallId: null,
    },
    calls: [],
    gatheredAt: new Date().toISOString(),
  };
}

test('healthy token scores 100 with all rules passing', () => {
  const facts = baseFacts();
  facts.topPool = facts.pools[0] ?? null;
  const readout = scoreToken(facts);
  assert.equal(readout.score, 100);
  assert.equal(readout.counts.fail, 0);
  assert.equal(readout.counts.warn, 0);
});

test('live mint authority fails its rule and deducts 25', () => {
  const facts = baseFacts();
  facts.topPool = facts.pools[0] ?? null;
  if (facts.info) facts.info.mintAuthority = 'yes';
  const readout = scoreToken(facts);
  const rule = readout.rules.find((r) => r.id === 'mint-authority');
  assert.equal(rule?.status, 'fail');
  assert.equal(readout.score, 75);
});

test('missing info yields unknowns, not passes', () => {
  const facts = baseFacts();
  facts.topPool = facts.pools[0] ?? null;
  facts.info = null;
  const readout = scoreToken(facts);
  assert.ok(readout.counts.unknown >= 4);
  assert.equal(readout.counts.fail, 0);
});
