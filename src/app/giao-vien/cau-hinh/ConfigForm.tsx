"use client";

import { useState, useTransition } from "react";
import type { AdminUiSettings } from "@/lib/teacher-config";
import type { Category } from "@/lib/types";
import { saveAdminSettingsAction, testGroupEmailAction } from "./actions";

interface GroupDraft {
  email: string;
  username: string;
  newPassword: string;
  clearPassword: boolean;
  hasPassword: boolean;
}

export default function ConfigForm({
  initialSettings,
  smtpSender,
}: {
  initialSettings: AdminUiSettings;
  smtpSender: string | null;
}) {
  const [adminUsername, setAdminUsername] = useState(initialSettings.adminUsername);
  const [adminNewPassword, setAdminNewPassword] = useState("");
  const [groups, setGroups] = useState<Record<string, GroupDraft>>(() => {
    const map: Record<string, GroupDraft> = {};
    for (const g of initialSettings.groups) {
      map[g.category] = {
        email: g.email,
        username: g.username,
        newPassword: "",
        clearPassword: false,
        hasPassword: g.hasPassword,
      };
    }
    return map;
  });

  const [saveBanner, setSaveBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingCat, setTestingCat] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [isSaving, startSaveTransition] = useTransition();

  const updateGroup = (cat: string, patch: Partial<GroupDraft>) => {
    setGroups((prev) => ({
      ...prev,
      [cat]: { ...prev[cat], ...patch },
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveBanner(null);

    startSaveTransition(async () => {
      const payloadGroups: Record<
        string,
        { email: string; username: string; newPassword?: string; clearPassword?: boolean }
      > = {};

      for (const g of initialSettings.groups) {
        const d = groups[g.category];
        payloadGroups[g.category] = {
          email: d.email,
          username: d.username,
          newPassword: d.newPassword,
          clearPassword: d.clearPassword,
        };
      }

      const res = await saveAdminSettingsAction({
        adminUsername,
        adminNewPassword,
        groups: payloadGroups,
      });

      if (res.ok) {
        setAdminNewPassword("");
        setGroups((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(next)) {
            const d = next[key];
            const nextHasPw = d.clearPassword
              ? false
              : d.newPassword.trim().length > 0
                ? true
                : d.hasPassword;
            next[key] = {
              ...d,
              newPassword: "",
              clearPassword: false,
              hasPassword: nextHasPw,
            };
          }
          return next;
        });
        setSaveBanner({ ok: true, text: res.message });
      } else {
        setSaveBanner({ ok: false, text: res.error });
      }
    });
  };

  const handleTestMail = async (category: Category) => {
    const email = groups[category]?.email ?? "";
    setTestingCat(category);
    setTestResults((prev) => {
      const copy = { ...prev };
      delete copy[category];
      return copy;
    });
    try {
      const res = await testGroupEmailAction(category, email);
      setTestResults((prev) => ({
        ...prev,
        [category]: { ok: res.ok, text: res.ok ? res.message : res.error },
      }));
    } finally {
      setTestingCat(null);
    }
  };

  const emailCount = initialSettings.groups.filter(
    (g) => (groups[g.category]?.email ?? "").trim().includes("@"),
  ).length;
  const activeAccountCount = initialSettings.groups.filter((g) => {
    const d = groups[g.category];
    if (!d) return false;
    if (d.clearPassword) return false;
    return d.hasPassword || d.newPassword.trim().length > 0;
  }).length;

  const inputCls =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Trạng thái máy chủ gửi email (SMTP) */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-800">Máy chủ gửi thông báo Email (Gmail SMTP)</h2>
            {smtpSender ? (
              <p className="mt-1 text-sm text-slate-600">
                Đang sử dụng địa chỉ gửi đi:{" "}
                <span className="font-semibold text-slate-800">{smtpSender}</span>
              </p>
            ) : (
              <p className="mt-1 text-sm text-amber-800">
                Chưa cấu hình biến môi trường <code>SMTP_USER</code> và <code>SMTP_PASS</code> trong{" "}
                <code>.env.local</code> (hoặc trên Vercel). Bạn vẫn có thể lưu sẵn email các nhóm bên dưới.
              </p>
            )}
          </div>
          <span
            className={`inline-flex items-center rounded-lg px-3 py-1 text-xs font-semibold ${
              smtpSender ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
            }`}
          >
            {smtpSender ? "Đã kết nối SMTP" : "Chưa bật SMTP"}
          </span>
        </div>
      </section>

      {/* Tài khoản Quản trị viên (Admin) */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-800">Tài khoản Quản trị viên (Admin)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Tài khoản Admin xem được tất cả 11 nhóm, mục Spam, xóa/phân loại lại góp ý và chỉnh sửa trang cấu hình này.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Tên đăng nhập Admin
            </label>
            <input
              type="text"
              required
              value={adminUsername}
              onChange={(e) => setAdminUsername(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Đổi mật khẩu Admin (tùy chọn)
            </label>
            <input
              type="password"
              value={adminNewPassword}
              onChange={(e) => setAdminNewPassword(e.target.value)}
              placeholder="Để trống nếu giữ nguyên mật khẩu hiện tại"
              autoComplete="new-password"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Cấu hình 11 Nhóm */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-semibold text-slate-800">
              Cấu hình Email nhận thông báo và Tài khoản cho 11 Nhóm
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Đã nhập email cho <span className="font-semibold text-slate-700">{emailCount}/11</span> nhóm
              {" · "}
              Đã kích hoạt đăng nhập cho{" "}
              <span className="font-semibold text-slate-700">{activeAccountCount}/11</span> nhóm. Nếu một nhóm gửi cho
              nhiều email, ngăn cách bằng dấu phẩy.
            </p>
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSaving ? "Đang lưu..." : "Lưu cấu hình"}
          </button>
        </div>

        {saveBanner && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-sm font-medium ${
              saveBanner.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {saveBanner.text}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {initialSettings.groups.map((g) => {
            const d = groups[g.category];
            const hasEmail = d.email.trim().includes("@");
            const willHavePw = !d.clearPassword && (d.hasPassword || d.newPassword.trim().length > 0);
            const testMsg = testResults[g.category];
            const isTesting = testingCat === g.category;

            return (
              <div
                key={g.category}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-slate-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-800">{g.label}</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        hasEmail ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {hasEmail ? "Đã có email" : "Chưa có email"}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        willHavePw ? "bg-indigo-100 text-indigo-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {willHavePw ? "Đã cấp mật khẩu" : "Chưa đặt mật khẩu"}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
                  {/* Email nhận thông báo */}
                  <div className="md:col-span-6">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Email nhận thông báo của nhóm
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={d.email}
                        onChange={(e) => updateGroup(g.category, { email: e.target.value })}
                        placeholder="Ví dụ: giaovien@gmail.com"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        disabled={!smtpSender || !hasEmail || isTesting}
                        onClick={() => handleTestMail(g.category)}
                        title={
                          !smtpSender
                            ? "Cần cấu hình SMTP_USER và SMTP_PASS trước khi gửi thử"
                            : "Gửi thử 1 email kiểm tra tới địa chỉ này"
                        }
                        className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isTesting ? "Đang gửi..." : "Gửi thử"}
                      </button>
                    </div>
                    {testMsg && (
                      <p className={`mt-1.5 text-xs ${testMsg.ok ? "text-emerald-700" : "text-red-600"}`}>
                        {testMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Username nhóm */}
                  <div className="md:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Tên đăng nhập (username)
                    </label>
                    <input
                      type="text"
                      required
                      value={d.username}
                      onChange={(e) => updateGroup(g.category, { username: e.target.value })}
                      className={inputCls}
                    />
                  </div>

                  {/* Mật khẩu nhóm */}
                  <div className="md:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {d.hasPassword ? "Đổi mật khẩu nhóm" : "Đặt mật khẩu nhóm"}
                    </label>
                    <input
                      type="password"
                      disabled={d.clearPassword}
                      value={d.newPassword}
                      onChange={(e) =>
                        updateGroup(g.category, { newPassword: e.target.value, clearPassword: false })
                      }
                      placeholder={
                        d.hasPassword ? "Để trống = giữ nguyên" : "Nhập mật khẩu để kích hoạt"
                      }
                      autoComplete="new-password"
                      className={`${inputCls} disabled:bg-slate-100`}
                    />
                    {d.hasPassword && (
                      <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <input
                          type="checkbox"
                          checked={d.clearPassword}
                          onChange={(e) =>
                            updateGroup(g.category, {
                              clearPassword: e.target.checked,
                              newPassword: e.target.checked ? "" : d.newPassword,
                            })
                          }
                        />
                        Khóa đăng nhập nhóm này
                      </label>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          {saveBanner ? (
            <span className={`text-sm font-medium ${saveBanner.ok ? "text-emerald-700" : "text-red-600"}`}>
              {saveBanner.text}
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              Mọi thay đổi được lưu trực tiếp vào cơ sở dữ liệu và áp dụng ngay lập tức mà không cần deploy lại.
            </span>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSaving ? "Đang lưu..." : "Lưu toàn bộ cấu hình"}
          </button>
        </div>
      </section>
    </form>
  );
}
