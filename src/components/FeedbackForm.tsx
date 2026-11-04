"use client";

import { useState } from "react";
import { MAX_CONTENT_LENGTH, MIN_CONTENT_LENGTH } from "@/lib/types";

const SUGGESTIONS = [
  "Bài tập về nhà môn ... hơi nhiều, em mong thầy cô ...",
  "Quạt/điều hòa ở phòng học ... bị hỏng",
  "Em muốn trường tổ chức thêm câu lạc bộ ...",
  "Em cảm thấy áp lực vì ...",
];

export default function FeedbackForm() {
  const [content, setContent] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (content.trim().length < MIN_CONTENT_LENGTH) {
      setError("Góp ý quá ngắn, bạn viết thêm một chút nhé.");
      return;
    }
    setState("sending");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Đã có lỗi xảy ra.");
      setState("done");
      setContent("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-lg ring-1 ring-slate-200">
        <div className="text-5xl">💌</div>
        <h2 className="mt-4 text-xl font-bold text-slate-800">Cảm ơn bạn đã góp ý!</h2>
        <p className="mt-2 text-slate-600">
          Ý kiến của bạn đã được gửi ẩn danh tới thầy cô. Mọi góp ý đều được lắng nghe.
        </p>
        <button
          onClick={() => setState("idle")}
          className="mt-6 rounded-xl bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-700"
        >
          Gửi góp ý khác
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white p-6 shadow-lg ring-1 ring-slate-200 sm:p-8">
      <label htmlFor="content" className="block text-lg font-semibold text-slate-800">
        Bạn muốn nói gì với thầy cô và nhà trường?
      </label>
      <p className="mt-1 text-sm text-slate-500">
        Học tập, cơ sở vật chất, bạn bè, cảm xúc của bạn... điều gì cũng được.
      </p>

      <textarea
        id="content"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        maxLength={MAX_CONTENT_LENGTH}
        rows={7}
        placeholder="Viết góp ý của bạn ở đây..."
        className="mt-4 w-full resize-y rounded-xl border border-slate-300 p-4 text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
      />

      {/* Honeypot – ẩn với người dùng thật */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => setContent(s)}
              className="rounded-full bg-slate-100 px-3 py-1 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {s.split(" ...")[0]}…
            </button>
          ))}
        </div>
        <span>
          {content.length}/{MAX_CONTENT_LENGTH}
        </span>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-6 w-full rounded-xl bg-indigo-600 py-3 text-lg font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
      >
        {state === "sending" ? "Đang gửi..." : "Gửi góp ý ẩn danh"}
      </button>

      <p className="mt-4 text-center text-xs text-slate-400">
        🔒 Không thu thập tên, lớp hay địa chỉ IP. Nếu bạn đang gặp nguy hiểm, hãy nói ngay với thầy cô hoặc
        gọi 111 (Tổng đài bảo vệ trẻ em).
      </p>
    </form>
  );
}
