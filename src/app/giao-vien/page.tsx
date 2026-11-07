import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSession, hasAnyAccountConfigured } from "@/lib/auth";
import { listFeedback, storageMode } from "@/lib/db";
import { isAiConfigured } from "@/lib/ai";
import { isMailConfigured } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import { countConfiguredGroupEmails } from "@/lib/teacher-config";
import LoginForm from "./LoginForm";
import Dashboard from "./Dashboard";
import { logout } from "./actions";

export const metadata: Metadata = {
  title: "Trang giáo viên – Hộp thư góp ý dành cho học sinh",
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
  const school = await getCurrentSchool();
  const session = await getSession();
  if (!session) {
    const configured = await hasAnyAccountConfigured();
    return (
      <main className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-10">
        <LoginForm notConfigured={!configured} schoolName={school.name} />
      </main>
    );
  }

  let feedback: Awaited<ReturnType<typeof listFeedback>> = [];
  let loadError: string | null = null;
  try {
    const allFeedback = await listFeedback(school.id);
    feedback =
      session.role === "admin"
        ? allFeedback
        : allFeedback.filter((f) => session.categories.includes(f.category));
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Không tải được dữ liệu.";
  }

  const warnings: string[] = [];
  let showConfigHint = false;
  if (session.role === "admin") {
    if (!isAiConfigured()) {
      warnings.push("Chưa cấu hình GEMINI_API_KEY – đang dùng phân loại theo từ khóa (kém chính xác hơn).");
    }
    if (storageMode() === "file") {
      warnings.push("Đang lưu dữ liệu vào file cục bộ (.data/). Khi deploy cần cấu hình DATABASE_URL (Neon Postgres).");
    }
    if (!isMailConfigured()) {
      warnings.push(
        "Chưa cấu hình SMTP_USER và SMTP_PASS trong .env.local (hoặc trên Vercel) – tính năng gửi email thông báo tự động cho từng nhóm đang tắt.",
      );
    } else {
      const emailStats = await countConfiguredGroupEmails(school.id);
      if (emailStats.configured === 0) {
        showConfigHint = true;
      }
    }
  }

  return (
    <main className="flex-1 bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold text-slate-800">
              {school.name
                ? `Hộp thư góp ý – ${school.name}`
                : "Hộp thư góp ý dành cho học sinh"}
            </h1>
            <p className="text-xs text-slate-500">
              Tài khoản: <span className="font-semibold text-slate-700">{session.username}</span>
              {" · "}
              {session.role === "admin" ? "Quản trị viên (Xem tất cả nhóm)" : session.displayName}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {session.role === "admin" && (
              <Link
                href="/giao-vien/cau-hinh"
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700"
              >
                Cấu hình nhóm & Email
              </Link>
            )}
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
        {(warnings.length > 0 || showConfigHint) && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <ul className="list-inside list-disc space-y-1">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
              {showConfigHint && (
                <li>
                  Đã bật Gmail SMTP nhưng chưa nhập địa chỉ email nhận cho các nhóm
                  {school.name ? ` của ${school.name}` : ""}. Hãy bấm vào{" "}
                  <Link href="/giao-vien/cau-hinh" className="font-semibold underline">
                    Cấu hình nhóm & Email
                  </Link>{" "}
                  để điền.
                </li>
              )}
            </ul>
          </div>
        )}
        {loadError ? (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">{loadError}</div>
        ) : (
          <Dashboard feedback={feedback} user={session} schoolId={school.id} />
        )}
      </div>
    </main>
  );
}
