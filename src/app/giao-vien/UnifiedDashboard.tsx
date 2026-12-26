"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SessionUser } from "@/lib/teacher-config";
import {
  AUDIO_RETENTION_DAYS,
  getToiletAlertLogLabel,
  TOILET_METRIC_KEYS,
  TOILET_METRICS,
  type TimeSeriesPoint,
  type ToiletDashboardData,
  type ToiletMetricKey,
} from "@/lib/toilet";
import { CATEGORIES, type Category, type Feedback } from "@/lib/types";

const SHORT_CATEGORY_LABELS: Partial<Record<Category, string>> = {
  co_so_vat_chat: "Cơ sở vật chất",
  ung_xu_quan_he: "Văn hóa ứng xử & Quan hệ",
  tam_ly: "Tâm lý học đường",
  the_chat_suc_khoe: "Thể chất & Sức khỏe",
  phuong_phap_day_hoc: "Phương pháp dạy học",
  hoat_dong_giao_duc: "Hoạt động giáo dục & CLB",
  phong_trao_thi_dua: "Phong trào thi đua",
  cong_tac_doan: "Công tác Đoàn",
  cong_tac_xa_hoi_ho_tro: "Hỗ trợ đời sống & Xã hội",
  quan_tri_hanh_chinh: "Quản trị & Hành chính",
  khac: "Nội dung khác",
};

function formatShortTime(iso: string | null) {
  if (!iso) return "Chưa có tín hiệu";
  return new Date(iso).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

function formatTimeRemaining(expiresAtIso: string): string {
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (diffMs <= 0) return "Sắp tự xóa";
  const totalHours = Math.floor(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `Còn ${days} ngày ${hours} giờ`;
  if (hours > 0) return `Còn ${hours} giờ`;
  const mins = Math.max(1, Math.floor(diffMs / (60 * 1000)));
  return `Còn ${mins} phút`;
}

function getVietnamDayKey(date: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    key: `${map.year}-${map.month}-${map.day}`,
    label: `${map.day}/${map.month}`,
  };
}

function SensorIcon({ metric }: { metric: ToiletMetricKey }) {
  const common = {
    className: "h-4 w-4 shrink-0",
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    "aria-hidden": true as const,
  };
  switch (metric) {
    case "DATA0": // Bạo lực
      return (
        <svg {...common}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.2 17 15.5H3L10 3.2Z" />
          <path strokeLinecap="round" d="M10 8v3.2M10 13.4h.01" />
        </svg>
      );
    case "DATA1": // Khói thuốc
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M10.5 3.5c1.5 1.8 3.5 3.5 3.5 6.5a4 4 0 1 1-8 0c0-1.5.7-2.8 1.6-3.8.2 1 .8 1.6 1.5 1.8-.3-1.6.3-3.2 1.4-4.5Z"
          />
        </svg>
      );
    case "DATA5": // Tiếng hét
      return (
        <svg {...common}>
          <path strokeLinecap="round" d="M4 10h2M14 10h2M6.5 6.5v7M13.5 6.5v7M10 4v12" />
        </svg>
      );
    case "DATA4": // Va chạm
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.8 4.8l2.1 2.1M13.1 13.1l2.1 2.1M15.2 4.8l-2.1 2.1M6.9 13.1l-2.1 2.1"
          />
        </svg>
      );
    case "DATA6": // Khí NH3
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.5 8h8.5a2 2 0 1 0-2-2M3.5 11.5h11a2 2 0 1 1-2 2M3.5 15h5.5"
          />
        </svg>
      );
    case "DATA2": // Dọn vệ sinh
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M13.5 3.5 6 11l3 3 7.5-7.5-3-3ZM4.5 15.5l2-2"
          />
        </svg>
      );
    case "DATA3": // Âm thanh lớn
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.5 8.2h2.8l3.7-3v9.6l-3.7-3H3.5V8.2ZM13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.5a6.3 6.3 0 0 1 0 9"
          />
        </svg>
      );
    case "DATA7": // Vòi nước
      return (
        <svg {...common}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M10 3.2S5.2 8.7 5.2 12a4.8 4.8 0 0 0 9.6 0c0-3.3-4.8-8.8-4.8-8.8Z"
          />
        </svg>
      );
  }
}

