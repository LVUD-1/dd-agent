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
 *
 * The optional `lang` argument only selects the language of the rule
 * names/details/band (see i18n.ts); statuses, deductions and the score
 * are identical in every language.
 */
import type { GatheredFacts } from './gather.ts';
import {
  bandLabel,
  ruleDetail,
  ruleName,
  type BandKey,
  type Lang,
} from './i18n.ts';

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

export function scoreToken(
  facts: GatheredFacts,
  now = Date.now(),
  lang: Lang = 'en',
): RiskReadout {
  const rules: RuleResult[] = [];
  const { info, pools, topPool } = facts;

  // --- Rule 1: mint authority -------------------------------------------
  // If the mint authority is still live, new supply can be created at will.
  {
    const v = info?.mintAuthority ?? null;
    rules.push({
      id: 'mint-authority',
      name: ruleName(lang, 'mint-authority'),
      status: v === 'no' ? 'pass' : v === 'yes' ? 'fail' : 'unknown',
      detail: ruleDetail.mintAuthority(lang, v),
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 2: freeze authority ------------------------------------------
  // A live freeze authority lets the issuer freeze holders' accounts.
  {
    const v = info?.freezeAuthority ?? null;
    rules.push({
      id: 'freeze-authority',
      name: ruleName(lang, 'freeze-authority'),
      status: v === 'no' ? 'pass' : v === 'yes' ? 'fail' : 'unknown',
      detail: ruleDetail.freezeAuthority(lang, v),
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 3: GT Score ----------------------------------------------------
  {
    const s = info?.gtScore ?? null;
    rules.push({
      id: 'gt-score',
      name: ruleName(lang, 'gt-score'),
      status: s === null ? 'unknown' : s >= 70 ? 'pass' : s >= 45 ? 'warn' : 'fail',
      detail: ruleDetail.gtScore(lang, s),
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 4: liquidity depth ---------------------------------------------
  const totalReserve = pools.reduce((sum, p) => sum + (p.reserveUsd ?? 0), 0);
  {
    rules.push({
      id: 'liquidity-depth',
      name: ruleName(lang, 'liquidity-depth'),
      status:
        pools.length === 0
          ? 'fail'
          : totalReserve >= 1_000_000
            ? 'pass'
            : totalReserve >= 100_000
              ? 'warn'
              : 'fail',
      detail: ruleDetail.liquidityDepth(lang, pools.length, totalReserve),
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 5: liquidity concentration ---------------------------------------
  {
    const topShare =
      topPool && totalReserve > 0 ? (topPool.reserveUsd ?? 0) / totalReserve : null;
    rules.push({
      id: 'liquidity-concentration',
      name: ruleName(lang, 'liquidity-concentration'),
      status:
        topShare === null
          ? 'unknown'
          : pools.length === 1
            ? 'warn'
            : topShare >= 0.95
              ? 'warn'
              : 'pass',
      detail: ruleDetail.liquidityConcentration(lang, topShare, pools.length),
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 6: holder concentration (top 10) ---------------------------------
  {
    const pct = info?.holderDistribution?.top10Pct ?? null;
    rules.push({
      id: 'holder-concentration',
      name: ruleName(lang, 'holder-concentration'),
      status: pct === null ? 'unknown' : pct > 70 ? 'fail' : pct >= 50 ? 'warn' : 'pass',
      detail: ruleDetail.holderConcentration(lang, pct),
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 7: holder count ----------------------------------------------------
  {
    const n = info?.holderCount ?? null;
    rules.push({
      id: 'holder-count',
      name: ruleName(lang, 'holder-count'),
      status: n === null ? 'unknown' : n >= 5000 ? 'pass' : n >= 500 ? 'warn' : 'fail',
      detail: ruleDetail.holderCount(lang, n),
      callIds: cite(facts.infoCallId),
    });
  }

  // --- Rule 8: 24h price stability (top pool) -----------------------------------
  {
    const chg = topPool?.priceChange24hPct ?? null;
    const abs = chg === null ? null : Math.abs(chg);
    rules.push({
      id: 'price-stability-24h',
      name: ruleName(lang, 'price-stability-24h'),
      status: abs === null ? 'unknown' : abs > 50 ? 'fail' : abs >= 15 ? 'warn' : 'pass',
      detail: ruleDetail.priceStability(lang, chg),
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 9: primary pool age ---------------------------------------------------
  {
    const age = ageInDays(topPool?.createdAt ?? null, now);
    rules.push({
      id: 'primary-pool-age',
      name: ruleName(lang, 'primary-pool-age'),
      status: age === null ? 'unknown' : age >= 90 ? 'pass' : age >= 7 ? 'warn' : 'fail',
      detail: ruleDetail.poolAge(lang, age),
      callIds: cite(facts.poolsCallId),
    });
  }

  // --- Rule 10: volume churn -------------------------------------------------------
  {
    const totalVolume = pools.reduce((sum, p) => sum + (p.volume24hUsd ?? 0), 0);
    const ratio = totalReserve > 0 ? totalVolume / totalReserve : null;
    rules.push({
      id: 'volume-churn',
      name: ruleName(lang, 'volume-churn'),
      status: ratio === null ? 'unknown' : ratio > 4 ? 'fail' : ratio >= 1.5 ? 'warn' : 'pass',
      detail: ruleDetail.volumeChurn(lang, ratio),
      callIds: cite(facts.poolsCallId),
    });
  }

  const counts: Record<RuleStatus, number> = { pass: 0, warn: 0, fail: 0, unknown: 0 };
  for (const r of rules) counts[r.status] += 1;
  const score = Math.max(
    0,
    Math.min(100, 100 - FAIL_DEDUCTION * counts.fail - WARN_DEDUCTION * counts.warn),
  );
  const bandKey: BandKey =
    score >= 80
      ? 'lower'
      : score >= 60
        ? 'mixed'
        : score >= 40
          ? 'elevated'
          : 'high';
  return { score, band: bandLabel(lang, bandKey), counts, rules };
}
