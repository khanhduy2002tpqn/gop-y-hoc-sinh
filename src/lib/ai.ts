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

const SYSTEM_PROMPT = `Bạn là trợ lý phân loại góp ý ẩn danh của học sinh gửi đến giáo viên/nhà trường tại Việt Nam.
Hãy phân tích góp ý và trả về JSON đúng schema.

Danh mục (category):
${categoryKeys.map((k) => `- ${k}: ${CATEGORIES[k].label}`).join("\n")}

Cảm xúc (sentiment): tich_cuc | trung_lap | tieu_cuc

Mức độ ưu tiên (priority):
- khan_cap: có dấu hiệu bạo lực, bắt nạt nghiêm trọng, xâm hại, tự làm hại bản thân, ý định tự tử, nguy hiểm đến an toàn của học sinh.
- cao: vấn đề ảnh hưởng lớn đến nhiều học sinh hoặc cần xử lý sớm (VD: thiết bị hỏng gây nguy hiểm, căng thẳng tâm lý kéo dài, bị cô lập).
- trung_binh: góp ý xây dựng thông thường cần xem xét.
- thap: lời khen, ý kiến nhỏ, hoặc nội dung spam.

Chọn "spam" nếu nội dung vô nghĩa, quảng cáo, chửi bới không mang tính góp ý.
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
  hoc_tap: ["bài tập", "kiểm tra", "bài thi", "giảng", "dạy", "môn", "điểm số", "học bài", "bài giảng", "lịch học", "tiết học"],
  co_so_vat_chat: ["phòng", "quạt", "điều hòa", "máy chiếu", "bàn ghế", "nhà vệ sinh", "wc", "toilet", "hỏng", "bảng", "đèn", "wifi", "sân"],
  ngoai_khoa: ["ngoại khóa", "câu lạc bộ", "clb", "sự kiện", "thể thao", "văn nghệ", "dã ngoại", "hoạt động"],
  quan_he: ["bắt nạt", "trêu", "đánh", "cô lập", "chửi", "bạn bè", "nói xấu", "bạo lực"],
  tam_ly: ["áp lực", "căng thẳng", "stress", "buồn", "mệt", "trầm cảm", "lo âu", "sức khỏe", "ngủ", "tự tử", "chết"],
  ne_nep: ["nội quy", "đồng phục", "đi muộn", "kỷ luật", "quy định", "phạt", "điện thoại"],
  dich_vu: ["căng tin", "đồ ăn", "bán trú", "nước uống", "gửi xe", "giá"],
};

const URGENT = ["tự tử", "muốn chết", "tự làm hại", "đánh đập", "xâm hại", "bạo lực", "đe dọa", "rạch tay"];
const NEGATIVE = ["không", "chán", "tệ", "kém", "bực", "khó chịu", "hỏng", "bắt nạt", "áp lực", "buồn", "quá nhiều", "mệt"];
const POSITIVE = ["cảm ơn", "thích", "tốt", "hay", "tuyệt", "vui", "yêu", "khen", "hài lòng"];

function keywordClassify(content: string): Classification {
  const text = content.toLowerCase();
  let best: Category = "khac";
  let bestScore = 0;
  for (const [cat, words] of Object.entries(KEYWORDS) as [Category, string[]][]) {
    // Các chủ đề liên quan đến an toàn học sinh được nhân đôi trọng số để không bị bỏ sót.
    const weight = cat === "quan_he" || cat === "tam_ly" ? 2 : 1;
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
    : best === "quan_he" || best === "tam_ly"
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
