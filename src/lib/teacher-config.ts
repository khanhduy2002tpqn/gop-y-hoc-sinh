import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { readTeacherSettingsFromDb, writeTeacherSettingsToDb } from "./db";
import { getCurrentSchool } from "./school";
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
  /** Chuỗi băm scrypt:... hoặc mật khẩu gốc từ biến môi trường / file cục bộ */
  secretValue: string;
}

export interface StoredGroupSetting {
  email: string;
  username: string;
  passwordHash: string;
}

export interface StoredTeacherSettings {
  admin: {
    username: string;
    displayName: string;
    passwordHash: string;
  };
  groups: Partial<Record<Category, StoredGroupSetting>>;
}

export interface AdminUiGroupItem {
  category: Category;
  label: string;
  email: string;
  username: string;
  hasPassword: boolean;
}

export interface AdminUiSettings {
  adminUsername: string;
  adminDisplayName: string;
  adminHasPassword: boolean;
  groups: AdminUiGroupItem[];
}

interface RawFileGroupConfig {
  label?: string;
  email?: string;
  username?: string;
  password?: string;
}

interface RawFileTeacherConfig {
  admin?: {
    username?: string;
    password?: string;
    displayName?: string;
  };
  groups?: Partial<Record<Category, RawFileGroupConfig>>;
}

export const GROUP_CATEGORIES: Category[] = (Object.keys(CATEGORIES) as Category[]).filter(
  (k) => k !== "spam",
);

const LOCAL_SEED_PATH = path.join(process.cwd(), "config", "teachers.json");