function InteractiveBarChart({
  data,
  color,
  unit,
  threshold,
  chartId,
}: {
  data: TimeSeriesPoint[];
  color: string;
  unit: string;
  threshold?: number;
  chartId: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.count), threshold ? Math.min(threshold, 5) : 0);
  const chartHeight = 176;
  const chartWidth = Math.max(360, data.length * 24);
  const padLeft = 28;
  const padRight = 10;
  const padTop = 20;
  const padBottom = 26;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.max(9, Math.min(26, step * 0.6));

  const ticks = Array.from(new Set([0, Math.ceil(maxVal / 2), maxVal]));
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[340px]">
        <div className="mb-1.5 flex h-6 items-center justify-between text-xs">
          {activePoint ? (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-0.5 font-medium text-white">
              <span>{activePoint.label}</span>
              <span className="font-bold">
                {activePoint.count} {unit}
              </span>
            </span>
          ) : (
            <span className="text-slate-400">Di chuột lên cột để xem chi tiết</span>
          )}
          {threshold !== undefined && threshold > 0 && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-red-600">
              <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-red-500" />
              Ngưỡng: {threshold}
            </span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-44 w-full select-none"
          role="img"
          aria-label="Biểu đồ cột thống kê"
        >
          <defs>
            <linearGradient id={`bar-${chartId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.95" />
              <stop offset="100%" stopColor={color} stopOpacity="0.55" />
            </linearGradient>
          </defs>

          {ticks.map((tick) => {
            const y = padTop + plotH - (tick / maxVal) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
                  {tick}
                </text>
              </g>
            );
          })}

          {threshold !== undefined && threshold > 0 && threshold <= maxVal && (
            <line
              x1={padLeft}
              y1={padTop + plotH - (threshold / maxVal) * plotH}
              x2={chartWidth - padRight}
              y2={padTop + plotH - (threshold / maxVal) * plotH}
              stroke="#ef4444"
              strokeWidth="1.4"
              strokeDasharray="4 3"
            />
          )}

          {data.map((pt, idx) => {
            const h = (pt.count / maxVal) * plotH;
            const x = padLeft + idx * step + (step - barW) / 2;
            const y = padTop + plotH - h;
            const isHovered = hoveredIdx === idx;
            const showLabel = data.length <= 10 || idx % 3 === 0 || idx === data.length - 1;
            return (
              <g
                key={`${pt.label}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {/* Vùng hover rộng hơn giúp dễ chỉ chuột */}
                <rect
                  x={padLeft + idx * step}
                  y={padTop}
                  width={step}
                  height={plotH}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={pt.count > 0 ? y : padTop + plotH - 3}
                  width={barW}
                  height={pt.count > 0 ? Math.max(4, h) : 3}
                  rx={4}
                  fill={pt.count > 0 ? `url(#bar-${chartId})` : "#e2e8f0"}
                  opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                />
                {pt.count > 0 && (data.length <= 10 || isHovered) && (
                  <text
                    x={x + barW / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill="#334155"
                  >
                    {pt.count}
                  </text>
                )}
                {showLabel && (
                  <text
                    x={padLeft + idx * step + step / 2}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fontSize="9.5"
                    fill={isHovered ? "#0f172a" : "#64748b"}
                    fontWeight={isHovered ? "600" : "400"}
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function ProgressDonut({
  value,
  total,
}: {
  value: number;
  total: number;
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <span className="absolute text-xs font-bold text-slate-800">{pct}%</span>
    </div>
  );
}

export default function UnifiedDashboard({
  initialToilet,
  feedback,
  user,
}: {
  initialToilet: ToiletDashboardData;
  feedback: Feedback[];
  user: SessionUser;
}) {
  const isAdmin = user.role === "admin";
  const [toilet, setToilet] = useState<ToiletDashboardData>(initialToilet);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<ToiletMetricKey>("DATA0");
  const [toiletRange, setToiletRange] = useState<"24h" | "7d">("24h");
  const [logTab, setLogTab] = useState<"events" | "audio" | "emails">("events");
  const [expandedAudioEventId, setExpandedAudioEventId] = useState<string | null>(null);

  const visibleCategories = useMemo<Category[]>(() => {
    if (isAdmin) {
      return (Object.keys(CATEGORIES) as Category[]).filter((k) => k !== "spam");
    }
    return user.categories.filter((k) => k !== "spam");
  }, [isAdmin, user.categories]);

  const [selectedCategory, setSelectedCategory] = useState<Category | null>(
    visibleCategories[0] ?? null,
  );

  const fetchToiletLive = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/toilet", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as ToiletDashboardData;
        setToilet(data);
      }
    } catch {
      // Giữ nguyên dữ liệu hiện tại nếu mạng tạm gián đoạn
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetchToiletLive();
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchToiletLive]);

  const feedbackStats = useMemo(() => {
    const real = feedback.filter((f) => f.category !== "spam");
    const byCategory = visibleCategories.map((cat, idx) => {
      const items = real.filter((f) => f.category === cat);
      return {
        key: cat,
        code: `N${idx + 1}`,
        shortLabel: SHORT_CATEGORY_LABELS[cat] ?? CATEGORIES[cat].label,
        fullLabel: CATEGORIES[cat].label,
        count: items.length,
        unread: items.filter((f) => f.status === "moi").length,
        urgent: items.filter(
          (f) => (f.priority === "khan_cap" || f.priority === "cao") && f.status !== "da_xu_ly",
        ).length,
      };
    });

    return {
      total: real.length,
      unread: real.filter((f) => f.status === "moi").length,
      resolved: real.filter((f) => f.status === "da_xu_ly").length,
      urgent: real.filter(
        (f) => (f.priority === "khan_cap" || f.priority === "cao") && f.status !== "da_xu_ly",
      ).length,
      byCategory,
      maxCatCount: Math.max(1, ...byCategory.map((c) => c.count)),
    };
  }, [feedback, visibleCategories]);

  const selectedCategoryAnalytics = useMemo(() => {
    if (!selectedCategory) return null;
    const items = feedback.filter((f) => f.category === selectedCategory);
    const now = Date.now();
    const buckets: { key: string; label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const p = getVietnamDayKey(new Date(now - i * 24 * 60 * 60 * 1000));
      buckets.push({ key: p.key, label: p.label, count: 0 });
    }
    const idxMap = new Map(buckets.map((b, i) => [b.key, i]));
    for (const item of items) {
      const p = getVietnamDayKey(new Date(item.createdAt));
      const idx = idxMap.get(p.key);
      if (idx !== undefined) buckets[idx].count += 1;
    }

    return {
      total: items.length,
      shortLabel: SHORT_CATEGORY_LABELS[selectedCategory] ?? CATEGORIES[selectedCategory].label,
      series: buckets.map((b) => ({ label: b.label, count: b.count })),
      sentiments: {
        tich_cuc: items.filter((f) => f.sentiment === "tich_cuc").length,
        trung_lap: items.filter((f) => f.sentiment === "trung_lap").length,
        tieu_cuc: items.filter((f) => f.sentiment === "tieu_cuc").length,
      },
      statuses: {
        moi: items.filter((f) => f.status === "moi").length,
        da_xem: items.filter((f) => f.status === "da_xem").length,
        da_xu_ly: items.filter((f) => f.status === "da_xu_ly").length,
      },
    };
  }, [feedback, selectedCategory]);

  const activeMetricMeta = TOILET_METRICS[selectedMetric];
  const activeMetricSeries =
    toiletRange === "24h"
      ? toilet.hourlyByMetric[selectedMetric]
      : toilet.dailyByMetric[selectedMetric];
  const activeMetricEvents = useMemo(
    () => toilet.recentEvents.filter((ev) => ev.metric === selectedMetric).slice(0, 6),
    [toilet.recentEvents, selectedMetric],
  );

  const isAlertState = toilet.systemStatus === "alert";

  return (
    <div className="space-y-8">
      {/* TẦNG 1: Tổng quan nhanh (Bố cục bất đối xứng 60/40: Trạm IoT tối nổi bật + Tóm tắt Góp ý sáng) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className={`relative overflow-hidden rounded-2xl p-6 shadow-xs ring-1 lg:col-span-7 ${
            isAlertState
              ? "bg-gradient-to-br from-red-50/80 via-white to-white ring-red-200"
              : "bg-gradient-to-br from-emerald-50/70 via-white to-white ring-emerald-200/80"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  toilet.deviceStatus === "online"
                    ? "bg-emerald-100 text-emerald-800"
                    : toilet.deviceStatus === "offline"
                      ? "bg-red-100 text-red-800"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    toilet.deviceStatus === "online"
                      ? "bg-emerald-500"
                      : toilet.deviceStatus === "offline"
                        ? "bg-red-500"
                        : "bg-slate-400"
                  }`}
                />
                {toilet.deviceStatus === "online"
                  ? "Trực tuyến"
                  : toilet.deviceStatus === "offline"
                    ? `Mất kết nối (> ${toilet.offlineTimeoutMinutes}p)`
                    : "Chờ tín hiệu"}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {toilet.deviceId} · {formatShortTime(toilet.lastUpdatedAt)}
                {toilet.deviceRssi !== null ? ` · Wi-Fi ${toilet.deviceRssi} dBm` : ""}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void fetchToiletLive()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <svg
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 10a6.5 6.5 0 1 1-1.6-4.3M16.5 3.5v3.2h-3.2"
                />
              </svg>
              <span>{refreshing ? "Đang tải" : "Làm mới"}</span>
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-6">
            <div>
              <div className="text-xs font-medium text-slate-500">Smart Toilet AIoT</div>
              <div
                className={`mt-1 text-3xl font-bold tracking-tight ${
                  isAlertState ? "text-red-700" : "text-emerald-700"
                }`}
              >
                {isAlertState ? "Có cảnh báo" : "Hệ thống ổn định"}
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div>
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    toilet.totalAlertsToday > 0 ? "text-red-600" : "text-slate-900"
                  }`}
                >
                  {toilet.totalAlertsToday}
                </div>
                <div className="text-xs text-slate-500">Cảnh báo 24h</div>
              </div>
              <div className="h-8 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <div className="text-2xl font-bold tabular-nums text-cyan-700">
                  {toilet.todayCounts.DATA7}
                </div>
                <div className="text-xs text-slate-500">Vòi nước</div>
              </div>
              <div className="h-8 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <div className="text-2xl font-bold tabular-nums text-sky-700">
                  {toilet.todayCounts.DATA2}
                </div>
                <div className="text-xs text-slate-500">Gọi dọn</div>
              </div>
            </div>
          </div>
        </div>

        {/* Thẻ tóm tắt Hộp thư góp ý */}
        <div className="flex flex-col justify-between rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200 lg:col-span-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">
                {isAdmin ? "Hộp thư góp ý" : "Góp ý nhóm phụ trách"}
              </div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="text-3xl font-bold text-slate-900">{feedbackStats.total}</span>
                {feedbackStats.urgent > 0 && (
                  <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                    {feedbackStats.urgent} khẩn cấp
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {feedbackStats.unread} chưa đọc · {feedbackStats.resolved} đã xử lý
              </div>
            </div>

            <ProgressDonut value={feedbackStats.resolved} total={feedbackStats.total} />
          </div>

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">Tiến độ giải quyết góp ý</span>
            <Link
              href="/giao-vien/gop-y"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
            >
              <span>Mở chi tiết</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* TẦNG 2: Cảm biến Smart Toilet (Trái: 8 nút cảm biến gọn · Phải: Biểu đồ & Nhật ký) */}
      <section className="rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-slate-900">Cảm biến Smart Toilet</h2>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                toilet.alertRecipientsConfigured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {toilet.alertRecipientsConfigured ? "Mail cảnh báo: Bật" : "Chưa cài email"}
            </span>
          </div>
          {isAdmin && (
            <Link
              href="/giao-vien/cau-hinh#toilet-alert-config"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Cài đặt ngưỡng &amp; Email
            </Link>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: 8 thẻ cảm biến hiển thị rõ giá trị 24h & tổng tích lũy */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-5 lg:grid-cols-2">
            {TOILET_METRIC_KEYS.map((key) => {
              const meta = TOILET_METRICS[key];
              const isSelected = selectedMetric === key;
              const count24h = toilet.todayCounts[key] ?? 0;
              const latestTotal = toilet.latestValues[key] ?? 0;
              const mailEnabled = toilet.enabledMetrics[key] ?? meta.defaultEnabled;
              const hasActivity = count24h > 0 || latestTotal > 0;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedMetric(key)}
                  aria-pressed={isSelected}
                  className={`flex flex-col justify-between rounded-xl p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                    isSelected
                      ? "bg-indigo-50/80 ring-2 ring-indigo-600"
                      : "bg-slate-50/80 ring-1 ring-slate-200/80 hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-lg ${meta.badgeColor}`}
                    >
                      <SensorIcon metric={key} />
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-400">
                        Tổng: <strong className="text-slate-600">{latestTotal}</strong>
                      </span>
                      {mailEnabled && (
                        <span
                          title="Tự động gửi mail khi vượt ngưỡng"
                          className="text-red-500"
                          aria-label="Có gửi email cảnh báo"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            aria-hidden="true"
                          >
                            <rect x="2" y="3.5" width="12" height="9" rx="1.5" />
                            <path d="m2.5 4.5 5.5 4 5.5-4" />
                          </svg>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between gap-1">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-700">
                        {meta.shortLabel}
                      </div>
                      <div className="text-[10px] text-slate-400">24h ({meta.unit})</div>
                    </div>
                    <span
                      className={`text-xl font-bold tabular-nums ${
                        hasActivity && meta.severity === "critical" && count24h > 0
                          ? "text-red-600"
                          : "text-slate-900"
                      }`}
                    >
                      {count24h}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cột phải: Biểu đồ trực quan + Nhật ký gọn */}
          <div className="flex flex-col justify-between lg:col-span-7">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${activeMetricMeta.badgeColor}`}
                  >
                    <SensorIcon metric={selectedMetric} />
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">
                    {activeMetricMeta.label} ({toiletRange === "24h" ? "24 giờ qua" : "7 ngày qua"})
                  </h3>
                </div>

                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setToiletRange("24h")}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      toiletRange === "24h"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    24 giờ
                  </button>
                  <button
                    type="button"
                    onClick={() => setToiletRange("7d")}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      toiletRange === "7d"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    7 ngày
                  </button>
                </div>
              </div>

              <InteractiveBarChart
                chartId={`toilet-${selectedMetric}-${toiletRange}`}
                data={activeMetricSeries}
                color={activeMetricMeta.chartColor}
                unit={activeMetricMeta.unit}
                threshold={toiletRange === "24h" ? toilet.thresholds[selectedMetric] : undefined}
              />
            </div>

            {/* Thanh nhật ký chuyển tab gọn: Sự kiện | File ghi âm (3 ngày) | Email đã gửi */}
            <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="mb-2.5 flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => setLogTab("events")}
                  className={`pb-1 font-semibold transition-colors ${
                    logTab === "events"
                      ? "border-b-2 border-indigo-600 text-indigo-700"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Sự kiện ({activeMetricEvents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLogTab("audio")}
                  className={`inline-flex items-center gap-1.5 pb-1 font-semibold transition-colors ${
                    logTab === "audio"
                      ? "border-b-2 border-red-600 text-red-700"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>Ghi âm bạo lực ({toilet.recentAudioClips?.length ?? 0})</span>
                  {(toilet.recentAudioClips?.length ?? 0) > 0 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setLogTab("emails")}
                  className={`pb-1 font-semibold transition-colors ${
                    logTab === "emails"
                      ? "border-b-2 border-indigo-600 text-indigo-700"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Email đã gửi ({toilet.recentAlertLogs.length})
                </button>
              </div>

              {logTab === "events" ? (
                activeMetricEvents.length === 0 ? (
                  <p className="py-2 text-xs text-slate-400">
                    Chưa có ghi nhận {activeMetricMeta.shortLabel.toLowerCase()} trong 7 ngày qua.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeMetricEvents.slice(0, 5).map((ev) => {
                      const hasAudio = Boolean(ev.audioClipId);
                      const isExpanded = expandedAudioEventId === ev.id;
                      return (
                        <div
                          key={ev.id}
                          className="rounded-lg bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800">
                                +{ev.delta} {activeMetricMeta.unit}
                              </span>
                              <span className="text-slate-400">Tổng: {ev.value}</span>
                              {hasAudio && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedAudioEventId(isExpanded ? null : ev.id)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-200"
                                >
                                  {isExpanded ? "Ẩn ghi âm" : "Nghe file ghi âm"}
                                </button>
                              )}
                            </div>
                            <span className="text-slate-500">{formatShortTime(ev.createdAt)}</span>
                          </div>
                          {ev.detail && (
                            <p className="mt-1 text-[11px] text-slate-600">{ev.detail}</p>
                          )}
                          {hasAudio && isExpanded && ev.audioClipId && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
                              <audio
                                controls
                                preload="none"
                                src={`/api/toilet/audio/${encodeURIComponent(ev.audioClipId)}`}
                                className="h-8 max-w-full flex-1"
                              />
                              <a
                                href={`/api/toilet/audio/${encodeURIComponent(ev.audioClipId)}?download=1`}
                                className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                              >
                                Tải file
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : logTab === "audio" ? (
                (toilet.recentAudioClips?.length ?? 0) === 0 ? (
                  <p className="py-2 text-xs text-slate-400">
                    Chưa có file ghi âm cảnh báo bạo lực nào. File mới sẽ tự động lưu {AUDIO_RETENTION_DAYS} ngày rồi tự xóa.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-slate-500">
                      Tất cả file ghi âm cảnh báo bạo lực được lưu bảo mật và tự động xóa sau{" "}
                      <strong className="text-slate-700">{AUDIO_RETENTION_DAYS} ngày</strong>.
                    </div>
                    {toilet.recentAudioClips.slice(0, 6).map((clip) => (
                      <div
                        key={clip.id}
                        className="rounded-xl bg-red-50/50 p-3 ring-1 ring-red-100"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-red-800">{clip.filename}</span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                              {Math.max(1, Math.round(clip.sizeBytes / 1024))} KB
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="text-slate-500">{formatShortTime(clip.createdAt)}</span>
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                              {formatTimeRemaining(clip.expiresAt)}
                            </span>
                          </div>
                        </div>
                        {clip.transcript && (
                          <p className="mt-1 text-xs text-slate-700 italic">
                            &ldquo;{clip.transcript}&rdquo;
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <audio
                            controls
                            preload="none"
                            src={`/api/toilet/audio/${encodeURIComponent(clip.id)}`}
                            className="h-8 max-w-full flex-1"
                          />
                          <a
                            href={`/api/toilet/audio/${encodeURIComponent(clip.id)}?download=1`}
                            className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                          >
                            Tải file
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : toilet.recentAlertLogs.length === 0 ? (
                <p className="py-2 text-xs text-slate-400">
                  Chưa có email cảnh báo cảm biến nào được gửi.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {toilet.recentAlertLogs.slice(0, 4).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span
                        className={`truncate font-semibold ${
                          log.metric === "DEVICE_ONLINE" ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {getToiletAlertLogLabel(log.metric)}
                      </span>
                      <span className="truncate text-slate-500">{log.recipients}</span>
                      <span className="shrink-0 text-slate-400">{formatShortTime(log.sentAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* TẦNG 3: Thống kê Góp ý học sinh theo nhóm (Click nhóm xem biểu đồ + mở trang chi tiết) */}
      <section className="rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            {isAdmin ? "Thống kê góp ý theo nhóm" : "Thống kê nhóm phụ trách"}
          </h2>
          <Link
            href="/giao-vien/gop-y"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            Xem toàn bộ danh sách →
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Thanh nhóm gọn, ít chữ */}
          <div className="space-y-1.5 lg:col-span-7">
            {feedbackStats.byCategory.map(({ key, code, shortLabel, fullLabel, count, urgent }) => {
              const isSelected = selectedCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  title={fullLabel}
                  onClick={() => setSelectedCategory(key)}
                  aria-pressed={isSelected}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                    isSelected
                      ? "bg-indigo-50/80 ring-2 ring-indigo-600"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                      isSelected
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {code}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-slate-800">
                        {shortLabel}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        {urgent > 0 && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                            {urgent} gấp
                          </span>
                        )}
                        <span className="w-6 text-right text-sm font-bold tabular-nums text-slate-900">
                          {count}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <span
                        className={`block h-full rounded-full transition-all ${CATEGORIES[key].bar}`}
                        style={{ width: `${(count / feedbackStats.maxCatCount) * 100}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cột phải: Biểu đồ riêng của nhóm + thanh cảm xúc/tiến độ trực quan */}
          <div className="flex flex-col justify-between border-t border-slate-100 pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            {selectedCategory && selectedCategoryAnalytics ? (
              <div className="flex h-full flex-col justify-between space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {selectedCategoryAnalytics.shortLabel}
                    </h3>
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                      {selectedCategoryAnalytics.total} góp ý
                    </span>
                  </div>

                  <div className="mt-3">
                    <InteractiveBarChart
                      chartId={`fb-${selectedCategory}`}
                      data={selectedCategoryAnalytics.series}
                      color="#4f46e5"
                      unit="góp ý"
                    />
                  </div>

                  {/* Thanh cảm xúc trực quan */}
                  <div className="mt-4 space-y-3">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Sắc thái</span>
                        <span className="text-slate-500">
                          {selectedCategoryAnalytics.sentiments.tich_cuc} tích cực ·{" "}
                          {selectedCategoryAnalytics.sentiments.trung_lap} trung lập ·{" "}
                          <span className="font-semibold text-rose-600">
                            {selectedCategoryAnalytics.sentiments.tieu_cuc} tiêu cực
                          </span>
                        </span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        {selectedCategoryAnalytics.total > 0 && (
                          <>
                            <span
                              className="bg-emerald-500"
                              style={{
                                width: `${(selectedCategoryAnalytics.sentiments.tich_cuc / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                            <span
                              className="bg-slate-400"
                              style={{
                                width: `${(selectedCategoryAnalytics.sentiments.trung_lap / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                            <span
                              className="bg-rose-500"
                              style={{
                                width: `${(selectedCategoryAnalytics.sentiments.tieu_cuc / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                          </>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Xử lý</span>
                        <span className="text-slate-500">
                          {selectedCategoryAnalytics.statuses.moi} mới ·{" "}
                          {selectedCategoryAnalytics.statuses.da_xem} đã xem ·{" "}
                          <span className="font-semibold text-emerald-700">
                            {selectedCategoryAnalytics.statuses.da_xu_ly} xong
                          </span>
                        </span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        {selectedCategoryAnalytics.total > 0 && (
                          <>
                            <span
                              className="bg-amber-400"
                              style={{
                                width: `${(selectedCategoryAnalytics.statuses.moi / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                            <span
                              className="bg-sky-500"
                              style={{
                                width: `${(selectedCategoryAnalytics.statuses.da_xem / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                            <span
                              className="bg-emerald-500"
                              style={{
                                width: `${(selectedCategoryAnalytics.statuses.da_xu_ly / selectedCategoryAnalytics.total) * 100}%`,
                              }}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <Link
                  href={`/giao-vien/gop-y?category=${encodeURIComponent(selectedCategory)}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
                >
                  <span>Xem chi tiết nhóm này</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Chọn một nhóm để xem biểu đồ.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
