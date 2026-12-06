# DD Agent — Solana Token Due-Diligence Agent

**Input:** a Solana token ticker or mint (contract) address.
**Output:** a one-page due-diligence memo in which **every figure is a citation**
that resolves to the exact CoinGecko API call it came from — plus a transparent,
rule-based risk readout whose scoring rules are published in this repo.

Built for the **Superteam Earn "Long Tail" hackathon — AI Agents track with
CoinGecko data** (build window 1–15 Dec 2026; this project was built from
scratch during the window — see "What was built during the hackathon").

> Status: **in active development.** The deterministic core (data gathering,
> risk scoring, cited memo) runs end-to-end today with no API key and no LLM.
> The web UI, recorded replay demos and Analyst-plan sections land during the
> build window per the schedule in `../BUILD-PLAN.md`.

## Why

A trader about to buy a long-tail Solana token currently DYORs across five
tabs: a DEX screener for liquidity, an explorer for authorities, a chart for
history, and gut feel for holder concentration. DD Agent does that pass in
one run and — unlike a chat answer — **shows its work**: every number in the
memo carries a citation id (`[c3]`) that resolves, in the memo's Sources
section, to the recorded API call (endpoint, parameters, timestamp) behind
it. If a figure can't be sourced, it isn't printed.

## Setup

Requirements: Node.js ≥ 22.

```bash
git clone <this repo> dd-agent
cd dd-agent
npm install
cp .env.example .env   # optional: add your CoinGecko API key (see below)
npm run dd -- DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 --out memo.md
```

With **no key**, the agent runs on the free GeckoTerminal public API (the
same onchain dataset that backs CoinGecko's `/onchain/*` endpoints) at public
rate limits, and the Analyst-only memo sections are marked unavailable.
With a key in `.env` (`COINGECKO_API_KEY`, plus `COINGECKO_KEY_TIER=pro` for
paid/Analyst keys or `demo` for a free demo key), all calls go through the
official CoinGecko TypeScript SDK and the Analyst sections light up.

Other commands:

```bash
npm run dd -- BONK                 # ticker resolution (ambiguity is disclosed)
npm run dd -- <address> --json facts.json   # also dump the cited facts + score
npm test                           # scorer smoke tests (no network)
npm run typecheck
```

## How CoinGecko API is used

_(Stub — finalized during the build; the endpoint map below is the live one.)_

CoinGecko is the agent's **only** data source and the core of the product.
Every fetch is a named tool in `src/tools.ts`, executed through the official
TypeScript SDK (`@coingecko/coingecko-typescript`, Apache-2.0) when a key is
configured, or the GeckoTerminal public API (same dataset) when it is not.
Each call is recorded with its endpoint, parameters and timestamp, and the
memo cites the call id for every figure.

| Due-diligence need | Endpoint |
|---|---|
| Token identity + headline market data | `/onchain/networks/solana/tokens/{address}` |
| GT Score, mint/freeze authority, holder distribution | `/onchain/networks/solana/tokens/{address}/info` |
| Liquidity: pools, reserves, volumes | `/onchain/networks/solana/tokens/{address}/pools` |
| DEX price history | `/onchain/networks/solana/pools/{pool}/ohlcv/day` |
| Recent trades | `/onchain/networks/solana/tokens/{address}/trades` |
| Top holders *(Analyst plan)* | `/onchain/networks/solana/tokens/{address}/top_holders` |
| Holder-count history *(Analyst plan)* | `/onchain/networks/solana/tokens/{address}/holders_chart` |
| Top traders *(Analyst plan, Beta)* | `/onchain/networks/solana/tokens/{address}/top_traders` |

Data is attributed wherever shown ("Data by CoinGecko API", per the
CoinGecko attribution guide), in the memo footer and — once built — the UI.

## How Solana is used

_(Stub — finalized during the build.)_

The agent works entirely on **Solana onchain data** served by CoinGecko
(network id `solana` throughout):

- The input is a Solana **mint address** (or a ticker resolved to one, with
  ambiguity disclosed — tickers are not unique on Solana).
- Liquidity is read from **Solana DEX pools** (Raydium, Orca, Pump.fun, …
  as returned by the API), including pool age, reserves and 24h flow.
- Safety checks are Solana-native: **mint authority** and **freeze
  authority** state, holder distribution across Solana wallets.
- Price history is the top Solana pool's daily OHLCV.

No wallet connection or transaction is required; the Solana usage is the
onchain data itself, which the listing accepts.

## The risk readout

The score (0–100) is **DD Agent's own deterministic computation** over
CoinGecko data — not a CoinGecko field. Ten published rules (mint/freeze
authority, GT Score, liquidity depth and concentration, holder concentration
and count, 24h price stability, primary pool age, volume churn) each return
PASS / WARN / FAIL / UNKNOWN with the evidence and its citations; a FAIL
deducts 25, a WARN 10, and UNKNOWN deducts nothing but is always listed, so
thin data can never masquerade as safety. The full rules live in
`src/score.ts`.

## Architecture

```
src/
  tools.ts    Tool registry: named CoinGecko calls, each recorded with a
              citation id; SDK transport with key, GeckoTerminal fallback
              without; Analyst-only tools feature-flagged.
  resolve.ts  Ticker/address → mint address (ambiguity disclosed).
  gather.ts   Fixed-order orchestration of the tool set → cited facts.
  score.ts    The ten deterministic risk rules.
  memo.ts     Template memo composer: figures + [cN] citations + Sources.
  cli.ts      Command-line entry point.
examples/     A real generated memo (live data, dated in the file).
test/         Scorer smoke tests with fabricated facts (no network).
```

The core is deliberately **LLM-free**: gathering, scoring and memo
composition are pure code, so the agent acts reliably on its own and a judge
can reproduce any memo. An optional narration layer may be added later; the
product never depends on a model key.

## What was built during the hackathon

- 2026-12-06 (ahead of the Dec 7 scaffold day): project scaffold, tool
  registry with citation recording, Demo/public-tier data layer, CLI,
  deterministic risk scorer, cited memo composer, first live end-to-end run.
- _(Updated daily through Dec 15.)_

## Screenshots

_(2–4 screenshots/GIFs land with the web UI during the build window.)_

## License

MIT (project code). The CoinGecko TypeScript SDK is Apache-2.0 (CoinGecko).
Data: © CoinGecko — "Data by CoinGecko API".
