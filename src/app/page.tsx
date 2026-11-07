import Link from "next/link";
import FeedbackForm from "@/components/FeedbackForm";

export default function Home() {
  return (
    <main className="flex-1 bg-gradient-to-b from-indigo-50 via-white to-white">
      <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <header className="text-center">
          <h1 className="text-balance text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Hộp thư góp ý dành cho học sinh
          </h1>

          <p className="mt-3 text-base font-medium text-slate-700 sm:text-lg">
            Hãy chia sẻ những điều em muốn nói tại đây.
          </p>

          <p className="mt-1.5 text-balance text-sm leading-relaxed text-slate-500 sm:text-[15px]">
            Thông tin người góp ý hoàn toàn ẩn danh,{" "}
            <span className="sm:whitespace-nowrap">không thu thập tên, lớp hay địa chỉ IP.</span>
          </p>

          <div className="mt-5 inline-block max-w-xl rounded-xl border border-rose-200/90 bg-rose-50/75 px-5 py-3 text-sm leading-relaxed text-rose-700">
            Nếu em đang gặp nguy hiểm, hãy báo ngay với chúng tôi
            <br className="hidden sm:inline" />{" "}
            hoặc hãy gọi{" "}
            <span className="whitespace-nowrap">
              <a href="tel:111" className="font-bold underline underline-offset-2 hover:text-rose-800">
                111
              </a>{" "}
              - Tổng đài bảo vệ trẻ em.
            </span>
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
