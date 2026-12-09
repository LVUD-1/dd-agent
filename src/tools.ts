/**
 * Tool registry: every CoinGecko data fetch is a named "tool".
 *
 * Each execution is recorded as a CallRecord (endpoint, params, timestamp,
 * transport) and assigned a sequential citation id (c1, c2, ...). The memo
 * composer cites those ids for every figure it prints, so any number in a
 * due-diligence memo can be traced back to the exact API call behind it.
 *
 * Transports, in priority order:
 *  1. Official CoinGecko TypeScript SDK (@coingecko/coingecko-typescript,
 *     Apache-2.0) — used when COINGECKO_API_KEY is set (Pro/Analyst or Demo).
 *  2. GeckoTerminal public API (no key) — the same onchain dataset that
 *     backs CoinGecko's /onchain/* endpoints, at public rate limits.
 *     Also the automatic fallback when a configured key is rejected
 *     (HTTP 401): the run degrades to the public dataset instead of dying,
 *     and every affected source line says so.
 *
 * Analyst-only tools (top_holders, holders_chart, top_traders) are
 * feature-flagged: without a key they return an explicit "unavailable"
 * outcome and never fabricate a call record or data.
 */
import Coingecko from '@coingecko/coingecko-typescript';
import type { AppConfig } from './config.ts';
import { fetchJson, HttpError } from './transport.ts';
import {
  dig,
  num,
  str,
  type CoinCategory,
  type ComparableToken,
  type OhlcvDay,
  type Pool,
  type PricePoint,
  type RecentTradesSummary,
  type TokenCore,
  type TokenInfo,
  type TopHolder,
  type WalletHolding,
  type WalletPnl,
} from './types.ts';

export const NETWORK = 'solana';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';
/** CoinGecko's main API without a key (very low rate limits; the keyed path
 * goes through the SDK). Used as the public transport for the non-onchain
 * endpoints (market_chart, categories, markets) that GeckoTerminal lacks. */
const CG_PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const CG_PUBLIC_VIA = 'CoinGecko public API (no key)';

export interface CallRecord {
  /** Citation id used by the memo: "c1", "c2", ... */
  id: string;
  tool: string;
  /** Which transport actually served the call. */
  via: string;
  /** Full API path actually called, with real values substituted. */
  endpoint: string;
  params: Record<string, string>;
  fetchedAt: string;
  ok: boolean;
  status: number | null;
  note: string | null;
}

export interface ToolOutcome<T> {
  data: T | null;
  /** The recorded call, or null when the tool never ran (feature-flagged). */
  call: CallRecord | null;
  /** Why the tool could not run at all (e.g. Analyst key missing). */
  unavailable: string | null;
}

interface Executed<T> {
  data: T;
  via: string;
  /** The endpoint that actually served the data, when it differs from the
   * endpoint recorded up front (auth-failure fallback to the public API). */
  endpoint?: string;
}

function errorStatus(err: unknown): number | null {
  if (err instanceof HttpError) return err.status;
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === 'number' ? s : null;
}

function errorNote(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 300);
  return String(err).slice(0, 300);
}

export class ToolRegistry {
  readonly calls: CallRecord[] = [];
  private seq = 0;
  private readonly sdk: Coingecko | null;
  private readonly cfg: AppConfig;
  /** Set the first time the configured key is rejected with HTTP 401. Once
   * set, dual-transport tools fall back to the public API and Analyst-only
   * tools report themselves unavailable — a bad key must never kill a run
   * (the product is built to never hard-depend on the key). */
  private keyRejectedFlag = false;
  private keyRejectionNote: string | null = null;

  constructor(cfg: AppConfig) {
    this.cfg = cfg;
    this.sdk = cfg.apiKey
      ? cfg.keyTier === 'demo'
        ? new Coingecko({ demoAPIKey: cfg.apiKey })
        : new Coingecko({ proAPIKey: cfg.apiKey })
      : null;
  }

  get hasKey(): boolean {
    return this.sdk !== null;
  }

  /** True once the configured key has been rejected (HTTP 401) by CoinGecko. */
  get keyRejected(): boolean {
    return this.keyRejectedFlag;
  }

  private markKeyRejected(err: unknown): void {
    if (!this.keyRejectedFlag) {
      this.keyRejectedFlag = true;
      this.keyRejectionNote =
        `the configured COINGECKO_API_KEY was rejected by CoinGecko ` +
        `(HTTP 401 — ${errorNote(err)})`;
    }
  }

