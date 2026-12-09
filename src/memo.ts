/**
 * Memo composer (deterministic template — no LLM required).
 *
 * Every figure is emitted with its citation id, e.g. `$60.56 [c2]`, and the
 * Sources section at the end resolves each id to the recorded API call
 * (endpoint, params, timestamp, transport). This is the citation mechanism
 * the product is built around: a reader can audit any number in the memo
 * against the exact call that produced it.
 */
import type { GatheredFacts } from './gather.ts';
import type { RiskReadout } from './score.ts';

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

export function renderMemo(facts: GatheredFacts, readout: RiskReadout): string {
  const { core, info } = facts;
  const lines: string[] = [];
  const name = core?.name ?? 'Unknown token';
  const symbol = core?.symbol ?? '?';

  lines.push(`# Due-Diligence Memo — ${name} (${symbol})`);
  lines.push('');
  lines.push(`- **Network:** Solana`);
  lines.push(`- **Mint address:** \`${facts.resolved.address}\``);
  if (core?.coinId) {
    lines.push(
      `- **CoinGecko:** https://www.coingecko.com/en/coins/${core.coinId} · ` +
        `**GeckoTerminal:** https://www.geckoterminal.com/solana/tokens/${facts.resolved.address}`,
    );
  }
  lines.push(`- **Generated:** ${facts.gatheredAt}`);
  if (facts.resolved.via === 'symbol-search') {
    lines.push(
      `- **Resolution:** the query "${facts.query}" was a ticker, resolved to this mint ` +
        `by deepest pool liquidity (see Sources, search call).`,
    );
    if (facts.resolved.ambiguous) {
      lines.push(
        `- **⚠ Ticker ambiguity:** ${facts.resolved.candidates.length} distinct tokens trade ` +
          `under this ticker on Solana. This memo covers the one above; the others were: ` +
          facts.resolved.candidates
            .slice(1, 6)
            .map((c) => `\`${c.address}\``)
            .join(', ') +
          '. Always verify the mint address before trading.',
      );
    }
  }
  lines.push('');
  lines.push(
    `> **Risk readout: ${readout.score}/100 — ${readout.band}** ` +
      `(${readout.counts.pass} pass · ${readout.counts.warn} warn · ` +
      `${readout.counts.fail} fail · ${readout.counts.unknown} unknown). ` +
      `This score is computed by DD Agent from the published rules in \`src/score.ts\` ` +
      `over CoinGecko data; it is not a CoinGecko field and not financial advice.`,
  );
  lines.push('');

  // ---------------------------------------------------------- market snapshot
  lines.push('## Market snapshot');
  lines.push('');
  if (core) {
    lines.push(`- **Price:** ${cite(facts.coreCallId, fmtPrice(core.priceUsd))}`);
    lines.push(`- **24h volume:** ${cite(facts.coreCallId, fmtUsd(core.volume24hUsd))}`);
    lines.push(`- **Market cap:** ${cite(facts.coreCallId, fmtUsd(core.marketCapUsd))}`);
    lines.push(`- **Fully diluted valuation:** ${cite(facts.coreCallId, fmtUsd(core.fdvUsd))}`);
    lines.push(
      `- **Total supply (normalized):** ${cite(facts.coreCallId, fmtInt(core.normalizedTotalSupply))} ${symbol}`,
    );
  } else {
    lines.push('_Token market data could not be fetched (see Sources)._');
  }
  lines.push('');

  // ---------------------------------------------------------- liquidity
  lines.push('## Liquidity');
  lines.push('');
  if (facts.pools.length > 0) {
    const totalReserve = facts.pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
    const totalVolume = facts.pools.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0);
    lines.push(
      `- **Total reported liquidity:** ${cite(facts.poolsCallId, fmtUsdFull(totalReserve))} ` +
        `across ${facts.pools.length} pool(s); **24h pool volume:** ${cite(facts.poolsCallId, fmtUsdFull(totalVolume))}.`,
    );
    lines.push('');
    lines.push('| Pool | DEX | Liquidity | 24h volume | 24h change | Created |');
    lines.push('|---|---|---:|---:|---:|---|');
    for (const p of facts.pools.slice(0, 5)) {
      lines.push(
        `| ${esc(p.name)} | ${esc(p.dexId ?? 'n/a')} | ${fmtUsdFull(p.reserveUsd)} | ` +
          `${fmtUsdFull(p.volume24hUsd)} | ${fmtPct(p.priceChange24hPct, true)} | ` +
          `${p.createdAt ? p.createdAt.slice(0, 10) : 'n/a'} |`,
      );
    }
    lines.push('');
    lines.push(`_Pool figures: [${facts.poolsCallId ?? '—'}] (see Sources)._`);
  } else {
    lines.push('_No pools were reported for this token — exit liquidity may not exist._');
  }
  lines.push('');

  // ---------------------------------------------------------- price history
  lines.push('## Price history (30d)');
  lines.push('');
  if (facts.priceHistory.length >= 2) {
    const pts = facts.priceHistory;
    const first = pts[0] as (typeof pts)[number];
    const last = pts[pts.length - 1] as (typeof pts)[number];
    const changePct = ((last.price - first.price) / first.price) * 100;
    const high = Math.max(...pts.map((p) => p.price));
    const low = Math.min(...pts.map((p) => p.price));
    lines.push(
      `- **Source:** ${cite(facts.priceHistoryCallId, 'aggregated daily prices from CoinGecko market_chart')} ` +
        `(the DEX pool series below it in Sources is the fallback).`,
    );
    lines.push(
      `- **Window:** ${cite(facts.priceHistoryCallId, `${dateOf(first.ts)} → ${dateOf(last.ts)}`)} ` +
        `(${pts.length} daily points)`,
    );
    lines.push(
      `- **Close change over window:** ${cite(facts.priceHistoryCallId, fmtPct(changePct, true))} ` +
        `(${fmtPrice(first.price)} → ${fmtPrice(last.price)})`,
    );
    lines.push(
      `- **Range:** high ${cite(facts.priceHistoryCallId, fmtPrice(high))} · low ${cite(facts.priceHistoryCallId, fmtPrice(low))}`,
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
      `- **Source:** ${cite(facts.ohlcvCallId, 'daily candles of the largest pool')} ` +
        `(aggregated market_chart data was not available for this token).`,
    );
    lines.push(
      `- **Window:** ${cite(facts.ohlcvCallId, `${dateOf(first.ts)} → ${dateOf(last.ts)}`)} ` +
        `(${facts.ohlcv.length} daily candles)`,
    );
    lines.push(
      `- **Close change over window:** ${cite(facts.ohlcvCallId, fmtPct(changePct, true))} ` +
        `(${fmtPrice(first.close)} → ${fmtPrice(last.close)})`,
    );
    lines.push(
      `- **Range:** high ${cite(facts.ohlcvCallId, fmtPrice(high))} · low ${cite(facts.ohlcvCallId, fmtPrice(low))}`,
    );
    lines.push(`- **Average daily volume (this pool):** ${cite(facts.ohlcvCallId, fmtUsd(avgVol))}`);
  } else {
    lines.push('_Insufficient price history was returned (neither aggregated market_chart data nor the largest pool\'s candles had enough points)._');
  }
  lines.push('');

  // ---------------------------------------------------------- holders
  lines.push('## Holder concentration');
  lines.push('');
  if (info?.holderDistribution || info?.holderCount !== null) {
    if (info?.holderCount !== null && info?.holderCount !== undefined) {
      lines.push(`- **Holder count:** ${cite(facts.infoCallId, fmtInt(info.holderCount))}`);
    }
    const d = info?.holderDistribution;
    if (d) {
      lines.push(
        `- **Top 10 holders:** ${cite(facts.infoCallId, fmtPct(d.top10Pct))} of supply · ` +
          `**11–20:** ${fmtPct(d.pct11to20)} · **21–40:** ${fmtPct(d.pct21to40)} · ` +
          `**rest:** ${fmtPct(d.restPct)}` +
          (d.lastUpdated ? ` (distribution as of ${d.lastUpdated})` : ''),
      );
    }
  } else {
    lines.push('_Holder distribution was not reported by the data source._');
  }
  // Analyst-only detail
  const an = facts.analyst;
  if (an.status === 'needs-key') {
    lines.push(
      `- _Top-holder list, holder-count history and top-trader detail require a working CoinGecko ` +
        `Analyst-plan key and were not fetched in this run (feature-flagged; see README).` +
        (an.note ? ` Reason: ${an.note}` : '') +
        `_`,
    );
  } else if (an.status === 'ok') {
    if (an.topHolders && an.topHolders.length > 0) {
      lines.push('');
      lines.push('**Top holders (Analyst data):**');
      lines.push('');
      lines.push('| Wallet | Label | % of supply |');
      lines.push('|---|---|---:|');
      for (const h of an.topHolders.slice(0, 10)) {
        lines.push(
          `| \`${h.address}\` | ${esc(h.label ?? '—')} | ${fmtPct(h.percentage)} |`,
        );
      }
      lines.push('');
      lines.push(`_Top holders: [${an.topHoldersCallId ?? '—'}] (see Sources)._`);
    } else {
      lines.push('- _Top-holder list (Analyst) was requested but returned no data in this run (see Sources)._');
    }
    if (an.holdersChart && an.holdersChart.points > 0) {
      lines.push(
        `- **Holder count, 30d (Analyst):** ${cite(an.holdersChartCallId, `${fmtInt(an.holdersChart.first)} → ${fmtInt(an.holdersChart.last)}`)} over ${an.holdersChart.points} points.`,
      );
    } else {
      lines.push('- _Holder-count history (Analyst) was requested but returned no data in this run (see Sources)._');
    }
    if (an.topTraders) {
      lines.push(
        `- **Top traders tracked (Analyst, Beta):** ${cite(an.topTradersCallId, String(an.topTraders.count))}.`,
      );
    } else {
      lines.push('- _Top-trader detail (Analyst, Beta) was requested but returned no data in this run (see Sources)._');
    }
  } else {
    lines.push('- _Analyst-plan calls were attempted but returned no usable data (see Sources)._');
  }
  lines.push('');

  // ---------------------------------------------------------- safety flags
  lines.push('## Safety flags');
  lines.push('');
  if (info) {
    lines.push(
      `- **GT Score:** ${cite(facts.infoCallId, info.gtScore !== null ? `${info.gtScore.toFixed(1)} / 100` : 'n/a')}` +
        (info.gtScoreDetails
          ? ` (pool ${info.gtScoreDetails['pool'] ?? 'n/a'} · transactions ${info.gtScoreDetails['transaction'] ?? 'n/a'} · holders ${info.gtScoreDetails['holders'] ?? 'n/a'} · info ${info.gtScoreDetails['info'] ?? 'n/a'} · creation ${info.gtScoreDetails['creation'] ?? 'n/a'})`
          : ''),
    );
    lines.push(
      `- **Mint authority:** ${cite(facts.infoCallId, info.mintAuthority ?? 'not reported')} ` +
        (info.mintAuthority === 'yes'
          ? '— ⚠ LIVE: new supply can be minted.'
          : info.mintAuthority === 'no'
            ? '— renounced/absent.'
            : ''),
    );
    lines.push(
      `- **Freeze authority:** ${cite(facts.infoCallId, info.freezeAuthority ?? 'not reported')} ` +
        (info.freezeAuthority === 'yes'
          ? '— ⚠ LIVE: token accounts can be frozen.'
          : info.freezeAuthority === 'no'
            ? '— renounced/absent.'
            : ''),
    );
    lines.push(
      `- **Honeypot check:** ${cite(facts.infoCallId, info.isHoneypot ?? 'not reported')} ` +
        '(note: honeypot simulation is not supported for Solana tokens; authority and distribution checks above are the operative safety read).',
    );
    if (info.websites.length > 0) {
      lines.push(`- **Websites:** ${info.websites.map((w) => cite(facts.infoCallId, w)).join(', ')}`);
    }
    if (info.twitterHandle) {
      lines.push(`- **X / Twitter:** ${cite(facts.infoCallId, `https://x.com/${info.twitterHandle}`)}`);
    }
  } else {
    lines.push('_Token info (safety data) could not be fetched (see Sources)._');
  }
  lines.push('');

  // ---------------------------------------------------------- trading activity
  lines.push('## Trading activity');
  lines.push('');
  if (facts.trades) {
    lines.push(
      `- **Recent trades sample:** ${cite(facts.tradesCallId, `${facts.trades.count} trades`)} ` +
        `(${facts.trades.buyCount} buys / ${facts.trades.sellCount} sells), ` +
        `sample volume ${cite(facts.tradesCallId, fmtUsdFull(facts.trades.volumeUsd))}, ` +
        `largest single trade ${cite(facts.tradesCallId, fmtUsdFull(facts.trades.largestTradeUsd))}.`,
    );
  } else if (facts.topPool?.txns24h) {
    const t = facts.topPool.txns24h;
    lines.push(
      `- **Largest pool, last 24h:** ${cite(facts.poolsCallId, `${fmtInt(t.buys)} buys / ${fmtInt(t.sells)} sells`)} ` +
        `by ${cite(facts.poolsCallId, `${fmtInt(t.buyers)} buyers / ${fmtInt(t.sellers)} sellers`)}.`,
    );
  } else {
    lines.push('_No trading activity data was returned._');
  }
  lines.push('');

  // ---------------------------------------------------------- comparables
  lines.push('## Comparables (same category)');
  lines.push('');
  {
    const comp = facts.comparables;
    if (comp.status === 'ok' && comp.category) {
      const others = comp.categories
        .filter((c) => c.name !== comp.category?.name)
        .map((c) => c.name);
      lines.push(
        `- **Category:** ${cite(comp.categoriesCallId, comp.category.name)}` +
          (comp.categoryMarketCapUsd !== null
            ? ` (total category market cap ${cite(comp.categoryDataCallId, fmtUsd(comp.categoryMarketCapUsd))})`
            : '') +
          (others.length > 0
            ? ` — chosen as the narrowest of the ${comp.categories.length} categories CoinGecko lists for this token (smallest positive category market cap; the others: ${others.join(', ')})`
            : '') +
          '.',
      );
      lines.push(
        `- **Peers by market cap** ${cite(comp.marketsCallId, `(top ${comp.tokens.length} of the category)`)}:`,
      );
      lines.push('');
      lines.push('| Token | Market cap | 24h change |');
      lines.push('|---|---:|---:|');
      for (const t of comp.tokens.slice(0, 8)) {
        const isSubject = core?.coinId !== null && t.coinId === core?.coinId;
        const label = `${esc(t.name)} (${esc(t.symbol)})${isSubject ? ' ◆ this token' : ''}`;
        lines.push(
          `| ${label} | ${fmtUsd(t.marketCapUsd)} | ${fmtPct(t.priceChange24hPct, true)} |`,
        );
      }
      lines.push('');
      lines.push(`_Peer figures: [${comp.marketsCallId ?? '—'}] (see Sources)._`);
    } else {
      lines.push(`_${comp.note ?? 'Category comparables are unavailable for this token.'}_`);
    }
  }
  lines.push('');

  // ---------------------------------------------------------- risk readout
  lines.push('## Risk readout (rule by rule)');
  lines.push('');
  lines.push('| Rule | Result | Evidence |');
  lines.push('|---|---|---|');
  const badge: Record<string, string> = {
    pass: '✅ PASS',
    warn: '⚠️ WARN',
    fail: '🛑 FAIL',
    unknown: '❔ UNKNOWN',
  };
  for (const r of readout.rules) {
    const cites = r.callIds.map((id) => `[${id}]`).join(' ');
    lines.push(`| ${esc(r.name)} | ${badge[r.status] ?? r.status} | ${esc(r.detail)} ${cites} |`);
  }
  lines.push('');
  const fixable = readout.rules.filter((r) => r.status === 'fail' || r.status === 'warn');
  if (fixable.length > 0) {
    lines.push('**What would change this read:**');
    for (const r of fixable) {
      const stake = r.status === 'fail' ? 25 : 10;
      lines.push(`- Resolving "${r.name}" would add up to ${stake} points.`);
    }
    lines.push('');
  }

  // ---------------------------------------------------------- sources
  lines.push('## Sources — the calls behind every figure');
  lines.push('');
  for (const call of facts.calls) {
    const params = Object.entries(call.params)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const status = call.ok
      ? 'OK'
      : `FAILED${call.status ? ` (HTTP ${call.status})` : ''}${call.note ? ` — ${call.note}` : ''}`;
    lines.push(
      `- **[${call.id}]** \`${call.endpoint}\`${params ? ` — params: ${params}` : ''} — ` +
        `fetched ${call.fetchedAt} via ${call.via} — ${status}`,
    );
  }
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(
    '_Data by CoinGecko API. Onchain data is served by CoinGecko\'s /onchain endpoints; ' +
      'when no API key is configured this build reads the same dataset through the ' +
      'GeckoTerminal public API, and each source line above states which transport served it. ' +
      'The risk score is DD Agent\'s own deterministic computation over that data ' +
      '(rules published in `src/score.ts`), not a CoinGecko field. ' +
      'This memo is research tooling, not financial advice._',
  );
  lines.push('');
  return lines.join('\n');
}
