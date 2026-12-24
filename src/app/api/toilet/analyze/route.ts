import { NextResponse } from "next/server";
import { analyzeToiletAudio } from "@/lib/ai";
import { getSchoolFromRequest, KNOWN_SCHOOLS } from "@/lib/school";
import {
  evaluateAndEmailToiletEvents,
  recordHeartbeatAndNotifyRecovery,
} from "@/lib/toilet-alerts";
import {
  getToiletAlertConfig,
  incrementToiletMetricsFromAudio,
} from "@/lib/toilet-db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 4_200_000; // ~4.2 MB (an toàn dưới giới hạn 4.5 MB của Vercel)

function detectAudioMimeType(fileName: string, providedType: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".webm")) return "audio/webm";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (providedType && providedType.startsWith("audio/")) return providedType;
  return "audio/wav";
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { error: "Yêu cầu không hợp lệ (cần multipart/form-data chứa trường file)." },
        { status: 400 },
      );
    }

    const url = new URL(req.url);
    const schoolIdInput =
      String(formData.get("school_id") ?? url.searchParams.get("school_id") ?? "").trim();

    let school = getSchoolFromRequest(req);
    if (schoolIdInput && schoolIdInput in KNOWN_SCHOOLS) {
      school = KNOWN_SCHOOLS[schoolIdInput];
    }

    const config = await getToiletAlertConfig(school.id);
    const incomingKey =
      req.headers.get("x-device-key")?.trim() ||
      String(formData.get("device_key") ?? "").trim();
    const expectedKey =
      config.deviceKey?.trim() || process.env.TOILET_DEVICE_KEY?.trim() || "demo-key";

    if (expectedKey && incomingKey !== expectedKey) {
      return NextResponse.json({ error: "Unauthorized device key" }, { status: 401 });
    }

    const uploaded = formData.get("file");
    if (!(uploaded instanceof File) || uploaded.size === 0) {
      return NextResponse.json({ error: "Thiếu file âm thanh (.wav)." }, { status: 400 });
    }

    if (uploaded.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: `File vượt quá giới hạn ${(MAX_AUDIO_BYTES / 1_000_000).toFixed(1)} MB.` },
        { status: 413 },
      );
    }

    const deviceId =
      String(formData.get("device_id") ?? url.searchParams.get("device_id") ?? "").trim() ||
      "toilet-01";
    const autoRecord =
      String(formData.get("auto_record") ?? url.searchParams.get("auto_record") ?? "1").trim() !==
      "0";

    const rssiRaw = Number(formData.get("rssi"));
    const uptimeRaw = Number(formData.get("uptime_sec"));
    const firmwareVersion = String(formData.get("fw") ?? "").trim();

    await recordHeartbeatAndNotifyRecovery({
      school,
      deviceId,
      config,
      origin: url.origin,
      rssi: Number.isFinite(rssiRaw) && rssiRaw !== 0 ? rssiRaw : null,
      uptimeSec: Number.isFinite(uptimeRaw) && uptimeRaw >= 0 ? uptimeRaw : null,
      firmwareVersion,
    });

    const buffer = Buffer.from(await uploaded.arrayBuffer());
    const mimeType = detectAudioMimeType(uploaded.name || "audio.wav", uploaded.type || "");

    const analysis = await analyzeToiletAudio(buffer, mimeType);

    let recorded = 0;
    let emailed: string[] = [];

    if (autoRecord) {
      const newEvents = await incrementToiletMetricsFromAudio(
        school.id,
        deviceId,
        {
          violence_words: analysis.violence_words,
          impact: analysis.impact,
          scream: analysis.scream,
          loud: analysis.loud,
        },
        analysis.text,
      );
      recorded = newEvents.length;

      if (newEvents.length > 0) {
        emailed = await evaluateAndEmailToiletEvents({
          school,
          deviceId,
          newEvents,
          config,
          origin: url.origin,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      school_id: school.id,
      device_id: deviceId,
      text: analysis.text,
      loud: analysis.loud,
      impact: analysis.impact,
      scream: analysis.scream,
      violence_words: analysis.violence_words,
      recorded,
      emailed,
      model: analysis.model,
      key_slot: analysis.keySlot,
    });
  } catch (err) {
    console.error("[toilet/analyze] Lỗi phân tích âm thanh:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Audio analysis failed" },
      { status: 500 },
    );
  }
}
