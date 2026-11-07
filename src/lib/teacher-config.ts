import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { CATEGORIES, type Category } from "./types";

export type UserRole = "admin" | "group";

export interface SessionUser {
  username: string;
  displayName: string;
  role: UserRole;
  /** Danh sách mã nhóm được phép xem. Rỗng nếu role === "admin" (admin xem tất cả). */
  categories: Category[];
}

export interface TeacherAccount extends SessionUser {
  password: string;
}

interface RawGroupConfig {
  label?: string;
  email?: string;
  username?: string;
  password?: string;
}

interface RawTeacherConfig {
  admin?: {
    username?: string;
    password?: string;
    displayName?: string;
  };
  groups?: Partial<Record<Category, RawGroupConfig>>;
}

const CONFIG_PATH = path.join(process.cwd(), "config", "teachers.json");

export async function readRawTeacherConfig(): Promise<RawTeacherConfig> {
  if (process.env.TEACHERS_CONFIG_JSON?.trim()) {
    try {
      return JSON.parse(process.env.TEACHERS_CONFIG_JSON) as RawTeacherConfig;
    } catch {
      console.error("[teacher-config] TEACHERS_CONFIG_JSON không đúng định dạng JSON.");
    }
  }
  try {
    const text = await fs.readFile(CONFIG_PATH, "utf8");
    return JSON.parse(text) as RawTeacherConfig;
  } catch {
    return {};
  }
}

export async function getAllAccounts(): Promise<TeacherAccount[]> {
  const raw = await readRawTeacherConfig();
  const accountsByUsername = new Map<string, TeacherAccount>();

  const adminUsername = (process.env.ADMIN_USERNAME || raw.admin?.username || "admin").trim();
  const adminPassword =
    process.env.ADMIN_PASSWORD || raw.admin?.password || process.env.TEACHER_PASSWORD || "";
  const adminDisplayName = (raw.admin?.displayName || "Quản trị viên").trim();

  if (adminUsername && adminPassword) {
    accountsByUsername.set(adminUsername.toLowerCase(), {
      username: adminUsername,
      password: adminPassword,
      displayName: adminDisplayName,
      role: "admin",
      categories: [],
    });
  }

  const groups = raw.groups ?? {};
  for (const key of Object.keys(CATEGORIES) as Category[]) {
    if (key === "spam") continue;
    const g = groups[key];
    if (!g) continue;
    const username = (g.username ?? "").trim();
    const password = g.password ?? "";
    if (!username || !password) continue;

    const norm = username.toLowerCase();
    const existing = accountsByUsername.get(norm);
    const groupLabel = CATEGORIES[key].label;

    if (existing && existing.role === "group") {
      if (!existing.categories.includes(key)) {
        existing.categories.push(key);
        existing.displayName = existing.categories
          .map((c) => CATEGORIES[c].label.split(":")[0])
          .join(", ");
      }
    } else if (!existing) {
      accountsByUsername.set(norm, {
        username,
        password,
        displayName: g.label?.trim() || groupLabel,
        role: "group",
        categories: [key],
      });
    }
  }

  return Array.from(accountsByUsername.values());
}

export async function getAccountByUsername(username: string): Promise<TeacherAccount | null> {
  const norm = username.trim().toLowerCase();
  if (!norm) return null;
  const all = await getAllAccounts();
  return all.find((a) => a.username.toLowerCase() === norm) ?? null;
}

export async function getGroupRecipients(category: Category): Promise<string[]> {
  if (category === "spam") return [];
  const envKey = `GROUP_EMAIL_${category.toUpperCase()}`;
  const envVal = process.env[envKey]?.trim();
  const raw = await readRawTeacherConfig();
  const rawEmail = envVal || raw.groups?.[category]?.email || "";

  return rawEmail
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter((e) => e.includes("@") && !e.toLowerCase().endsWith("@example.com"));
}

export async function countConfiguredGroupEmails(): Promise<{ configured: number; total: number }> {
  const keys = (Object.keys(CATEGORIES) as Category[]).filter((k) => k !== "spam");
  let configured = 0;
  for (const k of keys) {
    const list = await getGroupRecipients(k);
    if (list.length > 0) configured += 1;
  }
  return { configured, total: keys.length };
}
