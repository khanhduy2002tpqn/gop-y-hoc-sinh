// Danh mục, cảm xúc, mức độ ưu tiên và trạng thái dùng chung cho toàn ứng dụng.

export const CATEGORIES = {
  hoc_tap: { label: "Học tập & giảng dạy", color: "bg-blue-100 text-blue-800", bar: "bg-blue-500" },
  co_so_vat_chat: { label: "Cơ sở vật chất", color: "bg-amber-100 text-amber-800", bar: "bg-amber-500" },
  ngoai_khoa: { label: "Hoạt động & ngoại khóa", color: "bg-green-100 text-green-800", bar: "bg-green-500" },
  quan_he: { label: "Bạn bè & bắt nạt", color: "bg-rose-100 text-rose-800", bar: "bg-rose-500" },
  tam_ly: { label: "Tâm lý & sức khỏe", color: "bg-purple-100 text-purple-800", bar: "bg-purple-500" },
  ne_nep: { label: "Nội quy & nề nếp", color: "bg-slate-200 text-slate-800", bar: "bg-slate-500" },
  dich_vu: { label: "Căng tin & dịch vụ", color: "bg-orange-100 text-orange-800", bar: "bg-orange-500" },
  khac: { label: "Khác", color: "bg-gray-100 text-gray-700", bar: "bg-gray-400" },
  spam: { label: "Spam / không phù hợp", color: "bg-zinc-200 text-zinc-600", bar: "bg-zinc-400" },
} as const;

export const SENTIMENTS = {
  tich_cuc: { label: "Tích cực", color: "bg-emerald-100 text-emerald-800", emoji: "😊" },
  trung_lap: { label: "Trung lập", color: "bg-gray-100 text-gray-700", emoji: "😐" },
  tieu_cuc: { label: "Tiêu cực", color: "bg-red-100 text-red-800", emoji: "😟" },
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
  content: string;
  status: Status;
  createdAt: string; // ISO string
}

export const MAX_CONTENT_LENGTH = 2000;
export const MIN_CONTENT_LENGTH = 5;
