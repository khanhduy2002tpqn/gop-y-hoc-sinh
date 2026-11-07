import "server-only";
import { GoogleGenAI } from "@google/genai";
import {
  CATEGORIES,
  PRIORITIES,
  SENTIMENTS,
  type Category,
  type Classification,
  type Priority,
  type Sentiment,
} from "./types";

const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

const categoryKeys = Object.keys(CATEGORIES) as Category[];
const sentimentKeys = Object.keys(SENTIMENTS) as Sentiment[];
const priorityKeys = Object.keys(PRIORITIES) as Priority[];

const responseSchema = {
  type: "object",
  properties: {
    category: { type: "string", enum: categoryKeys },
    sentiment: { type: "string", enum: sentimentKeys },
    priority: { type: "string", enum: priorityKeys },
    summary: { type: "string", description: "Tóm tắt ngắn gọn bằng tiếng Việt, tối đa 20 từ" },
    tags: {
      type: "array",
      items: { type: "string" },
      description: "1-4 từ khóa ngắn bằng tiếng Việt",
    },
  },
  required: ["category", "sentiment", "priority", "summary", "tags"],
};

const SYSTEM_PROMPT = `Bạn là trợ lý phân loại góp ý ẩn danh của học sinh gửi đến giáo viên và nhà trường tại Việt Nam.
Hãy phân tích góp ý và trả về JSON đúng schema.

Danh mục (category) — chọn đúng 1 mã phù hợp nhất:
- co_so_vat_chat: Nhóm 1 - Điều kiện cơ sở vật chất của nhà trường (phòng học, bàn ghế, quạt, điều hòa, máy chiếu, nhà vệ sinh, sân bãi, căng tin, wifi, nhà xe, trang thiết bị,...).
- ung_xu_quan_he: Nhóm 2 - Văn hóa ứng xử, mối quan hệ với thầy cô, bạn bè (thái độ, giao tiếp, mâu thuẫn, cô lập, bắt nạt học đường, bạo lực học đường,...).
- tam_ly: Nhóm 3 - Sức khỏe tâm thần, tâm lý học đường (áp lực học tập/gia đình, căng thẳng, lo âu, buồn chán, trầm cảm, cần tư vấn tâm lý,...).
- the_chat_suc_khoe: Nhóm 4 - Các vấn đề liên quan đến thể chất, sức khỏe (y tế học đường, vệ sinh an toàn thực phẩm, dinh dưỡng, thể chất, mệt mỏi cơ thể, chấn thương, phòng y tế,...).
- phuong_phap_day_hoc: Nhóm 5 - Phương pháp dạy học (cách giảng bài, khối lượng bài tập, kiểm tra đánh giá, tốc độ giảng dạy, tài liệu học tập,...).
- hoat_dong_giao_duc: Nhóm 6 - Các hoạt động giáo dục của nhà trường (phong trào chung, rèn luyện kỹ năng sống, câu lạc bộ/CLB, ngoại khóa, trải nghiệm, hướng nghiệp, văn nghệ, thể thao,...).
- phong_trao_thi_dua: Nhóm 7 - Phong trào thi đua (chấm điểm thi đua lớp, cờ đỏ, xếp hạng tuần/tháng, khen thưởng - kỷ luật thi đua, nề nếp thi đua,...).
- cong_tac_doan: Nhóm 8 - Công tác Đoàn thanh niên (hoạt động Đoàn trường, chi đoàn, đoàn viên, kết nạp Đoàn, sổ Đoàn, cán bộ Đoàn,...).
- cong_tac_xa_hoi_ho_tro: Nhóm 9 - Công tác xã hội, tình nguyện, hoặc học sinh cần sự hỗ trợ về đời sống, điều kiện tài chính, học bổng, miễn giảm học phí, hoàn cảnh khó khăn,...
- quan_tri_hanh_chinh: Nhóm 10 - Quản trị nhà trường, thủ tục hành chính (nội quy nhà trường, thời khóa biểu, lịch học, học phí/khoản thu, giấy tờ xác nhận, thẻ học sinh, quy định quản lý,...).
- khac: Nhóm 11 - Các nội dung góp ý hợp lệ khác không thuộc 10 nhóm trên.
- spam: Nội dung vô nghĩa, thử nghiệm ("test", "abc"), quảng cáo, hoặc chửi bới không mang tính góp ý.

Cảm xúc (sentiment): tich_cuc | trung_lap | tieu_cuc

Mức độ ưu tiên (priority):
- khan_cap: có dấu hiệu bạo lực, bắt nạt nghiêm trọng, xâm hại, tự làm hại bản thân, ý định tự tử, ngộ độc, tai nạn hoặc nguy hiểm trực tiếp đến an toàn của học sinh.
- cao: vấn đề ảnh hưởng lớn đến nhiều học sinh hoặc cần xử lý sớm (VD: thiết bị hỏng gây nguy hiểm, căng thẳng tâm lý kéo dài, bị cô lập, học sinh gặp khó khăn nghiêm trọng về đời sống/tài chính có nguy cơ bỏ học).
- trung_binh: góp ý xây dựng thông thường cần xem xét.
- thap: lời khen, ý kiến nhỏ, hoặc nội dung spam.

Không bịa thêm thông tin. Tóm tắt trung lập, tôn trọng, không nêu tên riêng.`;

