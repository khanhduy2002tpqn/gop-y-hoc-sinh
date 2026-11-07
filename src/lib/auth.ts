import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
import { getCurrentSchool } from "./school";
import {
  getAccountByUsername,
  getAllAccounts,
  verifySecret,
  type SessionUser,
} from "./teacher-config";

export type { SessionUser };

export const COOKIE_NAME = "teacher_session";
const MAX_AGE = 60 * 60 * 12; // 12 giờ

function getCookieNameForSchool(schoolId: string): string {
  return schoolId === "default" ? COOKIE_NAME : `${COOKIE_NAME}_${schoolId}`;
}

async function getSigningSecret(schoolId: string): Promise<string> {
  const base =
    process.env.AUTH_SECRET?.trim() ||
    process.env.TEACHER_PASSWORD?.trim() ||
    (await (async () => {
      const accounts = await getAllAccounts(schoolId);
      const admin = accounts.find((a) => a.role === "admin");
      if (admin?.secretValue) return `gop-y-secret:${admin.secretValue}`;
      return process.env.NODE_ENV === "production" ? "" : "dev-local-signing-secret";
    })());

  if (!base) return "";
  return `${base}:school=${schoolId}`;
}

function signWith(payload: string, secretKey: string) {
  return createHmac("sha256", secretKey).update(payload).digest("hex");
}

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function hasAnyAccountConfigured(): Promise<boolean> {
  const school = await getCurrentSchool();
  const accounts = await getAllAccounts(school.id);
  return accounts.length > 0;
}

export async function authenticateUser(
  username: string,
  password: string,
): Promise<SessionUser | null> {
  if (!username.trim() || !password) return null;

  const school = await getCurrentSchool();
  const account = await getAccountByUsername(username, school.id);
  if (!account) return null;

  if (!verifySecret(password, account.secretValue)) return null;

  return {
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    categories: account.categories,
  };
}

export async function createSession(user: SessionUser) {
  const school = await getCurrentSchool();
  const secretKey = await getSigningSecret(school.id);
  if (!secretKey) throw new Error("Chưa cấu hình khóa bảo mật phiên đăng nhập.");

  const expires = Date.now() + MAX_AGE * 1000;
  const payloadJson = JSON.stringify({ u: user.username, s: school.id, exp: expires });
  const payloadB64 = Buffer.from(payloadJson, "utf8").toString("base64url");
  const sig = signWith(payloadB64, secretKey);

  const store = await cookies();
  store.set(getCookieNameForSchool(school.id), `${payloadB64}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  const school = await getCurrentSchool();
  (await cookies()).delete(getCookieNameForSchool(school.id));
}

export async function getSession(): Promise<SessionUser | null> {
  const school = await getCurrentSchool();
  const secretKey = await getSigningSecret(school.id);
  if (!secretKey) return null;

  const value = (await cookies()).get(getCookieNameForSchool(school.id))?.value;
  if (!value) return null;

  const idx = value.lastIndexOf(".");
  if (idx < 0) return null;

  const payloadB64 = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  if (!safeEqual(sig, signWith(payloadB64, secretKey))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      u?: unknown;
      s?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.u !== "string" || typeof parsed.exp !== "number") return null;
    if (typeof parsed.s === "string" && parsed.s !== school.id) return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) return null;

    const account = await getAccountByUsername(parsed.u, school.id);
    if (!account) return null;

    return {
      username: account.username,
      displayName: account.displayName,
      role: account.role,
      categories: account.categories,
    };
  } catch {
    return null;
  }
}
