/**
 * i18n tests: the Chinese (zh) render of the same fabricated facts must
 * carry the Chinese section titles and rule names, the translated
 * disclosure lines, and — critically — exactly the same figures and the
 * same score as the English render. Presentation only; the deterministic
 * scorer must not move.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatheredFacts } from '../src/gather.ts';
import { renderMemo } from '../src/memo.ts';
import { scoreToken } from '../src/score.ts';

const NOW = Date.parse('2025-12-04T00:00:00Z');
const MINT = 'So11111111111111111111111111111111111111112';

function fixtureFacts(): GatheredFacts {
  const pools = [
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
  ];
  return {
    query: 'TEST',
    resolved: { address: MINT, via: 'address', candidates: [], ambiguous: false },
    core: {
      address: MINT,
      name: 'Test Token',
      symbol: 'TEST',
      decimals: 9,
      imageUrl: null,
      coinId: 'test-token',
      priceUsd: 0.5,
      fdvUsd: 50_000_000,
      marketCapUsd: 40_000_000,
      volume24hUsd: 1_000_000,
      normalizedTotalSupply: 80_000_000,
    },
    coreCallId: 'c1',
    info: {
      gtScore: 90,
      gtScoreDetails: null,
      gtVerified: true,
      holderCount: 100000,
      holderDistribution: {
        top10Pct: 20,
        pct11to20: 5,
        pct21to40: 5,
        restPct: 70,
        lastUpdated: null,
      },
      mintAuthority: 'no',
      freezeAuthority: 'no',
      isHoneypot: 'unknown',
      websites: [],
      twitterHandle: null,
      description: null,
    },
    infoCallId: 'c2',
    pools,
    poolsCallId: 'c3',
    topPool: pools[0] ?? null,
    ohlcv: [],
    ohlcvCallId: null,
    priceHistory: [],
    priceHistoryCallId: null,
    trades: null,
    tradesCallId: null,
    comparables: {
      status: 'no-category',
      note: 'CoinGecko lists no category for this token, so no peer comparison is shown rather than guessing one.',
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
      note: 'topHolders requires a CoinGecko Analyst-plan API key; COINGECKO_API_KEY is not set, so this section was not fetched.',
      topHolders: null,
      topHoldersCallId: null,
      holdersChart: null,
      holdersChartCallId: null,
      topTraders: null,
      topTradersCallId: null,
    },
    calls: [],
    gatheredAt: '2025-12-04T00:00:00.000Z',
  };
}

/** Every numeric token in order — the two renders must agree exactly. */
function figures(memo: string): string[] {
  return memo.match(/[0-9][0-9,]*(?:\.[0-9]+)?/g) ?? [];
}

test('zh memo renders Chinese section titles and rule names', () => {
  const facts = fixtureFacts();
  const readoutZh = scoreToken(facts, NOW, 'zh');
  const memo = renderMemo(facts, readoutZh, 'zh');

  assert.match(memo, /# 尽职调查备忘录 — Test Token \(TEST\)/);
  for (const heading of [
    '## 市场概况',
    '## 流动性',
    '## 持币集中度',
    '## 安全标记',
    '## 交易活跃度',
    '## 同类代币对比',
    '## 风险评估（逐条规则）',
    '## 数据来源 — 每个数字背后的接口调用',
  ]) {
    assert.ok(memo.includes(heading), `zh memo is missing heading: ${heading}`);
  }
  // Rule names localized, band localized.
  assert.equal(
    readoutZh.rules.find((r) => r.id === 'mint-authority')?.name,
    '铸币权限',
  );
  assert.equal(
    readoutZh.rules.find((r) => r.id === 'holder-concentration')?.name,
    '持币集中度（前 10 名钱包）',
  );
  assert.equal(readoutZh.band, '低风险信号');
  assert.ok(memo.includes('✅ 通过'));
  // Disclosure lines localized: Analyst needs-key reason + comparables note.
  assert.ok(memo.includes('未配置 COINGECKO_API_KEY'));
  assert.ok(memo.includes('CoinGecko 未给该代币标注类别'));
  assert.ok(!memo.includes('was not fetched'));
  assert.ok(!memo.includes('Market snapshot'));
  // Attribution survives in Chinese.
  assert.ok(memo.includes('Data by CoinGecko API'));
});

test('zh and en renders show identical figures and the same score', () => {
  const facts = fixtureFacts();
  const en = scoreToken(facts, NOW, 'en');
  const zh = scoreToken(facts, NOW, 'zh');

  assert.equal(zh.score, en.score);
  assert.equal(zh.score, 100);
  assert.deepEqual(
    zh.rules.map((r) => r.status),
    en.rules.map((r) => r.status),
  );
  assert.deepEqual(zh.counts, en.counts);

  const memoEn = renderMemo(facts, en, 'en');
  const memoZh = renderMemo(facts, zh, 'zh');
  assert.ok(memoEn.includes(`Risk readout: ${en.score}/100`));
  assert.ok(memoZh.includes(`风险评估：${zh.score}/100`));
  assert.deepEqual(figures(memoZh), figures(memoEn));
});
