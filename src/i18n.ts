/**
 * Internationalization: English (default) and Simplified Chinese.
 *
 * This module owns ONLY display strings. Scoring logic, statuses,
 * deductions and number formatting live in score.ts / memo.ts and are
 * identical for both languages — the same facts always produce the same
 * figures and the same score; only the prose around them changes.
 * Numbers inside the detail templates below deliberately keep the exact
 * same digits, in the same order, as the English originals.
 *
 * Data-carried strings (token names, addresses, endpoint strings,
 * upstream error notes, [cN] citations) are never translated. A few
 * display strings that are recorded into the gathered facts at fetch
 * time (comparables notes, the Analyst-unavailable reason, transport
 * `via` labels) are produced from a small set of fixed templates in
 * gather.ts / tools.ts; the localizers at the bottom translate those
 * known templates and pass anything unrecognized through verbatim.
 *
 * The English strings reproduce the pre-i18n memo output byte for byte.
 */
export type Lang = 'en' | 'zh';

export function parseLang(value: unknown): Lang {
  return value === 'zh' ? 'zh' : 'en';
}

// ------------------------------------------------------------ score.ts

const RULE_NAMES: Record<string, { en: string; zh: string }> = {
  'mint-authority': { en: 'Mint authority', zh: '铸币权限' },
  'freeze-authority': { en: 'Freeze authority', zh: '冻结权限' },
  'gt-score': {
    en: 'GT Score (CoinGecko trust score)',
    zh: 'GT 评分（CoinGecko 信任分）',
  },
  'liquidity-depth': {
    en: 'Liquidity depth (sum of reported pools)',
    zh: '流动性深度（已报告池子总和）',
  },
  'liquidity-concentration': {
    en: 'Liquidity concentration (largest pool share)',
    zh: '流动性集中度（最大池子占比）',
  },
  'holder-concentration': {
    en: 'Holder concentration (top 10 wallets)',
    zh: '持币集中度（前 10 名钱包）',
  },
  'holder-count': { en: 'Holder count', zh: '持币地址数' },
  'price-stability-24h': {
    en: 'Price stability (24h move, largest pool)',
    zh: '价格稳定性（24 小时涨跌，最大池子）',
  },
  'primary-pool-age': { en: 'Primary pool age', zh: '主池存续时间' },
  'volume-churn': {
    en: 'Volume churn (24h volume / liquidity)',
    zh: '成交换手率（24 小时成交量 / 流动性）',
  },
};

export function ruleName(lang: Lang, id: string): string {
  return RULE_NAMES[id]?.[lang] ?? id;
}

export type BandKey = 'lower' | 'mixed' | 'elevated' | 'high';

const BAND_LABELS: Record<BandKey, { en: string; zh: string }> = {
  lower: { en: 'Lower-risk signals', zh: '低风险信号' },
  mixed: { en: 'Mixed signals', zh: '混合信号' },
  elevated: { en: 'Elevated-risk signals', zh: '较高风险信号' },
  high: { en: 'High-risk signals', zh: '高风险信号' },
};

export function bandLabel(lang: Lang, key: BandKey): string {
  return BAND_LABELS[key][lang];
}

/** Rule detail templates. Number formatting matches score.ts's originals
 * (en-US grouping) in both languages so the figures are identical. */
