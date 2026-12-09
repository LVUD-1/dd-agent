/**
 * Normalized data shapes for the due-diligence pipeline.
 *
 * Raw API responses (CoinGecko /onchain/* and the GeckoTerminal public API,
 * which serves the same JSON:API dataset) are converted into these shapes by
 * the normalizers in tools.ts. Everything downstream (gather, score, memo)
 * only ever sees these types, so a figure in the memo can always be traced
 * back to exactly one recorded API call.
 */

export interface TokenCore {
  address: string;
  name: string;
  symbol: string;
  decimals: number | null;
  imageUrl: string | null;
  /** CoinGecko coin id, when the token is listed there (e.g. "bonk"). */
  coinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  normalizedTotalSupply: number | null;
}

export interface HolderDistribution {
  top10Pct: number | null;
  pct11to20: number | null;
  pct21to40: number | null;
  restPct: number | null;
  lastUpdated: string | null;
}

export interface TokenInfo {
  gtScore: number | null;
  gtScoreDetails: Record<string, number> | null;
  gtVerified: boolean | null;
  holderCount: number | null;
  holderDistribution: HolderDistribution | null;
  /** "yes" = authority still live (risk), "no" = renounced/absent. */
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isHoneypot: string | null;
  websites: string[];
  twitterHandle: string | null;
  description: string | null;
}

export interface PoolTxns {
  buys: number | null;
  sells: number | null;
  buyers: number | null;
  sellers: number | null;
}

export interface Pool {
  address: string;
  name: string;
  dexId: string | null;
  /** Mint address of the pool's base token (from relationships), if present. */
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  createdAt: string | null;
  txns24h: PoolTxns | null;
}

export interface OhlcvDay {
  /** Unix seconds, start of the UTC day. */
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface TopHolder {
  address: string;
  label: string | null;
  /** Percentage of total supply held, 0-100. */
  percentage: number | null;
  amount: string | null;
}

export interface RecentTradesSummary {
  count: number;
  buyCount: number;
  sellCount: number;
  volumeUsd: number;
  largestTradeUsd: number | null;
}

/** One daily price point from CoinGecko's aggregated market_chart data. */
export interface PricePoint {
  /** Unix seconds, start of the UTC day. */
  ts: number;
  price: number;
}

/** A CoinGecko category as reported for a coin (id may need list lookup). */
export interface CoinCategory {
  /** Category id (slug) used by /coins/markets?category=…, when known. */
  id: string | null;
  name: string;
}

/** One row of a category comparables table (from /coins/markets). */
export interface ComparableToken {
  coinId: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
}

/** One token holding of a wallet (from the wallet balances endpoint). */
export interface WalletHolding {
  tokenAddress: string;
  symbol: string;
  name: string;
  /** Human-readable token amount (already decimal-adjusted upstream). */
  balance: number | null;
  priceUsd: number | null;
  valueUsd: number | null;
}

/** Wallet-level PnL totals (from the wallet PnL endpoint). */
export interface WalletPnl {
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  tokensTraded: number | null;
}

/** Parse an API numeric field (the APIs return numbers as strings). */
export function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Read a dotted path out of an unknown JSON value, defensively. */
export function dig(value: unknown, path: string[]): unknown {
  let cur: unknown = value;
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}
