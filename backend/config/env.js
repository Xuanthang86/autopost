import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

/**
 * Loads key=value pairs from a local .env file without overriding
 * environment variables already injected by the hosting platform.
 */
export function loadLocalEnvFile() {
  try {
    const envPath = path.join(ROOT_DIR, '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore optional .env read errors
  }
}

export function readEnvKey(...names) {
  for (const name of names) {
    const raw = process.env[name];
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
    if (cleaned) return cleaned;
  }
  return '';
}

export function getProviderKey(provider) {
  if (provider === 'openai') return readEnvKey('OPENAI_API_KEY', 'CHATGPT_API_KEY');
  if (provider === 'claude') return readEnvKey('ANTHROPIC_API_KEY', 'CLAUDE_API_KEY');
  return readEnvKey('GEMINI_API_KEY');
}

export function getProviderModel(provider) {
  if (provider === 'openai') return readEnvKey('OPENAI_MODEL') || 'gpt-4o-mini';
  if (provider === 'claude') return readEnvKey('ANTHROPIC_MODEL') || 'claude-sonnet-4-20250514';
  return readEnvKey('GEMINI_MODEL') || 'gemini-helium';
}

export function getAllowedOrigins() {
  const raw = readEnvKey('ALLOWED_ORIGINS');
  if (!raw) return [];
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/**
 * Redacts potential API keys/tokens from error messages before returning to clients.
 */
export function redactSecrets(message) {
  let out = String(message || '');
  out = out.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]');
  out = out.replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/EAA[0-9A-Za-z]{20,}/g, '[REDACTED_TOKEN]');
  out = out.replace(/Bearer\s+[0-9A-Za-z\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  return out;
}

export function getAiProvidersStatus() {
  return {
    gemini: Boolean(getProviderKey('gemini')),
    openai: Boolean(getProviderKey('openai')),
    claude: Boolean(getProviderKey('claude')),
  };
}
