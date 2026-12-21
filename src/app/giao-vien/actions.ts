"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { headers } from "next/headers";
import { authenticateUser, createSession, destroySession, getSession, type SessionUser } from "@/lib/auth";
import { classifyFeedback } from "@/lib/ai";
import * as db from "@/lib/db";
import { sendGroupNotificationEmail } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import { STATUSES, type Status } from "@/lib/types";

export async function login(_prev: string | null, formData: FormData): Promise<string | null> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const user = await authenticateUser(username, password);
  if (!user) {
    // Làm chậm brute-force một chút
    await new Promise((r) => setTimeout(r, 600));
    return "Tên đăng nhập hoặc mật khẩu không đúng.";
  }

  await createSession(user);
  revalidatePath("/giao-vien");
  revalidatePath("/giao-vien/gop-y");
  return null;
}

export async function logout() {
  await destroySession();
  revalidatePath("/giao-vien");
  revalidatePath("/giao-vien/gop-y");
}

async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("Không có quyền truy cập. Vui lòng đăng nhập lại.");
  return session;
}

async function requireAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role !== "admin") {
    throw new Error("Chỉ tài khoản quản trị viên (admin) mới được thực hiện thao tác này.");
  }
  return session;
}

export async function setStatus(id: string, status: Status) {
  const session = await requireSession();
  if (!(status in STATUSES)) throw new Error("Trạng thái không hợp lệ.");

  const school = await getCurrentSchool();
  const item = await db.getFeedback(id, school.id);
  if (!item) throw new Error("Không tìm thấy góp ý.");

  if (session.role !== "admin" && !session.categories.includes(item.category)) {
    throw new Error("Bạn không có quyền cập nhật góp ý của nhóm khác.");
  }

  await db.updateStatus(id, status, school.id);
  revalidatePath("/giao-vien");
  revalidatePath("/giao-vien/gop-y");
}

export async function removeFeedback(id: string) {
  await requireAdmin();
  const school = await getCurrentSchool();
  await db.deleteFeedback(id, school.id);
  revalidatePath("/giao-vien");
  revalidatePath("/giao-vien/gop-y");
}

export async function reclassify(id: string) {
  await requireAdmin();
  const school = await getCurrentSchool();
  const item = await db.getFeedback(id, school.id);
  if (!item) throw new Error("Không tìm thấy góp ý.");

  const c = await classifyFeedback(item.content);
  await db.updateClassification(id, c, school.id);

  if (c.category !== item.category && c.category !== "spam") {
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
    const proto = hdrs.get("x-forwarded-proto") || "http";
    const origin = host ? `${proto}://${host.split(",")[0].trim()}` : undefined;
    const updatedItem = { ...item, ...c };

    after(async () => {
      try {
        await sendGroupNotificationEmail(updatedItem, origin, school);
      } catch (err) {
        console.error("[reclassify] email notify failed:", err);
      }
    });
  }

  revalidatePath("/giao-vien");
  revalidatePath("/giao-vien/gop-y");
}