  /**
   * Run a dual-transport fetch: official SDK when a key is configured, with
   * an automatic fallback to the GeckoTerminal public API when the key is
   * rejected (HTTP 401). The returned `via` states plainly which transport
   * served the data, so the memo's Sources stay an honest audit trail.
   */
  private async sdkOrPublic<T>(
    sdkEndpoint: string,
    publicEndpoint: string,
    sdkFn: () => Promise<T>,
    publicFn: () => Promise<T>,
    publicVia = 'GeckoTerminal public API',
  ): Promise<Executed<T>> {
    if (this.sdk && !this.keyRejectedFlag) {
      try {
        return { data: await sdkFn(), via: this.sdkVia, endpoint: sdkEndpoint };
      } catch (err) {
        if (errorStatus(err) !== 401) throw err;
        this.markKeyRejected(err);
        // fall through to the public transport
      }
    }
    try {
      const data = await publicFn();
      return {
        data,
        via: this.keyRejectedFlag
          ? `${publicVia} (fallback — configured CoinGecko key rejected, HTTP 401)`
          : publicVia,
        endpoint: publicEndpoint,
      };
    } catch (err) {
      // Tag the error with the endpoint that actually failed so the recorded
      // call names the public endpoint, not the SDK one that was skipped.
      if (err !== null && typeof err === 'object') {
        (err as { attemptedEndpoint?: string }).attemptedEndpoint = publicEndpoint;
      }
      throw err;
    }
  }

  /** Human label for the keyed transport, for citation records. */
  private get sdkVia(): string {
    return this.cfg.keyTier === 'demo'
      ? 'CoinGecko Demo API (official SDK)'
      : 'CoinGecko Pro API (official SDK)';
  }

  private async execute<T>(
    tool: string,
    endpoint: string,
    params: Record<string, string>,
    body: () => Promise<Executed<T>>,
    publicVia = 'GeckoTerminal public API',
  ): Promise<ToolOutcome<T>> {
    const fetchedAt = new Date().toISOString();
    try {
      const executed = await body();
      const call: CallRecord = {
        id: `c${++this.seq}`,
        tool,
        via: executed.via,
        endpoint: executed.endpoint ?? endpoint,
        params,
        fetchedAt,
        ok: true,
        status: 200,
        note: null,
      };
      this.calls.push(call);
      return { data: executed.data, call, unavailable: null };
    } catch (err) {
      if (this.sdk && errorStatus(err) === 401) this.markKeyRejected(err);
      const attemptedEndpoint = (err as { attemptedEndpoint?: unknown } | null)
        ?.attemptedEndpoint;
      const call: CallRecord = {
        id: `c${++this.seq}`,
        tool,
        // Raw-fetch failures (HttpError) come from the public transport;
        // anything else while a key is configured came from the SDK.
        via:
          err instanceof HttpError
            ? this.keyRejectedFlag
              ? `${publicVia} (fallback — configured CoinGecko key rejected, HTTP 401)`
              : publicVia
            : this.sdk
              ? this.sdkVia
              : publicVia,
        endpoint:
          typeof attemptedEndpoint === 'string' ? attemptedEndpoint : endpoint,
        params,
        fetchedAt,
        ok: false,
        status: errorStatus(err),
        note: errorNote(err),
      };
      this.calls.push(call);
      return { data: null, call, unavailable: null };
    }
  }

  private analystGate<T>(tool: string): ToolOutcome<T> | null {
    if (this.sdk && !this.keyRejectedFlag) return null;
    if (this.sdk && this.keyRejectedFlag) {
      return {
        data: null,
        call: null,
        unavailable:
          `${tool} requires a working CoinGecko Analyst-plan API key; ` +
          `${this.keyRejectionNote ?? 'the configured key was rejected'}, ` +
          'so this section was not fetched.',
      };
    }
    return {
      data: null,
      call: null,
      unavailable:
        `${tool} requires a CoinGecko Analyst-plan API key; ` +
        'COINGECKO_API_KEY is not set, so this section was not fetched.',
    };
  }

  // ---------------------------------------------------------------- tools

