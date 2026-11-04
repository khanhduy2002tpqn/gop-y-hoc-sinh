import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";

export const COOKIE_NAME = "teacher_session";
const MAX_AGE = 60 * 60 * 12; // 12 giờ

const DEV_DEFAULT_PASSWORD = "giaovien123";

/** Mật khẩu giáo viên. Khi chạy production bắt buộc phải đặt TEACHER_PASSWORD. */
export function getTeacherPassword(): string | null {
  if (process.env.TEACHER_PASSWORD) return process.env.TEACHER_PASSWORD;
  return process.env.NODE_ENV === "production" ? null : DEV_DEFAULT_PASSWORD;
}

function secret() {
  return process.env.AUTH_SECRET || getTeacherPassword() || "";
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function checkPassword(input: string) {
  const pw = getTeacherPassword();
  if (!pw) return false;
  return safeEqual(sign(input), sign(pw));
}

export async function createSession() {
  const expires = Date.now() + MAX_AGE * 1000;
  const payload = `teacher.${expires}`;
  const store = await cookies();
  store.set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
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

export async function isTeacher(): Promise<boolean> {
  if (!secret()) return false;
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  if (!value) return false;
  const idx = value.lastIndexOf(".");
  if (idx < 0) return false;
  const payload = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  if (!safeEqual(sig, sign(payload))) return false;
  const expires = Number(payload.split(".")[1]);
  return Number.isFinite(expires) && expires > Date.now();
}
