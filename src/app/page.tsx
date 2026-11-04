import Link from "next/link";
import FeedbackForm from "@/components/FeedbackForm";

export default function Home() {
  return (
    <main className="flex-1 bg-gradient-to-b from-indigo-50 via-white to-white">
      <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <header className="text-center">
          <div className="text-5xl">🗣️</div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Hộp thư góp ý học sinh
          </h1>
          <p className="mt-3 text-slate-600">
            Góp ý <strong>hoàn toàn ẩn danh</strong>. AI sẽ giúp phân loại để thầy cô xử lý nhanh hơn.
          </p>
        </header>

        <div className="mt-10">
          <FeedbackForm />
        </div>

        <footer className="mt-10 text-center text-sm text-slate-400">
          <Link href="/giao-vien" className="hover:text-indigo-600">
            Dành cho giáo viên →
          </Link>
        </footer>
      </div>
    </main>
  );
}
