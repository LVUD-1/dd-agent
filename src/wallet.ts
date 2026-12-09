/**
 * Wallet due diligence （钱包尽调）: the second mode of DD Agent.
 *
 * Input: a Solana wallet address. Output: a wallet memo in the same cited
 * style as the token memo — token balances with USD values from the
 * CoinGecko onchain wallet-balances endpoint, a holdings-concentration
 * read computed from those cited figures, and a PnL section that either
 * shows the wallet-PnL endpoint's totals or states plainly that PnL is
 * not available for this wallet on the current plan/key. PnL is never
 * reconstructed from balances or otherwise fabricated.
 */
import type { Lang } from './i18n.ts';
import { fmtInt, fmtPrice, fmtUsd, fmtUsdFull } from './memo.ts';
import { looksLikeAddress } from './resolve.ts';
import { ToolRegistry, type CallRecord } from './tools.ts';
import type { WalletHolding, WalletPnl } from './types.ts';

export interface WalletFacts {
  address: string;
  holdings: WalletHolding[];
  /** Total portfolio value as reported by the balances endpoint. */
  totalValueUsd: number | null;
  /** Sum of the returned holdings' values (cross-check / fallback total). */
  computedTotalUsd: number;
  totalHoldings: number | null;
  balancesCallId: string | null;
  balancesStatus: 'ok' | 'needs-key' | 'failed';
  balancesNote: string | null;
  pnl: WalletPnl | null;
  pnlCallId: string | null;
  pnlStatus: 'ok' | 'needs-key' | 'failed';
  pnlNote: string | null;
  calls: CallRecord[];
  gatheredAt: string;
}

export async function gatherWallet(
  registry: ToolRegistry,
  walletAddress: string,
): Promise<WalletFacts> {
  const address = walletAddress.trim();
  if (!looksLikeAddress(address)) {
    throw new Error(
      `"${walletAddress}" does not look like a Solana wallet address ` +
        '(base58, 32–44 characters). Wallet mode takes a wallet address, ' +
        'not a ticker — use token mode for tickers.',
    );
  }
  const balances = await registry.walletBalances(address);
  const pnl = await registry.walletPnl(address);
  const holdings = balances.data?.holdings ?? [];
  const computedTotalUsd = holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  return {
    address,
    holdings,
    totalValueUsd: balances.data?.totalValueUsd ?? null,
    computedTotalUsd,
    totalHoldings: balances.data?.totalHoldings ?? null,
    balancesCallId: balances.call?.ok ? balances.call.id : null,
    balancesStatus: balances.unavailable
      ? 'needs-key'
      : balances.data
        ? 'ok'
        : 'failed',
    balancesNote: balances.unavailable,
    pnl: pnl.data,
    pnlCallId: pnl.call?.ok ? pnl.call.id : null,
    pnlStatus: pnl.unavailable ? 'needs-key' : pnl.data ? 'ok' : 'failed',
    pnlNote: pnl.unavailable,
    calls: registry.calls,
    gatheredAt: new Date().toISOString(),
  };
}

// ------------------------------------------------------------ strings