export const ruleDetail = {
  mintAuthority(lang: Lang, v: string | null): string {
    if (lang === 'zh') {
      return v === 'no'
        ? '铸币权限已放弃/不存在——发行方无法增发。'
        : v === 'yes'
          ? '铸币权限仍然有效——发行方可以随时增发新币。'
          : '数据源未报告铸币权限状态。';
    }
    return v === 'no'
      ? 'Mint authority is renounced/absent — supply cannot be inflated by the issuer.'
      : v === 'yes'
        ? 'Mint authority is LIVE — the issuer can mint new supply at any time.'
        : 'Mint authority not reported by the data source.';
  },
  freezeAuthority(lang: Lang, v: string | null): string {
    if (lang === 'zh') {
      return v === 'no'
        ? '冻结权限已放弃/不存在——发行方无法冻结持币者的余额。'
        : v === 'yes'
          ? '冻结权限仍然有效——发行方可以冻结代币账户。'
          : '数据源未报告冻结权限状态。';
    }
    return v === 'no'
      ? 'Freeze authority is renounced/absent — holders\' balances cannot be frozen by the issuer.'
      : v === 'yes'
        ? 'Freeze authority is LIVE — the issuer can freeze token accounts.'
        : 'Freeze authority not reported by the data source.';
  },
  gtScore(lang: Lang, s: number | null): string {
    if (lang === 'zh') {
      return s === null
        ? '该代币暂无 GT 评分。'
        : `GT 评分为 ${s.toFixed(1)} / 100（标准：>=70 通过，45-70 警告，<45 不通过）。`;
    }
    return s === null
      ? 'No GT Score available for this token.'
      : `GT Score is ${s.toFixed(1)} / 100 (bands: >=70 pass, 45-70 warn, <45 fail).`;
  },
  liquidityDepth(lang: Lang, poolCount: number, totalReserve: number): string {
    if (lang === 'zh') {
      return poolCount === 0
        ? '该代币没有任何已报告的池子——可能根本没有退出流动性。'
        : `已报告池子合计持有 $${Math.round(totalReserve).toLocaleString('en-US')}（标准：>=$1M 通过，$100K-$1M 警告，<$100K 不通过）。`;
    }
    return poolCount === 0
      ? 'No pools were reported for this token — there may be no exit liquidity at all.'
      : `Reported pools hold $${Math.round(totalReserve).toLocaleString('en-US')} in total (bands: >=$1M pass, $100K-$1M warn, <$100K fail).`;
  },
  liquidityConcentration(
    lang: Lang,
    topShare: number | null,
    poolCount: number,
  ): string {
    if (lang === 'zh') {
      return topShare === null
        ? '没有池子数据，无法计算流动性集中度。'
        : poolCount === 1
          ? '只报告了一个池子——全部流动性都集中在单一市场。'
          : `最大池子占已报告流动性的 ${(topShare * 100).toFixed(1)}%（>=95% 或只有一个池子时警告）。`;
    }
    return topShare === null
      ? 'Cannot compute pool concentration without pool data.'
      : poolCount === 1
        ? 'Only one pool is reported — all liquidity sits in a single market.'
        : `The largest pool holds ${(topShare * 100).toFixed(1)}% of reported liquidity (warn at >=95% or a single pool).`;
  },
  holderConcentration(lang: Lang, pct: number | null): string {
    if (lang === 'zh') {
      return pct === null
        ? '数据源未报告持币分布。'
        : `前 10 名持币者控制了 ${pct.toFixed(1)}% 的供应量（标准：<50% 通过，50-70% 警告，>70% 不通过）。`;
    }
    return pct === null
      ? 'Holder distribution not reported by the data source.'
      : `Top 10 holders control ${pct.toFixed(1)}% of supply (bands: <50% pass, 50-70% warn, >70% fail).`;
  },
  holderCount(lang: Lang, n: number | null): string {
    if (lang === 'zh') {
      return n === null
        ? '数据源未报告持币地址数。'
        : `${Math.round(n).toLocaleString('en-US')} 个持币地址（标准：>=5,000 通过，500-5,000 警告，<500 不通过）。`;
    }
    return n === null
      ? 'Holder count not reported by the data source.'
      : `${Math.round(n).toLocaleString('en-US')} holders (bands: >=5,000 pass, 500-5,000 warn, <500 fail).`;
  },
  priceStability(lang: Lang, chg: number | null): string {
    if (lang === 'zh') {
      return chg === null
        ? '最大池子未报告 24 小时价格变动。'
        : `价格变动了 ${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%（24 小时内；标准：<15% 通过，15-50% 警告，>50% 不通过）。`;
    }
    return chg === null
      ? 'No 24h price change reported for the largest pool.'
      : `Price moved ${chg >= 0 ? '+' : ''}${chg.toFixed(1)}% in 24h (bands: <15% pass, 15-50% warn, >50% fail).`;
  },
  poolAge(lang: Lang, age: number | null): string {
    if (lang === 'zh') {
      return age === null
        ? '未报告池子创建时间。'
        : `最大池子已存续 ${age.toFixed(1)} 天（标准：>=90d 通过，7-90d 警告，<7d 不通过）。`;
    }
    return age === null
      ? 'Pool creation time not reported.'
      : `The largest pool is ${age.toFixed(1)} days old (bands: >=90d pass, 7-90d warn, <7d fail).`;
  },
  volumeChurn(lang: Lang, ratio: number | null): string {
    if (lang === 'zh') {
      return ratio === null
        ? '缺少池子成交量和储备数据，无法计算换手率。'
        : `24 小时成交量是总流动性的 ${ratio.toFixed(2)} 倍（标准：<1.5x 通过，1.5-4x 警告，>4x 不通过——换手率极高可能意味着刷量交易）。`;
    }
    return ratio === null
      ? 'Cannot compute churn without pool volume and reserve data.'
      : `24h volume is ${ratio.toFixed(2)}x total liquidity (bands: <1.5x pass, 1.5-4x warn, >4x fail — extreme churn can indicate wash trading).`;
  },
};

// ------------------------------------------------------------ memo.ts

