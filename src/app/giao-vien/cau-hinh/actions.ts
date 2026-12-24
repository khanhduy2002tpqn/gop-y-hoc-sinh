"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createSession, getSession } from "@/lib/auth";
import {
  getGeminiKeyPoolSummary,
  getStoredGeminiKeys,
  parseGeminiKeyList,
  saveStoredGeminiKeys,
} from "@/lib/gemini-keys";
import { sendTestEmailToGroup, sendTestToiletAlertEmail } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import {
  saveSettingsFromAdmin,
  type SaveSettingsPayload,
} from "@/lib/teacher-config";
import { saveToiletAlertConfig } from "@/lib/toilet-db";
import type { ToiletAlertConfig } from "@/lib/toilet";
import { CATEGORIES, type Category } from "@/lib/types";

async function requireAdmin() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    throw new Error("Chỉ quản trị viên (admin) mới có quyền truy cập mục cấu hình.");
  }
  return session;
}

export async function saveAdminSettingsAction(
  payload: SaveSettingsPayload,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const school = await getCurrentSchool();
    const updatedAdmin = await saveSettingsFromAdmin(payload, school.id);
    await createSession(updatedAdmin);
    revalidatePath("/giao-vien");
    revalidatePath("/giao-vien/cau-hinh");
    return {
      ok: true,
      message: school.name
        ? `Đã lưu cấu hình email và tài khoản riêng cho ${school.name}.`
        : "Đã lưu cấu hình email và tài khoản các nhóm thành công.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Không thể lưu cấu hình lúc này.",
    };
  }
}

export async function testGroupEmailAction(
  category: Category,
  email: string,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    if (!(category in CATEGORIES) || category === "spam") {
      return { ok: false, error: "Nhóm không hợp lệ." };
    }

    const school = await getCurrentSchool();
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
    const proto = hdrs.get("x-forwarded-proto") || "http";
    const origin = host ? `${proto}://${host.split(",")[0].trim()}` : undefined;

    const { recipients } = await sendTestEmailToGroup(email, category, origin, school);
    return {
      ok: true,
      message: `Đã gửi email kiểm tra tới: ${recipients.join(", ")}`,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Gửi email kiểm tra thất bại.";
    const friendly =
      raw.includes("Invalid login") || raw.includes("535")
        ? "Đăng nhập Gmail SMTP thất bại (sai SMTP_USER hoặc mã App Password 16 ký tự trong SMTP_PASS)."
        : raw;
    return { ok: false, error: friendly };
  }
}

export async function saveToiletConfigAction(
  payload: Partial<ToiletAlertConfig>,
): Promise<{ ok: true; message: string; config: ToiletAlertConfig } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const school = await getCurrentSchool();
    const saved = await saveToiletAlertConfig(school.id, payload);
    revalidatePath("/giao-vien");
    revalidatePath("/giao-vien/cau-hinh");
    return {
      ok: true,
      message: "Đã lưu cấu hình cảnh báo cảm biến Smart Toilet & danh sách email GV phụ trách.",
      config: saved,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Không thể lưu cấu hình Smart Toilet.",
    };
  }
}

export async function testToiletEmailAction(
  recipientEmails: string,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const school = await getCurrentSchool();
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
    const proto = hdrs.get("x-forwarded-proto") || "http";
    const origin = host ? `${proto}://${host.split(",")[0].trim()}` : undefined;

    const { recipients } = await sendTestToiletAlertEmail(recipientEmails, origin, school);
    return {
      ok: true,
      message: `Đã gửi email kiểm tra cảnh báo Smart Toilet tới: ${recipients.join(", ")}`,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Gửi email kiểm tra thất bại.";
    const friendly =
      raw.includes("Invalid login") || raw.includes("535")
        ? "Đăng nhập Gmail SMTP thất bại (sai SMTP_USER hoặc mã App Password 16 ký tự trong SMTP_PASS)."
        : raw;
    return { ok: false, error: friendly };
  }
}

export interface GeminiPoolSummary {
  model: string;
  envKeysMasked: string[];
  storedKeysMasked: { index: number; masked: string }[];
  totalCount: number;
}

export async function addGeminiBackupKeysAction(
  rawKeys: string,
): Promise<{ ok: true; message: string; pool: GeminiPoolSummary } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const incoming = parseGeminiKeyList(rawKeys);
    if (incoming.length === 0) {
      return { ok: false, error: "Vui lòng nhập ít nhất 1 Gemini API Key hợp lệ." };
    }
    const existing = await getStoredGeminiKeys(true);
    await saveStoredGeminiKeys([...existing, ...incoming]);
    const pool = await getGeminiKeyPoolSummary();
    revalidatePath("/giao-vien/cau-hinh");
    return {
      ok: true,
      message: `Đã thêm ${incoming.length} Gemini API Key dự phòng (tổng ${pool.totalCount} key đang hoạt động).`,
      pool,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Không thể lưu Gemini API Key.",
    };
  }
}

export async function removeGeminiBackupKeyAction(
  index: number,
): Promise<{ ok: true; message: string; pool: GeminiPoolSummary } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const existing = await getStoredGeminiKeys(true);
    if (index < 0 || index >= existing.length) {
      return { ok: false, error: "Không tìm thấy key cần xóa." };
    }
    const next = existing.filter((_, idx) => idx !== index);
    await saveStoredGeminiKeys(next);
    const pool = await getGeminiKeyPoolSummary();
    revalidatePath("/giao-vien/cau-hinh");
    return {
      ok: true,
      message: `Đã xóa key dự phòng (còn ${pool.totalCount} key khả dụng).`,
      pool,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Không thể xóa Gemini API Key.",
    };
  }
}
