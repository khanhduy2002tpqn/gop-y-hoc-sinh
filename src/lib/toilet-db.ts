import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { promises as fs } from "fs";
import path from "path";
import {
  AUDIO_RETENTION_DAYS,
  CRITICAL_TOILET_METRICS,
  getDefaultToiletAlertConfig,
  isToiletMetricKey,
  TOILET_METRIC_KEYS,
  TOILET_METRICS,
  type TimeSeriesPoint,
  type ToiletAlertConfig,
  type ToiletAlertLog,
  type ToiletAlertLogMetric,
  type ToiletAudioClipMeta,
  type ToiletDashboardData,
  type ToiletDeviceRecord,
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
          id            TEXT PRIMARY KEY,
          school_id     TEXT NOT NULL DEFAULT 'default',
          device_id     TEXT NOT NULL,
          metric        TEXT NOT NULL,
          value         INTEGER NOT NULL,
          delta         INTEGER NOT NULL DEFAULT 1,
          is_alert      BOOLEAN NOT NULL DEFAULT false,
          detail        TEXT NOT NULL DEFAULT '',
          audio_clip_id TEXT NOT NULL DEFAULT '',
          created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql()`
        ALTER TABLE toilet_events
        ADD COLUMN IF NOT EXISTS audio_clip_id TEXT NOT NULL DEFAULT ''`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_events_school_created
        ON toilet_events (school_id, created_at DESC)`;
      await sql()`
        CREATE TABLE IF NOT EXISTS toilet_audio_clips (
          id          TEXT PRIMARY KEY,
          school_id   TEXT NOT NULL DEFAULT 'default',
          device_id   TEXT NOT NULL,
          filename    TEXT NOT NULL,
          mime_type   TEXT NOT NULL DEFAULT 'audio/wav',
          size_bytes  INTEGER NOT NULL,
          transcript  TEXT NOT NULL DEFAULT '',
          metrics     JSONB NOT NULL DEFAULT '[]'::jsonb,
          audio_b64   TEXT NOT NULL,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
          expires_at  TIMESTAMPTZ NOT NULL
        )`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_audio_clips_school_created
        ON toilet_audio_clips (school_id, created_at DESC)`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_audio_clips_expires
        ON toilet_audio_clips (expires_at ASC)`;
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
      await sql()`
        CREATE TABLE IF NOT EXISTS toilet_devices (
          school_id           TEXT NOT NULL DEFAULT 'default',
          device_id           TEXT NOT NULL,
          last_seen_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
          status              TEXT NOT NULL DEFAULT 'online',
          offline_notified_at TIMESTAMPTZ,
          rssi                INTEGER,
          uptime_sec          INTEGER,
          firmware_version    TEXT NOT NULL DEFAULT '',
          last_origin         TEXT NOT NULL DEFAULT '',
          PRIMARY KEY (school_id, device_id)
        )`;
      await sql()`
        CREATE INDEX IF NOT EXISTS idx_toilet_devices_status_seen
        ON toilet_devices (status, last_seen_at ASC)`;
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
  devices?: ToiletDeviceRecord[];
}

interface LocalAudioIndexItem extends ToiletAudioClipMeta {
  filePath: string;
}

function getLocalAudioDir(): string {
  return path.join(process.cwd(), ".data", "toilet-audio");
}

function getLocalAudioIndexFile(): string {
  return path.join(getLocalAudioDir(), "index.json");
}

async function readLocalAudioIndex(): Promise<LocalAudioIndexItem[]> {
  try {
    const raw = JSON.parse(await fs.readFile(getLocalAudioIndexFile(), "utf8"));
    return Array.isArray(raw) ? (raw as LocalAudioIndexItem[]) : [];
  } catch {
    return [];
  }
}

async function writeLocalAudioIndex(items: LocalAudioIndexItem[]) {
  const file = getLocalAudioIndexFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(items, null, 2), "utf8");
}

function getLocalDevicesIndexFile(): string {
  return path.join(process.cwd(), ".data", "toilet-devices-all.json");
}

async function readAllLocalDevices(): Promise<ToiletDeviceRecord[]> {
  try {
    const raw = JSON.parse(await fs.readFile(getLocalDevicesIndexFile(), "utf8"));
    return Array.isArray(raw) ? (raw as ToiletDeviceRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeAllLocalDevices(devices: ToiletDeviceRecord[]) {
  const file = getLocalDevicesIndexFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(devices, null, 2), "utf8");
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

  const offlineTimeoutMinutes =
    typeof raw.offlineTimeoutMinutes === "number" && Number.isFinite(raw.offlineTimeoutMinutes)
      ? Math.max(2, Math.min(1440, Math.round(raw.offlineTimeoutMinutes)))
      : defaults.offlineTimeoutMinutes;

  return {
    recipientEmails: typeof raw.recipientEmails === "string" ? raw.recipientEmails.trim() : "",
    cooldownMinutes,
    deviceKey:
      typeof raw.deviceKey === "string" && raw.deviceKey.trim()
        ? raw.deviceKey.trim()
        : defaults.deviceKey,
    offlineAlertEnabled:
      typeof raw.offlineAlertEnabled === "boolean"
        ? raw.offlineAlertEnabled
        : defaults.offlineAlertEnabled,
    offlineTimeoutMinutes,
    onlineRecoveryAlertEnabled:
      typeof raw.onlineRecoveryAlertEnabled === "boolean"
        ? raw.onlineRecoveryAlertEnabled
        : defaults.onlineRecoveryAlertEnabled,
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
  const clipId = typeof r.audio_clip_id === "string" && r.audio_clip_id.trim() ? r.audio_clip_id.trim() : null;
  return {
    id: String(r.id),
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    metric: isToiletMetricKey(String(r.metric)) ? (String(r.metric) as ToiletMetricKey) : "DATA0",
    value: Number(r.value) || 0,
    delta: Number(r.delta) || 1,
    isAlert: Boolean(r.is_alert),
    detail: typeof r.detail === "string" ? r.detail : "",
    audioClipId: clipId,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToAudioClipMeta(r: any): ToiletAudioClipMeta {
  const rawMetrics = Array.isArray(r.metrics) ? r.metrics : [];
  const metrics = rawMetrics
    .map((m: unknown) => String(m))
    .filter((m: string): m is ToiletMetricKey => isToiletMetricKey(m));
  return {
    id: String(r.id),
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    filename: String(r.filename || "canh-bao.wav"),
    mimeType: String(r.mime_type || "audio/wav"),
    sizeBytes: Number(r.size_bytes) || 0,
    transcript: typeof r.transcript === "string" ? r.transcript : "",
    metrics,
    createdAt: new Date(r.created_at).toISOString(),
    expiresAt: new Date(r.expires_at).toISOString(),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToAlertLog(r: any): ToiletAlertLog {
  const rawMetric = String(r.metric || "DATA0");
  const metric: ToiletAlertLogMetric =
    rawMetric === "DEVICE_OFFLINE" || rawMetric === "DEVICE_ONLINE"
      ? rawMetric
      : isToiletMetricKey(rawMetric)
        ? rawMetric
        : "DATA0";
  return {
    id: String(r.id),
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    metric,
    recipients: String(r.recipients || ""),
    subject: String(r.subject || ""),
    sentAt: new Date(r.sent_at).toISOString(),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToDevice(r: any): ToiletDeviceRecord {
  return {
    schoolId: typeof r.school_id === "string" ? r.school_id : "default",
    deviceId: String(r.device_id || "toilet-01"),
    lastSeenAt: new Date(r.last_seen_at).toISOString(),
    status: r.status === "offline" ? "offline" : "online",
    offlineNotifiedAt: r.offline_notified_at ? new Date(r.offline_notified_at).toISOString() : null,
    rssi: typeof r.rssi === "number" && Number.isFinite(r.rssi) ? r.rssi : null,
    uptimeSec: typeof r.uptime_sec === "number" && Number.isFinite(r.uptime_sec) ? r.uptime_sec : null,
    firmwareVersion: typeof r.firmware_version === "string" ? r.firmware_version : "",
    lastOrigin: typeof r.last_origin === "string" ? r.last_origin : "",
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
  audioClipId?: string | null,
): Promise<ToiletEvent[]> {
  const normalizedSchool = schoolId || "default";
  const safeDeviceId = deviceId.trim() || "toilet-01";
  const latestMap = await getLatestValuesByMetric(normalizedSchool, safeDeviceId);
  const nowIso = new Date().toISOString();
  const createdEvents: ToiletEvent[] = [];
  const safeClipId = audioClipId?.trim() || "";

  const positiveKeys = Object.entries(values)
    .map(([rawKey, rawVal]) => {
      const key = rawKey.toUpperCase();
      const numericVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
      return { key, numericVal };
    })
    .filter(
      (item): item is { key: ToiletMetricKey; numericVal: number } =>
        isToiletMetricKey(item.key) && Number.isFinite(item.numericVal) && item.numericVal > 0,
    );

  for (const { key, numericVal } of positiveKeys) {
    const prev = latestMap[key];
    // Firmware cũ luôn đính kèm DATA1 dù sự kiện thực tế là cảm biến khác (VD: DATA6/DATA2).
    // Chỉ bỏ qua DATA1 trùng số cũ khi trong gói còn có ít nhất 1 cảm biến khác; mọi cảm biến khác
    // (đặc biệt DATA6 NH3, DATA2, DATA7...) luôn được ghi nhận kể cả sau khi ESP32 khởi động lại và đếm lại từ 1.
    if (
      key === "DATA1" &&
      positiveKeys.length > 1 &&
      prev !== undefined &&
      numericVal === prev
    ) {
      continue;
    }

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
      audioClipId: safeClipId || null,
      createdAt: nowIso,
    });
  }

  if (createdEvents.length === 0) return [];

  if (useNeon) {
    await ensureToiletSchema();
    for (const ev of createdEvents) {
      await sql()`
        INSERT INTO toilet_events (id, school_id, device_id, metric, value, delta, is_alert, detail, audio_clip_id, created_at)
        VALUES (${ev.id}, ${ev.schoolId}, ${ev.deviceId}, ${ev.metric}, ${ev.value}, ${ev.delta}, ${ev.isAlert}, ${ev.detail}, ${ev.audioClipId ?? ""}, ${ev.createdAt})`;
    }
    return createdEvents;
  }

  const store = await readLocalToiletStore(normalizedSchool);
  store.events = [...createdEvents, ...store.events].slice(0, 2000);
  await writeLocalToiletStore(normalizedSchool, store);
  return createdEvents;
}

export async function incrementToiletMetricsFromAudio(
  schoolId: string,
  deviceId: string,
  detections: {
    violence_words: 0 | 1;
    impact: 0 | 1;
    scream: 0 | 1;
    loud: 0 | 1;
  },
  transcript = "",
  audioClipId?: string | null,
): Promise<ToiletEvent[]> {
  const normalizedSchool = schoolId || "default";
  const safeDeviceId = deviceId.trim() || "toilet-01";

  const metricsToBump: ToiletMetricKey[] = [];
  if (detections.violence_words === 1) metricsToBump.push("DATA0");
  if (detections.loud === 1) metricsToBump.push("DATA3");
  if (detections.impact === 1) metricsToBump.push("DATA4");
  if (detections.scream === 1) metricsToBump.push("DATA5");

  if (metricsToBump.length === 0) return [];

  const latestMap = await getLatestValuesByMetric(normalizedSchool, safeDeviceId);
  const values: Record<string, number> = {};
  for (const key of metricsToBump) {
    values[key] = (latestMap[key] ?? 0) + 1;
  }

  const cleanText = transcript.trim();
  const detail = cleanText
    ? `AI (âm thanh) nghe được: "${cleanText.slice(0, 220)}"`
    : "AI phân tích âm thanh phát hiện bất thường";

  return recordToiletTelemetry(normalizedSchool, safeDeviceId, values, detail, audioClipId);
}

// ---------------- Audio Evidence Clips (3-Day Auto-Expiry) ----------------

export async function purgeExpiredToiletAudioClips(): Promise<number> {
  const nowIso = new Date().toISOString();
  if (useNeon) {
    await ensureToiletSchema();
    const deleted = await sql()`
      DELETE FROM toilet_audio_clips
      WHERE expires_at <= ${nowIso}::timestamptz
      RETURNING id`;
    return deleted.length;
  }

  const items = await readLocalAudioIndex();
  const nowMs = Date.now();
  const kept: LocalAudioIndexItem[] = [];
  let removedCount = 0;
  for (const item of items) {
    if (new Date(item.expiresAt).getTime() <= nowMs) {
      removedCount++;
      await fs.unlink(item.filePath).catch(() => {});
    } else {
      kept.push(item);
    }
  }
  if (removedCount > 0) {
    await writeLocalAudioIndex(kept);
  }
  return removedCount;
}

export async function saveToiletAudioClip(input: {
  schoolId: string;
  deviceId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  transcript?: string;
  metrics: ToiletMetricKey[];
}): Promise<ToiletAudioClipMeta> {
  const normalizedSchool = input.schoolId || "default";
  const safeDeviceId = input.deviceId.trim() || "toilet-01";
  const id = crypto.randomUUID();
  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(
    nowMs + AUDIO_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const meta: ToiletAudioClipMeta = {
    id,
    schoolId: normalizedSchool,
    deviceId: safeDeviceId,
    filename: input.filename.trim() || `canh-bao-bao-luc-${id.slice(0, 8)}.wav`,
    mimeType: input.mimeType || "audio/wav",
    sizeBytes: input.buffer.length,
    transcript: (input.transcript || "").trim().slice(0, 300),
    metrics: input.metrics,
    createdAt,
    expiresAt,
  };

  // Dọn các file quá hạn 3 ngày trước khi lưu file mới
  await purgeExpiredToiletAudioClips().catch(() => {});

  if (useNeon) {
    await ensureToiletSchema();
    const audioB64 = input.buffer.toString("base64");
    const metricsJson = JSON.stringify(meta.metrics);
    await sql()`
      INSERT INTO toilet_audio_clips (
        id, school_id, device_id, filename, mime_type, size_bytes,
        transcript, metrics, audio_b64, created_at, expires_at
      )
      VALUES (
        ${meta.id}, ${meta.schoolId}, ${meta.deviceId}, ${meta.filename}, ${meta.mimeType},
        ${meta.sizeBytes}, ${meta.transcript}, ${metricsJson}::jsonb, ${audioB64},
        ${meta.createdAt}::timestamptz, ${meta.expiresAt}::timestamptz
      )`;
    return meta;
  }

  const audioDir = getLocalAudioDir();
  await fs.mkdir(audioDir, { recursive: true });
  const filePath = path.join(audioDir, `${meta.id}.bin`);
  await fs.writeFile(filePath, input.buffer);
  const existing = await readLocalAudioIndex();
  await writeLocalAudioIndex([{ ...meta, filePath }, ...existing].slice(0, 200));
  return meta;
}

export async function listActiveToiletAudioClips(
  schoolId = "default",
  limit = 20,
): Promise<ToiletAudioClipMeta[]> {
  const normalizedSchool = schoolId || "default";
  const nowIso = new Date().toISOString();

  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT id, school_id, device_id, filename, mime_type, size_bytes,
             transcript, metrics, created_at, expires_at
      FROM toilet_audio_clips
      WHERE school_id = ${normalizedSchool}
        AND expires_at > ${nowIso}::timestamptz
      ORDER BY created_at DESC
      LIMIT ${limit}`;
    return rows.map(rowToAudioClipMeta);
  }

  const nowMs = Date.now();
  const items = await readLocalAudioIndex();
  return items
    .filter((i) => i.schoolId === normalizedSchool && new Date(i.expiresAt).getTime() > nowMs)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit)
    .map(({ filePath: _fp, ...meta }) => meta);
}

