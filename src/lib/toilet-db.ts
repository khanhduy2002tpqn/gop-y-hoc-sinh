import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { promises as fs } from "fs";
import path from "path";
import {
  CRITICAL_TOILET_METRICS,
  getDefaultToiletAlertConfig,
  isToiletMetricKey,
  TOILET_METRIC_KEYS,
  TOILET_METRICS,
  type TimeSeriesPoint,
  type ToiletAlertConfig,
  type ToiletAlertLog,
  type ToiletDashboardData,
  type ToiletEvent,
  type ToiletMetricKey,
} from "./toilet";
import { parseEmailList } from "./teacher-config";

const useNeon = Boolean(process.env.DATABASE_URL);

let sqlClient: NeonQueryFunction<false, false> | null = null;
let schemaReady: Promise<void> | null = null;

function sql() {
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL!);
  return sqlClient;
}

function ensureToiletSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql()`
        CREATE TABLE IF NOT EXISTS teacher_settings (
          id          TEXT PRIMARY KEY,
          data        JSONB NOT NULL,
          updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql()`
        CREATE TABLE IF NOT EXISTS toilet_events (
          id          TEXT PRIMARY KEY,
          school_id   TEXT NOT NULL DEFAULT 'default',
          device_id   TEXT NOT NULL,
          metric      TEXT NOT NULL,
          value       INTEGER NOT NULL,
          delta       INTEGER NOT NULL DEFAULT 1,
          is_alert    BOOLEAN NOT NULL DEFAULT false,
          detail      TEXT NOT NULL DEFAULT '',
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_events_school_created
        ON toilet_events (school_id, created_at DESC)`;
      await sql()`
        CREATE TABLE IF NOT EXISTS toilet_alert_logs (
          id          TEXT PRIMARY KEY,
          school_id   TEXT NOT NULL DEFAULT 'default',
          device_id   TEXT NOT NULL,
          metric      TEXT NOT NULL,
          recipients  TEXT NOT NULL,
          subject     TEXT NOT NULL,
          sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_alert_logs_school_metric
        ON toilet_alert_logs (school_id, metric, sent_at DESC)`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

// ---------------- Local file fallback ----------------

interface LocalToiletStore {
  events: ToiletEvent[];
  alertLogs: ToiletAlertLog[];
}

function getLocalEventsFile(schoolId: string): string {
  const safeId = schoolId || "default";
  const fileName =
    safeId === "default" ? "toilet-events.json" : `toilet-events-${safeId}.json`;
  return path.join(process.cwd(), ".data", fileName);
}

function getLocalToiletConfigFile(schoolId: string): string {
  const safeId = schoolId || "default";
  const fileName =
    safeId === "default" ? "toilet-config.json" : `toilet-config-${safeId}.json`;
  return path.join(process.cwd(), ".data", fileName);
}

async function readLocalToiletStore(schoolId: string): Promise<LocalToiletStore> {
  if (process.env.VERCEL) {
    throw new Error("Chưa cấu hình DATABASE_URL. Hãy kết nối Neon Postgres cho project trên Vercel.");
  }
  try {
    const raw = JSON.parse(
      await fs.readFile(getLocalEventsFile(schoolId), "utf8"),
    ) as Partial<LocalToiletStore>;
    return {
      events: Array.isArray(raw.events) ? raw.events : [],
      alertLogs: Array.isArray(raw.alertLogs) ? raw.alertLogs : [],
    };
  } catch {
    return { events: [], alertLogs: [] };
  }
}

async function writeLocalToiletStore(schoolId: string, store: LocalToiletStore) {
  const file = getLocalEventsFile(schoolId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(store, null, 2), "utf8");
}

// ---------------- Toilet Alert Config ----------------

function normalizeToiletConfig(raw: Partial<ToiletAlertConfig> | null | undefined): ToiletAlertConfig {
  const defaults = getDefaultToiletAlertConfig();
  if (!raw) return defaults;

  const enabledMetrics = { ...defaults.enabledMetrics };
  const thresholds = { ...defaults.thresholds };

  for (const key of TOILET_METRIC_KEYS) {
    if (raw.enabledMetrics && typeof raw.enabledMetrics[key] === "boolean") {
      enabledMetrics[key] = raw.enabledMetrics[key];
    }
    if (raw.thresholds && typeof raw.thresholds[key] === "number" && Number.isFinite(raw.thresholds[key])) {
      thresholds[key] = Math.max(1, Math.min(1000, Math.round(raw.thresholds[key])));
    }
  }

  const cooldownMinutes =
    typeof raw.cooldownMinutes === "number" && Number.isFinite(raw.cooldownMinutes)
      ? Math.max(1, Math.min(1440, Math.round(raw.cooldownMinutes)))
      : defaults.cooldownMinutes;

  return {
    recipientEmails: typeof raw.recipientEmails === "string" ? raw.recipientEmails.trim() : "",
    cooldownMinutes,
    deviceKey:
      typeof raw.deviceKey === "string" && raw.deviceKey.trim()
        ? raw.deviceKey.trim()
        : defaults.deviceKey,
    enabledMetrics,
    thresholds,
  };
}

export async function getToiletAlertConfig(schoolId = "default"): Promise<ToiletAlertConfig> {
  const normalizedSchool = schoolId || "default";
  if (useNeon) {
    await ensureToiletSchema();
    const id = `toilet-config:${normalizedSchool}`;
    const rows = await sql()`SELECT data FROM teacher_settings WHERE id = ${id}`;
    if (rows.length === 0) return getDefaultToiletAlertConfig();
    return normalizeToiletConfig(rows[0].data as Partial<ToiletAlertConfig>);
  }

  try {
    const raw = JSON.parse(
      await fs.readFile(getLocalToiletConfigFile(normalizedSchool), "utf8"),
    ) as Partial<ToiletAlertConfig>;
    return normalizeToiletConfig(raw);
  } catch {
    return getDefaultToiletAlertConfig();
  }
}

export async function saveToiletAlertConfig(
  schoolId: string,
  input: Partial<ToiletAlertConfig>,
): Promise<ToiletAlertConfig> {
  const normalizedSchool = schoolId || "default";
  const normalized = normalizeToiletConfig(input);

  if (useNeon) {
    await ensureToiletSchema();
    const id = `toilet-config:${normalizedSchool}`;
    const payload = JSON.stringify(normalized);
    await sql()`
      INSERT INTO teacher_settings (id, data, updated_at)
      VALUES (${id}, ${payload}::jsonb, now())
      ON CONFLICT (id)
      DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
    return normalized;
  }

  const file = getLocalToiletConfigFile(normalizedSchool);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(normalized, null, 2), "utf8");
  return normalized;
}