const STR = {
  en: {
    title: 'Wallet Due-Diligence Memo',
    network: 'Network',
    wallet: 'Wallet address',
    generated: 'Generated',
    snapshot: 'Portfolio snapshot',
    totalValue: 'Total value',
    acrossHoldings: (n: string) => `across ${n} holding(s)`,
    holdingsTitle: 'Holdings (by value)',
    holdingsHeader: '| Token | Balance | Price | Value | Share |',
    holdingsNote: (id: string) => `_Holding figures: [${id}] (see Sources)._`,
    moreHoldings: (n: number) => `_…and ${n} smaller holding(s) not shown._`,
    noHoldings: '_The balances endpoint returned no holdings for this wallet on Solana._',
    balancesUnavailable: (note: string | null) =>
      `_Wallet balances were not fetched in this run${note ? ` — ${note}` : ''} (see Sources)._`,
    concentration: 'Concentration read',
    largestLine: (sym: string, value: string, share: string, id: string) =>
      `- **Largest holding:** ${sym} at ${value} — ${share} of portfolio value [${id}].`,
    top3Line: (share: string, id: string) =>
      `- **Top 3 holdings:** ${share} of portfolio value combined [${id}].`,
    concentratedNote:
      '_A single holding above 50% of portfolio value means this wallet\'s fate is that one token\'s fate; the read above is DD Agent\'s arithmetic over the cited balances, not a CoinGecko field._',
    pnlTitle: 'Profit & loss (all-time, Solana)',
    realized: 'Realized PnL',
    unrealized: 'Unrealized PnL',
    tokensTraded: 'Tokens traded',
    pnlUnavailable:
      '_PnL is not available for this wallet on the current CoinGecko plan/key — the wallet PnL call returned no data (see Sources). Balances and the concentration read above are unaffected. PnL is never reconstructed from balances._',
    pnlNeedsKey: (note: string | null) =>
      `_PnL was not fetched in this run${note ? ` — ${note}` : ''} (see Sources)._`,
    sources: 'Sources — the calls behind every figure',
    footer:
      '_Data by CoinGecko API (onchain wallet endpoints). The concentration read is DD Agent\'s own arithmetic over that data, not a CoinGecko field. This memo is research tooling, not financial advice._',
  },
  zh: {
    title: '钱包尽职调查备忘录',
    network: '网络',
    wallet: '钱包地址',
    generated: '生成时间',
    snapshot: '持仓概况',
    totalValue: '总价值',
    acrossHoldings: (n: string) => `，分布于 ${n} 项持仓`,
    holdingsTitle: '持仓明细（按价值）',
    holdingsHeader: '| 代币 | 余额 | 价格 | 价值 | 占比 |',
    holdingsNote: (id: string) => `_持仓数据：[${id}]（见数据来源）。_`,
    moreHoldings: (n: number) => `_……另有 ${n} 项较小持仓未展示。_`,
    noHoldings: '_余额接口未返回该钱包在 Solana 上的任何持仓。_',
    balancesUnavailable: (note: string | null) =>
      `_本次运行未获取钱包余额${note ? ` —— ${note}` : ''}（见数据来源）。_`,
    concentration: '集中度解读',
    largestLine: (sym: string, value: string, share: string, id: string) =>
      `- **最大持仓：** ${sym}，价值 ${value} —— 占组合总价值的 ${share} [${id}]。`,
    top3Line: (share: string, id: string) =>
      `- **前 3 项持仓：** 合计占组合总价值的 ${share} [${id}]。`,
    concentratedNote:
      '_单一持仓超过组合价值的 50%，意味着这个钱包的命运就是那一个代币的命运；上面的解读是 DD Agent 基于所引余额数据的计算，不是 CoinGecko 的字段。_',
    pnlTitle: '盈亏（全部时间，Solana）',
    realized: '已实现盈亏',
    unrealized: '未实现盈亏',
    tokensTraded: '交易过的代币数',
    pnlUnavailable:
      '_当前 CoinGecko 套餐/密钥下，该钱包的盈亏数据不可用 —— 钱包盈亏接口未返回数据（见数据来源）。上面的余额与集中度解读不受影响。盈亏绝不会用余额推算。_',
    pnlNeedsKey: (note: string | null) =>
      `_本次运行未获取盈亏数据${note ? ` —— ${note}` : ''}（见数据来源）。_`,
    sources: '数据来源 —— 每个数字背后的接口调用',
    footer:
      '_数据由 CoinGecko API 提供（链上钱包接口）。集中度解读是 DD Agent 基于该数据的自有计算，不是 CoinGecko 的字段。本备忘录是研究工具，不构成投资建议。_',
  },
} as const;

function cite(callId: string | null, text: string): string {
  return callId ? `${text} [${callId}]` : text;
}

function esc(text: string): string {
  return text.replace(/\|/g, '/');
}

const MAX_ROWS = 15;

