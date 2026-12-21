import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSchoolFromRequest } from "@/lib/school";
import { getToiletDashboardData } from "@/lib/toilet-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const school = getSchoolFromRequest(req);
    const data = await getToiletDashboardData(school.id);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không tải được dữ liệu cảm biến." },
      { status: 500 },
    );
  }
}
