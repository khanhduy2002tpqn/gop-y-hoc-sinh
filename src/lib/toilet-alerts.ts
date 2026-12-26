import "server-only";
import {
  sendDeviceOnlineEmail,
  sendToiletAlertEmail,
  type ToiletAudioAttachment,
} from "./mail";
import type { SchoolInfo } from "./school";
import type { ToiletAlertConfig, ToiletEvent } from "./toilet";
import {
  canSendToiletAlertEmail,
  countMetricEventsInWindow,
  logToiletAlertEmail,
  touchToiletDevice,
} from "./toilet-db";

export async function recordHeartbeatAndNotifyRecovery(input: {
  school: SchoolInfo;
  deviceId: string;
  config: ToiletAlertConfig;
  origin: string;
  rssi?: number | null;
  uptimeSec?: number | null;
  firmwareVersion?: string;
}): Promise<{ recovered: boolean }> {
  const { device, wasOffline, offlineSince } = await touchToiletDevice({
    schoolId: input.school.id,
    deviceId: input.deviceId,
    rssi: input.rssi,
    uptimeSec: input.uptimeSec,
    firmwareVersion: input.firmwareVersion,
    origin: input.origin,
  });

  if (
    wasOffline &&
    input.config.offlineAlertEnabled &&
    input.config.onlineRecoveryAlertEnabled &&
    input.config.recipientEmails.trim()
  ) {
    try {
      const res = await sendDeviceOnlineEmail({
        deviceId: input.deviceId,
        recoveredAt: device.lastSeenAt,
        offlineSince,
        rawRecipients: input.config.recipientEmails,
        originUrl: input.origin,
        school: input.school,
      });
      if (res.sent) {
        await logToiletAlertEmail({
          schoolId: input.school.id,
          deviceId: input.deviceId,
          metric: "DEVICE_ONLINE",
          recipients: res.recipients.join(", "),
          subject: res.subject || `Thiết bị ${input.deviceId} kết nối lại`,
        });
      }
    } catch (err) {
      console.error("[toilet-alerts] Lỗi gửi email khôi phục kết nối:", err);
    }
  }

  return { recovered: wasOffline };
}

export async function evaluateAndEmailToiletEvents(input: {
  school: SchoolInfo;
  deviceId: string;
  newEvents: ToiletEvent[];
  config: ToiletAlertConfig;
  origin: string;
  audioAttachment?: ToiletAudioAttachment | null;
}): Promise<string[]> {
  if (input.newEvents.length === 0 || !input.config.recipientEmails.trim()) {
    return [];
  }

  const eventsToEmail: ToiletEvent[] = [];
  for (const ev of input.newEvents) {
    if (!input.config.enabledMetrics[ev.metric]) continue;
    const threshold = input.config.thresholds[ev.metric] ?? 1;
    const hourlyTotal = await countMetricEventsInWindow(input.school.id, ev.metric, 60);
    if (hourlyTotal < threshold) continue;

    const allowed = await canSendToiletAlertEmail(
      input.school.id,
      ev.metric,
      input.config.cooldownMinutes,
    );
    if (allowed) {
      eventsToEmail.push(ev);
    }
  }

  if (eventsToEmail.length === 0) return [];

  try {
    const res = await sendToiletAlertEmail(
      eventsToEmail,
      input.config.recipientEmails,
      input.origin,
      input.school,
      input.audioAttachment,
    );
    if (res.sent) {
      await Promise.all(
        eventsToEmail.map((ev) =>
          logToiletAlertEmail({
            schoolId: input.school.id,
            deviceId: input.deviceId,
            metric: ev.metric,
            recipients: res.recipients.join(", "),
            subject: res.subject || `Cảnh báo ${ev.metric}`,
          }),
        ),
      );
      return eventsToEmail.map((e) => e.metric);
    }
  } catch (mailErr) {
    console.error("[toilet-alerts] Lỗi gửi email cảnh báo:", mailErr);
  }

  return [];
}