let client: GoogleGenAI | null = null;
function getClient() {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!client) client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

export function isAiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

/** Phân loại góp ý bằng Gemini; nếu lỗi hoặc chưa cấu hình API key thì dùng bộ phân loại từ khóa. */
export async function classifyFeedback(content: string): Promise<Classification> {
  const ai = getClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: `Góp ý của học sinh:\n"""\n${content}\n"""`,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseJsonSchema: responseSchema,
          temperature: 0.2,
        },
      });
      const parsed = JSON.parse(response.text ?? "{}");
      return normalize(parsed, "gemini", content);
    } catch (err) {
      console.error("[AI] Gemini classification failed, using fallback:", err);
    }
  }
  return keywordClassify(content);
}

function normalize(raw: Record<string, unknown>, aiSource: Classification["aiSource"], content: string): Classification {
  const category = categoryKeys.includes(raw.category as Category) ? (raw.category as Category) : "khac";
  const sentiment = sentimentKeys.includes(raw.sentiment as Sentiment)
    ? (raw.sentiment as Sentiment)
    : "trung_lap";
  const priority = priorityKeys.includes(raw.priority as Priority) ? (raw.priority as Priority) : "trung_binh";
  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? raw.summary.trim().slice(0, 200)
      : content.slice(0, 100);
  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 30)).slice(0, 4)
    : [];
  return { category, sentiment, priority, summary, tags, aiSource };
}

// ---------- Bộ phân loại dự phòng dựa trên từ khóa ----------

