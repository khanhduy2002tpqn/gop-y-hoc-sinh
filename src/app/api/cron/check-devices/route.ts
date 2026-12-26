import { NextResponse } from "next/server";
import { sendDeviceOfflineEmail } from "@/lib/mail";
import { KNOWN_SCHOOLS, type SchoolInfo } from "@/lib/school";
import {
  checkAndMarkOfflineDevices,
  logToiletAlertEmail,
  purgeExpiredToiletAudioClips,
} from "@/lib/toilet-db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorizedCron(req: Request): boolean {
  const expected =
    process.env.CRON_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
  if (!expected) {
    // Cho phép chạy cục bộ khi chưa cấu hình secret
    return !process.env.VERCEL;
  }

  const authHeader = req.headers.get("authorization")?.trim() || "";
  if (authHeader === `Bearer ${expected}`) return true;

  const querySecret = new URL(req.url).searchParams.get("secret")?.trim() || "";
  return querySecret === expected;
}

function resolveSchoolById(schoolId: string): SchoolInfo {
  if (schoolId in KNOWN_SCHOOLS) return KNOWN_SCHOOLS[schoolId];
  return { id: schoolId || "default", name: "" };
}

async function handleCheck(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized cron request" }, { status: 401 });
  }

  try {
    const [newlyOffline, deletedAudioClips] = await Promise.all([
      checkAndMarkOfflineDevices(),
      purgeExpiredToiletAudioClips().catch(() => 0),
    ]);
    const fallbackOrigin = new URL(req.url).origin;

    const results: Array<{
      school_id: string;
      device_id: string;
      last_seen_at: string;
      timeout_minutes: number;
      emailed: boolean;
      reason?: string;
    }> = [];

    for (const item of newlyOffline) {
      const { device, config, timeoutMinutes } = item;
      const school = resolveSchoolById(device.schoolId);

      if (!config.offlineAlertEnabled) {
        results.push({
          school_id: device.schoolId,
          device_id: device.deviceId,
          last_seen_at: device.lastSeenAt,
          timeout_minutes: timeoutMinutes,
          emailed: false,
          reason: "offline_alert_disabled",
        });
        continue;
      }

      const originUrl = device.lastOrigin || fallbackOrigin;
      try {
        const mailRes = await sendDeviceOfflineEmail({
          deviceId: device.deviceId,
          lastSeenAt: device.lastSeenAt,
          timeoutMinutes,
          rawRecipients: config.recipientEmails,
          originUrl,
          school,
        });

        if (mailRes.sent) {
          await logToiletAlertEmail({
            schoolId: device.schoolId,
            deviceId: device.deviceId,
            metric: "DEVICE_OFFLINE",
            recipients: mailRes.recipients.join(", "),
            subject: mailRes.subject || `ESP32 ${device.deviceId} mất kết nối`,
          });
        }

        results.push({
          school_id: device.schoolId,
          device_id: device.deviceId,
          last_seen_at: device.lastSeenAt,
          timeout_minutes: timeoutMinutes,
          emailed: mailRes.sent,
          reason: mailRes.reason,
        });
      } catch (err) {
        console.error(
          `[cron/check-devices] Lỗi gửi email offline cho ${device.schoolId}/${device.deviceId}:`,
          err,
        );
        results.push({
          school_id: device.schoolId,
          device_id: device.deviceId,
          last_seen_at: device.lastSeenAt,
          timeout_minutes: timeoutMinutes,
          emailed: false,
          reason: err instanceof Error ? err.message : "mail_error",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      checked_at: new Date().toISOString(),
      offline_count: results.length,
      deleted_audio_clips: deletedAudioClips,
      results,
    });
  } catch (err) {
    console.error("[cron/check-devices] Lỗi kiểm tra thiết bị:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET(req: Request) {
  return handleCheck(req);
}

export async function POST(req: Request) {
  return handleCheck(req);
}
