"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createSession, getSession } from "@/lib/auth";
import { sendTestEmailToGroup } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import {
  saveSettingsFromAdmin,
  type SaveSettingsPayload,
} from "@/lib/teacher-config";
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
