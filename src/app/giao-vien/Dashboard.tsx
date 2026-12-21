"use client";

import { useMemo, useState, useTransition } from "react";
import {
  CATEGORIES,
  PRIORITIES,
  SENTIMENTS,
  STATUSES,
  type Category,
  type Feedback,
  type Priority,
  type Sentiment,
  type Status,
} from "@/lib/types";
import type { SessionUser } from "@/lib/teacher-config";
import { reclassify, removeFeedback, setStatus } from "./actions";

type SortKey = "newest" | "oldest" | "priority";

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-xs font-medium leading-snug ${className}`}>
      {children}
    </span>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function exportCsv(items: Feedback[], filenameSuffix: string) {
  const header = ["Thời gian", "Nội dung", "Tóm tắt", "Danh mục", "Cảm xúc", "Ưu tiên", "Trạng thái", "Từ khóa"];
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = items.map((f) =>
    [
      formatDate(f.createdAt),
      f.content,
      f.summary,
      CATEGORIES[f.category]?.label ?? f.category,
      SENTIMENTS[f.sentiment]?.label ?? f.sentiment,
      PRIORITIES[f.priority]?.label ?? f.priority,
      STATUSES[f.status]?.label ?? f.status,
      f.tags.join(", "),
    ]
      .map((v) => esc(String(v)))
      .join(","),
  );
  const blob = new Blob(["\uFEFF" + [header.map(esc).join(","), ...rows].join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gop-y-${filenameSuffix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Dashboard({
  feedback,
  user,
  schoolId,
  initialCategory = "",
}: {
  feedback: Feedback[];
  user: SessionUser;
  schoolId?: string;
  initialCategory?: Category | "";
}) {
  const isAdmin = user.role === "admin";
  const visibleCategoryKeys = useMemo<Category[]>(
    () => (isAdmin ? (Object.keys(CATEGORIES) as Category[]) : user.categories),
    [isAdmin, user.categories],
  );
  const showCategoryControls = isAdmin || visibleCategoryKeys.length > 1;

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "">(initialCategory);
  const [sentiment, setSentiment] = useState<Sentiment | "">("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [status, setStatusFilter] = useState<Status | "">("");
  const [hideSpam, setHideSpam] = useState(true);
  const [sort, setSort] = useState<SortKey>("newest");

  const stats = useMemo(() => {
    const real = feedback.filter((f) => f.category !== "spam");
    const byCategory = visibleCategoryKeys.map((k) => ({
      key: k,
      count: feedback.filter((f) => f.category === k).length,
    }));
    return {
      total: real.length,
      unread: real.filter((f) => f.status === "moi").length,
      urgent: real.filter((f) => (f.priority === "khan_cap" || f.priority === "cao") && f.status !== "da_xu_ly").length,
      negativePct: real.length
        ? Math.round((real.filter((f) => f.sentiment === "tieu_cuc").length / real.length) * 100)
        : 0,
      byCategory,
      max: Math.max(1, ...byCategory.map((c) => c.count)),
    };
  }, [feedback, visibleCategoryKeys]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = feedback.filter(
      (f) =>
        (!isAdmin || !hideSpam || category === "spam" || f.category !== "spam") &&
        (!category || f.category === category) &&
        (!sentiment || f.sentiment === sentiment) &&
        (!priority || f.priority === priority) &&
        (!status || f.status === status) &&
        (!q ||
          f.content.toLowerCase().includes(q) ||
          f.summary.toLowerCase().includes(q) ||
          f.tags.some((t) => t.toLowerCase().includes(q))),
    );
    return [...list].sort((a, b) => {
      if (sort === "priority") {
        const d = (PRIORITIES[b.priority]?.rank ?? 0) - (PRIORITIES[a.priority]?.rank ?? 0);
        if (d) return d;
      }
      const t = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sort === "oldest" ? -t : t;
    });
  }, [feedback, isAdmin, query, category, sentiment, priority, status, hideSpam, sort]);

  const selectCls =
    "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500";

  return (
    <div className="space-y-6">
      {/* Khung thông tin nhóm dành cho tài khoản phụ trách nhóm */}
      {!isAdmin && (
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Phạm vi quyền xem của tài khoản {user.username}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {user.categories.map((catKey) => (
              <span
                key={catKey}
                className={`inline-flex items-center rounded-xl px-3 py-1.5 text-sm font-semibold ${
                  CATEGORIES[catKey]?.color ?? "bg-slate-100 text-slate-800"
                }`}
              >
                {CATEGORIES[catKey]?.label ?? catKey}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Thống kê */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={isAdmin ? "Tổng góp ý" : "Tổng góp ý của nhóm"} value={stats.total} />
        <StatCard label="Chưa đọc" value={stats.unread} onClick={() => setStatusFilter("moi")} />
        <StatCard
          label="Ưu tiên cao / khẩn cấp chưa xử lý"
          value={stats.urgent}
          highlight={stats.urgent > 0}
          onClick={() => {
            setSort("priority");
            setStatusFilter("");
          }}
        />
        <StatCard label="Tỉ lệ tiêu cực" value={`${stats.negativePct}%`} />
      </section>

      {/* Biểu đồ danh mục (chỉ hiện cho admin hoặc tài khoản phụ trách nhiều nhóm) */}
      {showCategoryControls && (
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-semibold text-slate-800">Phân loại theo nhóm nội dung (AI)</h2>
          <div className="mt-4 space-y-1.5">
            {stats.byCategory.map(({ key, count }) => (
              <button
                key={key}
                onClick={() => setCategory(category === key ? "" : key)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition hover:bg-slate-50 ${
                  category === key ? "bg-indigo-50 ring-1 ring-indigo-200" : ""
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-slate-700">{CATEGORIES[key].label}</span>
                  <span className="shrink-0 font-semibold text-slate-800">{count}</span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <span
                    className={`block h-full rounded-full transition-all ${CATEGORIES[key].bar}`}
                    style={{ width: `${(count / stats.max) * 100}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Bộ lọc */}
      <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm kiếm nội dung..."
          className={`${selectCls} min-w-52 flex-1`}
        />
        {showCategoryControls && (
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "")}
            className={`${selectCls} max-w-full sm:max-w-xs`}
          >
            <option value="">Tất cả nhóm nội dung</option>
            {visibleCategoryKeys.map((k) => (
              <option key={k} value={k}>
                {CATEGORIES[k].label}
              </option>
            ))}
          </select>
        )}
        <select value={sentiment} onChange={(e) => setSentiment(e.target.value as Sentiment | "")} className={selectCls}>
          <option value="">Mọi cảm xúc</option>
          {Object.entries(SENTIMENTS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value as Priority | "")} className={selectCls}>
          <option value="">Mọi mức ưu tiên</option>
          {Object.entries(PRIORITIES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatusFilter(e.target.value as Status | "")} className={selectCls}>
          <option value="">Mọi trạng thái</option>
          {Object.entries(STATUSES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={selectCls}>
          <option value="newest">Mới nhất</option>
          <option value="oldest">Cũ nhất</option>
          <option value="priority">Ưu tiên cao trước</option>
        </select>
        {isAdmin && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={hideSpam} onChange={(e) => setHideSpam(e.target.checked)} />
            Ẩn spam
          </label>
        )}
        <button
          onClick={() =>
            exportCsv(
              filtered,
              schoolId && schoolId !== "default" ? `${schoolId}-${user.username}` : user.username,
            )
          }
          className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
        >
          Xuất CSV
        </button>
      </section>

      {/* Danh sách */}
      <section className="space-y-3">
        <p className="text-sm text-slate-500">Hiển thị {filtered.length} góp ý</p>
        {filtered.length === 0 && (
          <div className="rounded-2xl bg-white p-10 text-center text-slate-500 ring-1 ring-slate-200">
            Chưa có góp ý nào phù hợp.
          </div>
        )}
        {filtered.map((f) => (
          <FeedbackCard key={f.id} item={f} isAdmin={isAdmin} />
        ))}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  highlight,
  onClick,
}: {
  label: string;
  value: number | string;
  highlight?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={`rounded-2xl p-4 text-left shadow-sm ring-1 transition enabled:hover:shadow-md ${
        highlight ? "bg-red-50 ring-red-200" : "bg-white ring-slate-200"
      }`}
    >
      <div className={`text-2xl font-bold ${highlight ? "text-red-700" : "text-slate-800"}`}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </button>
  );
}