export interface MemoStrings {
  /** Label colon: ':' for en, '：' for zh. Labels render as **label<colon>**. */
  colon: string;
  sentenceEnd: string;
  titlePrefix: string;
  unknownToken: string;
  network: string;
  mintAddress: string;
  generated: string;
  resolutionLabel: string;
  resolutionText: (query: string) => string;
  ambiguityLabel: string;
  ambiguityText: (count: number, others: string) => string;
  banner: (
    score: number,
    band: string,
    counts: { pass: number; warn: number; fail: number; unknown: number },
  ) => string;
  marketSnapshot: string;
  price: string;
  volume24h: string;
  marketCap: string;
  fdv: string;
  totalSupply: string;
  marketDataMissing: string;
  liquidity: string;
  totalLiquidity: (totalCited: string, poolCount: number, volumeCited: string) => string;
  poolTableHeader: string;
  poolFiguresNote: (callId: string) => string;
  noPools: string;
  priceHistory: string;
  sourceLabel: string;
  historySourceChart: string;
  historySourceChartSuffix: string;
  historySourceOhlcv: string;
  historySourceOhlcvSuffix: string;
  window: string;
  dailyPoints: (n: number) => string;
  dailyCandles: (n: number) => string;
  closeChange: string;
  rangeLabel: string;
  rangeValue: (highCited: string, lowCited: string) => string;
  avgDailyVolume: string;
  historyInsufficient: string;
  holderConcentration: string;
  holderCount: string;
  top10Line: (
    top10Cited: string,
    p1120: string,
    p2140: string,
    rest: string,
    asOfSuffix: string,
  ) => string;
  distributionAsOf: (date: string) => string;
  holderDistMissing: string;
  analystNeedsKey: string;
  reasonJoiner: (localizedNote: string) => string;
  topHoldersTitle: string;
  topHoldersHeader: string;
  topHoldersNote: (callId: string) => string;
  topHoldersNoData: string;
  holdersChartLine: (rangeCited: string, points: number) => string;
  holdersChartNoData: string;
  topTradersLine: string;
  topTradersNoData: string;
  analystFailed: string;
  safetyFlags: string;
  gtScoreLabel: string;
  /** Null for en (original key labels); zh maps the detail keys. */
  gtDetailLabels: Record<string, string> | null;
  mintAuthority: string;
  freezeAuthority: string;
  authorityValue: (v: string | null) => string;
  mintLive: string;
  mintRenounced: string;
  freezeLive: string;
  freezeRenounced: string;
  honeypot: string;
  honeypotValue: (v: string | null) => string;
  honeypotNote: string;
  websites: string;
  infoMissing: string;
  tradingActivity: string;
  tradesCountText: (count: number) => string;
  tradesBreakdown: (buys: number, sells: number) => string;
  recentTradesLine: (
    countCited: string,
    breakdown: string,
    volumeCited: string,
    largestCited: string,
  ) => string;
  buysSellsText: (buys: string, sells: string) => string;
  buyersSellersText: (buyers: string, sellers: string) => string;
  topPoolLine: (txnsCited: string, actorsCited: string) => string;
  noTrading: string;
  comparables: string;
  categoryLabel: string;
  categoryCapSuffix: (capCited: string) => string;
  categoryChosenSuffix: (total: number, others: string) => string;
  peersLabel: string;
  peersTop: (n: number) => string;
  peersLine: (citedTop: string) => string;
  peersHeader: string;
  thisToken: string;
  peerFiguresNote: (callId: string) => string;
  comparablesDefaultNote: string;
  riskReadout: string;
  riskTableHeader: string;
  badges: Record<string, string>;
  whatWouldChange: string;
  resolvingLine: (name: string, stake: number) => string;
  sources: string;
  sourceLine: (
    endpoint: string,
    params: string,
    fetchedAt: string,
    via: string,
    status: string,
  ) => string;
  statusOk: string;
  statusFailed: (http: number | null, note: string | null) => string;
  footer: string;
}

