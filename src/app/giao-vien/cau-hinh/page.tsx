import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getGeminiKeyPoolSummary } from "@/lib/gemini-keys";
import { getConfiguredSmtpSender } from "@/lib/mail";
import { getCurrentSchool } from "@/lib/school";
import { getAdminUiSettings } from "@/lib/teacher-config";
import { getToiletAlertConfig } from "@/lib/toilet-db";
import TeacherNavbar from "../TeacherNavbar";
import SettingsWorkspace from "./SettingsWorkspace";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const school = await getCurrentSchool();
  return {
    title: school.name
      ? `Cấu hình hệ thống & Email – ${school.name}`
      : "Cấu hình hệ thống & Email – Trang quản trị",
    robots: { index: false },
  };
}

export default async function TeacherConfigPage() {
  const school = await getCurrentSchool();
  const session = await getSession();
  if (!session || session.role !== "admin") {
    redirect("/giao-vien");
  }

  const [settings, toiletConfig, geminiPool] = await Promise.all([
    getAdminUiSettings(school.id),
    getToiletAlertConfig(school.id),
    getGeminiKeyPoolSummary(),
  ]);
  const smtpSender = getConfiguredSmtpSender();

  return (
    <main className="flex-1 bg-slate-50">
      <TeacherNavbar active="config" session={session} schoolName={school.name} />

      <div className="mx-auto max-w-6xl px-4 py-6">
        <SettingsWorkspace
          initialSettings={settings}
          initialToiletConfig={toiletConfig}
          initialGeminiPool={geminiPool}
          smtpSender={smtpSender}
        />
      </div>
    </main>
  );
}
