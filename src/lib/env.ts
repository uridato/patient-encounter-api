import { readFileSync } from 'node:fs';

/**
 * Minimal .env loader: KEY=VALUE lines, existing environment always wins,
 * missing file is fine. Avoids both a dotenv dependency and node's
 * --env-file flags, which differ across node versions — the reviewer's
 * node version shouldn't decide whether the app starts.
 */
export function loadDotEnv(path = '.env'): void {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return; // no .env — configuration comes from the shell
  }
  for (const line of text.split('\n')) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    const value = match[2] ?? '';
    if (!key || process.env[key] !== undefined) continue;
    process.env[key] = value.replace(/^["']|["']$/g, '');
  }
}
