# Due-Diligence Memo — Bonk (Bonk)

- **Network:** Solana
- **Mint address:** `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- **CoinGecko:** https://www.coingecko.com/en/coins/bonk · **GeckoTerminal:** https://www.geckoterminal.com/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
- **Generated:** 2026-12-07T17:08:48.128Z

> **Risk readout: 80/100 — Lower-risk signals** (8 pass · 2 warn · 0 fail · 0 unknown). This score is computed by DD Agent from the published rules in `src/score.ts` over CoinGecko data; it is not a CoinGecko field and not financial advice.

## Market snapshot

- **Price:** $0.0000019139 [c1]
- **24h volume:** $997.31K [c1]
- **Market cap:** $168.41M [c1]
- **Fully diluted valuation:** $168.41M [c1]
- **Total supply (normalized):** 87,994,262,229,030 [c1] Bonk

## Liquidity

- **Total reported liquidity:** $727,327.70 [c3] across 20 pool(s); **24h pool volume:** $973,006.35 [c3].

| Pool | DEX | Liquidity | 24h volume | 24h change | Created |
|---|---|---:|---:|---:|---|
| Bonk / SOL | orca | $190,298.67 | $408,438.11 | +0.3% | 2026-05-01 |
| Bonk / USDC | meteora | $185,662.14 | $221,630.06 | +0.1% | 2026-05-01 |
| Bonk / SOL | orca | $80,683.55 | $721.60 | +2.7% | 2023-07-05 |
| Bonk / USDC | zerofi | $61,383.40 | $232,453.53 | +0.3% | 2026-06-16 |
| Bonk / SOL | orca | $48,124.62 | $7,537.03 | +1.5% | 2023-07-05 |

_Pool figures: [c3] (see Sources)._

## Price history (largest pool, daily)

- **Window:** 2026-11-08 → 2026-12-07 [c4] (30 daily candles)
- **Close change over window:** -28.6% [c4] ($0.0000026815 → $0.0000019139)
- **Range:** high $0.0000028892 [c4] · low $0.0000015502 [c4]
- **Average daily volume (this pool):** $295.36K [c4]

## Holder concentration

- **Holder count:** 1,015,237 [c2]
- **Top 10 holders:** 40.8% [c2] of supply · **11–20:** 9.8% · **21–40:** 11.3% · **rest:** 38.1% (distribution as of 2026-12-07T17:00:33Z)
- _Top-holder list, holder-count history and top-trader detail require a working CoinGecko Analyst-plan key and were not fetched in this run (feature-flagged; see README). Reason: top_holders requires a working CoinGecko Analyst-plan API key; the configured COINGECKO_API_KEY was rejected by CoinGecko (HTTP 401 — 401 {"status":{"error_code":10002,"error_message":"API Key Missing"}}), so this section was not fetched._

## Safety flags

- **GT Score:** 56.9 / 100 [c2] (pool 62.857 · transactions 80 · holders 68.75 · info 100 · creation 100)
- **Mint authority:** no [c2] — renounced/absent.
- **Freeze authority:** no [c2] — renounced/absent.
- **Honeypot check:** unknown [c2] (note: honeypot simulation is not supported for Solana tokens; authority and distribution checks above are the operative safety read).
- **Websites:** https://www.bonkcoin.com [c2]
- **X / Twitter:** https://x.com/bonk_inu [c2]

## Trading activity

- **Largest pool, last 24h:** 7,145 buys / 8,246 sells [c3] by 1,750 buyers / 2,003 sellers [c3].

## Risk readout (rule by rule)

| Rule | Result | Evidence |
|---|---|---|
| Mint authority | ✅ PASS | Mint authority is renounced/absent — supply cannot be inflated by the issuer. [c2] |
| Freeze authority | ✅ PASS | Freeze authority is renounced/absent — holders' balances cannot be frozen by the issuer. [c2] |
| GT Score (CoinGecko trust score) | ⚠️ WARN | GT Score is 56.9 / 100 (bands: >=70 pass, 45-70 warn, <45 fail). [c2] |
| Liquidity depth (sum of reported pools) | ⚠️ WARN | Reported pools hold $727,328 in total (bands: >=$1M pass, $100K-$1M warn, <$100K fail). [c3] |
| Liquidity concentration (largest pool share) | ✅ PASS | The largest pool holds 26.2% of reported liquidity (warn at >=95% or a single pool). [c3] |
| Holder concentration (top 10 wallets) | ✅ PASS | Top 10 holders control 40.8% of supply (bands: <50% pass, 50-70% warn, >70% fail). [c2] |
| Holder count | ✅ PASS | 1,015,237 holders (bands: >=5,000 pass, 500-5,000 warn, <500 fail). [c2] |
| Price stability (24h move, largest pool) | ✅ PASS | Price moved +0.3% in 24h (bands: <15% pass, 15-50% warn, >50% fail). [c3] |
| Primary pool age | ✅ PASS | The largest pool is 220.7 days old (bands: >=90d pass, 7-90d warn, <7d fail). [c3] |
| Volume churn (24h volume / liquidity) | ✅ PASS | 24h volume is 1.34x total liquidity (bands: <1.5x pass, 1.5-4x warn, >4x fail — extreme churn can indicate wash trading). [c3] |

**What would change this read:**
- Resolving "GT Score (CoinGecko trust score)" would add up to 10 points.
- Resolving "Liquidity depth (sum of reported pools)" would add up to 10 points.

## Sources — the calls behind every figure

- **[c1]** `/api/v2/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:08:38.160Z via GeckoTerminal public API (fallback — configured CoinGecko key rejected, HTTP 401) — OK
- **[c2]** `/api/v2/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/info` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:08:39.444Z via GeckoTerminal public API (fallback — configured CoinGecko key rejected, HTTP 401) — OK
- **[c3]** `/api/v2/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/pools` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&include=base_token,quote_token,dex — fetched 2026-12-07T17:08:39.728Z via GeckoTerminal public API (fallback — configured CoinGecko key rejected, HTTP 401) — OK
- **[c4]** `/api/v2/networks/solana/pools/5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9/ohlcv/day` — params: network=solana&pool_address=5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9&aggregate=1&limit=30&currency=usd — fetched 2026-12-07T17:08:39.960Z via GeckoTerminal public API (fallback — configured CoinGecko key rejected, HTTP 401) — OK
- **[c5]** `/api/v2/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/trades` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:08:47.732Z via GeckoTerminal public API (fallback — configured CoinGecko key rejected, HTTP 401) — FAILED (HTTP 401) — HTTP 401 for https://api.geckoterminal.com/api/v2/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/trades

---

_Data by CoinGecko API. Onchain data is served by CoinGecko's /onchain endpoints; when no API key is configured this build reads the same dataset through the GeckoTerminal public API, and each source line above states which transport served it. The risk score is DD Agent's own deterministic computation over that data (rules published in `src/score.ts`), not a CoinGecko field. This memo is research tooling, not financial advice._
