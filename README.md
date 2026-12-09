# DD Agent — Solana Token Due-Diligence Agent

**Input:** a Solana token ticker or mint (contract) address.
**Output:** a one-page due-diligence memo in which **every figure is a citation**
that resolves to the exact CoinGecko API call it came from — plus a transparent,
rule-based risk readout whose scoring rules are published in this repo.

Built for the **Superteam Earn "Long Tail" hackathon — AI Agents track with
CoinGecko data** (build window 1–15 Dec 2026; this project was built from
scratch during the window — see "What was built during the hackathon").

## Demo

**Replay demo (GitHub Pages): https://lvud-1.github.io/dd-agent/**

A static **replay build**: real runs recorded from the live CoinGecko API
on **2026-12-09** — BONK (80/100), dogwifhat (90/100), Jupiter (90/100),
a minutes-old radar find scoring 15/100, a wallet-DD run on BONK's
largest holder, and that night's new-token radar — each token in English
and 中文， rendered by the same UI from the recorded responses (kept in
`replay-data/`, served from `docs/replay-data/`). It makes **no live API
calls**: pick a case and the cited memo, price chart, citation chips,
wallet view and radar table all render from the recordings. The
**watchlist is live-version only** (it needs the server backend to run
fresh checks), so it is not part of the replay build. To run the full
live version yourself, see Setup below.

## Why

A trader about to buy a long-tail Solana token currently DYORs across five
tabs: a DEX screener for liquidity, an explorer for authorities, a chart for
history, and gut feel for holder concentration. DD Agent does that pass in
one run and — unlike a chat answer — **shows its work**: every number in the
memo carries a citation id (`[c3]`) that resolves, in the memo's Sources
section, to the recorded API call (endpoint, parameters, timestamp,
transport) behind it. If a figure can't be sourced, it isn't printed.

## Setup

Requirements: Node.js ≥ 22.

```bash
git clone https://github.com/LVUD-1/dd-agent.git
cd dd-agent
npm install
cp .env.example .env   # optional: add your CoinGecko API key (see below)
npm start              # web UI on http://localhost:8787
```

Or from the command line:

```bash
npm run dd -- DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 --out memo.md
npm run dd -- BONK                 # ticker resolution (ambiguity is disclosed)
npm run dd -- <address> --json facts.json   # also dump the cited facts + score
npm run dd -- BONK --lang zh       # memo in Simplified Chinese (figures/score identical)
npm run dd -- --watch              # watchlist: run one check pass, print what changed
npm test                           # 27 tests: scorer, pipeline, watchlist, wallet, radar, i18n, summary (no network)
npm run typecheck
```

**Modes.** Token DD is the core. The web UI adds three more surfaces,
all driven by the same cited pipeline: **Wallet DD** （查钱包 mode
switch — a wallet address gets its own cited memo: balances with USD
values, holdings concentration, and a PnL section that states plainly
when the plan does not serve PnL data); **Watchlist** （自选监控 —
add mint addresses, run checks, and see what changed since the
previous check: score delta, top-10 holder-share delta, authority
flips; `npm run dd -- --watch` is the scheduler-friendly CLI form);
and the **New-token radar** （新币雷达 — the newest Solana pools,
screened by the same ten rules and ranked, cached 30 minutes and
labelled with its fetch time and discovery source).

**Language.** The web UI has an EN / 中文 toggle (English stays the
default; the choice is remembered per browser), and the CLI accepts
`--lang zh`. The whole experience — UI labels, memo sections, rule names
and the risk readout — renders in Simplified Chinese; figures, citations
and the score are identical in both languages (presentation only, the
scoring rules do not change). Switching language in the UI re-renders
from the server's cached facts, so it makes no new API calls.

**Keys.** With **no key**, the agent runs on public data — the GeckoTerminal
public API (the same onchain dataset that backs CoinGecko's `/onchain/*`
endpoints) plus CoinGecko's keyless public API for the aggregated endpoints —
and the Analyst-only memo sections are marked unavailable, in the memo
itself. With a key in `.env` (`COINGECKO_API_KEY`, plus
`COINGECKO_KEY_TIER=pro` for paid/Analyst keys or `demo` for a free demo
key), all calls go through the official CoinGecko TypeScript SDK and the
Analyst sections light up. The key is read server-side only and is never
sent to the browser. If a configured key is **rejected** (HTTP 401), the run
degrades to the public dataset instead of failing, and every affected source
line says so — the product never hard-depends on the key.

## How CoinGecko API is used

CoinGecko is the agent's **only** data source and the core of the product.
Every fetch is a named tool in `src/tools.ts`, executed through the official
TypeScript SDK (`@coingecko/coingecko-typescript`, Apache-2.0) when a key is
configured, or the public APIs (same datasets) when it is not. Each call is
recorded with its endpoint, parameters, timestamp and transport, and the
memo cites the call id for every figure — the Sources section of any memo
is the full audit trail.

