import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { listFeedback } from "@/lib/db";
import { getCurrentSchool } from "@/lib/school";
import { CATEGORIES, type Category } from "@/lib/types";
import Dashboard from "../Dashboard";
import TeacherNavbar from "../TeacherNavbar";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const school = await getCurrentSchool();
  return {
    title: school.name
      ? `Thống kê chi tiết góp ý – ${school.name}`
      : "Thống kê chi tiết góp ý – Trang giáo viên",
    robots: { index: false },
  };
}

export default async function TeacherFeedbackDetailPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const school = await getCurrentSchool();
  const session = await getSession();
  if (!session) {
    redirect("/giao-vien");
  }

  const params = await searchParams;
  const requestedCategory = params.category ?? "";
  let initialCategory: Category | "" = "";
  if (requestedCategory && requestedCategory in CATEGORIES) {
    const cat = requestedCategory as Category;
    if (session.role === "admin" || session.categories.includes(cat)) {
      initialCategory = cat;
    }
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

  return (
    <main className="flex-1 bg-slate-50">
      <TeacherNavbar active="feedback" session={session} schoolName={school.name} />

      <div className="mx-auto max-w-6xl px-4 py-6">
        {loadError ? (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">{loadError}</div>
        ) : (
          <Dashboard
            feedback={feedback}
            user={session}
            schoolId={school.id}
            initialCategory={initialCategory}
          />
        )}
      </div>
    </main>
  );
}
