import type { Metadata } from "next";
import Link from "next/link";
import { getSession, hasAnyAccountConfigured } from "@/lib/auth";
import { listFeedback, storageMode } from "@/lib/db";
import { isAiConfigured } from "@/lib/ai";
import { isMailConfigured } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import { countConfiguredGroupEmails } from "@/lib/teacher-config";
import { getToiletDashboardData } from "@/lib/toilet-db";
import type { ToiletDashboardData } from "@/lib/toilet";
import LoginForm from "./LoginForm";
import TeacherNavbar from "./TeacherNavbar";
import UnifiedDashboard from "./UnifiedDashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const school = await getCurrentSchool();
  return {
    title: school.name
      ? `Dashboard tổng hợp – ${school.name}`
      : "Dashboard tổng hợp – Smart Toilet AIoT & Hộp thư góp ý",
    robots: { index: false },
  };
}

export default async function TeacherPage() {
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
  let toiletData: ToiletDashboardData | null = null;
  let loadError: string | null = null;
  try {
    const [allFeedback, toilet] = await Promise.all([
      listFeedback(school.id),
      getToiletDashboardData(school.id),
    ]);
    feedback =
      session.role === "admin"
        ? allFeedback
        : allFeedback.filter((f) => session.categories.includes(f.category));
    toiletData = toilet;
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
        "Chưa cấu hình SMTP_USER và SMTP_PASS trong .env.local (hoặc trên Vercel) – tính năng gửi email cảnh báo cảm biến và góp ý đang tắt.",
      );
    } else {
      const emailStats = await countConfiguredGroupEmails(school.id);
      if (emailStats.configured === 0 || (toiletData && !toiletData.alertRecipientsConfigured)) {
        showConfigHint = true;
      }
    }
  }

  return (
    <main className="flex-1 bg-slate-50">
      <TeacherNavbar active="overview" session={session} schoolName={school.name} />

      <div className="mx-auto max-w-6xl px-4 py-6">
        {(warnings.length > 0 || showConfigHint) && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <ul className="list-inside list-disc space-y-1">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
              {showConfigHint && (
                <li>
                  Đã bật Gmail SMTP nhưng chưa nhập đủ email nhận cho các nhóm góp ý hoặc email GV phụ trách Smart Toilet. Hãy vào{" "}
                  <Link href="/giao-vien/cau-hinh" className="font-semibold underline">
                    Cấu hình &amp; Email
                  </Link>{" "}
                  để điền.
                </li>
              )}
            </ul>
          </div>
        )}
        {loadError || !toiletData ? (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">
            {loadError || "Không tải được dữ liệu hệ thống."}
          </div>
        ) : (
          <UnifiedDashboard initialToilet={toiletData} feedback={feedback} user={session} />
        )}
      </div>
    </main>
  );
}
