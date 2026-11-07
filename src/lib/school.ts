import "server-only";
import { headers } from "next/headers";

export interface SchoolInfo {
  /** Mã định danh trường trong CSDL & phiên đăng nhập (chỉ gồm chữ thường, số, gạch ngang) */
  id: string;
  /** Tên hiển thị đầy đủ của nhà trường (rỗng nếu là bản demo mặc định) */
  name: string;
}

export const KNOWN_SCHOOLS: Record<string, SchoolInfo> = {
  "phan-boi-chau": {
    id: "phan-boi-chau",
    name: "Trường THPT Phan Bội Châu",
  },
  "nguyen-khuyen": {
    id: "nguyen-khuyen",
    name: "Trường THPT Nguyễn Khuyến",
  },
  "tran-phu": {
    id: "tran-phu",
    name: "Trường THPT Trần Phú",
  },
};

function sanitizeSchoolId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "default";
}

function parseCustomDomainMap(): Record<string, SchoolInfo> {
  const raw = process.env.SCHOOL_DOMAIN_MAP?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, { id?: string; name?: string }>;
    const out: Record<string, SchoolInfo> = {};
    for (const [domainKey, val] of Object.entries(parsed)) {
      if (!val?.id) continue;
      const id = sanitizeSchoolId(val.id);
      out[domainKey.trim().toLowerCase()] = {
        id,
        name: (val.name ?? KNOWN_SCHOOLS[id]?.name ?? "").trim(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Xác định trường học từ chuỗi Host (hoặc biến môi trường SCHOOL_ID nếu cấu hình cứng).
 */
export function resolveSchoolFromHost(rawHost: string | null | undefined): SchoolInfo {
  const envSchoolId = process.env.SCHOOL_ID?.trim();
  if (envSchoolId) {
    const id = sanitizeSchoolId(envSchoolId);
    const name = (process.env.SCHOOL_NAME ?? KNOWN_SCHOOLS[id]?.name ?? "").trim();
    return { id, name };
  }

  const host = (rawHost ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");

  if (!host) {
    return { id: "default", name: (process.env.SCHOOL_NAME ?? "").trim() };
  }

  const customMap = parseCustomDomainMap();
  if (customMap[host]) {
    return customMap[host];
  }
  for (const [key, info] of Object.entries(customMap)) {
    if (host.includes(key)) {
      return info;
    }
  }

  if (host.includes("phan-boi-chau") || host.includes("phanboichau")) {
    return KNOWN_SCHOOLS["phan-boi-chau"];
  }
  if (host.includes("nguyen-khuyen") || host.includes("nguyenkhuyen")) {
    return KNOWN_SCHOOLS["nguyen-khuyen"];
  }
  if (host.includes("tran-phu") || host.includes("tranphu")) {
    return KNOWN_SCHOOLS["tran-phu"];
  }

  return { id: "default", name: (process.env.SCHOOL_NAME ?? "").trim() };
}

/**
 * Lấy thông tin trường của request hiện tại dựa trên HTTP Host header.
 */
export async function getCurrentSchool(explicitHost?: string | null): Promise<SchoolInfo> {
  if (typeof explicitHost === "string" && explicitHost.trim().length > 0) {
    return resolveSchoolFromHost(explicitHost);
  }
  if (process.env.SCHOOL_ID?.trim()) {
    return resolveSchoolFromHost(null);
  }
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  return resolveSchoolFromHost(host);
}

/**
 * Lấy thông tin trường trực tiếp từ đối tượng Request (dùng trong Route Handler).
 */
export function getSchoolFromRequest(request: Request): SchoolInfo {
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    new URL(request.url).host;
  return resolveSchoolFromHost(host);
}
