"use client";

import { useEffect, useState, useTransition } from "react";
import type { AdminUiSettings } from "@/lib/teacher-config";
import {
  TOILET_METRIC_KEYS,
  TOILET_METRICS,
  type ToiletAlertConfig,
  type ToiletMetricKey,
} from "@/lib/toilet";
import type { Category } from "@/lib/types";
import {
  addGeminiBackupKeysAction,
  removeGeminiBackupKeyAction,
  saveAdminSettingsAction,
  saveToiletConfigAction,
  testGroupEmailAction,
  testToiletEmailAction,
  type GeminiPoolSummary,
} from "./actions";

type SettingsTab = "toilet" | "groups" | "admin";

const SHORT_GROUP_NAMES: Partial<Record<Category, string>> = {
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

interface GroupDraft {
  email: string;
  username: string;
  newPassword: string;
  clearPassword: boolean;
  hasPassword: boolean;
}

export default function SettingsWorkspace({
  initialSettings,
  initialToiletConfig,
  initialGeminiPool,
  smtpSender,
}: {
  initialSettings: AdminUiSettings;
  initialToiletConfig: ToiletAlertConfig;
  initialGeminiPool: GeminiPoolSummary;
  smtpSender: string | null;
}) {
  const [tab, setTab] = useState<SettingsTab>("toilet");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#toilet-alert-config") {
      setTab("toilet");
    }
  }, []);

  // --- State: Smart Toilet Alert ---
  const [toiletEmails, setToiletEmails] = useState(initialToiletConfig.recipientEmails);
  const [cooldownMinutes, setCooldownMinutes] = useState(initialToiletConfig.cooldownMinutes);
  const [deviceKey, setDeviceKey] = useState(initialToiletConfig.deviceKey);
  const [offlineAlertEnabled, setOfflineAlertEnabled] = useState(
    initialToiletConfig.offlineAlertEnabled,
  );
  const [offlineTimeoutMinutes, setOfflineTimeoutMinutes] = useState(
    initialToiletConfig.offlineTimeoutMinutes,
  );
  const [onlineRecoveryAlertEnabled, setOnlineRecoveryAlertEnabled] = useState(
    initialToiletConfig.onlineRecoveryAlertEnabled,
  );
  const [enabledMetrics, setEnabledMetrics] = useState<Record<ToiletMetricKey, boolean>>(
    initialToiletConfig.enabledMetrics,
  );
  const [thresholds, setThresholds] = useState<Record<ToiletMetricKey, number>>(
    initialToiletConfig.thresholds,
  );
  const [toiletBanner, setToiletBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [toiletTestMsg, setToiletTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingToilet, setTestingToilet] = useState(false);
  const [savingToilet, startSaveToilet] = useTransition();

  // --- State: Gemini Key Pool (Xoay key khi hết quota) ---
  const [geminiPool, setGeminiPool] = useState<GeminiPoolSummary>(initialGeminiPool);
  const [newGeminiKeys, setNewGeminiKeys] = useState("");
  const [geminiMsg, setGeminiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingGeminiKeys, startSaveGeminiKeys] = useTransition();

  // --- State: Admin & 11 Groups ---
  const [adminUsername, setAdminUsername] = useState(initialSettings.adminUsername);
  const [adminNewPassword, setAdminNewPassword] = useState("");
  const [adminConfirmPassword, setAdminConfirmPassword] = useState("");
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
  const [adminBanner, setAdminBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingCat, setTestingCat] = useState<string | null>(null);
  const [groupTestResults, setGroupTestResults] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});
  const [savingAdmin, startSaveAdmin] = useTransition();

  const updateGroup = (cat: string, patch: Partial<GroupDraft>) => {
    setGroups((prev) => ({
      ...prev,
      [cat]: { ...prev[cat], ...patch },
    }));
  };

  const handleSaveToilet = (e: React.FormEvent) => {
    e.preventDefault();
    setToiletBanner(null);
    startSaveToilet(async () => {
      const res = await saveToiletConfigAction({
        recipientEmails: toiletEmails,
        cooldownMinutes,
        deviceKey,
        offlineAlertEnabled,
        offlineTimeoutMinutes,
        onlineRecoveryAlertEnabled,
        enabledMetrics,
        thresholds,
      });
      setToiletBanner(res.ok ? { ok: true, text: res.message } : { ok: false, text: res.error });
    });
  };

  const handleAddGeminiKeys = () => {
    setGeminiMsg(null);
    startSaveGeminiKeys(async () => {
      const res = await addGeminiBackupKeysAction(newGeminiKeys);
      if (res.ok) {
        setGeminiPool(res.pool);
        setNewGeminiKeys("");
        setGeminiMsg({ ok: true, text: res.message });
      } else {
        setGeminiMsg({ ok: false, text: res.error });
      }
    });
  };

  const handleRemoveGeminiKey = (index: number) => {
    setGeminiMsg(null);
    startSaveGeminiKeys(async () => {
      const res = await removeGeminiBackupKeyAction(index);
      if (res.ok) {
        setGeminiPool(res.pool);
        setGeminiMsg({ ok: true, text: res.message });
      } else {
        setGeminiMsg({ ok: false, text: res.error });
      }
    });
  };

  const handleTestToiletMail = async () => {
    setTestingToilet(true);
    setToiletTestMsg(null);
    try {
      const res = await testToiletEmailAction(toiletEmails);
      setToiletTestMsg({ ok: res.ok, text: res.ok ? res.message : res.error });
    } finally {
      setTestingToilet(false);
    }
  };

  const handleSaveAdminAndGroups = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminBanner(null);

    if (
      (adminNewPassword.length > 0 || adminConfirmPassword.length > 0) &&
      adminNewPassword !== adminConfirmPassword
    ) {
      setAdminBanner({
        ok: false,
        text: "Mật khẩu xác nhận không khớp với mật khẩu mới.",
      });
      return;
    }

    startSaveAdmin(async () => {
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
        setAdminConfirmPassword("");
        setGroups((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(next)) {
            const d = next[key];
            const nextHasPw = d.clearPassword
              ? false
              : d.newPassword.trim().length > 0
                ? true
                : d.hasPassword;
            next[key] = { ...d, newPassword: "", clearPassword: false, hasPassword: nextHasPw };
          }
          return next;
        });
        setAdminBanner({ ok: true, text: res.message });
      } else {
        setAdminBanner({ ok: false, text: res.error });
      }
    });
  };

  const handleTestGroupMail = async (category: Category) => {
    const email = groups[category]?.email ?? "";
    setTestingCat(category);
    setGroupTestResults((prev) => {
      const copy = { ...prev };
      delete copy[category];
      return copy;
    });
    try {
      const res = await testGroupEmailAction(category, email);
      setGroupTestResults((prev) => ({
        ...prev,
        [category]: { ok: res.ok, text: res.ok ? res.message : res.error },
      }));
    } finally {
      setTestingCat(null);
    }
  };

  const enabledToiletCount = TOILET_METRIC_KEYS.filter((k) => enabledMetrics[k]).length;
  const emailGroupCount = initialSettings.groups.filter((g) =>
    (groups[g.category]?.email ?? "").trim().includes("@"),
  ).length;
  const activeGroupCount = initialSettings.groups.filter((g) => {
    const d = groups[g.category];
    if (!d || d.clearPassword) return false;
    return d.hasPassword || d.newPassword.trim().length > 0;
  }).length;

  const inputCls =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <div className="space-y-5">
      {/* Thanh chuyển mục + trạng thái SMTP gọn trên 1 hàng */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-3 shadow-xs ring-1 ring-slate-200">
        <div role="tablist" aria-label="Nhóm cấu hình" className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "toilet"}
            onClick={() => setTab("toilet")}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === "toilet"
                ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            Cảnh báo Toilet
            <span className="ml-1.5 rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">
              {enabledToiletCount}/8
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "groups"}
            onClick={() => setTab("groups")}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === "groups"
                ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            Nhóm góp ý
            <span className="ml-1.5 rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">
              {emailGroupCount}/{initialSettings.groups.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "admin"}
            onClick={() => setTab("admin")}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === "admin"
                ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            Tài khoản Admin
          </button>
        </div>

        {/* Trạng thái SMTP */}
        <div className="flex items-center gap-2 px-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${smtpSender ? "bg-emerald-500" : "bg-amber-400"}`}
            aria-hidden="true"
          />
          {smtpSender ? (
            <span className="text-slate-600">
              SMTP: <strong className="font-semibold text-slate-800">{smtpSender}</strong>
            </span>
          ) : (
            <span className="font-medium text-amber-800">Chưa cấu hình SMTP_USER / SMTP_PASS</span>
          )}
        </div>
      </div>

      {/* TAB 1: CẤU HÌNH CẢNH BÁO SMART TOILET */}
      {tab === "toilet" && (
        <form
          id="toilet-alert-config"
          onSubmit={handleSaveToilet}
          className="rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Cảnh báo Smart Toilet AIoT</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Gửi mail tự động khi cảm biến vượt ngưỡng hoặc ESP32 tắt nguồn. API:{" "}
                <code>/api/telemetry</code> · <code>/api/toilet/analyze</code>
              </p>
            </div>
            <button
              type="submit"
              disabled={savingToilet}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingToilet ? "Đang lưu..." : "Lưu cấu hình"}
            </button>
          </div>

          {toiletBanner && (
            <div
              className={`mt-4 rounded-xl px-4 py-2.5 text-sm font-medium ${
                toiletBanner.ok
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {toiletBanner.text}
            </div>
          )}

          {/* Thông số chung */}
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-7">
              <label htmlFor="toilet-emails" className="mb-1 block text-xs font-semibold text-slate-700">
                Email GV phụ trách (nhiều email cách nhau bởi dấu phẩy)
              </label>
              <div className="flex gap-2">
                <input
                  id="toilet-emails"
                  type="text"
                  value={toiletEmails}
                  onChange={(e) => setToiletEmails(e.target.value)}
                  placeholder="gv1@gmail.com, gv2@gmail.com"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => void handleTestToiletMail()}
                  disabled={testingToilet || !smtpSender || !toiletEmails.includes("@")}
                  className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
                >
                  {testingToilet ? "Đang gửi..." : "Gửi thử"}
                </button>
              </div>
              {toiletTestMsg && (
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    toiletTestMsg.ok ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  {toiletTestMsg.text}
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="toilet-cooldown" className="mb-1 block text-xs font-semibold text-slate-700">
                Chống trùng (phút)
              </label>
              <input
                id="toilet-cooldown"
                type="number"
                min={1}
                max={1440}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(Number(e.target.value) || 5)}
                className={inputCls}
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="toilet-device-key" className="mb-1 block text-xs font-semibold text-slate-700">
                Mã thiết bị (X-Device-Key)
              </label>
              <input
                id="toilet-device-key"
                type="text"
                value={deviceKey}
                onChange={(e) => setDeviceKey(e.target.value)}
                placeholder="demo-key"
                className={inputCls}
              />
            </div>
          </div>

          {/* 8 cảm biến dạng công tắc gọn */}
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Bật/tắt &amp; ngưỡng gửi mail (trong 1 giờ)</span>
              <span className="text-slate-400">Đang bật {enabledToiletCount}/8 cảm biến</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {TOILET_METRIC_KEYS.map((key) => {
                const meta = TOILET_METRICS[key];
                const enabled = enabledMetrics[key] ?? meta.defaultEnabled;
                const threshold = thresholds[key] ?? meta.defaultThreshold;
                return (
                  <div
                    key={key}
                    className={`rounded-xl p-3.5 transition-colors ring-1 ${
                      enabled
                        ? "bg-indigo-50/40 ring-indigo-200"
                        : "bg-slate-50/70 ring-slate-200/80 opacity-80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800">{meta.shortLabel}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={`Bật gửi mail cho ${meta.label}`}
                        onClick={() =>
                          setEnabledMetrics((prev) => ({ ...prev, [key]: !enabled }))
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 ${
                          enabled ? "bg-indigo-600" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? "translate-x-4.5" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                      <span>Ngưỡng ≥</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        disabled={!enabled}
                        aria-label={`Ngưỡng cho ${meta.label}`}
                        value={threshold}
                        onChange={(e) =>
                          setThresholds((prev) => ({
                            ...prev,
                            [key]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-14 rounded-md border border-slate-200 bg-white px-2 py-1 text-center text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                      />
                      <span>{meta.unit}/h</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Giám sát ESP32 tắt nguồn / mất kết nối */}
          <div className="mt-6 rounded-xl bg-slate-50/80 p-4 ring-1 ring-slate-200/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Cảnh báo ESP32 tắt nguồn / mất kết nối
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  ESP32 gửi nhịp tim mỗi 60 giây. Nếu quá thời gian chờ không nhận tín hiệu, hệ thống sẽ tự gửi Email báo tắt.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={offlineAlertEnabled}
                aria-label="Bật cảnh báo khi ESP32 tắt nguồn"
                onClick={() => setOfflineAlertEnabled((v) => !v)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  offlineAlertEnabled ? "bg-indigo-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                    offlineAlertEnabled ? "translate-x-4.5" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-6 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <span className="font-semibold">Báo tắt sau</span>
                <input
                  type="number"
                  min={2}
                  max={1440}
                  disabled={!offlineAlertEnabled}
                  value={offlineTimeoutMinutes}
                  onChange={(e) =>
                    setOfflineTimeoutMinutes(Math.max(2, Number(e.target.value) || 5))
                  }
                  className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-center font-semibold text-slate-800 disabled:bg-slate-100"
                />
                <span>phút không có tín hiệu</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!offlineAlertEnabled}
                  checked={onlineRecoveryAlertEnabled}
                  onChange={(e) => setOnlineRecoveryAlertEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Gửi email báo lại khi ESP32 kết nối trở lại</span>
              </label>
            </div>
          </div>

          {/* Quản lý Gemini API Key xoay vòng khi hết quota */}
          <div className="mt-5 rounded-xl bg-slate-50/80 p-4 ring-1 ring-slate-200/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Gemini AI phân tích âm thanh &amp; Tự động đổi Key khi hết quota
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Model đang dùng: <strong className="text-slate-800">{geminiPool.model}</strong> · Tổng{" "}
                  <strong className="text-indigo-700">{geminiPool.totalCount} key</strong> sẵn sàng tự xoay khi gặp lỗi 429/hết quota.
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {geminiPool.envKeysMasked.map((masked, idx) => (
                <span
                  key={`env-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-mono text-slate-700 ring-1 ring-slate-200"
                >
                  <span className="rounded bg-emerald-100 px-1 py-0.5 font-sans text-[10px] font-bold text-emerald-700">
                    Env #{idx + 1}
                  </span>
                  {masked}
                </span>
              ))}
              {geminiPool.storedKeysMasked.map((item) => (
                <span
                  key={`stored-${item.index}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-mono text-slate-700 ring-1 ring-indigo-200"
                >
                  <span className="rounded bg-indigo-100 px-1 py-0.5 font-sans text-[10px] font-bold text-indigo-700">
                    Dự phòng
                  </span>
                  {item.masked}
                  <button
                    type="button"
                    onClick={() => handleRemoveGeminiKey(item.index)}
                    disabled={savingGeminiKeys}
                    title="Xóa key dự phòng này"
                    className="ml-0.5 text-slate-400 hover:text-red-600"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newGeminiKeys}
                onChange={(e) => setNewGeminiKeys(e.target.value)}
                placeholder="Dán thêm Gemini API Key dự phòng (nhiều key cách nhau bởi dấu phẩy)"
                className={inputCls}
              />
              <button
                type="button"
                onClick={handleAddGeminiKeys}
                disabled={savingGeminiKeys || newGeminiKeys.trim().length < 10}
                className="shrink-0 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-900 disabled:opacity-50"
              >
                {savingGeminiKeys ? "Đang lưu..." : "Thêm key dự phòng"}
              </button>
            </div>
            {geminiMsg && (
              <p
                className={`mt-1.5 text-xs font-medium ${
                  geminiMsg.ok ? "text-emerald-700" : "text-red-600"
                }`}
              >
                {geminiMsg.text}
              </p>
            )}
          </div>
        </form>
      )}

      {/* TAB 2: EMAIL & TÀI KHOẢN 11 NHÓM GÓP Ý (Dạng danh sách phẳng, không hộp lồng hộp) */}
      {tab === "groups" && (
        <form
          onSubmit={handleSaveAdminAndGroups}
          className="rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Email &amp; Tài khoản các nhóm góp ý</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {emailGroupCount}/{initialSettings.groups.length} nhóm có email ·{" "}
                {activeGroupCount}/{initialSettings.groups.length} tài khoản đang hoạt động
              </p>
            </div>
            <button
              type="submit"
              disabled={savingAdmin}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingAdmin ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>

          {adminBanner && (
            <div
              className={`mt-4 rounded-xl px-4 py-2.5 text-sm font-medium ${
                adminBanner.ok
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {adminBanner.text}
            </div>
          )}

          {/* Header cột trên desktop */}
          <div className="mt-4 hidden grid-cols-12 gap-3 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 md:grid">
            <div className="col-span-3">Nhóm nội dung</div>
            <div className="col-span-4">Email nhận thông báo</div>
            <div className="col-span-2">Tên đăng nhập</div>
            <div className="col-span-3">Mật khẩu</div>
          </div>

          <div className="divide-y divide-slate-100">
            {initialSettings.groups.map((g, idx) => {
              const d = groups[g.category];
              const hasEmail = d.email.trim().includes("@");
              const isTesting = testingCat === g.category;
              const testMsg = groupTestResults[g.category];
              const shortName = SHORT_GROUP_NAMES[g.category] ?? g.label;

              return (
                <div
                  key={g.category}
                  className="grid grid-cols-1 items-start gap-3 py-3.5 md:grid-cols-12 md:items-center md:px-2"
                >
                  {/* Tên nhóm gọn */}
                  <div className="flex items-center gap-2.5 md:col-span-3" title={g.label}>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-600">
                      N{idx + 1}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-800">{shortName}</span>
                  </div>

                  {/* Email + nút gửi thử */}
                  <div className="md:col-span-4">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        aria-label={`Email cho ${shortName}`}
                        value={d.email}
                        onChange={(e) => updateGroup(g.category, { email: e.target.value })}
                        placeholder="email@truong.edu.vn"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        disabled={!smtpSender || !hasEmail || isTesting}
                        onClick={() => void handleTestGroupMail(g.category)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        {isTesting ? "..." : "Thử"}
                      </button>
                    </div>
                    {testMsg && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          testMsg.ok ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {testMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Username */}
                  <div className="md:col-span-2">
                    <input
                      type="text"
                      required
                      aria-label={`Tài khoản ${shortName}`}
                      value={d.username}
                      onChange={(e) => updateGroup(g.category, { username: e.target.value })}
                      className={inputCls}
                    />
                  </div>

                  {/* Mật khẩu */}
                  <div className="md:col-span-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        disabled={d.clearPassword}
                        aria-label={`Mật khẩu ${shortName}`}
                        value={d.newPassword}
                        onChange={(e) =>
                          updateGroup(g.category, {
                            newPassword: e.target.value,
                            clearPassword: false,
                          })
                        }
                        placeholder={d.hasPassword ? "•••••• (đổi mới)" : "Đặt mật khẩu"}
                        autoComplete="new-password"
                        className={`${inputCls} disabled:bg-slate-100`}
                      />
                      {d.hasPassword && (
                        <button
                          type="button"
                          onClick={() =>
                            updateGroup(g.category, {
                              clearPassword: !d.clearPassword,
                              newPassword: !d.clearPassword ? "" : d.newPassword,
                            })
                          }
                          title={d.clearPassword ? "Mở lại đăng nhập" : "Khóa đăng nhập nhóm này"}
                          className={`shrink-0 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                            d.clearPassword
                              ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                              : "bg-slate-100 text-slate-500 hover:text-red-600"
                          }`}
                        >
                          {d.clearPassword ? "Đã khóa" : "Khóa"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </form>
      )}

      {/* TAB 3: TÀI KHOẢN QUẢN TRỊ VIÊN (ADMIN) */}
      {tab === "admin" && (
        <form
          onSubmit={handleSaveAdminAndGroups}
          className="max-w-xl rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200"
        >
          <h2 className="text-base font-bold text-slate-900">Tài khoản Quản trị viên (Admin)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Quản lý toàn bộ cảm biến Smart Toilet, tất cả nhóm góp ý và cấu hình hệ thống.
          </p>

          {adminBanner && (
            <div
              className={`mt-4 rounded-xl px-4 py-2.5 text-sm font-medium ${
                adminBanner.ok
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {adminBanner.text}
            </div>
          )}

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-user" className="mb-1 block text-xs font-semibold text-slate-700">
                Tên đăng nhập
              </label>
              <input
                id="admin-user"
                type="text"
                required
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="mb-1 block text-xs font-semibold text-slate-700">
                Mật khẩu mới (để trống nếu giữ nguyên)
              </label>
              <input
                id="admin-pass"
                type="password"
                value={adminNewPassword}
                onChange={(e) => setAdminNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới"
                autoComplete="new-password"
                className={inputCls}
              />
            </div>

            <div>
              <label
                htmlFor="admin-pass-confirm"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Xác nhận mật khẩu mới
              </label>
              <input
                id="admin-pass-confirm"
                type="password"
                value={adminConfirmPassword}
                onChange={(e) => setAdminConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
                autoComplete="new-password"
                className={`${inputCls} ${
                  adminConfirmPassword.length > 0 && adminConfirmPassword !== adminNewPassword
                    ? "border-red-300 focus:border-red-500 focus:ring-red-100"
                    : ""
                }`}
              />
              {adminConfirmPassword.length > 0 && adminConfirmPassword !== adminNewPassword && (
                <p className="mt-1 text-xs font-medium text-red-600">
                  Mật khẩu xác nhận chưa khớp.
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="submit"
              disabled={savingAdmin}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingAdmin ? "Đang lưu..." : "Cập nhật tài khoản Admin"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