export async function getToiletAudioClipWithBuffer(
  schoolId: string,
  clipId: string,
): Promise<{ meta: ToiletAudioClipMeta; buffer: Buffer } | null> {
  const normalizedSchool = schoolId || "default";
  const nowIso = new Date().toISOString();

  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT * FROM toilet_audio_clips
      WHERE id = ${clipId}
        AND school_id = ${normalizedSchool}
        AND expires_at > ${nowIso}::timestamptz
      LIMIT 1`;
    if (rows.length === 0) return null;
    const row = rows[0];
    const meta = rowToAudioClipMeta(row);
    const buffer = Buffer.from(String(row.audio_b64 || ""), "base64");
    return { meta, buffer };
  }

  const items = await readLocalAudioIndex();
  const found = items.find(
    (i) =>
      i.id === clipId &&
      i.schoolId === normalizedSchool &&
      new Date(i.expiresAt).getTime() > Date.now(),
  );
  if (!found) return null;
  try {
    const buffer = await fs.readFile(found.filePath);
    const { filePath: _fp, ...meta } = found;
    return { meta, buffer };
  } catch {
    return null;
  }
}

// ---------------- Device Heartbeat & Offline Watchdog ----------------

export async function touchToiletDevice(input: {
  schoolId: string;
  deviceId: string;
  rssi?: number | null;
  uptimeSec?: number | null;
  firmwareVersion?: string;
  origin?: string;
}): Promise<{
  device: ToiletDeviceRecord;
  wasOffline: boolean;
  offlineSince: string | null;
}> {
  const schoolId = input.schoolId || "default";
  const deviceId = input.deviceId.trim() || "toilet-01";
  const nowIso = new Date().toISOString();
  const rssi = typeof input.rssi === "number" && Number.isFinite(input.rssi) ? Math.round(input.rssi) : null;
  const uptimeSec =
    typeof input.uptimeSec === "number" && Number.isFinite(input.uptimeSec)
      ? Math.max(0, Math.round(input.uptimeSec))
      : null;
  const fw = (input.firmwareVersion || "").trim().slice(0, 80);
  const origin = (input.origin || "").trim().slice(0, 200);

  if (useNeon) {
    await ensureToiletSchema();
    const existingRows = await sql()`
      SELECT * FROM toilet_devices
      WHERE school_id = ${schoolId} AND device_id = ${deviceId}
      LIMIT 1`;
    const existing = existingRows.length > 0 ? rowToDevice(existingRows[0]) : null;
    const wasOffline = Boolean(existing && existing.status === "offline");
    const offlineSince = existing?.offlineNotifiedAt ?? existing?.lastSeenAt ?? null;

    await sql()`
      INSERT INTO toilet_devices (
        school_id, device_id, last_seen_at, status, offline_notified_at,
        rssi, uptime_sec, firmware_version, last_origin
      )
      VALUES (
        ${schoolId}, ${deviceId}, ${nowIso}::timestamptz, 'online', NULL,
        ${rssi}, ${uptimeSec}, ${fw}, ${origin}
      )
      ON CONFLICT (school_id, device_id)
      DO UPDATE SET
        last_seen_at = EXCLUDED.last_seen_at,
        status = 'online',
        offline_notified_at = NULL,
        rssi = COALESCE(EXCLUDED.rssi, toilet_devices.rssi),
        uptime_sec = COALESCE(EXCLUDED.uptime_sec, toilet_devices.uptime_sec),
        firmware_version = CASE WHEN EXCLUDED.firmware_version <> '' THEN EXCLUDED.firmware_version ELSE toilet_devices.firmware_version END,
        last_origin = CASE WHEN EXCLUDED.last_origin <> '' THEN EXCLUDED.last_origin ELSE toilet_devices.last_origin END`;

    return {
      device: {
        schoolId,
        deviceId,
        lastSeenAt: nowIso,
        status: "online",
        offlineNotifiedAt: null,
        rssi: rssi ?? existing?.rssi ?? null,
        uptimeSec: uptimeSec ?? existing?.uptimeSec ?? null,
        firmwareVersion: fw || existing?.firmwareVersion || "",
        lastOrigin: origin || existing?.lastOrigin || "",
      },
      wasOffline,
      offlineSince: wasOffline ? offlineSince : null,
    };
  }

  const all = await readAllLocalDevices();
  const idx = all.findIndex((d) => d.schoolId === schoolId && d.deviceId === deviceId);
  const existing = idx >= 0 ? all[idx] : null;
  const wasOffline = Boolean(existing && existing.status === "offline");
  const offlineSince = existing?.offlineNotifiedAt ?? existing?.lastSeenAt ?? null;

  const updated: ToiletDeviceRecord = {
    schoolId,
    deviceId,
    lastSeenAt: nowIso,
    status: "online",
    offlineNotifiedAt: null,
    rssi: rssi ?? existing?.rssi ?? null,
    uptimeSec: uptimeSec ?? existing?.uptimeSec ?? null,
    firmwareVersion: fw || existing?.firmwareVersion || "",
    lastOrigin: origin || existing?.lastOrigin || "",
  };

  if (idx >= 0) all[idx] = updated;
  else all.push(updated);
  await writeAllLocalDevices(all);

  return {
    device: updated,
    wasOffline,
    offlineSince: wasOffline ? offlineSince : null,
  };
}

export async function getSchoolPrimaryDevice(schoolId: string): Promise<ToiletDeviceRecord | null> {
  const normalizedSchool = schoolId || "default";
  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT * FROM toilet_devices
      WHERE school_id = ${normalizedSchool}
      ORDER BY last_seen_at DESC
      LIMIT 1`;
    return rows.length > 0 ? rowToDevice(rows[0]) : null;
  }

  const all = await readAllLocalDevices();
  const filtered = all
    .filter((d) => d.schoolId === normalizedSchool)
    .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());
  return filtered[0] ?? null;
}