const EN: MemoStrings = {
  colon: ':',
  sentenceEnd: '.',
  titlePrefix: 'Due-Diligence Memo',
  unknownToken: 'Unknown token',
  network: 'Network',
  mintAddress: 'Mint address',
  generated: 'Generated',
  resolutionLabel: 'Resolution',
  resolutionText: (query) =>
    `the query "${query}" was a ticker, resolved to this mint ` +
    `by deepest pool liquidity (see Sources, search call).`,
  ambiguityLabel: '⚠ Ticker ambiguity',
  ambiguityText: (count, others) =>
    `${count} distinct tokens trade under this ticker on Solana. This memo covers the one above; the others were: ${others}. Always verify the mint address before trading.`,
  banner: (score, band, c) =>
    `> **Risk readout: ${score}/100 — ${band}** ` +
    `(${c.pass} pass · ${c.warn} warn · ${c.fail} fail · ${c.unknown} unknown). ` +
    `This score is computed by DD Agent from the published rules in \`src/score.ts\` ` +
    `over CoinGecko data; it is not a CoinGecko field and not financial advice.`,
  marketSnapshot: 'Market snapshot',
  price: 'Price',
  volume24h: '24h volume',
  marketCap: 'Market cap',
  fdv: 'Fully diluted valuation',
  totalSupply: 'Total supply (normalized)',
  marketDataMissing: '_Token market data could not be fetched (see Sources)._',
  liquidity: 'Liquidity',
  totalLiquidity: (total, n, volume) =>
    `- **Total reported liquidity:** ${total} across ${n} pool(s); **24h pool volume:** ${volume}.`,
  poolTableHeader: '| Pool | DEX | Liquidity | 24h volume | 24h change | Created |',
  poolFiguresNote: (id) => `_Pool figures: [${id}] (see Sources)._`,
  noPools: '_No pools were reported for this token — exit liquidity may not exist._',
  priceHistory: 'Price history (30d)',
  sourceLabel: 'Source',
  historySourceChart: 'aggregated daily prices from CoinGecko market_chart',
  historySourceChartSuffix: ' (the DEX pool series below it in Sources is the fallback).',
  historySourceOhlcv: 'daily candles of the largest pool',
  historySourceOhlcvSuffix: ' (aggregated market_chart data was not available for this token).',
  window: 'Window',
  dailyPoints: (n) => ` (${n} daily points)`,
  dailyCandles: (n) => ` (${n} daily candles)`,
  closeChange: 'Close change over window',
  rangeLabel: 'Range',
  rangeValue: (high, low) => `high ${high} · low ${low}`,
  avgDailyVolume: 'Average daily volume (this pool)',
  historyInsufficient:
    '_Insufficient price history was returned (neither aggregated market_chart data nor the largest pool\'s candles had enough points)._',
  holderConcentration: 'Holder concentration',
  holderCount: 'Holder count',
  top10Line: (top10, p1120, p2140, rest, asOf) =>
    `- **Top 10 holders:** ${top10} of supply · **11–20:** ${p1120} · **21–40:** ${p2140} · **rest:** ${rest}${asOf}`,
  distributionAsOf: (date) => ` (distribution as of ${date})`,
  holderDistMissing: '_Holder distribution was not reported by the data source._',
  analystNeedsKey:
    'Top-holder list, holder-count history and top-trader detail require a working CoinGecko ' +
    'Analyst-plan key and were not fetched in this run (feature-flagged; see README).',
  reasonJoiner: (note) => ` Reason: ${note}`,
  topHoldersTitle: 'Top holders (Analyst data)',
  topHoldersHeader: '| Wallet | Label | % of supply |',
  topHoldersNote: (id) => `_Top holders: [${id}] (see Sources)._`,
  topHoldersNoData:
    '- _Top-holder list (Analyst) was requested but returned no data in this run (see Sources)._',
  holdersChartLine: (range, points) =>
    `- **Holder count, 30d (Analyst):** ${range} over ${points} points.`,
  holdersChartNoData:
    '- _Holder-count history (Analyst) was requested but returned no data in this run (see Sources)._',
  topTradersLine: 'Top traders tracked (Analyst, Beta)',
  topTradersNoData:
    '- _Top-trader detail (Analyst, Beta) was requested but returned no data in this run (see Sources)._',
  analystFailed:
    '- _Analyst-plan calls were attempted but returned no usable data (see Sources)._',
  safetyFlags: 'Safety flags',
  gtScoreLabel: 'GT Score',
  gtDetailLabels: null,
  mintAuthority: 'Mint authority',
  freezeAuthority: 'Freeze authority',
  authorityValue: (v) => v ?? 'not reported',
  mintLive: '— ⚠ LIVE: new supply can be minted.',
  mintRenounced: '— renounced/absent.',
  freezeLive: '— ⚠ LIVE: token accounts can be frozen.',
  freezeRenounced: '— renounced/absent.',
  honeypot: 'Honeypot check',
  honeypotValue: (v) => v ?? 'not reported',
  honeypotNote:
    '(note: honeypot simulation is not supported for Solana tokens; authority and distribution checks above are the operative safety read).',
  websites: 'Websites',
  infoMissing: '_Token info (safety data) could not be fetched (see Sources)._',
  tradingActivity: 'Trading activity',
  tradesCountText: (count) => `${count} trades`,
  tradesBreakdown: (buys, sells) => `(${buys} buys / ${sells} sells)`,
  recentTradesLine: (count, breakdown, volume, largest) =>
    `- **Recent trades sample:** ${count} ${breakdown}, sample volume ${volume}, largest single trade ${largest}.`,
  buysSellsText: (buys, sells) => `${buys} buys / ${sells} sells`,
  buyersSellersText: (buyers, sellers) => `${buyers} buyers / ${sellers} sellers`,
  topPoolLine: (txns, actors) =>
    `- **Largest pool, last 24h:** ${txns} by ${actors}.`,
  noTrading: '_No trading activity data was returned._',
  comparables: 'Comparables (same category)',
  categoryLabel: 'Category',
  categoryCapSuffix: (cap) => ` (total category market cap ${cap})`,
  categoryChosenSuffix: (total, others) =>
    ` — chosen as the narrowest of the ${total} categories CoinGecko lists for this token (smallest positive category market cap; the others: ${others})`,
  peersLabel: 'Peers by market cap',
  peersTop: (n) => `(top ${n} of the category)`,
  peersLine: (citedTop) => `- **Peers by market cap** ${citedTop}:`,
  peersHeader: '| Token | Market cap | 24h change |',
  thisToken: ' ◆ this token',
  peerFiguresNote: (id) => `_Peer figures: [${id}] (see Sources)._`,
  comparablesDefaultNote: 'Category comparables are unavailable for this token.',
  riskReadout: 'Risk readout (rule by rule)',
  riskTableHeader: '| Rule | Result | Evidence |',
  badges: {
    pass: '✅ PASS',
    warn: '⚠️ WARN',
    fail: '🛑 FAIL',
    unknown: '❔ UNKNOWN',
  },
  whatWouldChange: 'What would change this read:',
  resolvingLine: (name, stake) =>
    `- Resolving "${name}" would add up to ${stake} points.`,
  sources: 'Sources — the calls behind every figure',
  sourceLine: (endpoint, params, fetchedAt, via, status) =>
    `\`${endpoint}\`${params ? ` — params: ${params}` : ''} — fetched ${fetchedAt} via ${via} — ${status}`,
  statusOk: 'OK',
  statusFailed: (http, note) =>
    `FAILED${http ? ` (HTTP ${http})` : ''}${note ? ` — ${note}` : ''}`,
  footer:
    '_Data by CoinGecko API. Onchain data is served by CoinGecko\'s /onchain endpoints; ' +
    'when no API key is configured this build reads the same dataset through the ' +
    'GeckoTerminal public API, and each source line above states which transport served it. ' +
    'The risk score is DD Agent\'s own deterministic computation over that data ' +
    '(rules published in `src/score.ts`), not a CoinGecko field. ' +
    'This memo is research tooling, not financial advice._',
};

