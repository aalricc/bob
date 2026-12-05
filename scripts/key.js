// The Gemini key: from .env when it exists (local), else the process env (Cloud Run passes the secret as an env var).
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const ENV_FILE = new URL('../.env', import.meta.url);

export function readKey(file = ENV_FILE, env = process.env) {
  if (existsSync(file)) return parseEnv(readFileSync(file, 'utf8')).GEMINI_API_KEY ?? '';
  return env.GEMINI_API_KEY ?? '';
}
