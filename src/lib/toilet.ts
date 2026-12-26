export const TOILET_METRICS = {
  DATA0: {
    key: "DATA0",
    label: "Phát hiện bạo lực",
    shortLabel: "Bạo lực",
    unit: "lần",
    severity: "critical" as const,
    barColor: "bg-red-500",
    badgeColor: "bg-red-100 text-red-800",
    chartColor: "#ef4444",
    defaultEnabled: true,
    defaultThreshold: 1,
    description: "AI phát hiện ngôn từ bạo lực trong khu vực nhà vệ sinh.",
  },
  DATA1: {
    key: "DATA1",
    label: "Khói thuốc lá",
    shortLabel: "Khói thuốc",
    unit: "lần",
    severity: "critical" as const,
    barColor: "bg-orange-500",
    badgeColor: "bg-orange-100 text-orange-800",
    chartColor: "#f97316",
    defaultEnabled: true,
    defaultThreshold: 1,
    description: "Cảm biến MP-2 phát hiện khói thuốc lá hoặc khí cháy bất thường.",
  },
  DATA5: {
    key: "DATA5",
    label: "Tiếng hét",
    shortLabel: "Tiếng hét",
    unit: "lần",
    severity: "critical" as const,
    barColor: "bg-rose-500",
    badgeColor: "bg-rose-100 text-rose-800",
    chartColor: "#f43f5e",
    defaultEnabled: true,
    defaultThreshold: 1,
    description: "AI phát hiện tiếng la hét bất thường cần kiểm tra khẩn cấp.",
  },
  DATA4: {
    key: "DATA4",
    label: "Va chạm mạnh",
    shortLabel: "Va chạm",
    unit: "lần",
    severity: "critical" as const,
    barColor: "bg-amber-600",
    badgeColor: "bg-amber-100 text-amber-800",
    chartColor: "#d97706",
    defaultEnabled: true,
    defaultThreshold: 1,
    description: "AI phát hiện âm thanh va đập, đổ vỡ mạnh.",
  },
  DATA6: {
    key: "DATA6",
    label: "Khí mùi hôi NH3",
    shortLabel: "Khí NH3",
    unit: "lần",
    severity: "critical" as const,
    barColor: "bg-yellow-500",
    badgeColor: "bg-yellow-100 text-yellow-800",
    chartColor: "#eab308",
    defaultEnabled: true,
    defaultThreshold: 1,
    description: "Cảm biến MQ135 phát hiện nồng độ khí NH3 vượt ngưỡng.",
  },
  DATA2: {
    key: "DATA2",
    label: "Yêu cầu dọn vệ sinh",
    shortLabel: "Dọn vệ sinh",
    unit: "lần",
    severity: "warning" as const,
    barColor: "bg-sky-500",
    badgeColor: "bg-sky-100 text-sky-800",
    chartColor: "#0ea5e9",
    defaultEnabled: false,
    defaultThreshold: 1,
    description: "Học sinh nhấn nút / cảm biến báo hết giấy hoặc cần dọn vệ sinh.",
  },
  DATA3: {
    key: "DATA3",
    label: "Âm thanh lớn",
    shortLabel: "Âm thanh lớn",
    unit: "lần",
    severity: "warning" as const,
    barColor: "bg-purple-500",
    badgeColor: "bg-purple-100 text-purple-800",
    chartColor: "#a855f7",
    defaultEnabled: false,
    defaultThreshold: 3,
    description: "Phát hiện tiếng ồn lớn bất thường trong khu vực nhà vệ sinh.",
  },
  DATA7: {
    key: "DATA7",
    label: "Sử dụng vòi nước",
    shortLabel: "Vòi nước",
    unit: "lượt",
    severity: "info" as const,
    barColor: "bg-cyan-500",
    badgeColor: "bg-cyan-100 text-cyan-800",
    chartColor: "#06b6d4",
    defaultEnabled: false,
    defaultThreshold: 30,
    description: "Đếm lượt sử dụng vòi nước rửa tay không chạm (cảnh báo nếu tăng đột biến nghi rò rỉ).",
  },
} as const;

export type ToiletMetricKey = keyof typeof TOILET_METRICS;

export type ToiletAlertLogMetric = ToiletMetricKey | "DEVICE_OFFLINE" | "DEVICE_ONLINE";