export function renderWalletMemo(facts: WalletFacts, lang: Lang = 'en'): string {
  const s = STR[lang];
  const lines: string[] = [];
  const total = facts.totalValueUsd ?? (facts.holdings.length > 0 ? facts.computedTotalUsd : null);
  const shareOf = (v: number | null): string => {
    if (v === null || total === null || total <= 0) return 'n/a';
    return `${((v / total) * 100).toFixed(1)}%`;
  };

  lines.push(`# ${s.title} — \`${facts.address}\``);
  lines.push('');
  lines.push(`- **${s.network}:** Solana`);
  lines.push(`- **${s.wallet}:** \`${facts.address}\``);
  lines.push(`- **${s.generated}:** ${facts.gatheredAt}`);
  lines.push('');

  lines.push(`## ${s.snapshot}`);
  if (facts.balancesStatus === 'ok') {
    lines.push(
      `- **${s.totalValue}:** ${cite(facts.balancesCallId, fmtUsdFull(total))}` +
        (facts.totalHoldings !== null
          ? ` ${s.acrossHoldings(fmtInt(facts.totalHoldings))}`
          : '') +
        '.',
    );
  } else {
    lines.push(s.balancesUnavailable(facts.balancesNote));
  }
  lines.push('');

  if (facts.balancesStatus === 'ok') {
    lines.push(`## ${s.holdingsTitle}`);
    if (facts.holdings.length === 0) {
      lines.push(s.noHoldings);
    } else {
      lines.push(s.holdingsHeader);
      lines.push('|---|---|---|---|---|');
      for (const h of facts.holdings.slice(0, MAX_ROWS)) {
        lines.push(
          `| ${esc(h.name)} (${esc(h.symbol)}) | ` +
            `${h.balance === null ? 'n/a' : h.balance.toLocaleString('en-US', { maximumFractionDigits: 4 })} | ` +
            `${fmtPrice(h.priceUsd)} | ${fmtUsdFull(h.valueUsd)} | ${shareOf(h.valueUsd)} |`,
        );
      }
      if (facts.holdings.length > MAX_ROWS) {
        lines.push(s.moreHoldings(facts.holdings.length - MAX_ROWS));
      }
      if (facts.balancesCallId) lines.push(s.holdingsNote(facts.balancesCallId));
    }
    lines.push('');

    // Concentration read: pure arithmetic over the cited balances.
    const top = facts.holdings[0] ?? null;
    if (top && total !== null && total > 0) {
      lines.push(`## ${s.concentration}`);
      lines.push(
        s.largestLine(
          esc(top.symbol),
          fmtUsdFull(top.valueUsd),
          shareOf(top.valueUsd),
          facts.balancesCallId ?? '',
        ),
      );
      if (facts.holdings.length >= 3) {
        const top3 = facts.holdings
          .slice(0, 3)
          .reduce((sum, h) => sum + (h.valueUsd ?? 0), 0);
        lines.push(
          s.top3Line(`${((top3 / total) * 100).toFixed(1)}%`, facts.balancesCallId ?? ''),
        );
      }
      if ((top.valueUsd ?? 0) / total > 0.5) lines.push(s.concentratedNote);
      lines.push('');
    }
  }

  lines.push(`## ${s.pnlTitle}`);
  if (facts.pnlStatus === 'ok' && facts.pnl) {
    lines.push(
      `- **${s.realized}:** ${cite(facts.pnlCallId, fmtUsdFull(facts.pnl.realizedUsd))} · ` +
        `**${s.unrealized}:** ${cite(facts.pnlCallId, fmtUsdFull(facts.pnl.unrealizedUsd))} · ` +
        `**${s.tokensTraded}:** ${cite(facts.pnlCallId, fmtInt(facts.pnl.tokensTraded))}.`,
    );
  } else if (facts.pnlStatus === 'needs-key') {
    lines.push(s.pnlNeedsKey(facts.pnlNote));
  } else {
    lines.push(s.pnlUnavailable);
  }
  lines.push('');

  lines.push(`## ${s.sources}`);
  for (const call of facts.calls) {
    const params = Object.entries(call.params)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const status = call.ok
      ? 'OK'
      : `FAILED${call.status ? ` (HTTP ${call.status})` : ''}${call.note ? ` — ${call.note}` : ''}`;
    lines.push(
      `- **[${call.id}]** \`${call.endpoint}\`${params ? ` — params: ${params}` : ''} — fetched ${call.fetchedAt} via ${call.via} — ${status}`,
    );
  }
  lines.push('');
  lines.push(s.footer);
  return lines.join('\n');
}
