/**
 * CLI: dd-agent <mint-address-or-ticker> [--out memo.md] [--json facts.json]
 *      [--lang en|zh]
 *
 * Runs the full due-diligence pipeline (resolve → gather → score → memo)
 * and prints the memo, or writes it to --out. Exit code 1 when the token's
 * core market data cannot be fetched at all; the recorded call log is
 * printed to stderr in that case so the failure is auditable, never hidden.
 * --lang selects the memo language (en default, zh = Simplified Chinese);
 * figures and the score are identical in both.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { gatherFacts } from './gather.ts';
import { parseLang, type Lang } from './i18n.ts';
import { renderMemo } from './memo.ts';
import { scoreToken } from './score.ts';
import { ToolRegistry } from './tools.ts';
import {
  loadStore,
  renderWatchReport,
  runWatchChecks,
  saveStore,
} from './watchlist.ts';

const USAGE =
  'Usage: npm run dd -- <mint-address-or-ticker> [--out memo.md] [--json facts.json] [--lang en|zh]\n' +
  '       npm run dd -- --watch [--lang en|zh]   (run watchlist checks once and print what changed)';

const APP_ROOT = fileURLToPath(new URL('../', import.meta.url));

function parseArgs(argv: string[]): {
  query: string;
  out: string | null;
  json: string | null;
  lang: Lang;
  watch: boolean;
} {
  const positional: string[] = [];
  let out: string | null = null;
  let json: string | null = null;
  let lang: Lang = 'en';
  let watch = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--watch') watch = true;
    else if (arg === '--out') out = argv[++i] ?? null;
    else if (arg === '--json') json = argv[++i] ?? null;
    else if (arg === '--lang') {
      const value = argv[++i];
      if (value !== 'en' && value !== 'zh') {
        console.error(`--lang must be "en" or "zh" (got ${JSON.stringify(value ?? null)}).\n${USAGE}`);
        process.exit(2);
      }
      lang = parseLang(value);
    } else if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else positional.push(arg);
  }
  const query = positional[0];
  if (!query && !watch) {
    console.error(USAGE);
    process.exit(2);
  }
  return { query: query ?? '', out, json, lang, watch };
}

async function runWatchMode(lang: Lang): Promise<void> {
  const cfg = loadConfig();
  console.error(
    cfg.apiKey
      ? `[dd-agent] Watchlist check (tier: ${cfg.keyTier}).`
      : '[dd-agent] Watchlist check — no COINGECKO_API_KEY set; public fallback in use.',
  );
  const storePath = join(APP_ROOT, 'data', 'watchlist.json');
  const store = loadStore(storePath);
  const rows = await runWatchChecks(store, cfg);
  saveStore(store, storePath);
  console.log(renderWatchReport(rows, lang));
}

async function main(): Promise<void> {
  const { query, out, json, lang, watch } = parseArgs(process.argv.slice(2));
  if (watch) {
    await runWatchMode(lang);
    return;
  }
  const cfg = loadConfig();
  const registry = new ToolRegistry(cfg);
  console.error(
    cfg.apiKey
      ? `[dd-agent] CoinGecko key configured (tier: ${cfg.keyTier}) — Analyst sections enabled.`
      : '[dd-agent] No COINGECKO_API_KEY set — using the free GeckoTerminal public API; Analyst-only sections will be marked unavailable.',
  );

  let facts;
  try {
    facts = await gatherFacts(registry, query);
  } catch (err) {
    console.error(`[dd-agent] Resolution failed: ${err instanceof Error ? err.message : String(err)}`);
    for (const call of registry.calls) {
      console.error(`  [${call.id}] ${call.endpoint} — ${call.ok ? 'OK' : `FAILED ${call.note ?? ''}`}`);
    }
    process.exit(1);
  }

  if (registry.keyRejected) {
    console.error(
      '[dd-agent] WARNING: the configured COINGECKO_API_KEY was rejected by CoinGecko (HTTP 401). ' +
        'This run was served by the GeckoTerminal public API fallback; Analyst-only sections are unavailable. ' +
        'Check the key value in .env.',
    );
  }

  if (!facts.core) {
    console.error('[dd-agent] Core market data could not be fetched. Recorded calls:');
    for (const call of registry.calls) {
      console.error(
        `  [${call.id}] ${call.endpoint} — ${call.ok ? 'OK' : `FAILED${call.status ? ` (HTTP ${call.status})` : ''} ${call.note ?? ''}`}`,
      );
    }
    process.exit(1);
  }

  const readout = scoreToken(facts, Date.now(), lang);
  const memo = renderMemo(facts, readout, lang);
  if (out) {
    writeFileSync(out, memo, 'utf8');
    console.error(`[dd-agent] Memo written to ${out}`);
  } else {
    console.log(memo);
  }
  if (json) {
    writeFileSync(json, JSON.stringify({ facts, readout }, null, 2), 'utf8');
    console.error(`[dd-agent] Facts JSON written to ${json}`);
  }
  console.error(
    `[dd-agent] Done: ${facts.calls.filter((c) => c.ok).length}/${facts.calls.length} calls OK; ` +
      `risk readout ${readout.score}/100 (${readout.band}).`,
  );
}

main().catch((err: unknown) => {
  console.error(`[dd-agent] Fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