// ---------------- Telemetry Ingestion ----------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToEvent(r: any): ToiletEvent {
  return {
    id: String(r.id),
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    metric: isToiletMetricKey(String(r.metric)) ? (String(r.metric) as ToiletMetricKey) : "DATA0",
    value: Number(r.value) || 0,
    delta: Number(r.delta) || 1,
    isAlert: Boolean(r.is_alert),
    detail: typeof r.detail === "string" ? r.detail : "",
    createdAt: new Date(r.created_at).toISOString(),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToAlertLog(r: any): ToiletAlertLog {
  return {
    id: String(r.id),
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    metric: isToiletMetricKey(String(r.metric)) ? (String(r.metric) as ToiletMetricKey) : "DATA0",
    recipients: String(r.recipients || ""),
    subject: String(r.subject || ""),
    sentAt: new Date(r.sent_at).toISOString(),
  };
}

async function getLatestValuesByMetric(
  schoolId: string,
  deviceId: string,
): Promise<Partial<Record<ToiletMetricKey, number>>> {
  const result: Partial<Record<ToiletMetricKey, number>> = {};
  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT DISTINCT ON (metric) metric, value
      FROM toilet_events
      WHERE school_id = ${schoolId} AND device_id = ${deviceId}
      ORDER BY metric, created_at DESC`;
    for (const r of rows) {
      const m = String(r.metric);
      if (isToiletMetricKey(m)) {
        result[m] = Number(r.value) || 0;
      }
    }
    return result;
  }

  const store = await readLocalToiletStore(schoolId);
  for (const ev of store.events) {
    if (ev.deviceId !== deviceId) continue;
    if (!(ev.metric in result)) {
      result[ev.metric] = ev.value;
    }
  }
  return result;
}

export async function recordToiletTelemetry(
  schoolId: string,
  deviceId: string,
  values: Record<string, unknown>,
  detail = "",
): Promise<ToiletEvent[]> {
  const normalizedSchool = schoolId || "default";
  const safeDeviceId = deviceId.trim() || "toilet-01";
  const latestMap = await getLatestValuesByMetric(normalizedSchool, safeDeviceId);
  const nowIso = new Date().toISOString();
  const createdEvents: ToiletEvent[] = [];

  for (const [rawKey, rawVal] of Object.entries(values)) {
    const key = rawKey.toUpperCase();
    if (!isToiletMetricKey(key)) continue;
    const numericVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
    if (!Number.isFinite(numericVal) || numericVal <= 0) continue;

    const prev = latestMap[key];
    // ESP32 luôn gửi kèm DATA1 dù không tăng; chỉ ghi nhận sự kiện mới khi bộ đếm tăng hoặc thiết bị vừa khởi động lại.
    if (prev !== undefined && numericVal === prev) continue;

    const delta = prev !== undefined && numericVal > prev ? numericVal - prev : 1;
    const isAlert = CRITICAL_TOILET_METRICS.includes(key);

    createdEvents.push({
      id: crypto.randomUUID(),
      schoolId: normalizedSchool,
      deviceId: safeDeviceId,
      metric: key,
      value: Math.round(numericVal),
      delta: Math.max(1, Math.round(delta)),
      isAlert,
      detail: detail.trim().slice(0, 300),
      createdAt: nowIso,
    });
  }

  if (createdEvents.length === 0) return [];

  if (useNeon) {
    await ensureToiletSchema();
    for (const ev of createdEvents) {
      await sql()`
        INSERT INTO toilet_events (id, school_id, device_id, metric, value, delta, is_alert, detail, created_at)
        VALUES (${ev.id}, ${ev.schoolId}, ${ev.deviceId}, ${ev.metric}, ${ev.value}, ${ev.delta}, ${ev.isAlert}, ${ev.detail}, ${ev.createdAt})`;
    }
    return createdEvents;
  }

  const store = await readLocalToiletStore(normalizedSchool);
  store.events = [...createdEvents, ...store.events].slice(0, 2000);
  await writeLocalToiletStore(normalizedSchool, store);
  return createdEvents;
}

// ---------------- Alert Cooldown & Thresholds ----------------

export async function countMetricEventsInWindow(
  schoolId: string,
  metric: ToiletMetricKey,
  windowMinutes = 60,
): Promise<number> {
  const normalizedSchool = schoolId || "default";
  const sinceIso = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();

  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT COALESCE(SUM(delta), 0) AS total
      FROM toilet_events
      WHERE school_id = ${normalizedSchool}
        AND metric = ${metric}
        AND created_at >= ${sinceIso}::timestamptz`;
    return Number(rows[0]?.total) || 0;
  }

  const store = await readLocalToiletStore(normalizedSchool);
  const sinceMs = new Date(sinceIso).getTime();
  return store.events
    .filter((e) => e.metric === metric && new Date(e.createdAt).getTime() >= sinceMs)
    .reduce((sum, e) => sum + e.delta, 0);
}

