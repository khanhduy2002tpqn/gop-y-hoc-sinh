import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { promises as fs } from "fs";
import path from "path";
import { normalizeCategoryKey, type Classification, type Feedback, type Status } from "./types";

/**
 * Lớp lưu trữ:
 * - Có DATABASE_URL  -> dùng Neon Postgres (dùng khi deploy lên Vercel).
 * - Không có         -> lưu file JSON trong thư mục .data (chỉ dùng khi chạy thử trên máy).
 */

const useNeon = Boolean(process.env.DATABASE_URL);

// ---------------- Neon Postgres ----------------
let sqlClient: NeonQueryFunction<false, false> | null = null;
let schemaReady: Promise<void> | null = null;

function sql() {
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL!);
  return sqlClient;
}

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql()`
        CREATE TABLE IF NOT EXISTS feedback (
          id          TEXT PRIMARY KEY,
          content     TEXT NOT NULL,
          category    TEXT NOT NULL,
          sentiment   TEXT NOT NULL,
          priority    TEXT NOT NULL,
          summary     TEXT NOT NULL,
          tags        JSONB NOT NULL DEFAULT '[]'::jsonb,
          status      TEXT NOT NULL DEFAULT 'moi',
          ai_source   TEXT NOT NULL,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql()`
        CREATE TABLE IF NOT EXISTS teacher_settings (
          id          TEXT PRIMARY KEY,
          data        JSONB NOT NULL,
          updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToFeedback(r: any): Feedback {
  return {
    id: r.id,
    content: r.content,
    category: normalizeCategoryKey(String(r.category ?? "")),
    sentiment: r.sentiment,
    priority: r.priority,
    summary: r.summary,
    tags: Array.isArray(r.tags) ? r.tags : [],
    status: r.status,
    aiSource: r.ai_source,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

// ---------------- File JSON (local) ----------------
const DATA_FILE = path.join(process.cwd(), ".data", "feedback.json");
const SETTINGS_FILE = path.join(process.cwd(), ".data", "teacher-settings.json");

async function readFile(): Promise<Feedback[]> {
  if (process.env.VERCEL) {
    throw new Error("Chưa cấu hình DATABASE_URL. Hãy kết nối Neon Postgres cho project trên Vercel.");
  }
  try {
    const raw: Feedback[] = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    return raw.map((item) => ({ ...item, category: normalizeCategoryKey(String(item.category ?? "")) }));
  } catch {
    return [];
  }
}

async function writeFile(items: Feedback[]) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(items, null, 2), "utf8");
}

// ---------------- API công khai ----------------

export async function createFeedback(content: string, c: Classification): Promise<Feedback> {
  const item: Feedback = {
    id: crypto.randomUUID(),
    content,
    ...c,
    status: "moi",
    createdAt: new Date().toISOString(),
  };
  if (useNeon) {
    await ensureSchema();
    await sql()`
      INSERT INTO feedback (id, content, category, sentiment, priority, summary, tags, status, ai_source, created_at)
      VALUES (${item.id}, ${item.content}, ${item.category}, ${item.sentiment}, ${item.priority},
              ${item.summary}, ${JSON.stringify(item.tags)}::jsonb, ${item.status}, ${item.aiSource}, ${item.createdAt})`;
  } else {
    const items = await readFile();
    items.unshift(item);
    await writeFile(items);
  }
  return item;
}

export async function listFeedback(): Promise<Feedback[]> {
  if (useNeon) {
    await ensureSchema();
    const rows = await sql()`SELECT * FROM feedback ORDER BY created_at DESC LIMIT 2000`;
    return rows.map(rowToFeedback);
  }
  return readFile();
}

export async function getFeedback(id: string): Promise<Feedback | null> {
  if (useNeon) {
    await ensureSchema();
    const rows = await sql()`SELECT * FROM feedback WHERE id = ${id}`;
    return rows[0] ? rowToFeedback(rows[0]) : null;
  }
  return (await readFile()).find((f) => f.id === id) ?? null;
}

export async function updateStatus(id: string, status: Status) {
  if (useNeon) {
    await ensureSchema();
    await sql()`UPDATE feedback SET status = ${status} WHERE id = ${id}`;
    return;
  }
  const items = await readFile();
  const f = items.find((x) => x.id === id);
  if (f) f.status = status;
  await writeFile(items);
}

export async function updateClassification(id: string, c: Classification) {
  if (useNeon) {
    await ensureSchema();
    await sql()`
      UPDATE feedback SET category = ${c.category}, sentiment = ${c.sentiment}, priority = ${c.priority},
        summary = ${c.summary}, tags = ${JSON.stringify(c.tags)}::jsonb, ai_source = ${c.aiSource}
      WHERE id = ${id}`;
    return;
  }
  const items = await readFile();
  const f = items.find((x) => x.id === id);
  if (f) Object.assign(f, c);
  await writeFile(items);
}

export async function deleteFeedback(id: string) {
  if (useNeon) {
    await ensureSchema();
    await sql()`DELETE FROM feedback WHERE id = ${id}`;
    return;
  }
  await writeFile((await readFile()).filter((f) => f.id !== id));
}

export function storageMode() {
  return useNeon ? "neon" : "file";
}

export async function readTeacherSettingsFromDb<T>(): Promise<T | null> {
  if (useNeon) {
    await ensureSchema();
    const rows = await sql()`SELECT data FROM teacher_settings WHERE id = 'default' LIMIT 1`;
    return (rows[0]?.data as T | undefined) ?? null;
  }
  try {
    return JSON.parse(await fs.readFile(SETTINGS_FILE, "utf8")) as T;
  } catch {
    return null;
  }
}

export async function writeTeacherSettingsToDb<T>(data: T): Promise<void> {
  if (useNeon) {
    await ensureSchema();
    const json = JSON.stringify(data);
    await sql()`
      INSERT INTO teacher_settings (id, data, updated_at)
      VALUES ('default', ${json}::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
    return;
  }
  await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(data, null, 2), "utf8");
}
