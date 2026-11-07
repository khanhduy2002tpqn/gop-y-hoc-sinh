import Link from "next/link";
import FeedbackForm from "@/components/FeedbackForm";

export default function Home() {
  return (
    <main className="flex-1 bg-gradient-to-b from-indigo-50 via-white to-white">
      <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <header className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Hộp thư góp ý dành cho học sinh
          </h1>
          <div className="mt-4 space-y-1.5 text-sm leading-relaxed text-slate-600 sm:text-base">
            <p className="font-medium text-slate-700">
              Hãy chia sẻ những điều em muốn nói tại đây.
            </p>
            <p>
              Thông tin người góp ý hoàn toàn ẩn danh, không thu thập tên, lớp hay địa chỉ IP.
            </p>
            <p className="text-rose-700">
              Nếu em đang gặp nguy hiểm, hãy báo ngay với chúng tôi hoặc hãy gọi{" "}
              <a href="tel:111" className="font-semibold underline underline-offset-2">
                111
              </a>{" "}
              - Tổng đài bảo vệ trẻ em
            </p>
          </div>
        </header>

        <div className="mt-8">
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
