/**
 * Wallet-DD tests: mocked fetch behind the official SDK transport.
 *  1. Keyed happy path for balances + PnL served → cited memo with a
 *     concentration read computed from the cited figures.
 *  2. PnL endpoint fails (plan does not serve it) → the memo states PnL is
 *     unavailable, plainly, and never reconstructs it.
 *  3. No key → balances report themselves unavailable (no fabricated data).
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ToolRegistry } from '../src/tools.ts';
import { gatherWallet, renderWalletMemo } from '../src/wallet.ts';

const WALLET = '51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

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

function install(handler: (url: string) => Response): void {
  globalThis.fetch = (async (input: unknown) => handler(String(input))) as typeof fetch;
}

const balancesPayload = {
  data: {
    id: WALLET,
    type: 'wallet',
    attributes: {
      wallet_address: WALLET,
      total_value_usd: '10000',
      total_holdings: 3,
      networks: [],
      balances: [
        { address: BONK, symbol: 'BONK', name: 'Bonk', balance: '3000000000', price_usd: '0.000002', value_usd: '6000', network: 'solana', decimals: 5 },
        { address: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Wrapped SOL', balance: '15', price_usd: '200', value_usd: '3000', network: 'solana', decimals: 9 },
        { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', balance: '1000', price_usd: '1', value_usd: '1000', network: 'solana', decimals: 6 },
      ],
    },
  },
};

const pnlPayload = {
  data: {
    id: WALLET,
    type: 'wallet',
    attributes: {
      wallet_address: WALLET,
      total_realized_pnl_usd: '1234.5',
      total_unrealized_pnl_usd: '-200.25',
      total_tokens: 12,
      networks: [],
      token_stats: [],
    },
  },
};

test('keyed wallet run: balances + PnL cited; concentration computed from them', async () => {
  install((url) => {
    if (url.includes('/balances')) return json(200, balancesPayload);
    if (url.includes('/pnl')) return json(200, pnlPayload);
    return json(404, { error: `unmocked ${url}` });
  });
  const registry = new ToolRegistry({ apiKey: 'test-key', keyTier: 'pro' });
  const facts = await gatherWallet(registry, WALLET);

  assert.equal(facts.balancesStatus, 'ok');
  assert.equal(facts.holdings.length, 3);
  assert.equal(facts.holdings[0]?.symbol, 'BONK');
  assert.equal(facts.totalValueUsd, 10000);
  assert.equal(facts.pnlStatus, 'ok');
  assert.equal(facts.pnl?.realizedUsd, 1234.5);

  const memo = renderWalletMemo(facts, 'en');
  assert.match(memo, /Wallet Due-Diligence Memo/);
  assert.match(memo, /Total value:\*\* \$10,000\.00 \[c\d+\]/);
  assert.match(memo, /Largest holding:\*\* BONK at \$6,000\.00 — 60\.0% of portfolio value/);
  assert.match(memo, /Top 3 holdings:\*\* 100\.0%/);
  assert.match(memo, /Realized PnL:\*\* \$1,234\.50/);
  // 60% single holding → the concentration note must appear.
  assert.match(memo, /above 50% of portfolio value/);

  const memoZh = renderWalletMemo(facts, 'zh');
  assert.match(memoZh, /钱包尽职调查备忘录/);
  assert.match(memoZh, /最大持仓/);
});

test('PnL not served by the plan: stated plainly, never reconstructed', async () => {
  install((url) => {
    if (url.includes('/balances')) return json(200, balancesPayload);
    if (url.includes('/pnl')) return json(404, { status: { error_code: 404, error_message: 'Not Found' } });
    return json(404, { error: `unmocked ${url}` });
  });
  const registry = new ToolRegistry({ apiKey: 'test-key', keyTier: 'pro' });
  const facts = await gatherWallet(registry, WALLET);
  assert.equal(facts.balancesStatus, 'ok');
  assert.equal(facts.pnlStatus, 'failed');
  assert.equal(facts.pnl, null);

  const memo = renderWalletMemo(facts, 'en');
  assert.match(memo, /PnL is not available for this wallet on the current CoinGecko plan\/key/);
  assert.match(memo, /never reconstructed from balances/);
  // Balances still fully rendered.
  assert.match(memo, /BONK/);
});

test('no key: wallet balances report unavailable, nothing fabricated', async () => {
  install(() => json(500, { error: 'must not be called' }));
  const registry = new ToolRegistry({ apiKey: null, keyTier: 'pro' });
  const facts = await gatherWallet(registry, WALLET);
  assert.equal(facts.balancesStatus, 'needs-key');
  assert.equal(facts.holdings.length, 0);
  assert.equal(facts.calls.length, 0);
  const memo = renderWalletMemo(facts, 'en');
  assert.match(memo, /COINGECKO_API_KEY is not set/);
});

test('ticker input is rejected in wallet mode with a clear error', async () => {
  const registry = new ToolRegistry({ apiKey: null, keyTier: 'pro' });
  await assert.rejects(() => gatherWallet(registry, 'BONK'), /does not look like a Solana wallet address/);
});
