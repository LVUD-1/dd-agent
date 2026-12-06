/**
 * Configuration: reads .env (tiny built-in parser, no dependency) and the
 * process environment. The only secret is COINGECKO_API_KEY; it is never
 * logged and never written anywhere.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface AppConfig {
  /** CoinGecko API key, or null to run on the free GeckoTerminal public API. */
  apiKey: string | null;
  /** "pro" keys go to pro-api.coingecko.com; "demo" keys to api.coingecko.com. */
  keyTier: 'pro' | 'demo';
}

function parseEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadConfig(cwd: string = process.cwd()): AppConfig {
  const fileEnv = parseEnvFile(join(cwd, '.env'));
  const get = (name: string): string | undefined =>
    process.env[name] ?? fileEnv[name];
  const rawKey = get('COINGECKO_API_KEY')?.trim();
  const tierRaw = (get('COINGECKO_KEY_TIER') ?? 'pro').trim().toLowerCase();
  return {
    apiKey: rawKey ? rawKey : null,
    keyTier: tierRaw === 'demo' ? 'demo' : 'pro',
  };
}
