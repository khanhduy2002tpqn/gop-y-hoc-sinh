"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/lib/teacher-config";
import { logout } from "./actions";

export type TeacherNavKey = "overview" | "feedback" | "config";

interface NavItem {
  key: TeacherNavKey;
  href: string;
  label: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: "overview", href: "/giao-vien", label: "Tổng quan" },
  { key: "feedback", href: "/giao-vien/gop-y", label: "Chi tiết góp ý" },
  { key: "config", href: "/giao-vien/cau-hinh", label: "Cấu hình", adminOnly: true },
];

function NavIcon({ itemKey }: { itemKey: TeacherNavKey }) {
  if (itemKey === "overview") {
    return (
      <svg
        className="h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        aria-hidden="true"
      >
        <rect x="2.75" y="2.75" width="6" height="6" rx="1.5" />
        <rect x="11.25" y="2.75" width="6" height="6" rx="1.5" />
        <rect x="2.75" y="11.25" width="6" height="6" rx="1.5" />
        <rect x="11.25" y="11.25" width="6" height="6" rx="1.5" />
      </svg>
    );
  }
  if (itemKey === "feedback") {
    return (
      <svg
        className="h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.5 5.5A2 2 0 0 1 5.5 3.5h9a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8.25L4.5 17v-2.5h-.25a.75.75 0 0 1-.75-.75V5.5Z"
        />
        <path strokeLinecap="round" d="M7 7.75h6M7 10.75h4" />
      </svg>
    );
  }
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="M3.5 6h3.5M10.5 6h6M3.5 14h6M13 14h3.5" />
      <circle cx="8.75" cy="6" r="1.75" />
      <circle cx="11.25" cy="14" r="1.75" />
    </svg>
  );
}

export default function TeacherNavbar({
  active,
  session,
  schoolName,
}: {
  active: TeacherNavKey;
  session: SessionUser;
  schoolName?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || session.role === "admin",
  );

  const initials = session.username.slice(0, 2).toUpperCase();
  const roleShort =
    session.role === "admin" ? "Quản trị viên" : session.displayName || "Phụ trách nhóm";

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        {/* Khu vực 1: Nhận diện hệ thống */}
        <Link
          href="/giao-vien"
          className="group flex min-w-0 items-center gap-3 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold tracking-tight text-white transition-colors group-hover:bg-indigo-700"
            aria-hidden="true"
          >
            HS
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-[15px]">
                Happy School 4.0
              </span>
              {schoolName && (
                <span className="hidden truncate rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 lg:inline-block">
                  {schoolName}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-500">
              Smart Toilet &amp; Hộp thư góp ý
            </p>
          </div>
        </Link>

        {/* Khu vực 2: Điều hướng chính (Desktop) */}
        <nav
          aria-label="Điều hướng quản trị"
          className="hidden items-center rounded-xl bg-slate-100 p-1 md:flex"
        >
          {visibleItems.map((item) => {
            const isCurrent = item.key === active;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                  isCurrent
                    ? "bg-white font-semibold text-indigo-700 shadow-xs ring-1 ring-slate-200/80"
                    : "font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                }`}
              >
                <NavIcon itemKey={item.key} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Khu vực 3: Tiện ích & Tài khoản (Desktop) */}
        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <span>Trang học sinh</span>
            <svg
              className="h-3.5 w-3.5 text-slate-400"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 3.5h6.5V10M12.5 3.5 5 11" />
            </svg>
          </Link>

          <span className="h-5 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="hidden leading-tight xl:block">
              <div className="text-xs font-semibold text-slate-800">{session.username}</div>
              <div className="max-w-[130px] truncate text-[11px] text-slate-500">{roleShort}</div>
            </div>
          </div>

          <form action={logout}>
            <button
              type="submit"
              aria-label="Đăng xuất khỏi hệ thống"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6.5 2.5h-2a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2M10.5 11l3-3-3-3M13.5 8H6"
                />
              </svg>
              <span>Đăng xuất</span>
            </button>
          </form>
        </div>

        {/* Nút mở menu trên màn hình nhỏ (Mobile) */}
        <button
          ref={toggleBtnRef}
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="teacher-mobile-nav"
          aria-label={mobileOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 md:hidden"
        >
          {mobileOpen ? (
            <svg
              className="h-5 w-5"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path strokeLinecap="round" d="M5 5l10 10M15 5 5 15" />
            </svg>
          ) : (
            <svg
              className="h-5 w-5"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path strokeLinecap="round" d="M3.5 6h13M3.5 10h13M3.5 14h13" />
            </svg>
          )}
        </button>
      </div>

      {/* Menu trượt xuống cho Mobile */}
      {mobileOpen && (
        <div
          id="teacher-mobile-nav"
          className="border-t border-slate-200 bg-white px-4 py-3 md:hidden"
        >
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">
                {session.username}
              </div>
              <div className="truncate text-xs text-slate-500">
                {roleShort}
                {schoolName ? ` · ${schoolName}` : ""}
              </div>
            </div>
          </div>

          <nav aria-label="Điều hướng quản trị di động" className="space-y-1">
            {visibleItems.map((item) => {
              const isCurrent = item.key === active;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-sm transition-colors ${
                    isCurrent
                      ? "bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-200"
                      : "font-medium text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <NavIcon itemKey={item.key} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Trang học sinh
            </Link>
            <form action={logout}>
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 hover:bg-red-100"
              >
                Đăng xuất
              </button>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
