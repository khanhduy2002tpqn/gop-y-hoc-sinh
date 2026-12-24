import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { promises as fs } from "fs";
import path from "path";

const useNeon = Boolean(process.env.DATABASE_URL);
const GLOBAL_KEYS_ID = "gemini-api-keys:global";
const CACHE_TTL_MS = 30_000;

let sqlClient: NeonQueryFunction<false, false> | null = null;
let cachedStoredKeys: { keys: string[]; fetchedAt: number } | null = null;

function sql() {
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL!);
  return sqlClient;
}

function getLocalKeysFile(): string {
  return path.join(process.cwd(), ".data", "gemini-keys.json");
}

export function parseGeminiKeyList(raw: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\r\n,;]+/)
      : [];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parts) {
    const cleaned = String(item || "").trim();
    if (!cleaned || cleaned.length < 10) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

export function getEnvGeminiKeys(): string[] {
  const rawKeys: string[] = [];

  if (process.env.GEMINI_API_KEYS) {
    rawKeys.push(...parseGeminiKeyList(process.env.GEMINI_API_KEYS));
  }
  if (process.env.GEMINI_API_KEY) {
    rawKeys.push(...parseGeminiKeyList(process.env.GEMINI_API_KEY));
  }

  // Hỗ trợ thêm GEMINI_API_KEY_1, GEMINI_API_KEY_2, ... trên Vercel Env
  const numbered = Object.keys(process.env)
    .filter((k) => /^GEMINI_API_KEY_\d+$/.test(k))
    .sort((a, b) => {
      const na = Number(a.replace("GEMINI_API_KEY_", ""));
      const nb = Number(b.replace("GEMINI_API_KEY_", ""));
      return na - nb;
    });

  for (const envName of numbered) {
    rawKeys.push(...parseGeminiKeyList(process.env[envName]));
  }

  return parseGeminiKeyList(rawKeys);
}

export async function getStoredGeminiKeys(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh && cachedStoredKeys && Date.now() - cachedStoredKeys.fetchedAt < CACHE_TTL_MS) {
    return cachedStoredKeys.keys;
  }

  try {
    if (useNeon) {
      await sql()`
        CREATE TABLE IF NOT EXISTS teacher_settings (
          id          TEXT PRIMARY KEY,
          data        JSONB NOT NULL,
          updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      const rows = await sql()`SELECT data FROM teacher_settings WHERE id = ${GLOBAL_KEYS_ID}`;
      const raw = rows.length > 0 ? (rows[0].data as { keys?: unknown })?.keys : [];
      const keys = Array.isArray(raw) ? parseGeminiKeyList(raw.map(String)) : [];
      cachedStoredKeys = { keys, fetchedAt: Date.now() };
      return keys;
    }

    const raw = JSON.parse(await fs.readFile(getLocalKeysFile(), "utf8")) as { keys?: unknown };
    const keys = Array.isArray(raw.keys) ? parseGeminiKeyList(raw.keys.map(String)) : [];
    cachedStoredKeys = { keys, fetchedAt: Date.now() };
    return keys;
  } catch {
    cachedStoredKeys = { keys: [], fetchedAt: Date.now() };
    return [];
  }
}

export async function saveStoredGeminiKeys(keysInput: string[]): Promise<string[]> {
  const keys = parseGeminiKeyList(keysInput);
  const payload = JSON.stringify({ keys });

  if (useNeon) {
    await sql()`
      CREATE TABLE IF NOT EXISTS teacher_settings (
        id          TEXT PRIMARY KEY,
        data        JSONB NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    await sql()`
      INSERT INTO teacher_settings (id, data, updated_at)
      VALUES (${GLOBAL_KEYS_ID}, ${payload}::jsonb, now())
      ON CONFLICT (id)
      DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  } else {
    const file = getLocalKeysFile();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, payload, "utf8");
  }

  cachedStoredKeys = { keys, fetchedAt: Date.now() };
  return keys;
}

export async function getAllGeminiKeys(): Promise<string[]> {
  const envKeys = getEnvGeminiKeys();
  const storedKeys = await getStoredGeminiKeys();
  return parseGeminiKeyList([...envKeys, ...storedKeys]);
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 10) return "••••••";
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

export function getActiveGeminiModel(): string {
  return (process.env.GEMINI_AUDIO_MODEL || process.env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim();
}

export async function getGeminiKeyPoolSummary(): Promise<{
  model: string;
  envKeysMasked: string[];
  storedKeysMasked: { index: number; masked: string }[];
  totalCount: number;
}> {
  const envKeys = getEnvGeminiKeys();
  const storedKeys = await getStoredGeminiKeys(true);
  const all = parseGeminiKeyList([...envKeys, ...storedKeys]);
  return {
    model: getActiveGeminiModel(),
    envKeysMasked: envKeys.map(maskApiKey),
    storedKeysMasked: storedKeys.map((k, index) => ({ index, masked: maskApiKey(k) })),
    totalCount: all.length,
  };
}