| Due-diligence need | Endpoint |
|---|---|
| Token identity + headline market data | `/onchain/networks/solana/tokens/{address}` |
| GT Score, mint/freeze authority, holder distribution | `/onchain/networks/solana/tokens/{address}/info` |
| Liquidity: pools, reserves, volumes | `/onchain/networks/solana/tokens/{address}/pools` |
| DEX price history (fallback) | `/onchain/networks/solana/pools/{pool}/ohlcv/day` |
| Aggregated price history (preferred) | `/coins/{id}/market_chart` |
| Recent trades | `/onchain/networks/solana/tokens/{address}/trades` |
| The coin's categories | `/coins/{id}` (with category details) |
| Category market caps (peer-group choice) | `/coins/categories` |
| Comparables: top tokens of a category | `/coins/markets?category=…` |
| Ticker → mint resolution | `/search/pools` (GeckoTerminal) |
| Top holders *(Analyst plan)* | `/onchain/networks/solana/tokens/{address}/top_holders` |
| Holder-count history *(Analyst plan)* | `/onchain/networks/solana/tokens/{address}/holders_chart` |
| Top traders *(Analyst plan, Beta)* | `/onchain/networks/solana/tokens/{address}/top_traders` |

Two design points worth noting:

- **History has two sources, cited either way.** When the token carries a
  CoinGecko coin id, the memo's 30-day history comes from the aggregated
  `/coins/{id}/market_chart`; otherwise it falls back to the largest DEX
  pool's daily OHLCV. The memo states which source served, with its
  citation.
- **Comparables never guess a category.** The peer table uses the coin's
  own CoinGecko categories, choosing the narrowest real peer group — the
  category with the smallest positive market cap in `/coins/categories`
  (chain "Ecosystem" entries report 0 there, so a much-bridged token like
  BONK lands in *Solana Meme*, not *BNB Chain Ecosystem*). If a token has
  no CoinGecko id, no categories, or no resolvable category id, the memo
  says exactly that instead of inventing a peer group.

Data is attributed wherever shown ("Data by CoinGecko API", per the
CoinGecko attribution guide), in the memo footer and the web UI.

## How Solana is used

The agent works entirely on **Solana onchain data** served by CoinGecko
(network id `solana` throughout):

- The input is a Solana **mint address** (or a ticker resolved to one, with
  ambiguity disclosed — tickers are not unique on Solana, and the memo
  lists the other candidates when there are any).
- Liquidity is read from **Solana DEX pools** (Raydium, Orca, Pump.fun, …
  as returned by the API), including pool age, reserves and 24h flow;
  wrapped SOL (`So11111111111111111111111111111111111111112`) is the
  reference quote asset in those pools.
- Safety checks are Solana-native: **mint authority** and **freeze
  authority** state, holder distribution across Solana wallets, the
  top-holder wallet list and holder-count history (Analyst endpoints), and
  recent on-chain trades.
- Price history is CoinGecko's aggregated market data for the Solana
  token, with the top Solana pool's daily OHLCV as fallback.

No wallet connection or transaction is required; the Solana usage is the
onchain data itself, which the listing accepts.

## The risk readout

The score (0–100) is **DD Agent's own deterministic computation** over
CoinGecko data — not a CoinGecko field. Ten published rules (mint/freeze
authority, GT Score, liquidity depth and concentration, holder
concentration and count, 24h price stability, primary pool age, volume
churn) each return PASS / WARN / FAIL / UNKNOWN with the evidence and its
citations; a FAIL deducts 25, a WARN 10, and UNKNOWN deducts nothing but is
always listed, so thin data can never masquerade as safety. The full rules
live in `src/score.ts`.

## Architecture

