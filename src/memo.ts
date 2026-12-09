/**
 * Memo composer (deterministic template — no LLM required).
 *
 * Every figure is emitted with its citation id, e.g. `$60.56 [c2]`, and the
 * Sources section at the end resolves each id to the recorded API call
 * (endpoint, params, timestamp, transport). This is the citation mechanism
 * the product is built around: a reader can audit any number in the memo
 * against the exact call that produced it.
 *
 * The optional `lang` argument ('en' default, 'zh' for Simplified Chinese)
 * selects the prose from i18n.ts. Figures, citations, addresses, endpoint
 * strings and token names are identical in both languages — only the
 * surrounding text changes.
 */
import type { GatheredFacts } from './gather.ts';
import {
  localizeAnalystReason,
  localizeComparablesNote,
  localizeVia,
  memoStrings,
  type Lang,
} from './i18n.ts';
import type { RiskReadout } from './score.ts';
import { renderSummary } from './summary.ts';

const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 2,
});
const fullUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
const priceUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 5,
});
const intFmt = new Intl.NumberFormat('en-US');

export function fmtUsd(v: number | null): string {
  return v === null ? 'n/a' : compactUsd.format(v);
}
export function fmtUsdFull(v: number | null): string {
  return v === null ? 'n/a' : fullUsd.format(v);
}
export function fmtPrice(v: number | null): string {
  return v === null ? 'n/a' : priceUsd.format(v);
}
export function fmtInt(v: number | null): string {
  return v === null ? 'n/a' : intFmt.format(Math.round(v));
}
export function fmtPct(v: number | null, signed = false): string {
  if (v === null) return 'n/a';
  const s = v.toFixed(1);
  return `${signed && v > 0 ? '+' : ''}${s}%`;
}

function cite(callId: string | null, text: string): string {
  return callId ? `${text} [${callId}]` : text;
}

function esc(text: string): string {
  return text.replace(/\|/g, '/');
}

function dateOf(tsSeconds: number): string {
  return new Date(tsSeconds * 1000).toISOString().slice(0, 10);
}

