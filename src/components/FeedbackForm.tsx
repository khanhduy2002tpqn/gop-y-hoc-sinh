"use client";

import { useState } from "react";
import { MAX_CONTENT_LENGTH, MIN_CONTENT_LENGTH } from "@/lib/types";

export default function FeedbackForm() {
  const [content, setContent] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (content.trim().length < MIN_CONTENT_LENGTH) {
      setError("Góp ý quá ngắn, em hãy viết thêm một chút nhé.");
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
        <h2 className="text-xl font-bold text-slate-800">Cảm ơn em đã chia sẻ!</h2>
        <p className="mt-2 text-slate-600">
          Ý kiến của em đã được gửi ẩn danh tới thầy cô và nhà trường. Mọi chia sẻ đều được trân trọng và lắng nghe.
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
      <label htmlFor="content" className="block text-base font-semibold text-slate-800">
        Nội dung chia sẻ của em
      </label>
      <p className="mt-1 text-sm text-slate-500">
        Cơ sở vật chất, văn hóa ứng xử, tâm lý - sức khỏe, phương pháp dạy học, hoạt động phong trào - Đoàn, hỗ trợ đời sống hay thủ tục hành chính...
      </p>

      <textarea
        id="content"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        maxLength={MAX_CONTENT_LENGTH}
        rows={7}
        placeholder="Viết những điều em muốn nói tại đây..."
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

      <div className="mt-2 text-right text-xs text-slate-400">
        {content.length}/{MAX_CONTENT_LENGTH}
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-4 w-full rounded-xl bg-indigo-600 py-3 text-lg font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
      >
        {state === "sending" ? "Đang gửi..." : "Gửi góp ý ẩn danh"}
      </button>
    </form>
  );
}
