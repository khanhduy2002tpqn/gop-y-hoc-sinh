// Danh mục, cảm xúc, mức độ ưu tiên và trạng thái dùng chung cho toàn ứng dụng.

export const CATEGORIES = {
  co_so_vat_chat: {
    label: "Nhóm 1: Điều kiện cơ sở vật chất của nhà trường",
    color: "bg-amber-100 text-amber-800",
    bar: "bg-amber-500",
  },
  ung_xu_quan_he: {
    label: "Nhóm 2: Văn hóa ứng xử, mối quan hệ với thầy cô, bạn bè",
    color: "bg-rose-100 text-rose-800",
    bar: "bg-rose-500",
  },
  tam_ly: {
    label: "Nhóm 3: Sức khỏe tâm thần, tâm lý học đường",
    color: "bg-purple-100 text-purple-800",
    bar: "bg-purple-500",
  },
  the_chat_suc_khoe: {
    label: "Nhóm 4: Các vấn đề liên quan đến thể chất, sức khỏe",
    color: "bg-teal-100 text-teal-800",
    bar: "bg-teal-500",
  },
  phuong_phap_day_hoc: {
    label: "Nhóm 5: Phương pháp dạy học",
    color: "bg-blue-100 text-blue-800",
    bar: "bg-blue-500",
  },
  hoat_dong_giao_duc: {
    label: "Nhóm 6: Các hoạt động giáo dục của nhà trường (phong trào, kỹ năng, CLB, ngoại khóa,…)",
    color: "bg-green-100 text-green-800",
    bar: "bg-green-500",
  },
  phong_trao_thi_dua: {
    label: "Nhóm 7: Phong trào thi đua",
    color: "bg-cyan-100 text-cyan-800",
    bar: "bg-cyan-500",
  },
  cong_tac_doan: {
    label: "Nhóm 8: Công tác Đoàn thanh niên",
    color: "bg-indigo-100 text-indigo-800",
    bar: "bg-indigo-500",
  },
  cong_tac_xa_hoi_ho_tro: {
    label: "Nhóm 9: Công tác xã hội, tình nguyện,…, HS cần sự hỗ trợ về đời sống, điều kiện tài chính,…",
    color: "bg-orange-100 text-orange-800",
    bar: "bg-orange-500",
  },
  quan_tri_hanh_chinh: {
    label: "Nhóm 10: Quản trị nhà trường, thủ tục hành chính",
    color: "bg-slate-200 text-slate-800",
    bar: "bg-slate-500",
  },
  khac: {
    label: "Nhóm 11: Các nội dung khác",
    color: "bg-gray-100 text-gray-700",
    bar: "bg-gray-400",
  },
  spam: {
    label: "Spam / không phù hợp",
    color: "bg-zinc-200 text-zinc-600",
    bar: "bg-zinc-400",
  },
} as const;

export const SENTIMENTS = {
  tich_cuc: { label: "Tích cực", color: "bg-emerald-100 text-emerald-800" },
  trung_lap: { label: "Trung lập", color: "bg-gray-100 text-gray-700" },
  tieu_cuc: { label: "Tiêu cực", color: "bg-red-100 text-red-800" },
} as const;

export const PRIORITIES = {
  thap: { label: "Thấp", color: "bg-gray-100 text-gray-700", rank: 0 },
  trung_binh: { label: "Trung bình", color: "bg-sky-100 text-sky-800", rank: 1 },
  cao: { label: "Cao", color: "bg-orange-100 text-orange-800", rank: 2 },
  khan_cap: { label: "Khẩn cấp", color: "bg-red-600 text-white", rank: 3 },
} as const;

export const STATUSES = {
  moi: { label: "Mới", color: "bg-blue-600 text-white" },
  da_xem: { label: "Đã xem", color: "bg-yellow-100 text-yellow-800" },
  da_xu_ly: { label: "Đã xử lý", color: "bg-green-100 text-green-800" },
} as const;

export type Category = keyof typeof CATEGORIES;
export type Sentiment = keyof typeof SENTIMENTS;
export type Priority = keyof typeof PRIORITIES;
export type Status = keyof typeof STATUSES;

export interface Classification {
  category: Category;
  sentiment: Sentiment;
  priority: Priority;
  summary: string;
  tags: string[];
  aiSource: "gemini" | "fallback";
}

export interface Feedback extends Classification {
  id: string;
  schoolId?: string;
  content: string;
  status: Status;
  createdAt: string; // ISO string
}

export const MAX_CONTENT_LENGTH = 2000;
export const MIN_CONTENT_LENGTH = 5;

/** Ánh xạ mã danh mục cũ (nếu có dữ liệu cũ trong DB) sang danh mục mới. */
const LEGACY_CATEGORY_MAP: Record<string, Category> = {
  hoc_tap: "phuong_phap_day_hoc",
  ngoai_khoa: "hoat_dong_giao_duc",
  quan_he: "ung_xu_quan_he",
  ne_nep: "quan_tri_hanh_chinh",
  dich_vu: "co_so_vat_chat",
};

export function normalizeCategoryKey(raw: string): Category {
  if (raw in CATEGORIES) return raw as Category;
  if (raw in LEGACY_CATEGORY_MAP) return LEGACY_CATEGORY_MAP[raw];
  return "khac";
}
