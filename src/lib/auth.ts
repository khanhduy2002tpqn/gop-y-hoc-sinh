import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
import {
  getAccountByUsername,
  getAllAccounts,
  type SessionUser,
} from "./teacher-config";

export type { SessionUser };

export const COOKIE_NAME = "teacher_session";
const MAX_AGE = 60 * 60 * 12; // 12 giờ

async function getSigningSecret(): Promise<string> {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (process.env.TEACHER_PASSWORD) return process.env.TEACHER_PASSWORD;
  const accounts = await getAllAccounts();
  const admin = accounts.find((a) => a.role === "admin");
  if (admin?.password) return `gop-y-secret:${admin.password}`;
  return process.env.NODE_ENV === "production" ? "" : "dev-local-signing-secret";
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
  const accounts = await getAllAccounts();
  return accounts.length > 0;
}

export async function authenticateUser(
  username: string,
  password: string,
): Promise<SessionUser | null> {
  const secretKey = await getSigningSecret();
  if (!secretKey || !username.trim() || !password) return null;

  const account = await getAccountByUsername(username);
  if (!account) return null;

  const ok = safeEqual(signWith(password, secretKey), signWith(account.password, secretKey));
  if (!ok) return null;

  return {
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    categories: account.categories,
  };
}

export async function createSession(user: SessionUser) {
  const secretKey = await getSigningSecret();
  if (!secretKey) throw new Error("Chưa cấu hình khóa bảo mật phiên đăng nhập.");

  const expires = Date.now() + MAX_AGE * 1000;
  const payloadJson = JSON.stringify({ u: user.username, exp: expires });
  const payloadB64 = Buffer.from(payloadJson, "utf8").toString("base64url");
  const sig = signWith(payloadB64, secretKey);

  const store = await cookies();
  store.set(COOKIE_NAME, `${payloadB64}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE_NAME);
}

export async function getSession(): Promise<SessionUser | null> {
  const secretKey = await getSigningSecret();
  if (!secretKey) return null;

  const value = (await cookies()).get(COOKIE_NAME)?.value;
  if (!value) return null;

  const idx = value.lastIndexOf(".");
  if (idx < 0) return null;

  const payloadB64 = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  if (!safeEqual(sig, signWith(payloadB64, secretKey))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      u?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.u !== "string" || typeof parsed.exp !== "number") return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) return null;

    const account = await getAccountByUsername(parsed.u);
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