```
src/
  tools.ts    Tool registry: named CoinGecko calls, each recorded with a
              citation id; SDK transport with a key, public fallback
              without (incl. automatic fallback when a key is rejected);
              Analyst-only tools feature-flagged.
  resolve.ts  Ticker/address → mint address (ambiguity disclosed).
  gather.ts   Fixed-order orchestration of the tool set → cited facts,
              incl. market_chart history and category comparables.
  score.ts    The ten deterministic risk rules.
  memo.ts     Template memo composer: figures + [cN] citations + Sources.
  summary.ts  Plain-language summary （人话解读）: rule-generated EN/ZH
              sentences from the same cited facts — no LLM.
  wallet.ts   Wallet due diligence: onchain wallet balances + PnL
              endpoints → cited wallet memo (PnL stated unavailable
              when the plan does not serve it — never fabricated).
  watchlist.ts  Watchlist monitoring （自选监控）: JSON store, per-token
              check history, what-changed diffs (score / top-10 share /
              authority flips); CLI --watch runs one pass for schedulers.
  radar.ts    New-token radar （新币雷达）: megafilter discovery with a
              new-pools fallback (source disclosed), the standard
              pipeline screens ≤10 candidates, 30-min server cache.
  server.ts   Web server: serves web/, holds the key server-side,
              POST /api/dd → memo + readout + call log + history series;
              POST /api/wallet; GET/POST /api/watchlist*; GET /api/radar.
  cli.ts      Command-line entry point (token DD + --watch mode).
web/          Static UI (no framework): input, memo render, hand-drawn
              SVG price chart, clickable citation chips that highlight
              the matching Sources entry; mode switch （查币/查钱包）,
              watchlist and radar panels (panels.js).
examples/     Real generated memos (live data, dated in the files).
replay-data/  Recorded live API responses (2026-12-09) behind the
              GitHub Pages replay demo — full /api/dd, /api/wallet and
              /api/radar payloads, EN + ZH renders of the same facts.
docs/         Screenshots used below, plus the static replay build
              (index.html + replay.js) that GitHub Pages serves.
test/         Scorer tests + mocked-fetch pipeline tests (no network).
```

The core is deliberately **LLM-free**: gathering, scoring and memo
composition are pure code, so the agent acts reliably on its own and a
judge can reproduce any memo. The product never depends on a model key.

## Screenshots

Input — paste a mint address or ticker:

![Input state](docs/screenshot-1-landing.png)

A completed BONK memo with the 30-day price chart (hand-drawn SVG, data
from `/coins/{id}/market_chart`, cited as `[c5]`):

![BONK memo with price chart](docs/screenshot-2-memo.png)

Every figure is a citation chip; clicking one highlights the exact API
call behind it in the Sources panel:

![Citation chip highlighting its Sources entry](docs/screenshot-3-citation.png)

The risk readout — ten published rules, each with its evidence and
citations:

![Risk readout table](docs/screenshot-4-risk-readout.png)

## What was built during the hackathon

This project was created from scratch for this hackathon; everything below
was built inside the 1–15 Dec 2026 window (commit history is the record):

- **Dec 6:** scaffold, tool registry with per-call citation recording,
  public-tier data layer, resolver, deterministic risk scorer, cited memo
  composer, CLI; first live end-to-end run (BONK).
- **Dec 7:** web UI (memo render, clickable citation chips, Sources
  panel); key-rejection robustness — a configured key that CoinGecko
  rejects (HTTP 401) now degrades the run to the public dataset with the
  fallback disclosed in Sources, instead of killing the run.
- **Dec 8:** the real Analyst key landed — SDK transport exercised live;
  top-holder list, holder-count history and the trades section lit up
  (top_traders still returns an upstream 404 — Beta endpoint; the memo
  discloses the failed call rather than inventing data).
- **Dec 9:** category comparables (`/coins/{id}` categories →
  `/coins/categories` → `/coins/markets?category=…`) with the
  narrowest-peer-group rule; aggregated history via
  `/coins/{id}/market_chart` (pool OHLCV kept as fallback); hand-drawn
  SVG price chart in the web UI; mocked-fetch pipeline tests (happy
  path, Analyst degradation, key-rejected fallback); README finalized;
  screenshots.
- **Dec 9 (full upgrade):** watchlist monitoring with what-changed
  diffs and a scheduler-friendly `cli --watch` mode; wallet due
  diligence as a second mode (web mode switch 查币/查钱包）; the
  new-token radar (megafilter discovery, new-pools fallback, 30-min
  cache); a deterministic plain-language summary （人话解读） at the
  top of every memo; and a full Simplified Chinese UI + memo
  (EN default). Live-verified end to end; BONK still scores 80/100 —
  the deterministic rules did not change.
- **Dec 9 (replay demo):** recorded the night's real keyed runs (BONK,
  dogwifhat, Jupiter, a 15/100 radar find, BONK's top-holder wallet,
  the fresh radar) and built a static replay twin of the UI into
  `docs/` for GitHub Pages — same renderer, citation chips, chart,
  wallet view and radar table, driven entirely by the recordings in
  `replay-data/`, with a bilingual "replay mode" notice. Chosen by the
  user as the submission's demo link (no hosted backend).

**Inspiration, not a reskin:** the citation architecture (every figure
traceable to a recorded API call) was inspired by the official Long Tail
Builder Kit's `market-agent` recipe, whose pattern we studied and adapted.
All code in this repo is our own, written for a different product (token
due diligence, not a wallet news brief): a different tool set and endpoint
mix, a deterministic rule-based risk scorer, and our own UI. The CoinGecko
TypeScript SDK is used as a regular Apache-2.0 dependency.

## License

MIT (project code). The CoinGecko TypeScript SDK is Apache-2.0 (CoinGecko).
Data: © CoinGecko — "Data by CoinGecko API".