const ZH: MemoStrings = {
  colon: '：',
  sentenceEnd: '。',
  titlePrefix: '尽职调查备忘录',
  unknownToken: '未知代币',
  network: '网络',
  mintAddress: '合约地址',
  generated: '生成时间',
  resolutionLabel: '解析说明',
  resolutionText: (query) =>
    `查询词 "${query}" 是一个代币代码，已按池子流动性最深的原则解析为此合约地址（见数据来源中的搜索调用）。`,
  ambiguityLabel: '⚠ 代码歧义',
  ambiguityText: (count, others) =>
    `Solana 上共有 ${count} 个不同的代币使用这个代码交易。本备忘录针对上面这一个；其他的是：${others}。交易前务必核对合约地址。`,
  banner: (score, band, c) =>
    `> **风险评估：${score}/100 — ${band}** ` +
    `（${c.pass} 通过 · ${c.warn} 警告 · ${c.fail} 不通过 · ${c.unknown} 未知）。` +
    `该分数由 DD Agent 根据 \`src/score.ts\` 中公开的规则、基于 CoinGecko 数据计算得出；` +
    `它不是 CoinGecko 的字段，也不构成投资建议。`,
  marketSnapshot: '市场概况',
  price: '价格',
  volume24h: '24 小时成交量',
  marketCap: '市值',
  fdv: '完全稀释估值',
  totalSupply: '总供应量（标准化）',
  marketDataMissing: '_未能获取该代币的市场数据（见数据来源）。_',
  liquidity: '流动性',
  totalLiquidity: (total, n, volume) =>
    `- **已报告流动性合计：** ${total}，分布于 ${n} 个池子；**24 小时池子成交量：** ${volume}。`,
  poolTableHeader: '| 池子 | DEX | 流动性 | 24 小时成交量 | 24 小时涨跌 | 创建时间 |',
  poolFiguresNote: (id) => `_池子数据：[${id}]（见数据来源）。_`,
  noPools: '_该代币没有已报告的池子——退出流动性可能不存在。_',
  priceHistory: '价格走势（30 天）',
  sourceLabel: '数据来源',
  historySourceChart: 'CoinGecko market_chart 的聚合日线价格',
  historySourceChartSuffix: '（数据来源中其下方的 DEX 池子序列为备用数据）。',
  historySourceOhlcv: '最大池子的日线 K 线',
  historySourceOhlcvSuffix: '（该代币没有可用的 market_chart 聚合数据）。',
  window: '时间窗口',
  dailyPoints: (n) => `（共 ${n} 个日线数据点）`,
  dailyCandles: (n) => `（共 ${n} 根日线 K 线）`,
  closeChange: '区间收盘涨跌',
  rangeLabel: '区间',
  rangeValue: (high, low) => `最高 ${high} · 最低 ${low}`,
  avgDailyVolume: '日均成交量（该池子）',
  historyInsufficient:
    '_返回的价格历史不足（market_chart 聚合数据和最大池子的 K 线都缺少足够的数据点）。_',
  holderConcentration: '持币集中度',
  holderCount: '持币地址数',
  top10Line: (top10, p1120, p2140, rest, asOf) =>
    `- **前 10 名持币者：** ${top10} 占供应量 · **11–20：** ${p1120} · **21–40：** ${p2140} · **其余：** ${rest}${asOf}`,
  distributionAsOf: (date) => `（分布数据截至 ${date}）`,
  holderDistMissing: '_数据源未报告持币分布。_',
  analystNeedsKey:
    '持币大户名单、持币地址数历史和头部交易者明细需要可用的 CoinGecko ' +
    'Analyst 套餐密钥，本次运行未获取（功能开关控制；见 README）。',
  reasonJoiner: (note) => `原因：${note}`,
  topHoldersTitle: '持币大户名单（Analyst 数据）',
  topHoldersHeader: '| 钱包 | 标签 | 占供应量 % |',
  topHoldersNote: (id) => `_持币大户名单：[${id}]（见数据来源）。_`,
  topHoldersNoData: '- _已请求持币大户名单（Analyst），但本次运行未返回数据（见数据来源）。_',
  holdersChartLine: (range, points) =>
    `- **持币地址数，30 天（Analyst）：** ${range}，共 ${points} 个数据点。`,
  holdersChartNoData: '- _已请求持币地址数历史（Analyst），但本次运行未返回数据（见数据来源）。_',
  topTradersLine: '头部交易者数量（Analyst，Beta）',
  topTradersNoData: '- _已请求头部交易者明细（Analyst，Beta），但本次运行未返回数据（见数据来源）。_',
  analystFailed: '- _已尝试 Analyst 套餐调用，但未返回可用数据（见数据来源）。_',
  safetyFlags: '安全标记',
  gtScoreLabel: 'GT 评分',
  gtDetailLabels: {
    pool: '池子',
    transaction: '交易',
    holders: '持币',
    info: '信息',
    creation: '创建',
  },
  mintAuthority: '铸币权限',
  freezeAuthority: '冻结权限',
  authorityValue: (v) =>
    v === 'yes' ? '有' : v === 'no' ? '无' : v ?? '未报告',
  mintLive: '— ⚠ 仍然有效：可以增发新币。',
  mintRenounced: '— 已放弃/不存在。',
  freezeLive: '— ⚠ 仍然有效：代币账户可被冻结。',
  freezeRenounced: '— 已放弃/不存在。',
  honeypot: '蜜罐检测',
  honeypotValue: (v) =>
    v === 'yes' ? '检出' : v === 'no' ? '未检出' : v === 'unknown' ? '未知' : v ?? '未报告',
  honeypotNote: '（注：Solana 代币不支持蜜罐模拟；上面的权限与持币分布检查才是实际的安全判断依据）。',
  websites: '网站',
  infoMissing: '_未能获取代币信息（安全数据）（见数据来源）。_',
  tradingActivity: '交易活跃度',
  tradesCountText: (count) => `${count} 笔交易`,
  tradesBreakdown: (buys, sells) => `（${buys} 笔买入 / ${sells} 笔卖出）`,
  recentTradesLine: (count, breakdown, volume, largest) =>
    `- **近期交易样本：** ${count}${breakdown}，样本成交额 ${volume}，最大单笔交易 ${largest}。`,
  buysSellsText: (buys, sells) => `${buys} 笔买入 / ${sells} 笔卖出`,
  buyersSellersText: (buyers, sellers) => `${buyers} 个买家 / ${sellers} 个卖家`,
  topPoolLine: (txns, actors) =>
    `- **最大池子，近 24 小时：** ${txns}，来自 ${actors}。`,
  noTrading: '_未返回交易活跃度数据。_',
  comparables: '同类代币对比',
  categoryLabel: '类别',
  categoryCapSuffix: (cap) => `（该类别总市值 ${cap}）`,
  categoryChosenSuffix: (total, others) =>
    ` — 这是 CoinGecko 为该代币列出的 ${total} 个类别中最窄的一个（正市值类别中总市值最小；其他类别：${others}）`,
  peersLabel: '同类代币（按市值）',
  peersTop: (n) => `（类别前 ${n} 名）`,
  peersLine: (citedTop) => `- **同类代币（按市值）** ${citedTop}：`,
  peersHeader: '| 代币 | 市值 | 24 小时涨跌 |',
  thisToken: ' ◆ 本代币',
  peerFiguresNote: (id) => `_同类代币数据：[${id}]（见数据来源）。_`,
  comparablesDefaultNote: '该代币暂无可用的同类对比。',
  riskReadout: '风险评估（逐条规则）',
  riskTableHeader: '| 规则 | 结果 | 依据 |',
  badges: {
    pass: '✅ 通过',
    warn: '⚠️ 警告',
    fail: '🛑 不通过',
    unknown: '❔ 未知',
  },
  whatWouldChange: '怎样能改善这个评估：',
  resolvingLine: (name, stake) => `- 解决「${name}」最多可加 ${stake} 分。`,
  sources: '数据来源 — 每个数字背后的接口调用',
  sourceLine: (endpoint, params, fetchedAt, via, status) =>
    `\`${endpoint}\`${params ? ` — 参数：${params}` : ''} — 于 ${fetchedAt} 通过 ${via} 获取 — ${status}`,
  statusOk: '成功',
  statusFailed: (http, note) =>
    `失败${http ? `（HTTP ${http}）` : ''}${note ? ` — ${note}` : ''}`,
  footer:
    '_数据由 CoinGecko API 提供（Data by CoinGecko API）。链上数据由 CoinGecko 的 /onchain 接口提供；' +
    '未配置 API 密钥时，本工具通过 GeckoTerminal 公共 API 读取同一数据集，' +
    '上方每条来源都注明了实际提供数据的通道。风险分数是 DD Agent 基于该数据、' +
    '用自有确定性规则计算的结果（规则公开于 `src/score.ts`），不是 CoinGecko 的字段。' +
    '本备忘录是研究工具，不构成投资建议。_',
};

