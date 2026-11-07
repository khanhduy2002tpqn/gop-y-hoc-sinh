import { after, NextResponse } from "next/server";
import { classifyFeedback } from "@/lib/ai";
import { createFeedback } from "@/lib/db";
import { sendGroupNotificationEmail } from "@/lib/mail";
import { MAX_CONTENT_LENGTH, MIN_CONTENT_LENGTH } from "@/lib/types";

// Giới hạn gửi đơn giản trong bộ nhớ (không lưu IP vào database để giữ ẩn danh).
const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

function rateLimited(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  let body: { content?: unknown; website?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  // Honeypot chống bot: trường ẩn "website" phải để trống.
  if (typeof body.website === "string" && body.website.length > 0) {
    return NextResponse.json({ ok: true });
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (content.length < MIN_CONTENT_LENGTH) {
    return NextResponse.json({ error: "Góp ý quá ngắn, em hãy viết thêm một chút nhé." }, { status: 400 });
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return NextResponse.json(
      { error: `Góp ý tối đa ${MAX_CONTENT_LENGTH} ký tự.` },
      { status: 400 },
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Em gửi hơi nhanh, vui lòng đợi một phút rồi thử lại nhé." },
      { status: 429 },
    );
  }

  try {
    const classification = await classifyFeedback(content);
    const saved = await createFeedback(content, classification);
    const origin = new URL(request.url).origin;

    after(async () => {
      try {
        await sendGroupNotificationEmail(saved, origin);
      } catch (mailErr) {
        console.error("[feedback] email notify failed:", mailErr);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[feedback] save failed:", err);
    return NextResponse.json({ error: "Không thể lưu góp ý lúc này, vui lòng thử lại sau." }, { status: 500 });
  }
}