const KEYWORDS: Record<Exclude<Category, "khac" | "spam">, string[]> = {
  co_so_vat_chat: [
    "cơ sở vật chất",
    "phòng học",
    "quạt",
    "điều hòa",
    "máy lạnh",
    "máy chiếu",
    "tivi",
    "bàn ghế",
    "nhà vệ sinh",
    "wc",
    "toilet",
    "hỏng",
    "bảng",
    "bóng đèn",
    "wifi",
    "sân trường",
    "nhà xe",
    "gửi xe",
    "căng tin",
    "nước uống",
  ],
  ung_xu_quan_he: [
    "ứng xử",
    "thái độ",
    "bắt nạt",
    "trêu chọc",
    "trêu",
    "đánh nhau",
    "cô lập",
    "tẩy chay",
    "nói xấu",
    "bạo lực",
    "xúc phạm",
    "quát",
    "thiên vị",
    "mối quan hệ",
    "bạn bè",
  ],
  tam_ly: [
    "tâm lý",
    "tâm thần",
    "áp lực",
    "căng thẳng",
    "stress",
    "buồn",
    "trầm cảm",
    "lo âu",
    "tư vấn tâm lý",
    "mất ngủ",
    "tự ti",
    "bế tắc",
    "tự tử",
    "muốn chết",
  ],
  the_chat_suc_khoe: [
    "thể chất",
    "sức khỏe",
    "phòng y tế",
    "y tế",
    "thuốc",
    "đau bụng",
    "ngộ độc",
    "an toàn thực phẩm",
    "đồ ăn",
    "dinh dưỡng",
    "chấn thương",
    "thể lực",
    "ốm",
  ],
  phuong_phap_day_hoc: [
    "phương pháp dạy",
    "cách dạy",
    "giảng bài",
    "bài giảng",
    "dạy nhanh",
    "khó hiểu",
    "dễ hiểu",
    "bài tập",
    "kiểm tra",
    "bài thi",
    "chấm điểm",
    "tiết học",
    "môn học",
  ],
  hoat_dong_giao_duc: [
    "ngoại khóa",
    "câu lạc bộ",
    "clb",
    "kỹ năng",
    "sự kiện",
    "văn nghệ",
    "hội thao",
    "giải đấu",
    "dã ngoại",
    "trải nghiệm",
    "hướng nghiệp",
    "chuyên đề",
  ],
  phong_trao_thi_dua: [
    "thi đua",
    "cờ đỏ",
    "trừ điểm",
    "cộng điểm",
    "xếp hạng",
    "sổ đầu bài",
    "cờ thi đua",
    "khen thưởng",
    "đi muộn",
  ],
  cong_tac_doan: [
    "đoàn thanh niên",
    "đoàn trường",
    "chi đoàn",
    "đoàn viên",
    "sổ đoàn",
    "kết nạp đoàn",
    "bí thư",
    "đoàn phí",
    "thanh niên",
  ],
  cong_tac_xa_hoi_ho_tro: [
    "tình nguyện",
    "công tác xã hội",
    "thiện nguyện",
    "từ thiện",
    "quyên góp",
    "hỗ trợ",
    "hoàn cảnh khó khăn",
    "hộ nghèo",
    "tài chính",
    "học bổng",
    "miễn giảm",
    "đời sống",
  ],
  quan_tri_hanh_chinh: [
    "thủ tục",
    "hành chính",
    "giấy xác nhận",
    "học bạ",
    "thẻ học sinh",
    "học phí",
    "khoản thu",
    "thời khóa biểu",
    "lịch học",
    "nội quy",
    "đồng phục",
    "nhà trường",
    "ban giám hiệu",
    "văn phòng",
  ],
};

const URGENT = [
  "tự tử",
  "muốn chết",
  "tự làm hại",
  "đánh đập",
  "đánh hội đồng",
  "xâm hại",
  "bạo lực",
  "đe dọa",
  "rạch tay",
  "ngộ độc",
];
const NEGATIVE = ["không", "chán", "tệ", "kém", "bực", "khó chịu", "hỏng", "bắt nạt", "áp lực", "buồn", "quá nhiều", "mệt"];
const POSITIVE = ["cảm ơn", "thích", "tốt", "hay", "tuyệt", "vui", "yêu", "khen", "hài lòng"];

function keywordClassify(content: string): Classification {
  const text = content.toLowerCase();
  let best: Category = "khac";
  let bestScore = 0;
  for (const [cat, words] of Object.entries(KEYWORDS) as [Category, string[]][]) {
    // Các chủ đề liên quan đến an toàn, tâm lý và hỗ trợ học sinh được ưu tiên trọng số cao hơn.
    const weight = cat === "ung_xu_quan_he" || cat === "tam_ly" || cat === "cong_tac_xa_hoi_ho_tro" ? 2 : 1;
    const score = words.reduce((s, w) => s + (text.includes(w) ? weight : 0), 0);
    if (score > bestScore) {
      best = cat;
      bestScore = score;
    }
  }
  const neg = NEGATIVE.filter((w) => text.includes(w)).length;
  const pos = POSITIVE.filter((w) => text.includes(w)).length;
  const sentiment: Sentiment = neg > pos ? "tieu_cuc" : pos > neg ? "tich_cuc" : "trung_lap";
  const urgent = URGENT.some((w) => text.includes(w));
  const priority: Priority = urgent
    ? "khan_cap"
    : (best === "ung_xu_quan_he" || best === "tam_ly" || best === "cong_tac_xa_hoi_ho_tro") && sentiment !== "tich_cuc"
      ? "cao"
      : sentiment === "tich_cuc"
        ? "thap"
        : "trung_binh";

  return {
    category: best,
    sentiment,
    priority,
    summary: content.length > 100 ? content.slice(0, 97) + "..." : content,
    tags: [],
    aiSource: "fallback",
  };
}