export function memoStrings(lang: Lang): MemoStrings {
  return lang === 'zh' ? ZH : EN;
}

// ------------------------------------------- data-carried string localizers

/** Comparables notes are fixed templates produced in gather.ts. */
const COMPARABLES_NOTES_ZH: Record<string, string> = {
  "The token's onchain record carries no CoinGecko coin id, so its categories could not be looked up.":
    '该代币的链上记录没有 CoinGecko 代币 id，因此无法查询其类别。',
  "The coin's category lookup failed (see Sources).":
    '该代币的类别查询失败（见数据来源）。',
  'CoinGecko lists no category for this token, so no peer comparison is shown rather than guessing one.':
    'CoinGecko 未给该代币标注类别，因此不展示同类对比，以免凭空猜测。',
  'None of the categories CoinGecko lists for this token could be matched to a category id, so no peer comparison is shown.':
    'CoinGecko 为该代币列出的类别都无法匹配到类别 id，因此不展示同类对比。',
  'The category market data call failed (see Sources).':
    '类别市场数据调用失败（见数据来源）。',
  'Category comparables are unavailable for this token.':
    '该代币暂无可用的同类对比。',
};

export function localizeComparablesNote(note: string, lang: Lang): string {
  if (lang !== 'zh') return note;
  return COMPARABLES_NOTES_ZH[note] ?? note;
}

/**
 * The Analyst-unavailable reason recorded by tools.ts. The templates are
 * fixed; the key-rejection variant embeds an upstream error note, so for
 * Chinese we render the known cause instead of the raw sentence.
 */
export function localizeAnalystReason(note: string, lang: Lang): string {
  if (lang !== 'zh') return note;
  if (note.includes('COINGECKO_API_KEY is not set')) {
    return '未配置 COINGECKO_API_KEY';
  }
  if (note.includes('was rejected by CoinGecko')) {
    return '配置的 COINGECKO_API_KEY 被 CoinGecko 拒绝（HTTP 401）';
  }
  if (note.includes('the configured key was rejected')) {
    return '配置的 API 密钥被拒绝';
  }
  return note;
}

