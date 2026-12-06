/**
 * Deterministic, rule-based risk readout.
 *
 * Every rule below is a plain function of the gathered facts, cites the API
 * calls its inputs came from, and is published here in full — the score is
 * OUR computation over CoinGecko data, not a CoinGecko field, and the memo
 * labels it as such (per the hackathon kit's rules).
 *
 * Scoring: start at 100. Each FAIL deducts 25, each WARN deducts 10.
 * UNKNOWN (data source did not provide the input) deducts nothing but is
 * listed, so a thin-data token can never look safer than the evidence is.
 */
import type { GatheredFacts } from './gather.ts';

export type RuleStatus = 'pass' | 'warn' | 'fail' | 'unknown';

export interface RuleResult {
  id: string;
  name: string;
  status: RuleStatus;
  detail: string;
  callIds: string[];
}

export interface RiskReadout {
  score: number;
  band: string;
  counts: Record<RuleStatus, number>;
  rules: RuleResult[];
}

const FAIL_DEDUCTION = 25;
const WARN_DEDUCTION = 10;

function cite(...ids: (string | null)[]): string[] {
  return ids.filter((x): x is string => x !== null);
}

function ageInDays(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return (now - t) / 86_400_000;
}

export function scoreToken(facts: GatheredFacts, now = Date.now()): RiskReadout {
  const rules: RuleResult[] = [];
  const { info, pools, topPool } = facts;

  // --- Rule 1: mint authority -------------------------------------------
  // If the mint authority is still live, new supply can be created at will.
  {
    const v = info?.mintAuthority ?? null;
    rules.push({
      id: 'mint-authority',
      name: 'Mint authority',
      status: v === 'no' ? 'pass' : v === 'yes' ? 'fail' : 'unknown',
      detail:
        v === 'no'
          ? 'Mint authority is renounced/absent — supply cannot be inflated by the issuer.'
          : v === 'yes'
            ? 'Mint authority is LIVE — the issuer can mint new supply at any time.'
            : 'Mint authority not reported by the data source.',
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 2: freeze authority ------------------------------------------
  // A live freeze authority lets the issuer freeze holders' accounts.
  {
    const v = info?.freezeAuthority ?? null;
    rules.push({
      id: 'freeze-authority',
      name: 'Freeze authority',
      status: v === 'no' ? 'pass' : v === 'yes' ? 'fail' : 'unknown',
      detail:
        v === 'no'
          ? 'Freeze authority is renounced/absent — holders\' balances cannot be frozen by the issuer.'
          : v === 'yes'
            ? 'Freeze authority is LIVE — the issuer can freeze token accounts.'
            : 'Freeze authority not reported by the data source.',
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 3: GT Score ----------------------------------------------------
  {
    const s = info?.gtScore ?? null;
    rules.push({
      id: 'gt-score',
      name: 'GT Score (CoinGecko trust score)',
      status: s === null ? 'unknown' : s >= 70 ? 'pass' : s >= 45 ? 'warn' : 'fail',
      detail:
        s === null
          ? 'No GT Score available for this token.'
          : `GT Score is ${s.toFixed(1)} / 100 (bands: >=70 pass, 45-70 warn, <45 fail).`,
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 4: liquidity depth ---------------------------------------------
  const totalReserve = pools.reduce((sum, p) => sum + (p.reserveUsd ?? 0), 0);
  {
    rules.push({
      id: 'liquidity-depth',
      name: 'Liquidity depth (sum of reported pools)',
      status:
        pools.length === 0
          ? 'fail'
          : totalReserve >= 1_000_000
            ? 'pass'
            : totalReserve >= 100_000
              ? 'warn'
              : 'fail',
      detail:
        pools.length === 0
          ? 'No pools were reported for this token — there may be no exit liquidity at all.'
          : `Reported pools hold $${Math.round(totalReserve).toLocaleString('en-US')} in total (bands: >=$1M pass, $100K-$1M warn, <$100K fail).`,
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 5: liquidity concentration ---------------------------------------
  {
    const topShare =
      topPool && totalReserve > 0 ? (topPool.reserveUsd ?? 0) / totalReserve : null;
    rules.push({
      id: 'liquidity-concentration',
      name: 'Liquidity concentration (largest pool share)',
      status:
        topShare === null
          ? 'unknown'
          : pools.length === 1
            ? 'warn'
            : topShare >= 0.95
              ? 'warn'
              : 'pass',
      detail:
        topShare === null
          ? 'Cannot compute pool concentration without pool data.'
          : pools.length === 1
            ? 'Only one pool is reported — all liquidity sits in a single market.'
            : `The largest pool holds ${(topShare * 100).toFixed(1)}% of reported liquidity (warn at >=95% or a single pool).`,
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 6: holder concentration (top 10) ---------------------------------
  {
    const pct = info?.holderDistribution?.top10Pct ?? null;
    rules.push({
      id: 'holder-concentration',
      name: 'Holder concentration (top 10 wallets)',
      status: pct === null ? 'unknown' : pct > 70 ? 'fail' : pct >= 50 ? 'warn' : 'pass',
      detail:
        pct === null
          ? 'Holder distribution not reported by the data source.'
          : `Top 10 holders control ${pct.toFixed(1)}% of supply (bands: <50% pass, 50-70% warn, >70% fail).`,
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 7: holder count ----------------------------------------------------
  {
    const n = info?.holderCount ?? null;
    rules.push({
      id: 'holder-count',
      name: 'Holder count',
      status: n === null ? 'unknown' : n >= 5000 ? 'pass' : n >= 500 ? 'warn' : 'fail',
      detail:
        n === null
          ? 'Holder count not reported by the data source.'
          : `${Math.round(n).toLocaleString('en-US')} holders (bands: >=5,000 pass, 500-5,000 warn, <500 fail).`,
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 8: 24h price stability (top pool) -----------------------------------
  {
    const chg = topPool?.priceChange24hPct ?? null;
    const abs = chg === null ? null : Math.abs(chg);
    rules.push({
      id: 'price-stability-24h',
      name: 'Price stability (24h move, largest pool)',
      status: abs === null ? 'unknown' : abs > 50 ? 'fail' : abs >= 15 ? 'warn' : 'pass',
      detail:
        chg === null
          ? 'No 24h price change reported for the largest pool.'
          : `Price moved ${chg >= 0 ? '+' : ''}${chg.toFixed(1)}% in 24h (bands: <15% pass, 15-50% warn, >50% fail).`,
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 9: primary pool age ---------------------------------------------------
  {
    const age = ageInDays(topPool?.createdAt ?? null, now);
    rules.push({
      id: 'primary-pool-age',
      name: 'Primary pool age',
      status: age === null ? 'unknown' : age >= 90 ? 'pass' : age >= 7 ? 'warn' : 'fail',
      detail:
        age === null
          ? 'Pool creation time not reported.'
          : `The largest pool is ${age.toFixed(1)} days old (bands: >=90d pass, 7-90d warn, <7d fail).`,
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 10: volume churn -------------------------------------------------------
  {
    const totalVolume = pools.reduce((sum, p) => sum + (p.volume24hUsd ?? 0), 0);
    const ratio = totalReserve > 0 ? totalVolume / totalReserve : null;
    rules.push({
      id: 'volume-churn',
      name: 'Volume churn (24h volume / liquidity)',
      status: ratio === null ? 'unknown' : ratio > 4 ? 'fail' : ratio >= 1.5 ? 'warn' : 'pass',
      detail:
        ratio === null
          ? 'Cannot compute churn without pool volume and reserve data.'
          : `24h volume is ${ratio.toFixed(2)}x total liquidity (bands: <1.5x pass, 1.5-4x warn, >4x fail — extreme churn can indicate wash trading).`,
      callIds: cite(facts.poolsCallId),
    });
  }

  const counts: Record<RuleStatus, number> = { pass: 0, warn: 0, fail: 0, unknown: 0 };
  for (const r of rules) counts[r.status] += 1;
  const score = Math.max(
    0,
    Math.min(100, 100 - FAIL_DEDUCTION * counts.fail - WARN_DEDUCTION * counts.warn),
  );
  const band =
    score >= 80
      ? 'Lower-risk signals'
      : score >= 60
        ? 'Mixed signals'
        : score >= 40
          ? 'Elevated-risk signals'
          : 'High-risk signals';
  return { score, band, counts, rules };
}
