# Due-Diligence Memo — Bonk (Bonk)

- **Network:** Solana
- **Mint address:** `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- **CoinGecko:** https://www.coingecko.com/en/coins/bonk · **GeckoTerminal:** https://www.geckoterminal.com/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
- **Generated:** 2026-12-07T17:12:54.365Z

> **Risk readout: 80/100 — Lower-risk signals** (8 pass · 2 warn · 0 fail · 0 unknown). This score is computed by DD Agent from the published rules in `src/score.ts` over CoinGecko data; it is not a CoinGecko field and not financial advice.

## Market snapshot

- **Price:** $0.0000019229 [c1]
- **24h volume:** $1.04M [c1]
- **Market cap:** $169.2M [c1]
- **Fully diluted valuation:** $169.2M [c1]
- **Total supply (normalized):** 87,994,262,229,030 [c1] Bonk

## Liquidity

- **Total reported liquidity:** $734,982.91 [c3] across 20 pool(s); **24h pool volume:** $1,002,197.96 [c3].

| Pool | DEX | Liquidity | 24h volume | 24h change | Created |
|---|---|---:|---:|---:|---|
| Bonk / SOL | orca | $197,664.18 | $425,282.22 | +1.3% | 2026-05-01 |
| Bonk / USDC | meteora | $185,955.12 | $219,874.42 | +0.8% | 2026-05-01 |
| Bonk / SOL | orca | $81,069.48 | $721.60 | +2.7% | 2023-07-05 |
| Bonk / USDC | zerofi | $61,531.11 | $235,615.48 | +1.4% | 2026-06-16 |
| Bonk / SOL | orca | $48,181.06 | $7,653.62 | +1.4% | 2023-07-05 |

_Pool figures: [c3] (see Sources)._

## Price history (largest pool, daily)

- **Window:** 2026-11-08 → 2026-12-07 [c4] (30 daily candles)
- **Close change over window:** -28.3% [c4] ($0.0000026815 → $0.0000019229)
- **Range:** high $0.0000028892 [c4] · low $0.0000015502 [c4]
- **Average daily volume (this pool):** $295.98K [c4]

## Holder concentration

- **Holder count:** 1,015,237 [c2]
- **Top 10 holders:** 40.8% [c2] of supply · **11–20:** 9.8% · **21–40:** 11.3% · **rest:** 38.1% (distribution as of 2026-12-07T17:00:33Z)

**Top holders (Analyst data):**

| Wallet | Label | % of supply |
|---|---|---:|
| `51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j` | — | 10.4% |
| `9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM` | Wallet 3 | 9.5% |
| `5LnceirzvTMr1Knv2gnw71iM96q35PEGeRZ7iRiXYzA7` | — | 6.0% |
| `3B7XAQrLoEMDEGvX8569F9GRb9PcXXocJmj5wvhhei9z` | — | 3.1% |
| `8Mm46CsqxiyAputDUp2cXHg41HE3BfynTeMBDwzrMZQH` | — | 3.0% |
| `DDrxSAP14UxBJ9Xz2EaqM9WSTuavX6SuBNtsDpiVhGr6` | — | 2.5% |
| `AVPKzX2QZ8E23SWR728yhMTnnqr9UjAZdgemfaE3qHg5` | — | 2.0% |
| `2Ejnns2Fd5gsZdFJbnkZmQEwbrgoiMc2ikKcS2z2Ps3e` | — | 1.8% |
| `Am8MAEorCMAKxphqjAz3Ff59NEwPm4W2eS3DQLi2B4hg` | — | 1.3% |
| `1tjoQzWg21ceMAhyLVs4s2Zc1Pm27mLTcJ9EfEFu7km` | — | 1.2% |

_Top holders: [c6] (see Sources)._
- **Holder count, 30d (Analyst):** 1,026,857 → 1,015,204 [c7] over 24 points.
- _Top-trader detail (Analyst, Beta) was requested but returned no data in this run (see Sources)._

## Safety flags

- **GT Score:** 59.4 / 100 [c2] (pool 62.857 · transactions 100 · holders 68.75 · info 100 · creation 100)
- **Mint authority:** no [c2] — renounced/absent.
- **Freeze authority:** no [c2] — renounced/absent.
- **Honeypot check:** unknown [c2] (note: honeypot simulation is not supported for Solana tokens; authority and distribution checks above are the operative safety read).
- **Websites:** https://www.bonkcoin.com [c2]
- **X / Twitter:** https://x.com/bonk_inu [c2]

## Trading activity

- **Recent trades sample:** 300 trades [c5] (153 buys / 147 sells), sample volume $13,715.58 [c5], largest single trade $599.93 [c5].

## Risk readout (rule by rule)

| Rule | Result | Evidence |
|---|---|---|
| Mint authority | ✅ PASS | Mint authority is renounced/absent — supply cannot be inflated by the issuer. [c2] |
| Freeze authority | ✅ PASS | Freeze authority is renounced/absent — holders' balances cannot be frozen by the issuer. [c2] |
| GT Score (CoinGecko trust score) | ⚠️ WARN | GT Score is 59.4 / 100 (bands: >=70 pass, 45-70 warn, <45 fail). [c2] |
| Liquidity depth (sum of reported pools) | ⚠️ WARN | Reported pools hold $734,983 in total (bands: >=$1M pass, $100K-$1M warn, <$100K fail). [c3] |
| Liquidity concentration (largest pool share) | ✅ PASS | The largest pool holds 26.9% of reported liquidity (warn at >=95% or a single pool). [c3] |
| Holder concentration (top 10 wallets) | ✅ PASS | Top 10 holders control 40.8% of supply (bands: <50% pass, 50-70% warn, >70% fail). [c2] |
| Holder count | ✅ PASS | 1,015,237 holders (bands: >=5,000 pass, 500-5,000 warn, <500 fail). [c2] |
| Price stability (24h move, largest pool) | ✅ PASS | Price moved +1.3% in 24h (bands: <15% pass, 15-50% warn, >50% fail). [c3] |
| Primary pool age | ✅ PASS | The largest pool is 220.7 days old (bands: >=90d pass, 7-90d warn, <7d fail). [c3] |
| Volume churn (24h volume / liquidity) | ✅ PASS | 24h volume is 1.36x total liquidity (bands: <1.5x pass, 1.5-4x warn, >4x fail — extreme churn can indicate wash trading). [c3] |

**What would change this read:**
- Resolving "GT Score (CoinGecko trust score)" would add up to 10 points.
- Resolving "Liquidity depth (sum of reported pools)" would add up to 10 points.

## Sources — the calls behind every figure

- **[c1]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:12:51.549Z via CoinGecko Pro API (official SDK) — OK
- **[c2]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/info` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:12:52.273Z via CoinGecko Pro API (official SDK) — OK
- **[c3]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/pools` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&include=base_token,quote_token,dex — fetched 2026-12-07T17:12:52.411Z via CoinGecko Pro API (official SDK) — OK
- **[c4]** `/api/v3/onchain/networks/solana/pools/5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9/ohlcv/day` — params: network=solana&pool_address=5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9&aggregate=1&limit=30&currency=usd — fetched 2026-12-07T17:12:52.720Z via CoinGecko Pro API (official SDK) — OK
- **[c5]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/trades` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:12:53.002Z via CoinGecko Pro API (official SDK) — OK
- **[c6]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/top_holders` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&holders=25 — fetched 2026-12-07T17:12:53.822Z via CoinGecko Pro API (official SDK) — OK
- **[c7]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/holders_chart` — params: network=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&days=30 — fetched 2026-12-07T17:12:53.963Z via CoinGecko Pro API (official SDK) — OK
- **[c8]** `/api/v3/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/top_traders` — params: network_id=solana&address=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 — fetched 2026-12-07T17:12:54.137Z via CoinGecko Pro API (official SDK) — FAILED (HTTP 404) — 404 {"status":{"timestamp":"2026-12-07T17:12:12.975Z","error_code":404,"error_message":"Not found"}}

---

_Data by CoinGecko API. Onchain data is served by CoinGecko's /onchain endpoints; when no API key is configured this build reads the same dataset through the GeckoTerminal public API, and each source line above states which transport served it. The risk score is DD Agent's own deterministic computation over that data (rules published in `src/score.ts`), not a CoinGecko field. This memo is research tooling, not financial advice._