/** Transport labels recorded on each call. Proper names stay; the
 * explanatory fallback suffix is translated. */
export function localizeVia(via: string, lang: Lang): string {
  if (lang !== 'zh') return via;
  const FALLBACK_EN = ' (fallback — configured CoinGecko key rejected, HTTP 401)';
  const FALLBACK_ZH = '（备用通道 — 配置的 CoinGecko 密钥被拒绝，HTTP 401）';
  let out = via;
  if (out.endsWith(FALLBACK_EN)) {
    out = out.slice(0, -FALLBACK_EN.length) + FALLBACK_ZH;
  }
  const BASE: Record<string, string> = {
    'CoinGecko Pro API (official SDK)': 'CoinGecko Pro API（官方 SDK）',
    'CoinGecko Demo API (official SDK)': 'CoinGecko Demo API（官方 SDK）',
    'CoinGecko public API (no key)': 'CoinGecko 公共 API（无密钥）',
    'GeckoTerminal public API': 'GeckoTerminal 公共 API',
  };
  for (const [en, zh] of Object.entries(BASE)) {
    if (out === en) return zh;
    if (out.startsWith(en + '（')) return zh + out.slice(en.length);
  }
  return out;
}

// ------------------------------------------------------------ server errors

export function apiError(
  lang: Lang,
  kind: 'badJson' | 'queryRequired' | 'coreFailed',
): string {
  if (lang === 'zh') {
    return {
      badJson: '请求体必须是 JSON：{ "query": "..." }',
      queryRequired: '字段 "query"（合约地址或代币代码）为必填项。',
      coreFailed: '无法获取该查询的核心市场数据。',
    }[kind];
  }
  return {
    badJson: 'Request body must be JSON: { "query": "..." }',
    queryRequired: 'Field "query" (mint address or ticker) is required.',
    coreFailed: 'Core market data could not be fetched for that query.',
  }[kind];
}

// ------------------------------------------------------------ summary.ts
// Plain-language summary （人话解读）: deterministic sentences generated by
// summary.ts from the same cited facts as the memo. Every figure below is
// a pre-formatted string computed by summary.ts from the gathered facts;
// citations are appended by summary.ts from the rule's own call ids, so a
// summary claim traces to exactly the calls behind the corresponding rule.

export interface SummaryFigures {
  gtScore: string;
  totalLiquidity: string;
  poolCount: string;
  topSharePct: string;
  top10Pct: string;
  holderCount: string;
  change24h: string;
  poolAgeDays: string;
  churnRatio: string;
}

export type SummaryStatus = 'pass' | 'warn' | 'fail';

export interface SummaryStrings {
  label: string;
  /** Joiner between sentences ('' for zh — sentences carry their own 。). */
  joiner: string;
  /** Label colon: ':' for en, '：' for zh. */
  colon: string;
  /** Sentence-ending punctuation, appended after a flag phrase's citation. */
  sentenceEnd: string;
  identity: (
    name: string,
    symbol: string,
    categoryPart: string,
    priceCited: string,
    mcapCited: string,
  ) => string;
  categoryPart: (categoryName: string) => string;
  thinData: string;
  greenIntro: string;
  redIntro: string;
  noGreen: string;
  noRed: string;
  scoreLine: (
    score: number,
    band: string,
    pass: number,
    total: number,
    warn: number,
    fail: number,
  ) => string;
  unknownLine: (n: number) => string;
  /** One plain-language phrase per scoring rule, by outcome. */
  phrase: Record<string, (status: SummaryStatus, f: SummaryFigures) => string>;
}

