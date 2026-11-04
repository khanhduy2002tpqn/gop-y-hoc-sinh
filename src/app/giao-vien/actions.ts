"use server";

import { revalidatePath } from "next/cache";
import { checkPassword, createSession, destroySession, isTeacher } from "@/lib/auth";
import { classifyFeedback } from "@/lib/ai";
import * as db from "@/lib/db";
import { STATUSES, type Status } from "@/lib/types";

export async function login(_prev: string | null, formData: FormData): Promise<string | null> {
  const password = String(formData.get("password") ?? "");
  if (!checkPassword(password)) {
    // Làm chậm brute-force một chút
    await new Promise((r) => setTimeout(r, 600));
    return "Mật khẩu không đúng.";
  }
  await createSession();
  revalidatePath("/giao-vien");
  return null;
}

export async function logout() {
  await destroySession();
  revalidatePath("/giao-vien");
}

async function requireTeacher() {
  if (!(await isTeacher())) throw new Error("Không có quyền truy cập.");
}

export async function setStatus(id: string, status: Status) {
  await requireTeacher();
  if (!(status in STATUSES)) throw new Error("Trạng thái không hợp lệ.");
  await db.updateStatus(id, status);
  revalidatePath("/giao-vien");
}

export async function removeFeedback(id: string) {
  await requireTeacher();
  await db.deleteFeedback(id);
  revalidatePath("/giao-vien");
}

export async function reclassify(id: string) {
  await requireTeacher();
  const item = await db.getFeedback(id);
  if (!item) throw new Error("Không tìm thấy góp ý.");
  const c = await classifyFeedback(item.content);
  await db.updateClassification(id, c);
  revalidatePath("/giao-vien");
}
