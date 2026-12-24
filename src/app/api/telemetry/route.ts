import { NextResponse } from "next/server";
import { getSchoolFromRequest, KNOWN_SCHOOLS } from "@/lib/school";
import {
  evaluateAndEmailToiletEvents,
  recordHeartbeatAndNotifyRecovery,
} from "@/lib/toilet-alerts";
import { getToiletAlertConfig, recordToiletTelemetry } from "@/lib/toilet-db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      device_id?: unknown;
      school_id?: unknown;
      values?: unknown;
      detail?: unknown;
      heartbeat?: unknown;
      rssi?: unknown;
      uptime_sec?: unknown;
      fw?: unknown;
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

    const isHeartbeat = body?.heartbeat === true;
    const hasValues = Boolean(body && typeof body.values === "object" && body.values !== null);

    if (!body || (!isHeartbeat && !hasValues)) {
      return NextResponse.json(
        { error: "Payload không hợp lệ (thiếu trường values hoặc heartbeat)." },
        { status: 400 },
      );
    }

    const deviceId =
      typeof body.device_id === "string" && body.device_id.trim()
        ? body.device_id.trim()
        : "toilet-01";
    const detail = typeof body.detail === "string" ? body.detail : "";
    const origin = new URL(req.url).origin;
    const rssi = typeof body.rssi === "number" ? body.rssi : null;
    const uptimeSec = typeof body.uptime_sec === "number" ? body.uptime_sec : null;
    const firmwareVersion = typeof body.fw === "string" ? body.fw : "";

    const { recovered } = await recordHeartbeatAndNotifyRecovery({
      school,
      deviceId,
      config,
      origin,
      rssi,
      uptimeSec,
      firmwareVersion,
    });

    if (!hasValues) {
      return NextResponse.json({
        ok: true,
        heartbeat: true,
        school_id: school.id,
        device_id: deviceId,
        recovered,
        recorded: 0,
        emailed: [],
      });
    }

    const newEvents = await recordToiletTelemetry(
      school.id,
      deviceId,
      body.values as Record<string, unknown>,
      detail,
    );

    const emailedMetrics = await evaluateAndEmailToiletEvents({
      school,
      deviceId,
      newEvents,
      config,
      origin,
    });

    return NextResponse.json({
      ok: true,
      school_id: school.id,
      device_id: deviceId,
      recovered,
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