export const TOILET_METRIC_KEYS = Object.keys(TOILET_METRICS) as ToiletMetricKey[];

export const CRITICAL_TOILET_METRICS: ToiletMetricKey[] = [
  "DATA0",
  "DATA1",
  "DATA5",
  "DATA4",
  "DATA6",
];

export const AUDIO_RETENTION_DAYS = 3;

export interface ToiletAudioClipMeta {
  id: string;
  schoolId: string;
  deviceId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  transcript: string;
  metrics: ToiletMetricKey[];
  createdAt: string;
  expiresAt: string;
}

export interface ToiletEvent {
  id: string;
  schoolId: string;
  deviceId: string;
  metric: ToiletMetricKey;
  value: number;
  delta: number;
  isAlert: boolean;
  detail: string;
  audioClipId?: string | null;
  createdAt: string;
}

export interface ToiletAlertLog {
  id: string;
  schoolId: string;
  deviceId: string;
  metric: ToiletAlertLogMetric;
  recipients: string;
  subject: string;
  sentAt: string;
}

export interface ToiletDeviceRecord {
  schoolId: string;
  deviceId: string;
  lastSeenAt: string;
  status: "online" | "offline";
  offlineNotifiedAt: string | null;
  rssi: number | null;
  uptimeSec: number | null;
  firmwareVersion: string;
  lastOrigin: string;
}

export interface ToiletAlertConfig {
  recipientEmails: string;
  cooldownMinutes: number;
  deviceKey: string;
  offlineAlertEnabled: boolean;
  offlineTimeoutMinutes: number;
  onlineRecoveryAlertEnabled: boolean;
  enabledMetrics: Record<ToiletMetricKey, boolean>;
  thresholds: Record<ToiletMetricKey, number>;
}

export interface TimeSeriesPoint {
  label: string;
  count: number;
}

export interface ToiletDashboardData {
  deviceId: string;
  lastUpdatedAt: string | null;
  lastHeartbeatAt: string | null;
  deviceStatus: "online" | "offline" | "unknown";
  deviceRssi: number | null;
  offlineTimeoutMinutes: number;
  offlineAlertEnabled: boolean;
  isOnline: boolean;
  systemStatus: "stable" | "alert";
  latestValues: Record<ToiletMetricKey, number>;
  todayCounts: Record<ToiletMetricKey, number>;
  totalAlertsToday: number;
  totalEventsToday: number;
  recentEvents: ToiletEvent[];
  recentAlertLogs: ToiletAlertLog[];
  recentAudioClips: ToiletAudioClipMeta[];
  hourlyByMetric: Record<ToiletMetricKey, TimeSeriesPoint[]>;
  dailyByMetric: Record<ToiletMetricKey, TimeSeriesPoint[]>;
  thresholds: Record<ToiletMetricKey, number>;
  enabledMetrics: Record<ToiletMetricKey, boolean>;
  alertRecipientsConfigured: boolean;
}

export function getDefaultToiletAlertConfig(): ToiletAlertConfig {
  const enabledMetrics = {} as Record<ToiletMetricKey, boolean>;
  const thresholds = {} as Record<ToiletMetricKey, number>;
  for (const key of TOILET_METRIC_KEYS) {
    enabledMetrics[key] = TOILET_METRICS[key].defaultEnabled;
    thresholds[key] = TOILET_METRICS[key].defaultThreshold;
  }
  return {
    recipientEmails: "",
    cooldownMinutes: 5,
    deviceKey: process.env.TOILET_DEVICE_KEY?.trim() || "demo-key",
    offlineAlertEnabled: true,
    offlineTimeoutMinutes: 5,
    onlineRecoveryAlertEnabled: true,
    enabledMetrics,
    thresholds,
  };
}

export function isToiletMetricKey(k: string): k is ToiletMetricKey {
  return k in TOILET_METRICS;
}

export function getToiletAlertLogLabel(metric: string): string {
  if (metric === "DEVICE_OFFLINE") return "ESP32 mất kết nối";
  if (metric === "DEVICE_ONLINE") return "ESP32 kết nối lại";
  if (isToiletMetricKey(metric)) return TOILET_METRICS[metric].shortLabel;
  return metric;
}