function FeedbackCard({ item, isAdmin }: { item: Feedback; isAdmin: boolean }) {
  const [pending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const cat = CATEGORIES[item.category] ?? CATEGORIES.khac;
  const sen = SENTIMENTS[item.sentiment] ?? SENTIMENTS.trung_lap;
  const pri = PRIORITIES[item.priority] ?? PRIORITIES.trung_binh;
  const st = STATUSES[item.status] ?? STATUSES.moi;
  const isLong = item.content.length > 240;

  const run = (fn: () => Promise<void>) =>
    startTransition(async () => {
      try {
        await fn();
      } catch (e) {
        alert(e instanceof Error ? e.message : "Có lỗi xảy ra");
      }
    });

  return (
    <article
      className={`rounded-2xl bg-white p-5 shadow-sm ring-1 transition ${
        item.priority === "khan_cap" && item.status !== "da_xu_ly" ? "ring-2 ring-red-400" : "ring-slate-200"
      } ${pending ? "opacity-50" : ""} ${item.status === "da_xu_ly" ? "opacity-75" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={st.color}>{st.label}</Badge>
        <Badge className={pri.color}>Ưu tiên: {pri.label}</Badge>
        <Badge className={cat.color}>{cat.label}</Badge>
        <Badge className={sen.color}>{sen.label}</Badge>
        <span className="ml-auto text-xs text-slate-400">{formatDate(item.createdAt)}</span>
      </div>

      <h3 className="mt-3 font-semibold text-slate-800">{item.summary}</h3>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">
        {isLong && !expanded ? item.content.slice(0, 240) + "…" : item.content}
      </p>
      {isLong && (
        <button onClick={() => setExpanded(!expanded)} className="mt-1 text-xs font-medium text-indigo-600">
          {expanded ? "Thu gọn" : "Xem đầy đủ"}
        </button>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {item.tags.map((t) => (
          <span key={t} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
            #{t}
          </span>
        ))}
        <span className="text-xs text-slate-400">
          {item.aiSource === "gemini" ? "Phân loại bởi AI" : "Phân loại bằng từ khóa"}
        </span>

        <div className="ml-auto flex flex-wrap gap-2">
          <select
            value={item.status}
            disabled={pending}
            onChange={(e) => run(() => setStatus(item.id, e.target.value as Status))}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            {Object.entries(STATUSES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          {isAdmin && (
            <>
              <button
                disabled={pending}
                onClick={() => run(() => reclassify(item.id))}
                className="rounded-lg bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                title="Cho AI phân loại lại"
              >
                Phân loại lại
              </button>
              <button
                disabled={pending}
                onClick={() => {
                  if (confirm("Xóa góp ý này?")) run(() => removeFeedback(item.id));
                }}
                className="rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                Xóa
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
