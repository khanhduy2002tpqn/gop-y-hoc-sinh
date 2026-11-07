import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSession } from "@/lib/auth";
import { getConfiguredSmtpSender } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import { getAdminUiSettings } from "@/lib/teacher-config";
import { logout } from "../actions";
import ConfigForm from "./ConfigForm";

export const metadata: Metadata = {
  title: "Cấu hình nhóm & Email – Trang giáo viên",
  robots: { index: false },
};

export default function TeacherConfigPage() {
  return (
    <Suspense
      fallback={<main className="flex flex-1 items-center justify-center text-slate-400">Đang tải...</main>}
    >
      <TeacherConfigContent />
    </Suspense>
  );
}

async function TeacherConfigContent() {
  await connection();
  const school = await getCurrentSchool();
  const session = await getSession();
  if (!session || session.role !== "admin") {
    redirect("/giao-vien");
  }

  const settings = await getAdminUiSettings(school.id);
  const smtpSender = getConfiguredSmtpSender();

  return (
    <main className="flex-1 bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold text-slate-800">
              {school.name
                ? `Cấu hình Email & Tài khoản – ${school.name}`
                : "Cấu hình Email & Tài khoản các nhóm"}
            </h1>
            <p className="text-xs text-slate-500">
              Tài khoản: <span className="font-semibold text-slate-700">{session.username}</span> · Quản trị viên
              {school.name ? ` · Phạm vi áp dụng riêng cho ${school.name}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              href="/giao-vien"
              className="rounded-lg bg-indigo-50 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-100"
            >
              Quay lại bảng góp ý
            </Link>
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
        <ConfigForm initialSettings={settings} smtpSender={smtpSender} />
      </div>
    </main>
  );
}
