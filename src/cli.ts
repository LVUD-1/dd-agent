/**
 * CLI: dd-agent <mint-address-or-ticker> [--out memo.md] [--json facts.json]
 *
 * Runs the full due-diligence pipeline (resolve → gather → score → memo)
 * and prints the memo, or writes it to --out. Exit code 1 when the token's
 * core market data cannot be fetched at all; the recorded call log is
 * printed to stderr in that case so the failure is auditable, never hidden.
 */
import { writeFileSync } from 'node:fs';
import { loadConfig } from './config.ts';
import { gatherFacts } from './gather.ts';
import { renderMemo } from './memo.ts';
import { scoreToken } from './score.ts';
import { ToolRegistry } from './tools.ts';

function parseArgs(argv: string[]): { query: string; out: string | null; json: string | null } {
  const positional: string[] = [];
  let out: string | null = null;
  let json: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--out') out = argv[++i] ?? null;
    else if (arg === '--json') json = argv[++i] ?? null;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: npm run dd -- <mint-address-or-ticker> [--out memo.md] [--json facts.json]');
      process.exit(0);
    } else positional.push(arg);
  }
  const query = positional[0];
  if (!query) {
    console.error('Usage: npm run dd -- <mint-address-or-ticker> [--out memo.md] [--json facts.json]');
    process.exit(2);
  }
  return { query, out, json };
}

async function main(): Promise<void> {
  const { query, out, json } = parseArgs(process.argv.slice(2));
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

  const readout = scoreToken(facts);
  const memo = renderMemo(facts, readout);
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