const SUMMARY_EN: SummaryStrings = {
  label: 'In plain terms',
  joiner: ' ',
  colon: ':',
  sentenceEnd: '.',
  identity: (name, symbol, categoryPart, price, mcap) =>
    `${name} (${symbol}) is a Solana token${categoryPart}, trading at ${price} with a market cap of ${mcap}.`,
  categoryPart: (category) => ` in the ${category} category`,
  thinData:
    'This token\'s core market data could not be fetched in this run (see Sources), so no plain-language verdict is offered — fix the data first, then judge the risk.',
  greenIntro: 'Biggest green flag: ',
  redIntro: 'Biggest red flag: ',
  noGreen: 'No check passed in this run — the evidence is weak across the board.',
  noRed: 'No check failed or warned in this run.',
  scoreLine: (score, band, pass, total, warn, fail) =>
    `Overall it scores ${score}/100 (${band}): ${pass} of ${total} checks pass, ${warn} warn, ${fail} fail.`,
  unknownLine: (n) =>
    `${n} check(s) could not be evaluated because the data source did not report their inputs — missing data never raises the score.`,
  phrase: {
    'mint-authority': (status) =>
      status === 'pass'
        ? 'the issuer cannot mint new supply — the mint authority is renounced'
        : 'the issuer can still mint new supply at any time (live mint authority)',
    'freeze-authority': (status) =>
      status === 'pass'
        ? 'the issuer cannot freeze holders\' balances — the freeze authority is renounced'
        : 'the issuer can freeze token accounts (live freeze authority)',
    'gt-score': (status, f) =>
      status === 'pass'
        ? `CoinGecko's GT Score is a solid ${f.gtScore}/100`
        : status === 'warn'
          ? `CoinGecko's GT Score is only a middling ${f.gtScore}/100`
          : `CoinGecko's GT Score is a low ${f.gtScore}/100`,
    'liquidity-depth': (status, f) =>
      status === 'pass'
        ? `reported pools hold ${f.totalLiquidity} in liquidity`
        : `reported liquidity is only ${f.totalLiquidity}`,
    'liquidity-concentration': (status, f) =>
      status === 'pass'
        ? `liquidity is spread across ${f.poolCount} pools (largest holds ${f.topSharePct})`
        : `liquidity is concentrated in a single pool (${f.topSharePct} in the largest)`,
    'holder-concentration': (status, f) =>
      status === 'pass'
        ? `the top 10 wallets hold a moderate ${f.top10Pct} of supply`
        : `the top 10 wallets control ${f.top10Pct} of supply`,
    'holder-count': (status, f) =>
      status === 'pass'
        ? `it has a broad base of ${f.holderCount} holders`
        : `it has only ${f.holderCount} holders`,
    'price-stability-24h': (status, f) =>
      status === 'pass'
        ? `the price was comparatively steady over 24h (${f.change24h})`
        : `the price swung ${f.change24h} in 24h`,
    'primary-pool-age': (status, f) =>
      status === 'pass'
        ? `its main pool has survived ${f.poolAgeDays} days`
        : `its main pool is only ${f.poolAgeDays} days old`,
    'volume-churn': (status, f) =>
      status === 'pass'
        ? `trading churn looks ordinary (24h volume is ${f.churnRatio} of liquidity)`
        : `24h volume is ${f.churnRatio} of total liquidity — churn that can indicate wash trading`,
  },
};

const SUMMARY_ZH: SummaryStrings = {
  label: '大白话总结',
  joiner: '',
  colon: '：',
  sentenceEnd: '。',
  identity: (name, symbol, categoryPart, price, mcap) =>
    `${name}（${symbol}）是 Solana 上的一个代币${categoryPart}，现价 ${price}，市值 ${mcap}。`,
  categoryPart: (category) => `，属于${category}类别`,
  thinData:
    '这个代币的核心市场数据本次未能获取（见数据来源），因此不给出大白话结论——先解决数据问题，再谈风险。',
  greenIntro: '最大的优点：',
  redIntro: '最大的风险：',
  noGreen: '本次运行没有任何检查通过——证据全面偏弱。',
  noRed: '本次运行没有任何检查不通过或警告。',
  scoreLine: (score, band, pass, total, warn, fail) =>
    `综合评分 ${score}/100（${band}）：${total} 项检查中 ${pass} 项通过、${warn} 项警告、${fail} 项不通过。`,
  unknownLine: (n) =>
    `另有 ${n} 项检查因数据源未提供输入而无法评估——缺失数据不会让分数虚高。`,
  phrase: {
    'mint-authority': (status) =>
      status === 'pass'
        ? '发行方已放弃铸币权限，无法增发新币'
        : '铸币权限仍然有效，发行方可以随时增发新币',
    'freeze-authority': (status) =>
      status === 'pass'
        ? '发行方无法冻结持币者的余额，冻结权限已放弃'
        : '冻结权限仍然有效，发行方可以冻结代币账户',
    'gt-score': (status, f) =>
      status === 'pass'
        ? `CoinGecko 的 GT 评分达到 ${f.gtScore}/100，表现扎实`
        : status === 'warn'
          ? `GT 评分只有 ${f.gtScore}/100，处于中间水平`
          : `GT 评分只有 ${f.gtScore}/100，处于低位`,
    'liquidity-depth': (status, f) =>
      status === 'pass'
        ? `已报告池子共有 ${f.totalLiquidity} 流动性`
        : `已报告流动性只有 ${f.totalLiquidity}`,
    'liquidity-concentration': (status, f) =>
      status === 'pass'
        ? `流动性分布在 ${f.poolCount} 个池子（最大池子占 ${f.topSharePct}）`
        : `流动性高度集中（最大池子占 ${f.topSharePct}）`,
    'holder-concentration': (status, f) =>
      status === 'pass'
        ? `前 10 名钱包持有 ${f.top10Pct} 的供应量，集中度适中`
        : `前 10 名钱包控制了 ${f.top10Pct} 的供应量`,
    'holder-count': (status, f) =>
      status === 'pass'
        ? `持币地址多达 ${f.holderCount} 个，基础广泛`
        : `只有 ${f.holderCount} 个持币地址`,
    'price-stability-24h': (status, f) =>
      status === 'pass'
        ? `价格 24 小时内相对平稳（${f.change24h}）`
        : `价格 24 小时剧烈波动（${f.change24h}）`,
    'primary-pool-age': (status, f) =>
      status === 'pass'
        ? `主池已存续 ${f.poolAgeDays} 天`
        : `主池只有 ${f.poolAgeDays} 天历史`,
    'volume-churn': (status, f) =>
      status === 'pass'
        ? `成交换手正常（24 小时成交量是流动性的 ${f.churnRatio}）`
        : `24 小时成交量是总流动性的 ${f.churnRatio}——过高的换手可能意味着刷量`,
  },
};

export function summaryStrings(lang: Lang): SummaryStrings {
  return lang === 'zh' ? SUMMARY_ZH : SUMMARY_EN;
}
