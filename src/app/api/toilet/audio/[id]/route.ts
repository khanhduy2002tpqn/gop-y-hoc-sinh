import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSchoolFromRequest } from "@/lib/school";
import { getToiletAudioClipWithBuffer } from "@/lib/toilet-db";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const clipId = String(id || "").trim();
  if (!clipId) {
    return NextResponse.json({ error: "Thiếu mã file âm thanh." }, { status: 400 });
  }

  const school = getSchoolFromRequest(req);
  const found = await getToiletAudioClipWithBuffer(school.id, clipId);
  if (!found) {
    return NextResponse.json(
      { error: "File ghi âm không tồn tại hoặc đã tự động xóa sau 3 ngày." },
      { status: 404 },
    );
  }

  const { meta, buffer } = found;
  const total = buffer.length;
  const url = new URL(req.url);
  const isDownload = url.searchParams.get("download") === "1";
  const safeFilename = meta.filename.replace(/["\\\r\n]/g, "_");
  const disposition = isDownload
    ? `attachment; filename="${safeFilename}"`
    : `inline; filename="${safeFilename}"`;

  const rangeHeader = req.headers.get("range");
  if (rangeHeader && !isDownload) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && end < total) {
        const chunk = buffer.subarray(start, end + 1);
        return new NextResponse(new Uint8Array(chunk), {
          status: 206,
          headers: {
            "Content-Type": meta.mimeType || "audio/wav",
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(chunk.length),
            "Accept-Ranges": "bytes",
            "Content-Disposition": disposition,
            "Cache-Control": "private, max-age=300",
          },
        });
      }
    }
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": meta.mimeType || "audio/wav",
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=300",
    },
  });
}