export function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plain, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifySecret(input: string, stored: string): boolean {
  if (!input || !stored) return false;
  if (stored.startsWith("scrypt:")) {
    const parts = stored.split(":");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const expected = Buffer.from(expectedHex, "hex");
      const actual = scryptSync(input, salt, expected.length);
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  const key = "gop-y-plain-compare";
  const a = Buffer.from(createHmac("sha256", key).update(input).digest("hex"));
  const b = Buffer.from(createHmac("sha256", key).update(stored).digest("hex"));
  return a.length === b.length && timingSafeEqual(a, b);
}

function sanitizeSeedPassword(pw: string | undefined): string {
  if (!pw) return "";
  if (pw === "change_me") return "";
  if (process.env.NODE_ENV === "production") {
    if (pw === "admin123" || /^nhom\d+_123$/.test(pw)) return "";
  }
  return pw;
}

async function readLocalSeedFile(): Promise<RawFileTeacherConfig> {
  if (process.env.TEACHERS_CONFIG_JSON?.trim()) {
    try {
      return JSON.parse(process.env.TEACHERS_CONFIG_JSON) as RawFileTeacherConfig;
    } catch {
      // Bỏ qua nếu JSON lỗi
    }
  }
  try {
    const text = await fs.readFile(LOCAL_SEED_PATH, "utf8");
    return JSON.parse(text) as RawFileTeacherConfig;
  } catch {
    return {};
  }
}

interface EffectiveGroupConfig {
  category: Category;
  label: string;
  email: string;
  username: string;
  secretValue: string;
}

interface EffectiveConfig {
  admin: {
    username: string;
    displayName: string;
    secretValue: string;
  };
  groups: EffectiveGroupConfig[];
}

async function resolveSchoolId(explicitSchoolId?: string): Promise<string> {
  if (explicitSchoolId && explicitSchoolId.trim()) {
    return explicitSchoolId.trim();
  }
  return (await getCurrentSchool()).id;
}

async function loadEffectiveConfig(explicitSchoolId?: string): Promise<EffectiveConfig> {
  const schoolId = await resolveSchoolId(explicitSchoolId);
  const isDefaultSchool = schoolId === "default";

  let dbData: StoredTeacherSettings | null = null;
  try {
    dbData = await readTeacherSettingsFromDb<StoredTeacherSettings>(schoolId);
  } catch (err) {
    console.error(`[teacher-config] Không đọc được teacher_settings (${schoolId}) từ DB:`, err);
  }

  const seed = isDefaultSchool ? await readLocalSeedFile() : {};

  const adminUsername = (
    dbData?.admin?.username ||
    process.env.ADMIN_USERNAME ||
    seed.admin?.username ||
    "admin"
  ).trim();

  const adminDisplayName = (
    dbData?.admin?.displayName ||
    seed.admin?.displayName ||
    "Quản trị viên (Tất cả các nhóm)"
  ).trim();

  const adminSecret =
    dbData?.admin?.passwordHash ||
    process.env.ADMIN_PASSWORD?.trim() ||
    process.env.TEACHER_PASSWORD?.trim() ||
    sanitizeSeedPassword(seed.admin?.password) ||
    (process.env.NODE_ENV === "production" ? "" : "giaovien123");

  const groups: EffectiveGroupConfig[] = GROUP_CATEGORIES.map((category, idx) => {
    const defaultUsername = `nhom${idx + 1}`;
    const fromDb = dbData?.groups?.[category];
    const fromSeed = seed.groups?.[category];
    const envEmail = isDefaultSchool
      ? process.env[`GROUP_EMAIL_${category.toUpperCase()}`]?.trim()
      : undefined;

    const email = (fromDb ? fromDb.email : envEmail || fromSeed?.email || "").trim();
    const username = (fromDb?.username || fromSeed?.username || defaultUsername).trim();
    const secretValue = fromDb
      ? fromDb.passwordHash
      : sanitizeSeedPassword(fromSeed?.password);

    return {
      category,
      label: CATEGORIES[category].label,
      email,
      username,
      secretValue,
    };
  });

  return {
    admin: {
      username: adminUsername,
      displayName: adminDisplayName,
      secretValue: adminSecret,
    },
    groups,
  };
}

export async function getAllAccounts(explicitSchoolId?: string): Promise<TeacherAccount[]> {
  const effective = await loadEffectiveConfig(explicitSchoolId);
  const accountsByUsername = new Map<string, TeacherAccount>();

  if (effective.admin.username && effective.admin.secretValue) {
    accountsByUsername.set(effective.admin.username.toLowerCase(), {
      username: effective.admin.username,
      secretValue: effective.admin.secretValue,
      displayName: effective.admin.displayName,
      role: "admin",
      categories: [],
    });
  }

  for (const g of effective.groups) {
    if (!g.username) continue;
    const norm = g.username.toLowerCase();
    const existing = accountsByUsername.get(norm);

    if (existing && existing.role === "group") {
      if (!existing.categories.includes(g.category)) {
        existing.categories.push(g.category);
        existing.displayName = existing.categories
          .map((c) => CATEGORIES[c].label.split(":")[0])
          .join(", ");
      }
      if (!existing.secretValue && g.secretValue) {
        existing.secretValue = g.secretValue;
      }
    } else if (!existing && g.secretValue) {
      accountsByUsername.set(norm, {
        username: g.username,
        secretValue: g.secretValue,
        displayName: g.label,
        role: "group",
        categories: [g.category],
      });
    }
  }

  return Array.from(accountsByUsername.values()).filter((a) => Boolean(a.secretValue));
}

export async function getAccountByUsername(
  username: string,
  explicitSchoolId?: string,
): Promise<TeacherAccount | null> {
  const norm = username.trim().toLowerCase();
  if (!norm) return null;
  const all = await getAllAccounts(explicitSchoolId);
  return all.find((a) => a.username.toLowerCase() === norm) ?? null;
}

export function parseEmailList(rawEmail: string): string[] {
  return rawEmail
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter((e) => e.includes("@") && !e.toLowerCase().endsWith("@example.com"));
}

export async function getGroupRecipients(
  category: Category,
  explicitSchoolId?: string,
): Promise<string[]> {
  if (category === "spam") return [];
  const effective = await loadEffectiveConfig(explicitSchoolId);
  const group = effective.groups.find((g) => g.category === category);
  return parseEmailList(group?.email || "");
}

export async function countConfiguredGroupEmails(
  explicitSchoolId?: string,
): Promise<{ configured: number; total: number }> {
  const effective = await loadEffectiveConfig(explicitSchoolId);
  const configured = effective.groups.filter((g) => parseEmailList(g.email).length > 0).length;
  return { configured, total: effective.groups.length };
}

export async function getAdminUiSettings(explicitSchoolId?: string): Promise<AdminUiSettings> {
  const effective = await loadEffectiveConfig(explicitSchoolId);
  return {
    adminUsername: effective.admin.username,
    adminDisplayName: effective.admin.displayName,
    adminHasPassword: Boolean(effective.admin.secretValue),
    groups: effective.groups.map((g) => ({
      category: g.category,
      label: g.label,
      email: g.email,
      username: g.username,
      hasPassword: Boolean(g.secretValue),
    })),
  };
}

export interface SaveSettingsPayload {
  adminUsername: string;
  adminNewPassword?: string;
  groups: Record<
    string,
    {
      email: string;
      username: string;
      newPassword?: string;
      clearPassword?: boolean;
    }
  >;
}

export async function saveSettingsFromAdmin(
  payload: SaveSettingsPayload,
  explicitSchoolId?: string,
): Promise<SessionUser> {
  const schoolId = await resolveSchoolId(explicitSchoolId);
  const existingDb = await readTeacherSettingsFromDb<StoredTeacherSettings>(schoolId);
  const currentEffective = await loadEffectiveConfig(schoolId);

  const adminUsername = payload.adminUsername.trim() || "admin";
  const adminNorm = adminUsername.toLowerCase();

  let adminPasswordHash = existingDb?.admin?.passwordHash ?? "";
  if (payload.adminNewPassword && payload.adminNewPassword.trim().length > 0) {
    if (payload.adminNewPassword.trim().length < 4) {
      throw new Error("Mật khẩu Admin phải có ít nhất 4 ký tự.");
    }
    adminPasswordHash = hashPassword(payload.adminNewPassword.trim());
  } else if (!adminPasswordHash && currentEffective.admin.secretValue) {
    // Giữ nguyên mật khẩu hiện có nếu lưu lần đầu vào DB
    adminPasswordHash = currentEffective.admin.secretValue.startsWith("scrypt:")
      ? currentEffective.admin.secretValue
      : hashPassword(currentEffective.admin.secretValue);
  }

  const nextGroups: Partial<Record<Category, StoredGroupSetting>> = {};

  for (let i = 0; i < GROUP_CATEGORIES.length; i++) {
    const cat = GROUP_CATEGORIES[i];
    const input = payload.groups[cat];
    const prevEffective = currentEffective.groups.find((g) => g.category === cat);
    const prevDb = existingDb?.groups?.[cat];

    const username = (input?.username ?? prevEffective?.username ?? `nhom${i + 1}`).trim();
    if (!username) {
      throw new Error(`Tên đăng nhập của Nhóm ${i + 1} không được để trống.`);
    }
    if (username.toLowerCase() === adminNorm) {
      throw new Error(
        `Tên đăng nhập của Nhóm ${i + 1} ("${username}") không được trùng với tài khoản Admin.`,
      );
    }

    const email = (input?.email ?? "").trim();
    let passwordHash = prevDb?.passwordHash ?? "";
    if (!passwordHash && prevEffective?.secretValue) {
      passwordHash = prevEffective.secretValue.startsWith("scrypt:")
        ? prevEffective.secretValue
        : hashPassword(prevEffective.secretValue);
    }

    if (input?.clearPassword) {
      passwordHash = "";
    } else if (input?.newPassword && input.newPassword.trim().length > 0) {
      if (input.newPassword.trim().length < 4) {
        throw new Error(`Mật khẩu của Nhóm ${i + 1} phải có ít nhất 4 ký tự.`);
      }
      passwordHash = hashPassword(input.newPassword.trim());
    }

    nextGroups[cat] = {
      email,
      username,
      passwordHash,
    };
  }

  const toStore: StoredTeacherSettings = {
    admin: {
      username: adminUsername,
      displayName: currentEffective.admin.displayName,
      passwordHash: adminPasswordHash,
    },
    groups: nextGroups,
  };

  await writeTeacherSettingsToDb(toStore, schoolId);

  return {
    username: adminUsername,
    displayName: currentEffective.admin.displayName,
    role: "admin",
    categories: [],
  };
}
