import "server-only";
import { GoogleGenAI } from "@google/genai";
import { getAllGeminiKeys, getEnvGeminiKeys } from "./gemini-keys";
import {
  CATEGORIES,
  PRIORITIES,
  SENTIMENTS,
  type Category,
  type Classification,
  type Priority,
  type Sentiment,
} from "./types";

const DEFAULT_MODEL = (process.env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim() || "gemini-3.1-flash-lite";
const AUDIO_MODEL =
  (process.env.GEMINI_AUDIO_MODEL || process.env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim() ||
  "gemini-3.1-flash-lite";

const QUOTA_COOLDOWN_MS = 10 * 60 * 1000; // 10 phút tạm nghỉ cho key hết quota / 429
const AUTH_COOLDOWN_MS = 60 * 60 * 1000;  // 60 phút cho key sai / bị vô hiệu hóa

const clientCache = new Map<string, GoogleGenAI>();
const keyCooldownUntil = new Map<string, number>();
let activeKeyCursor = 0;

function getClientForKey(apiKey: string): GoogleGenAI {
  let c = clientCache.get(apiKey);
  if (!c) {
    c = new GoogleGenAI({ apiKey });
    clientCache.set(apiKey, c);
  }
  return c;
}

function getErrorInfo(err: unknown): { status: number; message: string } {
  const obj = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  const status = Number(obj?.status ?? obj?.code ?? 0) || 0;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return { status, message };
}

function classifyGeminiError(err: unknown): "quota" | "auth" | "model_not_found" | "other" {
  const { status, message } = getErrorInfo(err);
  const lower = message.toLowerCase();

  if (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  ) {
    return "quota";
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return "auth";
  }

  if (
    status === 404 ||
    lower.includes("404") ||
    lower.includes("not_found") ||
    lower.includes("is not found for api version")
  ) {
    return "model_not_found";
  }

  return "other";
}

function getCandidateModels(preferred: string): string[] {
  const trimmed = preferred.trim() || "gemini-3.1-flash-lite";
  const list = [trimmed];
  if (trimmed === "gemini-3.1-flash-lite") {
    list.push("gemini-3.1-flash-lite-preview");
  } else if (trimmed === "gemini-3.1-flash-lite-preview") {
    list.push("gemini-3.1-flash-lite");
  }
  return list;
}

async function runWithGeminiKeyRotation<T>(
  preferredModel: string,
  executor: (ai: GoogleGenAI, model: string) => Promise<T>,
): Promise<{ result: T; model: string; keySlot: number; keysTried: number }> {
  const keys = await getAllGeminiKeys();
  if (keys.length === 0) {
    throw new Error("Chưa cấu hình GEMINI_API_KEY / GEMINI_API_KEYS trên máy chủ.");
  }

  const now = Date.now();
  const orderedIndices: number[] = [];
  const start = activeKeyCursor % keys.length;

  // Ưu tiên các key không đang trong thời gian chờ cooldown
  for (let offset = 0; offset < keys.length; offset++) {
    const idx = (start + offset) % keys.length;
    const until = keyCooldownUntil.get(keys[idx]) ?? 0;
    if (until <= now) orderedIndices.push(idx);
  }
  // Nếu tất cả key đều đang cooldown, thử lại hết 1 vòng phòng trường hợp quota vừa reset
  if (orderedIndices.length === 0) {
    for (let offset = 0; offset < keys.length; offset++) {
      orderedIndices.push((start + offset) % keys.length);
    }
  }

  const candidateModels = getCandidateModels(preferredModel);
  let lastErr: unknown = null;
  let keysTried = 0;

  for (const idx of orderedIndices) {
    const key = keys[idx];
    const ai = getClientForKey(key);
    keysTried++;

    let switchKey = false;
    for (const model of candidateModels) {
      try {
        const result = await executor(ai, model);
        keyCooldownUntil.delete(key);
        activeKeyCursor = idx;
        return { result, model, keySlot: idx + 1, keysTried };
      } catch (err) {
        lastErr = err;
        const kind = classifyGeminiError(err);
        if (kind === "model_not_found") {
          console.warn(`[AI] Model ${model} không khả dụng trên key #${idx + 1}, thử model dự phòng...`);
          continue;
        }
        if (kind === "quota") {
          keyCooldownUntil.set(key, Date.now() + QUOTA_COOLDOWN_MS);
          console.warn(`[AI] Key #${idx + 1} hết quota (429) -> tự động chuyển sang key tiếp theo.`);
          switchKey = true;
          break;
        }
        if (kind === "auth") {
          keyCooldownUntil.set(key, Date.now() + AUTH_COOLDOWN_MS);
          console.warn(`[AI] Key #${idx + 1} lỗi xác thực -> tự động chuyển sang key tiếp theo.`);
          switchKey = true;
          break;
        }
        // Lỗi mạng/5xx tạm thời: thử chuyển sang key khác nếu còn key
        console.warn(`[AI] Key #${idx + 1} lỗi tạm thời:`, getErrorInfo(err).message);
        switchKey = true;
        break;
      }
    }

    if (switchKey) {
      activeKeyCursor = (idx + 1) % keys.length;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Tất cả Gemini API key đều hết quota hoặc không phản hồi.");
}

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

const AUDIO_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    text: { type: "string", description: "Nội dung lời nói tiếng Việt nghe được (hoặc chuỗi rỗng nếu không có)" },
    loud: { type: "integer", enum: [0, 1] },
    impact: { type: "integer", enum: [0, 1] },
    scream: { type: "integer", enum: [0, 1] },
    violence_words: { type: "integer", enum: [0, 1] },
  },
  required: ["text", "loud", "impact", "scream", "violence_words"],
};

const AUDIO_ANALYSIS_PROMPT = `Analyze this audio from a school restroom safety monitor and respond in Vietnamese ONLY.

Tasks:
1. Transcribe spoken words to Vietnamese text (if any; return empty string "" if silent or unintelligible).
2. Detect the following (0 = no, 1 = yes):
   - loud: Loud or abnormally high volume / commotion
   - impact: Sudden strong impact / collision / banging / breaking sounds
   - scream: Screaming, shouting in distress, or crying loudly for help
   - violence_words: Violence, fighting threats, severe bullying, or abusive/violent threats expressed through spoken words

Return STRICT JSON ONLY with keys: text, loud, impact, scream, violence_words.`;

export interface ToiletAudioAnalysis {
  text: string;
  loud: 0 | 1;
  impact: 0 | 1;
  scream: 0 | 1;
  violence_words: 0 | 1;
  model: string;
  keySlot: number;
  keysTried: number;
}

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

export function isAiConfigured() {
  return getEnvGeminiKeys().length > 0;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("AI không trả về JSON hợp lệ.");
    return JSON.parse(match[0]) as Record<string, unknown>;
  }
}

/** Phân tích file âm thanh (.wav/.mp3) từ ESP32 bằng gemini-3.1-flash-lite + tự xoay key khi hết quota. */
export async function analyzeToiletAudio(
  audioBuffer: Buffer,
  mimeType = "audio/wav",
): Promise<ToiletAudioAnalysis> {
  const base64Audio = audioBuffer.toString("base64");

  const { result, model, keySlot, keysTried } = await runWithGeminiKeyRotation(
    AUDIO_MODEL,
    async (ai, candidateModel) => {
      const response = await ai.models.generateContent({
        model: candidateModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              {
                text: AUDIO_ANALYSIS_PROMPT,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: AUDIO_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      });
      return extractJsonObject(response.text ?? "{}");
    },
  );

  const toFlag = (v: unknown): 0 | 1 => (Number(v) === 1 || v === true ? 1 : 0);

  return {
    text: typeof result.text === "string" ? result.text.trim().slice(0, 300) : "",
    loud: toFlag(result.loud),
    impact: toFlag(result.impact),
    scream: toFlag(result.scream),
    violence_words: toFlag(result.violence_words),
    model,
    keySlot,
    keysTried,
  };
}

/** Phân loại góp ý bằng Gemini (tự xoay key khi hết quota); nếu lỗi hết key thì dùng bộ từ khóa. */
export async function classifyFeedback(content: string): Promise<Classification> {
  try {
    const { result } = await runWithGeminiKeyRotation(DEFAULT_MODEL, async (ai, candidateModel) => {
      const response = await ai.models.generateContent({
        model: candidateModel,
        contents: `Góp ý của học sinh:\n"""\n${content}\n"""`,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseJsonSchema: responseSchema,
          temperature: 0.2,
        },
      });
      return extractJsonObject(response.text ?? "{}");
    });
    return normalize(result, "gemini", content);
  } catch (err) {
    console.error("[AI] Gemini classification failed, using fallback:", err);
    return keywordClassify(content);
  }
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