export async function checkAndMarkOfflineDevices(): Promise<
  Array<{
    device: ToiletDeviceRecord;
    config: ToiletAlertConfig;
    timeoutMinutes: number;
  }>
> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let onlineDevices: ToiletDeviceRecord[] = [];
  if (useNeon) {
    await ensureToiletSchema();
    const rows = await sql()`
      SELECT * FROM toilet_devices
      WHERE status = 'online'
      ORDER BY last_seen_at ASC`;
    onlineDevices = rows.map(rowToDevice);
  } else {
    const all = await readAllLocalDevices();
    onlineDevices = all.filter((d) => d.status === "online");
  }

  if (onlineDevices.length === 0) return [];

  const configCache = new Map<string, ToiletAlertConfig>();
  const newlyOffline: Array<{
    device: ToiletDeviceRecord;
    config: ToiletAlertConfig;
    timeoutMinutes: number;
  }> = [];

  for (const dev of onlineDevices) {
    let cfg = configCache.get(dev.schoolId);
    if (!cfg) {
      cfg = await getToiletAlertConfig(dev.schoolId);
      configCache.set(dev.schoolId, cfg);
    }

    const timeoutMinutes = Math.max(2, cfg.offlineTimeoutMinutes || 5);
    const elapsedMs = nowMs - new Date(dev.lastSeenAt).getTime();
    if (elapsedMs < timeoutMinutes * 60 * 1000) continue;

    if (useNeon) {
      // Atomic guard: chỉ đánh dấu nếu vẫn đang là 'online' để tránh 2 lần cron trùng gửi 2 email
      const updated = await sql()`
        UPDATE toilet_devices
        SET status = 'offline', offline_notified_at = ${nowIso}::timestamptz
        WHERE school_id = ${dev.schoolId}
          AND device_id = ${dev.deviceId}
          AND status = 'online'
        RETURNING *`;
      if (updated.length > 0) {
        newlyOffline.push({
          device: rowToDevice(updated[0]),
          config: cfg,
          timeoutMinutes,
        });
      }
    } else {
      const all = await readAllLocalDevices();
      const idx = all.findIndex(
        (d) => d.schoolId === dev.schoolId && d.deviceId === dev.deviceId && d.status === "online",
      );
      if (idx >= 0) {
        all[idx] = {
          ...all[idx],
          status: "offline",
          offlineNotifiedAt: nowIso,
        };
        await writeAllLocalDevices(all);
        newlyOffline.push({
          device: all[idx],
          config: cfg,
          timeoutMinutes,
        });
      }
    }
  }

  return newlyOffline;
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
  let recentAudioClips: ToiletAudioClipMeta[] = [];

  // Dọn ngầm các file ghi âm quá hạn 3 ngày để DB luôn sạch
  await purgeExpiredToiletAudioClips().catch(() => {});

  if (useNeon) {
    await ensureToiletSchema();
    const [evRows, logRows, audioClips] = await Promise.all([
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
      listActiveToiletAudioClips(normalizedSchool, 20),
    ]);
    events = evRows.map(rowToEvent);
    recentAlertLogs = logRows.map(rowToAlertLog);
    recentAudioClips = audioClips;
  } else {
    const store = await readLocalToiletStore(normalizedSchool);
    const cutoffMs = new Date(sevenDaysAgoIso).getTime();
    events = store.events
      .filter((e) => new Date(e.createdAt).getTime() >= cutoffMs)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    recentAlertLogs = store.alertLogs.slice(0, 12);
    recentAudioClips = await listActiveToiletAudioClips(normalizedSchool, 20);
  }

  // Chỉ giữ audioClipId còn tồn tại (chưa hết hạn 3 ngày) trên các sự kiện
  const activeClipIds = new Set(recentAudioClips.map((c) => c.id));
  events = events.map((ev) => ({
    ...ev,
    audioClipId: ev.audioClipId && activeClipIds.has(ev.audioClipId) ? ev.audioClipId : null,
  }));

  const now = Date.now();
  const oneDayAgoMs = now - 24 * 60 * 60 * 1000;
  const tenMinAgoMs = now - 10 * 60 * 1000;
  const offlineTimeoutMinutes = Math.max(2, config.offlineTimeoutMinutes || 5);
  const offlineCutoffMs = now - offlineTimeoutMinutes * 60 * 1000;

  const primaryDevice = await getSchoolPrimaryDevice(normalizedSchool);
  const lastEvent = events[0] ?? null;
  const lastHeartbeatAt = primaryDevice?.lastSeenAt ?? null;
  const lastUpdatedAt = lastHeartbeatAt ?? lastEvent?.createdAt ?? null;
  const deviceId = primaryDevice?.deviceId ?? lastEvent?.deviceId ?? "toilet-01";
  const isOnline = lastUpdatedAt ? new Date(lastUpdatedAt).getTime() >= offlineCutoffMs : false;
  const deviceStatus: "online" | "offline" | "unknown" = !lastUpdatedAt
    ? "unknown"
    : isOnline
      ? "online"
      : "offline";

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
    lastHeartbeatAt,
    deviceStatus,
    deviceRssi: primaryDevice?.rssi ?? null,
    offlineTimeoutMinutes,
    offlineAlertEnabled: config.offlineAlertEnabled,
    isOnline,
    systemStatus,
    latestValues,
    todayCounts,
    totalAlertsToday,
    totalEventsToday,
    recentEvents: events.slice(0, 40),
    recentAlertLogs,
    recentAudioClips,
    hourlyByMetric,
    dailyByMetric,
    thresholds: config.thresholds,
    enabledMetrics: config.enabledMetrics,
    alertRecipientsConfigured: parseEmailList(config.recipientEmails).length > 0,
  };
}