export async function canSendToiletAlertEmail(
  schoolId: string,
  metric: ToiletMetricKey,
  cooldownMinutes: number,
): Promise<boolean> {
  const normalizedSchool = schoolId || "default";
  const sinceIso = new Date(Date.now() - cooldownMinutes * 60 * 1000).toISOString();

  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT id FROM toilet_alert_logs
      WHERE school_id = ${normalizedSchool}
        AND metric = ${metric}
        AND sent_at >= ${sinceIso}::timestamptz
      LIMIT 1`;
    return rows.length === 0;
  }

  const store = await readLocalToiletStore(normalizedSchool);
  const sinceMs = new Date(sinceIso).getTime();
  return !store.alertLogs.some(
    (l) => l.metric === metric && new Date(l.sentAt).getTime() >= sinceMs,
  );
}

export async function logToiletAlertEmail(entry: Omit<ToiletAlertLog, "id" | "sentAt">): Promise<void> {
  const item: ToiletAlertLog = {
    id: crypto.randomUUID(),
    ...entry,
    sentAt: new Date().toISOString(),
  };

  if (useNeon) {
    await ensureToiletSchema();
    await sql()`
      INSERT INTO toilet_alert_logs (id, school_id, device_id, metric, recipients, subject, sent_at)
      VALUES (${item.id}, ${item.schoolId}, ${item.deviceId}, ${item.metric}, ${item.recipients}, ${item.subject}, ${item.sentAt})`;
    return;
  }

  const store = await readLocalToiletStore(entry.schoolId);
  store.alertLogs = [item, ...store.alertLogs].slice(0, 200);
  await writeLocalToiletStore(entry.schoolId, store);
}

// ---------------- Dashboard Aggregation ----------------

function getVietnamDateParts(date: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    dayKey: `${map.year}-${map.month}-${map.day}`,
    dayLabel: `${map.day}/${map.month}`,
    hourKey: `${map.year}-${map.month}-${map.day} ${map.hour}`,
    hourLabel: `${map.hour}h`,
  };
}

export async function getToiletDashboardData(schoolId = "default"): Promise<ToiletDashboardData> {
  const normalizedSchool = schoolId || "default";
  const config = await getToiletAlertConfig(normalizedSchool);
  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  let events: ToiletEvent[] = [];
  let recentAlertLogs: ToiletAlertLog[] = [];

  if (useNeon) {
    await ensureToiletSchema();
    const [evRows, logRows] = await Promise.all([
      sql()`
        SELECT * FROM toilet_events
        WHERE school_id = ${normalizedSchool}
          AND created_at >= ${sevenDaysAgoIso}::timestamptz
        ORDER BY created_at DESC
        LIMIT 1500`,
      sql()`
        SELECT * FROM toilet_alert_logs
        WHERE school_id = ${normalizedSchool}
        ORDER BY sent_at DESC
        LIMIT 12`,
    ]);
    events = evRows.map(rowToEvent);
    recentAlertLogs = logRows.map(rowToAlertLog);
  } else {
    const store = await readLocalToiletStore(normalizedSchool);
    const cutoffMs = new Date(sevenDaysAgoIso).getTime();
    events = store.events
      .filter((e) => new Date(e.createdAt).getTime() >= cutoffMs)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    recentAlertLogs = store.alertLogs.slice(0, 12);
  }

  const now = Date.now();
  const oneDayAgoMs = now - 24 * 60 * 60 * 1000;
  const tenMinAgoMs = now - 10 * 60 * 1000;
  const fifteenMinAgoMs = now - 15 * 60 * 1000;

  const lastEvent = events[0] ?? null;
  const lastUpdatedAt = lastEvent?.createdAt ?? null;
  const deviceId = lastEvent?.deviceId ?? "toilet-01";
  const isOnline = lastUpdatedAt ? new Date(lastUpdatedAt).getTime() >= fifteenMinAgoMs : false;

  const hasRecentCritical = events.some(
    (e) => e.isAlert && new Date(e.createdAt).getTime() >= tenMinAgoMs,
  );
  const systemStatus: "stable" | "alert" = hasRecentCritical ? "alert" : "stable";

  const latestValues = {} as Record<ToiletMetricKey, number>;
  const todayCounts = {} as Record<ToiletMetricKey, number>;
  const hourlyByMetric = {} as Record<ToiletMetricKey, TimeSeriesPoint[]>;
  const dailyByMetric = {} as Record<ToiletMetricKey, TimeSeriesPoint[]>;

  // Chuẩn bị trục thời gian 24 giờ qua (GMT+7) và 7 ngày qua (GMT+7)
  const hourBuckets: { key: string; label: string }[] = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now - i * 60 * 60 * 1000);
    const p = getVietnamDateParts(d);
    hourBuckets.push({ key: p.hourKey, label: p.hourLabel });
  }
  const dayBuckets: { key: string; label: string }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000);
    const p = getVietnamDateParts(d);
    dayBuckets.push({ key: p.dayKey, label: p.dayLabel });
  }

  for (const key of TOILET_METRIC_KEYS) {
    latestValues[key] = 0;
    todayCounts[key] = 0;
    hourlyByMetric[key] = hourBuckets.map((b) => ({ label: b.label, count: 0 }));
    dailyByMetric[key] = dayBuckets.map((b) => ({ label: b.label, count: 0 }));
  }

  const seenLatest = new Set<ToiletMetricKey>();
  const hourIndexMap = new Map(hourBuckets.map((b, idx) => [b.key, idx]));
  const dayIndexMap = new Map(dayBuckets.map((b, idx) => [b.key, idx]));

  let totalAlertsToday = 0;
  let totalEventsToday = 0;

  for (const ev of events) {
    if (!seenLatest.has(ev.metric)) {
      latestValues[ev.metric] = ev.value;
      seenLatest.add(ev.metric);
    }

    const evTime = new Date(ev.createdAt).getTime();
    if (evTime >= oneDayAgoMs) {
      todayCounts[ev.metric] += ev.delta;
      totalEventsToday += ev.delta;
      if (TOILET_METRICS[ev.metric].severity === "critical") {
        totalAlertsToday += ev.delta;
      }
    }

    const parts = getVietnamDateParts(new Date(evTime));
    const hIdx = hourIndexMap.get(parts.hourKey);
    if (hIdx !== undefined) {
      hourlyByMetric[ev.metric][hIdx].count += ev.delta;
    }
    const dIdx = dayIndexMap.get(parts.dayKey);
    if (dIdx !== undefined) {
      dailyByMetric[ev.metric][dIdx].count += ev.delta;
    }
  }

  return {
    deviceId,
    lastUpdatedAt,
    isOnline,
    systemStatus,
    latestValues,
    todayCounts,
    totalAlertsToday,
    totalEventsToday,
    recentEvents: events.slice(0, 40),
    recentAlertLogs,
    hourlyByMetric,
    dailyByMetric,
    thresholds: config.thresholds,
    enabledMetrics: config.enabledMetrics,
    alertRecipientsConfigured: parseEmailList(config.recipientEmails).length > 0,
  };
}