  /** Token identity + headline market data by contract address. */
  async tokenCore(address: string): Promise<ToolOutcome<TokenCore>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/tokens/${address}`;
    return this.execute(
      'tokenCore',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      { network: NETWORK, address },
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).onchain.networks.tokens.getAddress(
              address,
              { network: NETWORK },
            );
            return normalizeCore(raw, address);
          },
          async () => {
            const raw = await fetchJson(`${GT_BASE}/networks/${NETWORK}/tokens/${address}`);
            return normalizeCore(raw, address);
          },
        );
        return { data, via, endpoint };
      },
    );
  }

  /** Token info: GT Score, mint/freeze authority, holder distribution. */
  async tokenInfo(address: string): Promise<ToolOutcome<TokenInfo>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/info`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/tokens/${address}/info`;
    return this.execute(
      'tokenInfo',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      { network: NETWORK, address },
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).onchain.networks.tokens.info.get(
              address,
              { network: NETWORK },
            );
            return normalizeInfo(raw);
          },
          async () => {
            const raw = await fetchJson(`${GT_BASE}/networks/${NETWORK}/tokens/${address}/info`);
            return normalizeInfo(raw);
          },
        );
        return { data, via, endpoint };
      },
    );
  }

  /** Pools for the token (top pools by reserve), with DEX + pair names. */
  async tokenPools(address: string): Promise<ToolOutcome<Pool[]>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/pools`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/tokens/${address}/pools`;
    const params = { network: NETWORK, address, include: 'base_token,quote_token,dex' };
    return this.execute(
      'tokenPools',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).onchain.networks.tokens.pools.get(
              address,
              { network: NETWORK, include: 'base_token,quote_token,dex' },
            );
            return normalizePools(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${GT_BASE}/networks/${NETWORK}/tokens/${address}/pools?include=base_token,quote_token,dex`,
            );
            return normalizePools(raw);
          },
        );
        return { data, via, endpoint };
      },
    );
  }

  /** Daily OHLCV for one pool — the DEX price-history series. */
  async poolOhlcv(poolAddress: string, days = 30): Promise<ToolOutcome<OhlcvDay[]>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day`;
    const params = {
      network: NETWORK,
      pool_address: poolAddress,
      aggregate: '1',
      limit: String(days),
      currency: 'usd',
    };
    return this.execute(
      'poolOhlcv',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (
              this.sdk as Coingecko
            ).onchain.networks.pools.ohlcv.getTimeframe('day', {
              network: NETWORK,
              pool_address: poolAddress,
              aggregate: '1',
              limit: days,
              currency: 'usd',
            });
            return normalizeOhlcv(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${GT_BASE}/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day?aggregate=1&limit=${days}&currency=usd`,
            );
            return normalizeOhlcv(raw);
          },
        );
        return { data, via, endpoint };
      },
    );
  }

  /** Recent trades summary for the token (best effort; paid-tier on CoinGecko). */
  async tokenTrades(address: string): Promise<ToolOutcome<RecentTradesSummary>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/trades`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/tokens/${address}/trades`;
    return this.execute(
      'tokenTrades',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      { network: NETWORK, address },
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).onchain.networks.tokens.trades.get(
              address,
              { network: NETWORK },
            );
            return normalizeTrades(raw);
          },
          async () => {
            const raw = await fetchJson(`${GT_BASE}/networks/${NETWORK}/tokens/${address}/trades`);
            return normalizeTrades(raw);
          },
        );
        return { data, via, endpoint };
      },
    );
  }

  /**
   * Aggregated daily price history from /coins/{id}/market_chart.
   * Preferred history source when the token has a CoinGecko coin id; the
   * pool-OHLCV series remains the fallback (see gather.ts).
   */
  async marketChart(coinId: string, days = 30): Promise<ToolOutcome<PricePoint[]>> {
    const sdkEndpoint = `/api/v3/coins/${coinId}/market_chart`;
    const publicEndpoint = `/api/v3/coins/${coinId}/market_chart`;
    const params = { id: coinId, vs_currency: 'usd', days: String(days), interval: 'daily' };
    return this.execute(
      'marketChart',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).coins.marketChart.get(coinId, {
              days: String(days),
              vs_currency: 'usd',
              interval: 'daily',
            });
            return normalizeMarketChart(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${CG_PUBLIC_BASE}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
            );
            return normalizeMarketChart(raw);
          },
          CG_PUBLIC_VIA,
        );
        return { data, via, endpoint };
      },
      CG_PUBLIC_VIA,
    );
  }

  /**
   * The categories CoinGecko assigns to a coin (GET /coins/{id} with
   * categories details). Ids come from categories_details when the API
   * provides them; otherwise only names are returned and the caller
   * resolves ids through categoryList().
   */
  async coinCategories(coinId: string): Promise<ToolOutcome<CoinCategory[]>> {
    const sdkEndpoint = `/api/v3/coins/${coinId}`;
    const publicEndpoint = `/api/v3/coins/${coinId}`;
    const params = { id: coinId, include_categories_details: 'true' };
    return this.execute(
      'coinCategories',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).coins.getID(coinId, {
              include_categories_details: true,
              localization: false,
              tickers: false,
              market_data: false,
              sparkline: false,
            });
            return normalizeCoinCategories(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${CG_PUBLIC_BASE}/coins/${coinId}?localization=false&tickers=false` +
                '&market_data=false&sparkline=false&include_categories_details=true',
            );
            return normalizeCoinCategories(raw);
          },
          CG_PUBLIC_VIA,
        );
        return { data, via, endpoint };
      },
      CG_PUBLIC_VIA,
    );
  }

  /** All CoinGecko categories (id + name) — used to resolve category ids. */
  async categoryList(): Promise<ToolOutcome<{ id: string; name: string }[]>> {
    const sdkEndpoint = '/api/v3/coins/categories/list';
    const publicEndpoint = '/api/v3/coins/categories/list';
    return this.execute(
      'categoryList',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      {},
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).coins.categories.getList();
            return normalizeCategoryList(raw);
          },
          async () => {
            const raw = await fetchJson(`${CG_PUBLIC_BASE}/coins/categories/list`);
            return normalizeCategoryList(raw);
          },
          CG_PUBLIC_VIA,
        );
        return { data, via, endpoint };
      },
      CG_PUBLIC_VIA,
    );
  }

  /**
   * All CoinGecko categories with market data (/coins/categories). Used to
   * pick the narrowest real peer group among a coin's categories: chain
   * "Ecosystem" entries report a market cap of 0 here, so the smallest
   * positive category market cap identifies the tightest thematic group.
   */
  async categoryData(): Promise<
    ToolOutcome<{ id: string; name: string; marketCapUsd: number | null }[]>
  > {
    const sdkEndpoint = '/api/v3/coins/categories';
    const publicEndpoint = '/api/v3/coins/categories';
    return this.execute(
      'categoryData',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      { order: 'market_cap_desc' },
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).coins.categories.get({
              order: 'market_cap_desc',
            });
            return normalizeCategoryData(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${CG_PUBLIC_BASE}/coins/categories?order=market_cap_desc`,
            );
            return normalizeCategoryData(raw);
          },
          CG_PUBLIC_VIA,
        );
        return { data, via, endpoint };
      },
      CG_PUBLIC_VIA,
    );
  }

  /** Top tokens of one category by market cap (/coins/markets?category=…). */
  async categoryMarkets(
    categoryId: string,
    limit = 10,
  ): Promise<ToolOutcome<ComparableToken[]>> {
    const sdkEndpoint = '/api/v3/coins/markets';
    const publicEndpoint = '/api/v3/coins/markets';
    const params = {
      vs_currency: 'usd',
      category: categoryId,
      order: 'market_cap_desc',
      per_page: String(limit),
    };
    return this.execute(
      'categoryMarkets',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).coins.markets.get({
              vs_currency: 'usd',
              category: categoryId,
              order: 'market_cap_desc',
              per_page: limit,
              page: 1,
            });
            return normalizeCategoryMarkets(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${CG_PUBLIC_BASE}/coins/markets?vs_currency=usd&category=${encodeURIComponent(categoryId)}` +
                `&order=market_cap_desc&per_page=${limit}&page=1`,
            );
            return normalizeCategoryMarkets(raw);
          },
          CG_PUBLIC_VIA,
        );
        return { data, via, endpoint };
      },
      CG_PUBLIC_VIA,
    );
  }

  /** Pool search — used only to resolve a ticker/symbol to a mint address. */
  async searchPools(query: string): Promise<ToolOutcome<Pool[]>> {
    const endpoint = `/api/v2/search/pools?query=${encodeURIComponent(query)}&network=${NETWORK}`;
    return this.execute(
      'searchPools',
      endpoint,
      { query, network: NETWORK },
      async () => {
        const raw = await fetchJson(
          `${GT_BASE}/search/pools?query=${encodeURIComponent(query)}&network=${NETWORK}`,
        );
        return { data: normalizePools(raw), via: 'GeckoTerminal public API' };
      },
    );
  }

  // ------------------------------------------- Analyst-only (feature-flagged)

  /** Top holders list. Analyst plan and above. */
  async topHolders(address: string): Promise<ToolOutcome<TopHolder[]>> {
    const gated = this.analystGate<TopHolder[]>('top_holders');
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/top_holders`;
    return this.execute(
      'topHolders',
      endpoint,
      { network: NETWORK, address, holders: '25' },
      async () => {
        const raw: unknown = await sdk.onchain.networks.tokens.topHolders.get(address, {
          network: NETWORK,
          holders: '25',
        });
        return { data: normalizeTopHolders(raw), via: this.sdkVia };
      },
    );
  }

  /** Holder-count history (30d). Analyst plan and above. Returns point count + first/last values. */
  async holdersChart(
    address: string,
  ): Promise<ToolOutcome<{ points: number; first: number | null; last: number | null }>> {
    const gated = this.analystGate<{ points: number; first: number | null; last: number | null }>(
      'holders_chart',
    );
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/holders_chart`;
    return this.execute(
      'holdersChart',
      endpoint,
      { network: NETWORK, address, days: '30' },
      async () => {
        const raw: unknown = await sdk.onchain.networks.tokens.holdersChart.get(address, {
          network: NETWORK,
          days: '30',
        });
        return { data: normalizeHoldersChart(raw), via: this.sdkVia };
      },
    );
  }

  /** Top traders of the token (Beta upstream). Analyst plan and above. */
  async topTraders(
    address: string,
  ): Promise<ToolOutcome<{ count: number; addresses: string[] }>> {
    const gated = this.analystGate<{ count: number; addresses: string[] }>('top_traders');
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = `/api/v3/onchain/networks/${NETWORK}/tokens/${address}/top_traders`;
    return this.execute(
      'topTraders',
      endpoint,
      { network_id: NETWORK, address },
      async () => {
        const raw: unknown = await sdk.onchain.networks.tokens.topTraders.get(address, {
          network_id: NETWORK,
        });
        return { data: normalizeTopTraders(raw), via: this.sdkVia };
      },
    );
  }

  // ------------------------------------------------ wallet tools (key-gated)
  // The wallet endpoints exist only on the CoinGecko API (no GeckoTerminal
  // public equivalent), so without a key they report themselves unavailable
  // — same honesty pattern as the Analyst gate, different requirement: any
  // CoinGecko key (Demo included) serves balances.

  private keyGate<T>(tool: string): ToolOutcome<T> | null {
    if (this.sdk && !this.keyRejectedFlag) return null;
    if (this.sdk && this.keyRejectedFlag) {
      return {
        data: null,
        call: null,
        unavailable:
          `${tool} requires a working CoinGecko API key; ` +
          `${this.keyRejectionNote ?? 'the configured key was rejected'}, ` +
          'so this section was not fetched.',
      };
    }
    return {
      data: null,
      call: null,
      unavailable:
        `${tool} requires a CoinGecko API key (any plan, Demo included); ` +
        'COINGECKO_API_KEY is not set, so this section was not fetched.',
    };
  }

  /** Token balances of one wallet on Solana, valued in USD. Any key tier. */
  async walletBalances(
    walletAddress: string,
  ): Promise<ToolOutcome<{ holdings: WalletHolding[]; totalValueUsd: number | null; totalHoldings: number | null }>> {
    type Balances = {
      holdings: WalletHolding[];
      totalValueUsd: number | null;
      totalHoldings: number | null;
    };
    const gated = this.keyGate<Balances>('wallet_balances');
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = `/api/v3/onchain/wallets/${walletAddress}/balances`;
    return this.execute(
      'walletBalances',
      endpoint,
      { wallet_address: walletAddress, networks: NETWORK },
      async () => {
        const raw: unknown = await sdk.onchain.wallets.balances.get(walletAddress, {
          networks: NETWORK,
          per_page: 100,
          sort: 'value_usd_desc',
        });
        return { data: normalizeWalletBalances(raw), via: this.sdkVia };
      },
    );
  }

  /**
   * Wallet PnL totals (realized / unrealized, all-time, Solana only).
   * Paid-plan endpoint; when the plan does not serve it the call fails and
   * the wallet memo states that plainly — PnL is never reconstructed from
   * balances or otherwise fabricated.
   */
  async walletPnl(walletAddress: string): Promise<ToolOutcome<WalletPnl>> {
    const gated = this.keyGate<WalletPnl>('wallet_pnl');
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = `/api/v3/onchain/wallets/${walletAddress}/pnl`;
    return this.execute(
      'walletPnl',
      endpoint,
      { wallet_address: walletAddress, networks: NETWORK },
      async () => {
        const raw: unknown = await sdk.onchain.wallets.pnl.get(walletAddress, {
          networks: NETWORK,
        });
        return { data: normalizeWalletPnl(raw), via: this.sdkVia };
      },
    );
  }

  // ------------------------------------------- radar tools (pool discovery)

  /**
   * Newest Solana pools via the megafilter endpoint (keyed transport).
   * Returns pools in the API's order (sorted newest-first by the caller).
   * When the configured plan does not serve megafilter, the call fails and
   * the radar falls back to newPools() — the recorded calls show both.
   */
  async megafilterPools(): Promise<ToolOutcome<Pool[]>> {
    const gated = this.keyGate<Pool[]>('megafilter');
    if (gated) return gated;
    const sdk = this.sdk as Coingecko;
    const endpoint = '/api/v3/onchain/pools/megafilter';
    const params = {
      networks: NETWORK,
      sort: 'pool_created_at_desc',
      include: 'base_token,quote_token,dex',
    };
    return this.execute('megafilterPools', endpoint, params, async () => {
      const raw: unknown = await sdk.onchain.pools.megafilter.get({
        networks: NETWORK,
        sort: 'pool_created_at_desc',
        include: 'base_token,quote_token,dex',
      });
      return { data: normalizePools(raw), via: this.sdkVia };
    });
  }

  /** Latest Solana pools (dual transport: SDK, else GeckoTerminal public). */
  async newPools(): Promise<ToolOutcome<Pool[]>> {
    const sdkEndpoint = `/api/v3/onchain/networks/${NETWORK}/new_pools`;
    const publicEndpoint = `/api/v2/networks/${NETWORK}/new_pools`;
    const params = { network: NETWORK, include: 'base_token,quote_token,dex' };
    return this.execute(
      'newPools',
      this.sdk && !this.keyRejectedFlag ? sdkEndpoint : publicEndpoint,
      params,
      async () => {
        const { data, via, endpoint } = await this.sdkOrPublic(
          sdkEndpoint,
          publicEndpoint,
          async () => {
            const raw: unknown = await (this.sdk as Coingecko).onchain.networks.newPools.getNetwork(
              NETWORK,
              { include: 'base_token,quote_token,dex' },
            );
            return normalizePools(raw);
          },
          async () => {
            const raw = await fetchJson(
              `${GT_BASE}/networks/${NETWORK}/new_pools?include=base_token,quote_token,dex`,
            );
            return normalizePools(raw);
          },
        );
        return { data, via, endpoint };
      },
    );
  }
}

// ------------------------------------------------------------ normalizers

function attrs(raw: unknown): Record<string, unknown> {
  const a = dig(raw, ['data', 'attributes']);
  return a !== null && typeof a === 'object' ? (a as Record<string, unknown>) : {};
}

function normalizeCore(raw: unknown, fallbackAddress: string): TokenCore {
  const a = attrs(raw);
  const vol = dig(a, ['volume_usd']);
  return {
    address: str(a['address']) ?? fallbackAddress,
    name: str(a['name']) ?? 'Unknown token',
    symbol: str(a['symbol']) ?? '?',
    decimals: num(a['decimals']),
    imageUrl: str(a['image_url']),
    coinId: str(a['coingecko_coin_id']),
    priceUsd: num(a['price_usd']),
    fdvUsd: num(a['fdv_usd']),
    marketCapUsd: num(a['market_cap_usd']),
    volume24hUsd: num(dig(vol, ['h24'])),
    normalizedTotalSupply: num(a['normalized_total_supply']),
  };
}

function normalizeInfo(raw: unknown): TokenInfo {
  const a = attrs(raw);
  const detailsRaw = a['gt_score_details'];
  let details: Record<string, number> | null = null;
  if (detailsRaw !== null && typeof detailsRaw === 'object') {
    details = {};
    for (const [k, v] of Object.entries(detailsRaw as Record<string, unknown>)) {
      const n = num(v);
      if (n !== null) details[k] = n;
    }
  }
  const holders = dig(a, ['holders']);
  const dist = dig(holders, ['distribution_percentage']);
  const websitesRaw = a['websites'];
  return {
    gtScore: num(a['gt_score']),
    gtScoreDetails: details,
    gtVerified: typeof a['gt_verified'] === 'boolean' ? a['gt_verified'] : null,
    holderCount: num(dig(holders, ['count'])),
    holderDistribution:
      dist !== null && typeof dist === 'object'
        ? {
            top10Pct: num(dig(dist, ['top_10'])),
            pct11to20: num(dig(dist, ['11_20'])),
            pct21to40: num(dig(dist, ['21_40'])),
            restPct: num(dig(dist, ['rest'])),
            lastUpdated: str(dig(holders, ['last_updated'])),
          }
        : null,
    mintAuthority: str(a['mint_authority']),
    freezeAuthority: str(a['freeze_authority']),
    isHoneypot: str(a['is_honeypot']),
    websites: Array.isArray(websitesRaw)
      ? websitesRaw.filter((w): w is string => typeof w === 'string')
      : [],
    twitterHandle: str(a['twitter_handle']),
    description: str(a['description']),
  };
}

function normalizePools(raw: unknown): Pool[] {
  const list = dig(raw, ['data']);
  if (!Array.isArray(list)) return [];
  const pools: Pool[] = [];
  for (const item of list) {
    const a = dig(item, ['attributes']);
    if (a === null || typeof a !== 'object') continue;
    const rec = a as Record<string, unknown>;
    const vol = dig(rec, ['volume_usd']);
    const chg = dig(rec, ['price_change_percentage']);
    const tx = dig(rec, ['transactions', 'h24']);
    const relId = (rel: string): string | null => {
      const id = str(dig(item, ['relationships', rel, 'data', 'id']));
      if (!id) return null;
      const prefix = `${NETWORK}_`;
      return id.startsWith(prefix) ? id.slice(prefix.length) : id;
    };
    pools.push({
      address: str(rec['address']) ?? '',
      name: str(rec['name']) ?? 'Unknown pair',
      dexId: str(dig(item, ['relationships', 'dex', 'data', 'id'])),
      baseTokenAddress: relId('base_token'),
      quoteTokenAddress: relId('quote_token'),
      reserveUsd: num(rec['reserve_in_usd']),
      volume24hUsd: num(dig(vol, ['h24'])),
      priceChange24hPct: num(dig(chg, ['h24'])),
      createdAt: str(rec['pool_created_at']),
      txns24h:
        tx !== null && typeof tx === 'object'
          ? {
              buys: num(dig(tx, ['buys'])),
              sells: num(dig(tx, ['sells'])),
              buyers: num(dig(tx, ['buyers'])),
              sellers: num(dig(tx, ['sellers'])),
            }
          : null,
    });
  }
  pools.sort((x, y) => (y.reserveUsd ?? 0) - (x.reserveUsd ?? 0));
  return pools;
}

function normalizeOhlcv(raw: unknown): OhlcvDay[] {
  const list = dig(raw, ['data', 'attributes', 'ohlcv_list']);
  if (!Array.isArray(list)) return [];
  const days: OhlcvDay[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [ts, open, high, low, close, volume] = row.map((v) => num(v));
    if (ts == null || close == null) continue;
    days.push({
      ts,
      open: open ?? close,
      high: high ?? close,
      low: low ?? close,
      close,
      volumeUsd: volume ?? 0,
    });
  }
  days.sort((a, b) => a.ts - b.ts);
  return days;
}

function normalizeTrades(raw: unknown): RecentTradesSummary {
  const list = dig(raw, ['data']);
  const summary: RecentTradesSummary = {
    count: 0,
    buyCount: 0,
    sellCount: 0,
    volumeUsd: 0,
    largestTradeUsd: null,
  };
  if (!Array.isArray(list)) return summary;
  for (const item of list) {
    const a = dig(item, ['attributes']);
    if (a === null || typeof a !== 'object') continue;
    summary.count += 1;
    const kind = str(dig(a, ['kind']));
    if (kind === 'buy') summary.buyCount += 1;
    if (kind === 'sell') summary.sellCount += 1;
    const vol = num(dig(a, ['volume_in_usd'])) ?? 0;
    summary.volumeUsd += vol;
    if (summary.largestTradeUsd === null || vol > summary.largestTradeUsd) {
      summary.largestTradeUsd = vol;
    }
  }
  return summary;
}

function normalizeTopHolders(raw: unknown): TopHolder[] {
  const list = dig(raw, ['data', 'attributes', 'holders']);
  if (!Array.isArray(list)) return [];
  const out: TopHolder[] = [];
  for (const h of list) {
    if (h === null || typeof h !== 'object') continue;
    const rec = h as Record<string, unknown>;
    out.push({
      address: str(rec['address']) ?? '',
      label: str(rec['label']),
      percentage: num(rec['percentage']),
      amount: str(rec['amount']),
    });
  }
  return out;
}

function normalizeHoldersChart(raw: unknown): {
  points: number;
  first: number | null;
  last: number | null;
} {
  // The endpoint returns [timestamp, holder_count] pairs somewhere under
  // data.attributes; extract defensively so shape drift degrades to counts.
  const a = attrs(raw);
  let series: unknown = null;
  for (const value of Object.values(a)) {
    if (Array.isArray(value) && value.length > 0 && Array.isArray(value[0])) {
      series = value;
      break;
    }
  }
  if (!Array.isArray(series)) return { points: 0, first: null, last: null };
  const values: number[] = [];
  for (const row of series as unknown[]) {
    if (Array.isArray(row) && row.length >= 2) {
      const n = num(row[1]);
      if (n !== null) values.push(n);
    }
  }
  return {
    points: values.length,
    first: values.length > 0 ? (values[0] ?? null) : null,
    last: values.length > 0 ? (values[values.length - 1] ?? null) : null,
  };
}

function normalizeMarketChart(raw: unknown): PricePoint[] {
  const prices = dig(raw, ['prices']);
  if (!Array.isArray(prices)) return [];
  // market_chart returns [ms, price] pairs; with interval=daily there can
  // be more than one point per day intraday — keep the last point of each
  // UTC day so the series is one close per day.
  const byDay = new Map<string, PricePoint>();
  for (const row of prices) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const ms = num(row[0]);
    const price = num(row[1]);
    if (ms === null || price === null) continue;
    const ts = Math.floor(ms / 1000);
    const day = new Date(ts * 1000).toISOString().slice(0, 10);
    byDay.set(day, { ts, price });
  }
  return [...byDay.values()].sort((a, b) => a.ts - b.ts);
}

function normalizeCoinCategories(raw: unknown): CoinCategory[] {
  const out: CoinCategory[] = [];
  const seen = new Set<string>();
  const details = dig(raw, ['categories_details']);
  if (Array.isArray(details)) {
    for (const item of details) {
      const name = str(dig(item, ['name']));
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push({ id: str(dig(item, ['id'])), name });
    }
  }
  if (out.length === 0) {
    const names = dig(raw, ['categories']);
    if (Array.isArray(names)) {
      for (const n of names) {
        const name = str(n);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push({ id: null, name });
      }
    }
  }
  return out;
}

function normalizeCategoryData(
  raw: unknown,
): { id: string; name: string; marketCapUsd: number | null }[] {
  if (!Array.isArray(raw)) return [];
  const out: { id: string; name: string; marketCapUsd: number | null }[] = [];
  for (const item of raw) {
    const id = str(dig(item, ['id']));
    const name = str(dig(item, ['name']));
    if (id && name) {
      out.push({ id, name, marketCapUsd: num(dig(item, ['market_cap'])) });
    }
  }
  return out;
}

function normalizeCategoryList(raw: unknown): { id: string; name: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { id: string; name: string }[] = [];
  for (const item of raw) {
    const id = str(dig(item, ['category_id']));
    const name = str(dig(item, ['name']));
    if (id && name) out.push({ id, name });
  }
  return out;
}

function normalizeCategoryMarkets(raw: unknown): ComparableToken[] {
  if (!Array.isArray(raw)) return [];
  const out: ComparableToken[] = [];
  for (const item of raw) {
    const coinId = str(dig(item, ['id']));
    if (!coinId) continue;
    out.push({
      coinId,
      symbol: (str(dig(item, ['symbol'])) ?? '?').toUpperCase(),
      name: str(dig(item, ['name'])) ?? coinId,
      priceUsd: num(dig(item, ['current_price'])),
      marketCapUsd: num(dig(item, ['market_cap'])),
      priceChange24hPct: num(dig(item, ['price_change_percentage_24h'])),
    });
  }
  return out;
}

function normalizeTopTraders(raw: unknown): { count: number; addresses: string[] } {
  const a = attrs(raw);
  let list: unknown = null;
  for (const value of Object.values(a)) {
    if (Array.isArray(value)) {
      list = value;
      break;
    }
  }
  if (!Array.isArray(list)) return { count: 0, addresses: [] };
  const addresses: string[] = [];
  for (const item of list.slice(0, 10)) {
    if (item !== null && typeof item === 'object') {
      const addr =
        str(dig(item, ['address'])) ?? str(dig(item, ['wallet_address']));
      if (addr) addresses.push(addr);
    }
  }
  return { count: list.length, addresses };
}

function normalizeWalletBalances(raw: unknown): {
  holdings: WalletHolding[];
  totalValueUsd: number | null;
  totalHoldings: number | null;
} {
  const a = attrs(raw);
  const list = a['balances'];
  const holdings: WalletHolding[] = [];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item === null || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      // The balances endpoint is cross-network; this product is Solana-only.
      const network = str(rec['network']);
      if (network !== null && network !== NETWORK) continue;
      const tokenAddress = str(rec['address']);
      if (!tokenAddress) continue;
      holdings.push({
        tokenAddress,
        symbol: str(rec['symbol']) ?? '?',
        name: str(rec['name']) ?? 'Unknown token',
        balance: num(rec['balance']),
        priceUsd: num(rec['price_usd']),
        valueUsd: num(rec['value_usd']),
      });
    }
  }
  holdings.sort((x, y) => (y.valueUsd ?? 0) - (x.valueUsd ?? 0));
  return {
    holdings,
    totalValueUsd: num(a['total_value_usd']),
    totalHoldings: num(a['total_holdings']),
  };
}

function normalizeWalletPnl(raw: unknown): WalletPnl {
  const a = attrs(raw);
  return {
    realizedUsd: num(a['total_realized_pnl_usd']),
    unrealizedUsd: num(a['total_unrealized_pnl_usd']),
    tokensTraded: num(a['total_tokens']),
  };
}
