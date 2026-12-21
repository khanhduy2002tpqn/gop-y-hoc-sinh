import { NextResponse } from "next/server";
import { sendToiletAlertEmail } from "@/lib/mail";
import { getSchoolFromRequest, KNOWN_SCHOOLS } from "@/lib/school";
import {
  canSendToiletAlertEmail,
  countMetricEventsInWindow,
  getToiletAlertConfig,
  logToiletAlertEmail,
  recordToiletTelemetry,
} from "@/lib/toilet-db";
import type { ToiletEvent } from "@/lib/toilet";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      device_id?: unknown;
      school_id?: unknown;
      values?: unknown;
      detail?: unknown;
    } | null;

    let school = getSchoolFromRequest(req);
    if (
      body &&
      typeof body.school_id === "string" &&
      body.school_id.trim() in KNOWN_SCHOOLS
    ) {
      school = KNOWN_SCHOOLS[body.school_id.trim()];
    }

    const config = await getToiletAlertConfig(school.id);

    const incomingKey = req.headers.get("x-device-key")?.trim() || "";
    const expectedKey =
      config.deviceKey?.trim() || process.env.TOILET_DEVICE_KEY?.trim() || "demo-key";

    if (expectedKey && incomingKey !== expectedKey) {
      return NextResponse.json({ error: "Unauthorized device key" }, { status: 401 });
    }

    if (!body || typeof body.values !== "object" || body.values === null) {
      return NextResponse.json(
        { error: "Payload không hợp lệ (thiếu trường values)." },
        { status: 400 },
      );
    }

    const deviceId =
      typeof body.device_id === "string" && body.device_id.trim()
        ? body.device_id.trim()
        : "toilet-01";
    const detail = typeof body.detail === "string" ? body.detail : "";

    const newEvents = await recordToiletTelemetry(
      school.id,
      deviceId,
      body.values as Record<string, unknown>,
      detail,
    );

    const eventsToEmail: ToiletEvent[] = [];
    for (const ev of newEvents) {
      if (!config.enabledMetrics[ev.metric]) continue;
      const threshold = config.thresholds[ev.metric] ?? 1;
      const hourlyTotal = await countMetricEventsInWindow(school.id, ev.metric, 60);
      if (hourlyTotal < threshold) continue;

      const allowed = await canSendToiletAlertEmail(school.id, ev.metric, config.cooldownMinutes);
      if (allowed) {
        eventsToEmail.push(ev);
      }
    }

    let emailedMetrics: string[] = [];
    if (eventsToEmail.length > 0 && config.recipientEmails.trim()) {
      const origin = new URL(req.url).origin;
      try {
        const res = await sendToiletAlertEmail(
          eventsToEmail,
          config.recipientEmails,
          origin,
          school,
        );
        if (res.sent) {
          emailedMetrics = eventsToEmail.map((e) => e.metric);
          await Promise.all(
            eventsToEmail.map((ev) =>
              logToiletAlertEmail({
                schoolId: school.id,
                deviceId,
                metric: ev.metric,
                recipients: res.recipients.join(", "),
                subject: res.subject || `Cảnh báo ${ev.metric}`,
              }),
            ),
          );
        }
      } catch (mailErr) {
        console.error("[telemetry] Lỗi gửi email cảnh báo:", mailErr);
      }
    }

    return NextResponse.json({
      ok: true,
      school_id: school.id,
      device_id: deviceId,
      recorded: newEvents.length,
      emailed: emailedMetrics,
    });
  } catch (err) {
    console.error("[telemetry] Lỗi xử lý telemetry:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 },
    );
  }
}