export function renderMemo(
  facts: GatheredFacts,
  readout: RiskReadout,
  lang: Lang = 'en',
): string {
  const S = memoStrings(lang);
  const lbl = (text: string): string => `**${text}${S.colon}**`;
  const { core, info } = facts;
  const lines: string[] = [];
  const name = core?.name ?? S.unknownToken;
  const symbol = core?.symbol ?? '?';

  lines.push(`# ${S.titlePrefix} — ${name} (${symbol})`);
  lines.push('');
  lines.push(`- ${lbl(S.network)} Solana`);
  lines.push(`- ${lbl(S.mintAddress)} \`${facts.resolved.address}\``);
  if (core?.coinId) {
    lines.push(
      `- **CoinGecko:** https://www.coingecko.com/en/coins/${core.coinId} · ` +
        `**GeckoTerminal:** https://www.geckoterminal.com/solana/tokens/${facts.resolved.address}`,
    );
  }
  lines.push(`- ${lbl(S.generated)} ${facts.gatheredAt}`);
  if (facts.resolved.via === 'symbol-search') {
    lines.push(`- ${lbl(S.resolutionLabel)} ${S.resolutionText(facts.query)}`);
    if (facts.resolved.ambiguous) {
      lines.push(
        `- ${lbl(S.ambiguityLabel)} ` +
          S.ambiguityText(
            facts.resolved.candidates.length,
            facts.resolved.candidates
              .slice(1, 6)
              .map((c) => `\`${c.address}\``)
              .join(', '),
          ),
      );
    }
  }
  lines.push('');
  lines.push(S.banner(readout.score, readout.band, readout.counts));
  lines.push('');
  lines.push(renderSummary(facts, readout, lang));
  lines.push('');

  // ---------------------------------------------------------- market snapshot
  lines.push(`## ${S.marketSnapshot}`);
  lines.push('');
  if (core) {
    lines.push(`- ${lbl(S.price)} ${cite(facts.coreCallId, fmtPrice(core.priceUsd))}`);
    lines.push(`- ${lbl(S.volume24h)} ${cite(facts.coreCallId, fmtUsd(core.volume24hUsd))}`);
    lines.push(`- ${lbl(S.marketCap)} ${cite(facts.coreCallId, fmtUsd(core.marketCapUsd))}`);
    lines.push(`- ${lbl(S.fdv)} ${cite(facts.coreCallId, fmtUsd(core.fdvUsd))}`);
    lines.push(
      `- ${lbl(S.totalSupply)} ${cite(facts.coreCallId, fmtInt(core.normalizedTotalSupply))} ${symbol}`,
    );
  } else {
    lines.push(S.marketDataMissing);
  }
  lines.push('');

  // ---------------------------------------------------------- liquidity
  lines.push(`## ${S.liquidity}`);
  lines.push('');
  if (facts.pools.length > 0) {
    const totalReserve = facts.pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
    const totalVolume = facts.pools.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0);
    lines.push(
      S.totalLiquidity(
        cite(facts.poolsCallId, fmtUsdFull(totalReserve)),
        facts.pools.length,
        cite(facts.poolsCallId, fmtUsdFull(totalVolume)),
      ),
    );
    lines.push('');
    lines.push(S.poolTableHeader);
    lines.push('|---|---|---:|---:|---:|---|');
    for (const p of facts.pools.slice(0, 5)) {
      lines.push(
        `| ${esc(p.name)} | ${esc(p.dexId ?? 'n/a')} | ${fmtUsdFull(p.reserveUsd)} | ` +
          `${fmtUsdFull(p.volume24hUsd)} | ${fmtPct(p.priceChange24hPct, true)} | ` +
          `${p.createdAt ? p.createdAt.slice(0, 10) : 'n/a'} |`,
      );
    }
    lines.push('');
    lines.push(S.poolFiguresNote(facts.poolsCallId ?? '—'));
  } else {
    lines.push(S.noPools);
  }
  lines.push('');

  // ---------------------------------------------------------- price history
  lines.push(`## ${S.priceHistory}`);
  lines.push('');
  if (facts.priceHistory.length >= 2) {
    const pts = facts.priceHistory;
    const first = pts[0] as (typeof pts)[number];
    const last = pts[pts.length - 1] as (typeof pts)[number];
    const changePct = ((last.price - first.price) / first.price) * 100;
    const high = Math.max(...pts.map((p) => p.price));
    const low = Math.min(...pts.map((p) => p.price));
    lines.push(
      `- ${lbl(S.sourceLabel)} ${cite(facts.priceHistoryCallId, S.historySourceChart)}${S.historySourceChartSuffix}`,
    );
    lines.push(
      `- ${lbl(S.window)} ${cite(facts.priceHistoryCallId, `${dateOf(first.ts)} → ${dateOf(last.ts)}`)}${S.dailyPoints(pts.length)}`,
    );
    lines.push(
      `- ${lbl(S.closeChange)} ${cite(facts.priceHistoryCallId, fmtPct(changePct, true))} ` +
        `(${fmtPrice(first.price)} → ${fmtPrice(last.price)})`,
    );
    lines.push(
      `- ${lbl(S.rangeLabel)} ${S.rangeValue(cite(facts.priceHistoryCallId, fmtPrice(high)), cite(facts.priceHistoryCallId, fmtPrice(low)))}`,
    );
  } else if (facts.ohlcv.length >= 2) {
    const first = facts.ohlcv[0] as (typeof facts.ohlcv)[number];
    const last = facts.ohlcv[facts.ohlcv.length - 1] as (typeof facts.ohlcv)[number];
    const changePct = ((last.close - first.close) / first.close) * 100;
    const high = Math.max(...facts.ohlcv.map((d) => d.high));
    const low = Math.min(...facts.ohlcv.map((d) => d.low));
    const avgVol =
      facts.ohlcv.reduce((s, d) => s + d.volumeUsd, 0) / facts.ohlcv.length;
    lines.push(
      `- ${lbl(S.sourceLabel)} ${cite(facts.ohlcvCallId, S.historySourceOhlcv)}${S.historySourceOhlcvSuffix}`,
    );
    lines.push(
      `- ${lbl(S.window)} ${cite(facts.ohlcvCallId, `${dateOf(first.ts)} → ${dateOf(last.ts)}`)}${S.dailyCandles(facts.ohlcv.length)}`,
    );
    lines.push(
      `- ${lbl(S.closeChange)} ${cite(facts.ohlcvCallId, fmtPct(changePct, true))} ` +
        `(${fmtPrice(first.close)} → ${fmtPrice(last.close)})`,
    );
    lines.push(
      `- ${lbl(S.rangeLabel)} ${S.rangeValue(cite(facts.ohlcvCallId, fmtPrice(high)), cite(facts.ohlcvCallId, fmtPrice(low)))}`,
    );
    lines.push(`- ${lbl(S.avgDailyVolume)} ${cite(facts.ohlcvCallId, fmtUsd(avgVol))}`);
  } else {
    lines.push(S.historyInsufficient);
  }
  lines.push('');

  // ---------------------------------------------------------- holders
  lines.push(`## ${S.holderConcentration}`);
  lines.push('');
  if (info?.holderDistribution || info?.holderCount !== null) {
    if (info?.holderCount !== null && info?.holderCount !== undefined) {
      lines.push(`- ${lbl(S.holderCount)} ${cite(facts.infoCallId, fmtInt(info.holderCount))}`);
    }
    const d = info?.holderDistribution;
    if (d) {
      lines.push(
        S.top10Line(
          cite(facts.infoCallId, fmtPct(d.top10Pct)),
          fmtPct(d.pct11to20),
          fmtPct(d.pct21to40),
          fmtPct(d.restPct),
          d.lastUpdated ? S.distributionAsOf(d.lastUpdated) : '',
        ),
      );
    }
  } else {
    lines.push(S.holderDistMissing);
  }
  // Analyst-only detail
  const an = facts.analyst;
  if (an.status === 'needs-key') {
    lines.push(
      `- _${S.analystNeedsKey}` +
        (an.note ? S.reasonJoiner(localizeAnalystReason(an.note, lang)) : '') +
        `_`,
    );
  } else if (an.status === 'ok') {
    if (an.topHolders && an.topHolders.length > 0) {
      lines.push('');
      lines.push(`**${S.topHoldersTitle}${S.colon}**`);
      lines.push('');
      lines.push(S.topHoldersHeader);
      lines.push('|---|---|---:|');
      for (const h of an.topHolders.slice(0, 10)) {
        lines.push(
          `| \`${h.address}\` | ${esc(h.label ?? '—')} | ${fmtPct(h.percentage)} |`,
        );
      }
      lines.push('');
      lines.push(S.topHoldersNote(an.topHoldersCallId ?? '—'));
    } else {
      lines.push(S.topHoldersNoData);
    }
    if (an.holdersChart && an.holdersChart.points > 0) {
      lines.push(
        S.holdersChartLine(
          cite(
            an.holdersChartCallId,
            `${fmtInt(an.holdersChart.first)} → ${fmtInt(an.holdersChart.last)}`,
          ),
          an.holdersChart.points,
        ),
      );
    } else {
      lines.push(S.holdersChartNoData);
    }
    if (an.topTraders) {
      lines.push(
        `- ${lbl(S.topTradersLine)} ${cite(an.topTradersCallId, String(an.topTraders.count))}${S.sentenceEnd}`,
      );
    } else {
      lines.push(S.topTradersNoData);
    }
  } else {
    lines.push(S.analystFailed);
  }
  lines.push('');

  // ---------------------------------------------------------- safety flags
  lines.push(`## ${S.safetyFlags}`);
  lines.push('');
  if (info) {
    const det = info.gtScoreDetails;
    let gtSuffix = '';
    if (det) {
      gtSuffix = S.gtDetailLabels
        ? `（${S.gtDetailLabels['pool']} ${det['pool'] ?? 'n/a'} · ${S.gtDetailLabels['transaction']} ${det['transaction'] ?? 'n/a'} · ${S.gtDetailLabels['holders']} ${det['holders'] ?? 'n/a'} · ${S.gtDetailLabels['info']} ${det['info'] ?? 'n/a'} · ${S.gtDetailLabels['creation']} ${det['creation'] ?? 'n/a'}）`
        : ` (pool ${det['pool'] ?? 'n/a'} · transactions ${det['transaction'] ?? 'n/a'} · holders ${det['holders'] ?? 'n/a'} · info ${det['info'] ?? 'n/a'} · creation ${det['creation'] ?? 'n/a'})`;
    }
    lines.push(
      `- ${lbl(S.gtScoreLabel)} ${cite(facts.infoCallId, info.gtScore !== null ? `${info.gtScore.toFixed(1)} / 100` : 'n/a')}${gtSuffix}`,
    );
    lines.push(
      `- ${lbl(S.mintAuthority)} ${cite(facts.infoCallId, S.authorityValue(info.mintAuthority))} ` +
        (info.mintAuthority === 'yes'
          ? S.mintLive
          : info.mintAuthority === 'no'
            ? S.mintRenounced
            : ''),
    );
    lines.push(
      `- ${lbl(S.freezeAuthority)} ${cite(facts.infoCallId, S.authorityValue(info.freezeAuthority))} ` +
        (info.freezeAuthority === 'yes'
          ? S.freezeLive
          : info.freezeAuthority === 'no'
            ? S.freezeRenounced
            : ''),
    );
    lines.push(
      `- ${lbl(S.honeypot)} ${cite(facts.infoCallId, S.honeypotValue(info.isHoneypot))} ` +
        S.honeypotNote,
    );
    if (info.websites.length > 0) {
      lines.push(`- ${lbl(S.websites)} ${info.websites.map((w) => cite(facts.infoCallId, w)).join(', ')}`);
    }
    if (info.twitterHandle) {
      lines.push(`- **X / Twitter:** ${cite(facts.infoCallId, `https://x.com/${info.twitterHandle}`)}`);
    }
  } else {
    lines.push(S.infoMissing);
  }
  lines.push('');

  // ---------------------------------------------------------- trading activity
  lines.push(`## ${S.tradingActivity}`);
  lines.push('');
  if (facts.trades) {
    lines.push(
      S.recentTradesLine(
        cite(facts.tradesCallId, S.tradesCountText(facts.trades.count)),
        S.tradesBreakdown(facts.trades.buyCount, facts.trades.sellCount),
        cite(facts.tradesCallId, fmtUsdFull(facts.trades.volumeUsd)),
        cite(facts.tradesCallId, fmtUsdFull(facts.trades.largestTradeUsd)),
      ),
    );
  } else if (facts.topPool?.txns24h) {
    const t = facts.topPool.txns24h;
    lines.push(
      S.topPoolLine(
        cite(facts.poolsCallId, S.buysSellsText(fmtInt(t.buys), fmtInt(t.sells))),
        cite(facts.poolsCallId, S.buyersSellersText(fmtInt(t.buyers), fmtInt(t.sellers))),
      ),
    );
  } else {
    lines.push(S.noTrading);
  }
  lines.push('');

  // ---------------------------------------------------------- comparables
  lines.push(`## ${S.comparables}`);
  lines.push('');
  {
    const comp = facts.comparables;
    if (comp.status === 'ok' && comp.category) {
      const others = comp.categories
        .filter((c) => c.name !== comp.category?.name)
        .map((c) => c.name);
      lines.push(
        `- ${lbl(S.categoryLabel)} ${cite(comp.categoriesCallId, comp.category.name)}` +
          (comp.categoryMarketCapUsd !== null
            ? S.categoryCapSuffix(cite(comp.categoryDataCallId, fmtUsd(comp.categoryMarketCapUsd)))
            : '') +
          (others.length > 0
            ? S.categoryChosenSuffix(comp.categories.length, others.join(', '))
            : '') +
          S.sentenceEnd,
      );
      lines.push(S.peersLine(cite(comp.marketsCallId, S.peersTop(comp.tokens.length))));
      lines.push('');
      lines.push(S.peersHeader);
      lines.push('|---|---:|---:|');
      for (const t of comp.tokens.slice(0, 8)) {
        const isSubject = core?.coinId !== null && t.coinId === core?.coinId;
        const label = `${esc(t.name)} (${esc(t.symbol)})${isSubject ? S.thisToken : ''}`;
        lines.push(
          `| ${label} | ${fmtUsd(t.marketCapUsd)} | ${fmtPct(t.priceChange24hPct, true)} |`,
        );
      }
      lines.push('');
      lines.push(S.peerFiguresNote(comp.marketsCallId ?? '—'));
    } else {
      lines.push(`_${localizeComparablesNote(comp.note ?? S.comparablesDefaultNote, lang)}_`);
    }
  }
  lines.push('');

  // ---------------------------------------------------------- risk readout
  lines.push(`## ${S.riskReadout}`);
  lines.push('');
  lines.push(S.riskTableHeader);
  lines.push('|---|---|---|');
  for (const r of readout.rules) {
    const cites = r.callIds.map((id) => `[${id}]`).join(' ');
    lines.push(`| ${esc(r.name)} | ${S.badges[r.status] ?? r.status} | ${esc(r.detail)} ${cites} |`);
  }
  lines.push('');
  const fixable = readout.rules.filter((r) => r.status === 'fail' || r.status === 'warn');
  if (fixable.length > 0) {
    lines.push(`**${S.whatWouldChange}**`);
    for (const r of fixable) {
      const stake = r.status === 'fail' ? 25 : 10;
      lines.push(S.resolvingLine(r.name, stake));
    }
    lines.push('');
  }

  // ---------------------------------------------------------- sources
  lines.push(`## ${S.sources}`);
  lines.push('');
  for (const call of facts.calls) {
    const params = Object.entries(call.params)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const status = call.ok
      ? S.statusOk
      : S.statusFailed(call.status, call.note);
    lines.push(
      `- **[${call.id}]** ` +
        S.sourceLine(
          call.endpoint,
          params,
          call.fetchedAt,
          localizeVia(call.via, lang),
          status,
        ),
    );
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(S.footer);
  lines.push('');
  return lines.join('\n');
}
