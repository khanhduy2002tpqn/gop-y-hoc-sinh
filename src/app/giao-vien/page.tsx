import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { isTeacher, getTeacherPassword } from "@/lib/auth";
import { listFeedback, storageMode } from "@/lib/db";
import { isAiConfigured } from "@/lib/ai";
import LoginForm from "./LoginForm";
import Dashboard from "./Dashboard";
import { logout } from "./actions";

export const metadata: Metadata = {
  title: "Trang giáo viên – Góp ý học sinh",
  robots: { index: false },
};

export default function TeacherPage() {
  // Phần đọc cookie/dữ liệu chạy theo từng request, bọc trong Suspense (Cache Components).
  return (
    <Suspense
      fallback={<main className="flex flex-1 items-center justify-center text-slate-400">Đang tải...</main>}
    >
      <TeacherContent />
    </Suspense>
  );
}

async function TeacherContent() {
  await connection();
  if (!(await isTeacher())) {
    return (
      <main className="flex flex-1 items-center justify-center bg-slate-50 px-4">
        <LoginForm notConfigured={!getTeacherPassword()} />
      </main>
    );
  }

  let feedback: Awaited<ReturnType<typeof listFeedback>> = [];
  let loadError: string | null = null;
  try {
    feedback = await listFeedback();
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Không tải được dữ liệu.";
  }

  const warnings: string[] = [];
  if (!isAiConfigured())
    warnings.push("Chưa cấu hình GEMINI_API_KEY – đang dùng phân loại theo từ khóa (kém chính xác hơn).");
  if (storageMode() === "file")
    warnings.push("Đang lưu dữ liệu vào file cục bộ (.data/). Khi deploy cần cấu hình DATABASE_URL (Neon Postgres).");
  if (!process.env.TEACHER_PASSWORD)
    warnings.push('Đang dùng mật khẩu mặc định "giaovien123". Hãy đặt TEACHER_PASSWORD.');

  return (
    <main className="flex-1 bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📋</span>
            <h1 className="text-lg font-bold text-slate-800">Góp ý học sinh</h1>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/" className="text-slate-500 hover:text-indigo-600">
              Trang học sinh
            </Link>
            <form action={logout}>
              <button className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-200">
                Đăng xuất
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6">
        {warnings.length > 0 && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <ul className="list-inside list-disc space-y-1">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        {loadError ? (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">{loadError}</div>
        ) : (
          <Dashboard feedback={feedback} />
        )}
      </div>
    </main>
  );
}
