import "server-only";
import nodemailer from "nodemailer";
import type { SchoolInfo } from "./school";
import { CATEGORIES, PRIORITIES, SENTIMENTS, type Category, type Feedback } from "./types";
import { AUDIO_RETENTION_DAYS, TOILET_METRICS, type ToiletEvent } from "./toilet";
import { getGroupRecipients, parseEmailList } from "./teacher-config";

export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

export function getConfiguredSmtpSender(): string | null {
  const user = process.env.SMTP_USER?.trim();
  return user && process.env.SMTP_PASS?.trim() ? user : null;
}

function createSmtpTransporter(schoolName?: string) {
  const smtpUser = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !rawPass) {
    throw new Error("Chưa cấu hình SMTP_USER và SMTP_PASS trong .env.local (hoặc trên Vercel).");
  }

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const pass = host.toLowerCase().includes("gmail") ? rawPass.replace(/\s+/g, "") : rawPass;
  const senderLabel = schoolName
    ? `Hộp thư góp ý – ${schoolName}`
    : "Hộp thư góp ý học sinh";
  const from = process.env.SMTP_FROM?.trim() || `"${senderLabel}" <${smtpUser}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user: smtpUser, pass },
  });

  return { transporter, from };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatVietnamTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export async function sendGroupNotificationEmail(
  feedback: Feedback,
  originUrl?: string,
  school?: SchoolInfo,
): Promise<{ sent: boolean; reason?: string }> {
  if (feedback.category === "spam") {
    return { sent: false, reason: "spam" };
  }

  const schoolId = school?.id || feedback.schoolId || "default";
  const schoolName = school?.name?.trim() || "";

  const recipients = await getGroupRecipients(feedback.category, schoolId);
  if (recipients.length === 0) {
    return { sent: false, reason: "no_recipient" };
  }

  if (!isMailConfigured()) {
    console.info(
      `[mail] Chưa cấu hình SMTP_USER / SMTP_PASS – bỏ qua gửi thông báo cho ${feedback.category}.`,
    );
    return { sent: false, reason: "smtp_not_configured" };
  }

  const { transporter, from } = createSmtpTransporter(schoolName);

  const categoryLabel = CATEGORIES[feedback.category]?.label ?? feedback.category;
  const priorityLabel = PRIORITIES[feedback.priority]?.label ?? feedback.priority;
  const sentimentLabel = SENTIMENTS[feedback.sentiment]?.label ?? feedback.sentiment;
  const createdTime = formatVietnamTime(feedback.createdAt);

  // Ưu tiên originUrl của tên miền trường đang truy cập để link nút bấm dẫn đúng về trường đó
  const baseUrl = (originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";

  const priorityTag =
    feedback.priority === "khan_cap"
      ? "[KHẨN CẤP]"
      : feedback.priority === "cao"
        ? "[Ưu tiên cao]"
        : "[Góp ý mới]";
  const schoolTag = schoolName ? `[${schoolName}] ` : "";
  const subject = `${priorityTag} ${schoolTag}${categoryLabel}`;

  const headingTitle = schoolName
    ? `Hộp thư góp ý học sinh – ${schoolName}`
    : "Hộp thư góp ý dành cho học sinh";

  const textLines = [
    headingTitle.toUpperCase(),
    "----------------------------------------",
    ...(schoolName ? [`Đơn vị: ${schoolName}`] : []),
    `Nhóm nội dung: ${categoryLabel}`,
    `Mức độ ưu tiên: ${priorityLabel}`,
    `Sắc thái: ${sentimentLabel}`,
    `Thời gian nhận: ${createdTime}`,
    "",
    `Tóm tắt (AI): ${feedback.summary}`,
    "",
    "Nội dung chi tiết học sinh gửi:",
    feedback.content,
    "",
    ...(dashboardUrl ? [`Xem và xử lý tại trang giáo viên: ${dashboardUrl}`] : []),
  ];

  const priorityBadgeStyle =
    feedback.priority === "khan_cap"
      ? "background:#dc2626;color:#ffffff;"
      : feedback.priority === "cao"
        ? "background:#ffedd5;color:#9a3412;"
        : "background:#f1f5f9;color:#334155;";

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;padding:20px;color:#1e293b;line-height:1.6;">
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:24px;background:#ffffff;">
        <h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">${escapeHtml(headingTitle)}</h2>
        <p style="margin:0 0 16px 0;font-size:14px;color:#475569;">Hệ thống vừa ghi nhận một góp ý mới thuộc nhóm phụ trách của thầy/cô.</p>

        <div style="margin-bottom:16px;">
          <span style="display:inline-block;padding:4px 10px;border-radius:6px;font-size:12px;font-weight:600;${priorityBadgeStyle}">
            Mức ưu tiên: ${escapeHtml(priorityLabel)}
          </span>
          <span style="display:inline-block;padding:4px 10px;border-radius:6px;font-size:12px;font-weight:600;background:#eef2ff;color:#3730a3;margin-left:6px;">
            Sắc thái: ${escapeHtml(sentimentLabel)}
          </span>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">
          ${
            schoolName
              ? `<tr>
                  <td style="padding:6px 0;color:#64748b;width:130px;">Nhà trường:</td>
                  <td style="padding:6px 0;font-weight:600;color:#0f172a;">${escapeHtml(schoolName)}</td>
                </tr>`
              : ""
          }
          <tr>
            <td style="padding:6px 0;color:#64748b;width:130px;">Nhóm phân loại:</td>
            <td style="padding:6px 0;font-weight:600;color:#0f172a;">${escapeHtml(categoryLabel)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748b;">Thời gian nhận:</td>
            <td style="padding:6px 0;color:#0f172a;">${escapeHtml(createdTime)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#64748b;">Tóm tắt AI:</td>
            <td style="padding:6px 0;font-weight:600;color:#0f172a;">${escapeHtml(feedback.summary)}</td>
          </tr>
        </table>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:20px;">
          <div style="font-size:12px;font-weight:600;color:#64748b;margin-bottom:6px;text-transform:uppercase;">Nội dung học sinh gửi</div>
          <div style="white-space:pre-wrap;font-size:14px;color:#1e293b;">${escapeHtml(feedback.content)}</div>
        </div>

        ${
          dashboardUrl
            ? `<a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">Mở trang giáo viên để xử lý</a>`
            : ""
        }
      </div>
    </div>
  `;

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject,
    text: textLines.join("\n"),
    html,
  });

  return { sent: true };
}

export async function sendTestEmailToGroup(
  rawEmail: string,
  category: Category,
  originUrl?: string,
  school?: SchoolInfo,
): Promise<{ recipients: string[] }> {
  const recipients = parseEmailList(rawEmail);
  if (recipients.length === 0) {
    throw new Error("Vui lòng nhập ít nhất một địa chỉ email hợp lệ trước khi gửi thử.");
  }

  const schoolName = school?.name?.trim() || "";
  const { transporter, from } = createSmtpTransporter(schoolName);
  const categoryLabel = CATEGORIES[category]?.label ?? category;
  const nowStr = formatVietnamTime(new Date().toISOString());
  const baseUrl = (originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";
  const schoolTag = schoolName ? `[${schoolName}] ` : "";
  const headingTitle = schoolName
    ? `Hộp thư góp ý học sinh – ${schoolName}`
    : "Hộp thư góp ý dành cho học sinh";

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject: `[Kiểm tra kết nối] ${schoolTag}${categoryLabel}`,
    text: [
      headingTitle.toUpperCase(),
      "----------------------------------------",
      ...(schoolName ? [`Đơn vị: ${schoolName}`] : []),
      `Đây là email kiểm tra cấu hình thông báo cho: ${categoryLabel}`,
      `Thời gian gửi thử: ${nowStr}`,
      "",
      "Nếu thầy/cô nhận được email này, hệ thống gửi thông báo tự động đã hoạt động chính xác.",
      ...(dashboardUrl ? [`Trang giáo viên: ${dashboardUrl}`] : []),
    ].join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#1e293b;line-height:1.6;">
        <div style="border:1px solid #e2e8f0;border-radius:12px;padding:24px;background:#ffffff;">
          <h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">Kiểm tra kết nối Email thông báo</h2>
          ${
            schoolName
              ? `<p style="margin:0 0 8px 0;font-size:13px;font-weight:600;color:#4f46e5;">${escapeHtml(schoolName)}</p>`
              : ""
          }
          <p style="margin:0 0 12px 0;font-size:14px;color:#475569;">
            Đây là email kiểm tra cấu hình cho <strong>${escapeHtml(categoryLabel)}</strong>.
          </p>
          <p style="margin:0 0 16px 0;font-size:14px;color:#334155;">
            Thời gian gửi thử: <strong>${escapeHtml(nowStr)}</strong>.<br/>
            Hệ thống gửi thông báo tự động đã sẵn sàng hoạt động.
          </p>
          ${
            dashboardUrl
              ? `<a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">Mở trang giáo viên</a>`
              : ""
          }
        </div>
      </div>
    `,
  });

  return { recipients };
}

export interface ToiletAudioAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  clipId?: string;
}

export async function sendToiletAlertEmail(
  events: ToiletEvent[],
  rawRecipients: string,
  originUrl?: string,
  school?: SchoolInfo,
  audioAttachment?: ToiletAudioAttachment | null,
): Promise<{ sent: boolean; recipients: string[]; subject?: string; reason?: string }> {
  const recipients = parseEmailList(rawRecipients);
  if (recipients.length === 0) {
    return { sent: false, recipients: [], reason: "no_recipient" };
  }
  if (!isMailConfigured()) {
    return { sent: false, recipients, reason: "smtp_not_configured" };
  }
  if (events.length === 0) {
    return { sent: false, recipients, reason: "no_events" };
  }

  const schoolName = school?.name?.trim() || "";
  const { transporter, from } = createSmtpTransporter(schoolName);

  const primary = events[0];
  const labels = events.map((e) => TOILET_METRICS[e.metric].label);
  const hasCritical = events.some((e) => TOILET_METRICS[e.metric].severity === "critical");
  const hasViolence = events.some((e) => e.metric === "DATA0");
  const attachFile = hasViolence && audioAttachment && audioAttachment.content.length > 0
    ? audioAttachment
    : null;
  const severityTag = hasCritical ? "[KHẨN CẤP]" : "[Cảnh báo]";
  const schoolTag = schoolName ? `[${schoolName}] ` : "";
  const subject = `${severityTag} ${schoolTag}Smart Toilet (${primary.deviceId}): ${labels.join(" + ")}`;

  const nowStr = formatVietnamTime(primary.createdAt);
  const baseUrl = (originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";
  const headerBg = hasCritical ? "#dc2626" : "#d97706";

  const rowsHtml = events
    .map((ev) => {
      const meta = TOILET_METRICS[ev.metric];
      return `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(meta.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#dc2626;font-weight:700;">+${ev.delta} (Tổng: ${ev.value} ${escapeHtml(meta.unit)})</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;">${escapeHtml(ev.detail || meta.description)}</td>
        </tr>`;
    })
    .join("");

  const audioNoticeHtml = attachFile
    ? `<div style="margin-bottom:18px;padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;font-size:13px;color:#7f1d1d;">
        <strong>Đính kèm file ghi âm bằng chứng:</strong> <code>${escapeHtml(attachFile.filename)}</code> (${Math.max(1, Math.round(attachFile.content.length / 1024))} KB).<br/>
        Thầy/cô có thể nghe trực tiếp tệp đính kèm trong email này hoặc mở nghe lại trên Dashboard (tự động xóa sau <strong>${AUDIO_RETENTION_DAYS} ngày</strong>).
      </div>`
    : "";

  const textLines = [
    `SMART TOILET AIoT${schoolName ? ` – ${schoolName}` : ""}`,
    "----------------------------------------",
    `Thiết bị: ${primary.deviceId}`,
    `Thời gian ghi nhận: ${nowStr}`,
    "Chi tiết cảnh báo:",
    ...events.map((ev) => {
      const meta = TOILET_METRICS[ev.metric];
      return `- ${meta.label}: +${ev.delta} (Tổng ${ev.value} ${meta.unit})${ev.detail ? ` | ${ev.detail}` : ""}`;
    }),
    ...(attachFile
      ? [
          "",
          `File ghi âm đính kèm: ${attachFile.filename} (cũng được lưu trên Dashboard và tự động xóa sau ${AUDIO_RETENTION_DAYS} ngày).`,
        ]
      : []),
    ...(dashboardUrl ? ["", `Mở Dashboard giám sát: ${dashboardUrl}`] : []),
  ];

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject,
    text: textLines.join("\n"),
    attachments: attachFile
      ? [
          {
            filename: attachFile.filename,
            content: attachFile.content,
            contentType: attachFile.contentType,
          },
        ]
      : undefined,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:20px;margin:0;color:#1e293b;">
        <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <div style="background:${headerBg};color:#ffffff;padding:16px 22px;">
            <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;opacity:0.9;">
              HAPPY SCHOOL 4.0 · SMART TOILET AIoT${schoolName ? ` · ${escapeHtml(schoolName)}` : ""}
            </div>
            <h2 style="margin:6px 0 0 0;font-size:19px;">${escapeHtml(severityTag)} ${escapeHtml(labels.join(" + "))}</h2>
          </div>
          <div style="padding:20px 22px;">
            <p style="margin:0 0 14px 0;font-size:14px;color:#334155;">
              Trạm cảm biến <strong>${escapeHtml(primary.deviceId)}</strong> ghi nhận tín hiệu bất thường lúc <strong>${escapeHtml(nowStr)}</strong>. Vui lòng kiểm tra kịp thời.
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
              <thead>
                <tr style="background:#f1f5f9;text-align:left;">
                  <th style="padding:8px 12px;color:#475569;">Cảm biến</th>
                  <th style="padding:8px 12px;color:#475569;">Ghi nhận</th>
                  <th style="padding:8px 12px;color:#475569;">Mô tả</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
            ${audioNoticeHtml}
            ${
              dashboardUrl
                ? `<div style="text-align:center;">
                    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:600;">Mở Dashboard tổng hợp</a>
                  </div>`
                : ""
            }
          </div>
          <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 22px;text-align:center;font-size:12px;color:#64748b;">
            Email cảnh báo tự động từ hệ thống Smart Toilet AIoT &amp; Hộp thư góp ý học sinh.
          </div>
        </div>
      </div>
    `,
  });

  return { sent: true, recipients, subject };
}

export async function sendTestToiletAlertEmail(
  rawRecipients: string,
  originUrl?: string,
  school?: SchoolInfo,
): Promise<{ recipients: string[] }> {
  const recipients = parseEmailList(rawRecipients);
  if (recipients.length === 0) {
    throw new Error("Vui lòng nhập ít nhất một email GV phụ trách Smart Toilet trước khi gửi thử.");
  }

  const schoolName = school?.name?.trim() || "";
  const { transporter, from } = createSmtpTransporter(schoolName);
  const nowStr = formatVietnamTime(new Date().toISOString());
  const baseUrl = (originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";
  const schoolTag = schoolName ? `[${schoolName}] ` : "";

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject: `[Kiểm tra cảnh báo Smart Toilet] ${schoolTag}Kết nối Email thành công`,
    text: [
      `SMART TOILET AIoT${schoolName ? ` – ${schoolName}` : ""}`,
      "----------------------------------------",
      "Đây là email kiểm tra cấu hình nhận cảnh báo cảm biến Smart Toilet cho giáo viên phụ trách.",
      `Thời gian gửi thử: ${nowStr}`,
      ...(dashboardUrl ? [`Mở Dashboard: ${dashboardUrl}`] : []),
    ].join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#1e293b;line-height:1.6;">
        <div style="border:1px solid #e2e8f0;border-radius:12px;padding:24px;background:#ffffff;">
          <h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">Kiểm tra Email cảnh báo Smart Toilet AIoT</h2>
          ${schoolName ? `<p style="margin:0 0 8px 0;font-size:13px;font-weight:600;color:#4f46e5;">${escapeHtml(schoolName)}</p>` : ""}
          <p style="margin:0 0 12px 0;font-size:14px;color:#475569;">
            Hệ thống đã kết nối thành công! Khi cảm biến nhà vệ sinh thông minh phát hiện bất thường hoặc vượt ngưỡng, email cảnh báo sẽ tự động gửi về địa chỉ này.
          </p>
          <p style="margin:0 0 16px 0;font-size:13px;color:#64748b;">Thời gian gửi thử: <strong>${escapeHtml(nowStr)}</strong></p>
          ${
            dashboardUrl
              ? `<a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">Mở Dashboard tổng hợp</a>`
              : ""
          }
        </div>
      </div>
    `,
  });

  return { recipients };
}

export async function sendDeviceOfflineEmail(input: {
  deviceId: string;
  lastSeenAt: string;
  timeoutMinutes: number;
  rawRecipients: string;
  originUrl?: string;
  school?: SchoolInfo;
}): Promise<{ sent: boolean; recipients: string[]; subject?: string; reason?: string }> {
  const recipients = parseEmailList(input.rawRecipients);
  if (recipients.length === 0) return { sent: false, recipients: [], reason: "no_recipient" };
  if (!isMailConfigured()) return { sent: false, recipients, reason: "smtp_not_configured" };

  const schoolName = input.school?.name?.trim() || "";
  const { transporter, from } = createSmtpTransporter(schoolName);
  const schoolTag = schoolName ? `[${schoolName}] ` : "";
  const subject = `[CẢNH BÁO MẤT KẾT NỐI] ${schoolTag}Thiết bị ESP32 (${input.deviceId}) đã tắt hoặc mất mạng`;

  const lastSeenStr = formatVietnamTime(input.lastSeenAt);
  const nowStr = formatVietnamTime(new Date().toISOString());
  const baseUrl = (input.originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";

  const textLines = [
    `CẢNH BÁO THIẾT BỊ SMART TOILET MẤT KẾT NỐI${schoolName ? ` – ${schoolName}` : ""}`,
    "----------------------------------------",
    `Thiết bị: ${input.deviceId}`,
    `Tín hiệu cuối cùng lúc: ${lastSeenStr}`,
    `Thời điểm phát hiện mất kết nối: ${nowStr} (quá ${input.timeoutMinutes} phút không nhận được nhịp tim)`,
    "",
    "Nguyên nhân thường gặp: ESP32 bị tắt/rút nguồn điện, mất điện khu vực, hoặc mất kết nối Wi-Fi.",
    "Vui lòng kiểm tra nguồn điện và bộ phát Wi-Fi tại khu vực nhà vệ sinh.",
    ...(dashboardUrl ? ["", `Mở Dashboard giám sát: ${dashboardUrl}`] : []),
  ];

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject,
    text: textLines.join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:20px;margin:0;color:#1e293b;">
        <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <div style="background:#b91c1c;color:#ffffff;padding:16px 22px;">
            <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;opacity:0.9;">
              HAPPY SCHOOL 4.0 · GIÁM SÁT THIẾT BỊ ESP32${schoolName ? ` · ${escapeHtml(schoolName)}` : ""}
            </div>
            <h2 style="margin:6px 0 0 0;font-size:19px;">Thiết bị ${escapeHtml(input.deviceId)} bị tắt hoặc mất kết nối</h2>
          </div>
          <div style="padding:20px 22px;">
            <p style="margin:0 0 14px 0;font-size:14px;color:#334155;">
              Hệ thống không nhận được tín hiệu hoạt động từ mạch ESP32 <strong>${escapeHtml(input.deviceId)}</strong> trong hơn <strong>${input.timeoutMinutes} phút</strong>.
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
              <tr>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;width:42%;">Tín hiệu cuối cùng</td>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(lastSeenStr)}</td>
              </tr>
              <tr>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Thời điểm cảnh báo</td>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#b91c1c;">${escapeHtml(nowStr)}</td>
              </tr>
              <tr>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Khả năng sự cố</td>
                <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">Mất nguồn điện, rút dây nguồn hoặc rớt mạng Wi-Fi</td>
              </tr>
            </table>
            ${
              dashboardUrl
                ? `<div style="text-align:center;">
                    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:600;">Kiểm tra trên Dashboard</a>
                  </div>`
                : ""
            }
          </div>
          <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 22px;text-align:center;font-size:12px;color:#64748b;">
            Khi thiết bị hoạt động trở lại, hệ thống sẽ tự động gửi email xác nhận.
          </div>
        </div>
      </div>
    `,
  });

  return { sent: true, recipients, subject };
}

export async function sendDeviceOnlineEmail(input: {
  deviceId: string;
  recoveredAt: string;
  offlineSince: string | null;
  rawRecipients: string;
  originUrl?: string;
  school?: SchoolInfo;
}): Promise<{ sent: boolean; recipients: string[]; subject?: string; reason?: string }> {
  const recipients = parseEmailList(input.rawRecipients);
  if (recipients.length === 0) return { sent: false, recipients: [], reason: "no_recipient" };
  if (!isMailConfigured()) return { sent: false, recipients, reason: "smtp_not_configured" };

  const schoolName = input.school?.name?.trim() || "";
  const { transporter, from } = createSmtpTransporter(schoolName);
  const schoolTag = schoolName ? `[${schoolName}] ` : "";
  const subject = `[ĐÃ KẾT NỐI LẠI] ${schoolTag}Thiết bị ESP32 (${input.deviceId}) hoạt động bình thường`;

  const recoveredStr = formatVietnamTime(input.recoveredAt);
  const offlineStr = input.offlineSince ? formatVietnamTime(input.offlineSince) : "Không rõ";
  const baseUrl = (input.originUrl || process.env.APP_URL || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject,
    text: [
      `THIẾT BỊ SMART TOILET ĐÃ HOẠT ĐỘNG TRỞ LẠI${schoolName ? ` – ${schoolName}` : ""}`,
      "----------------------------------------",
      `Thiết bị: ${input.deviceId}`,
      `Kết nối lại lúc: ${recoveredStr}`,
      `Mất kết nối từ: ${offlineStr}`,
      ...(dashboardUrl ? ["", `Mở Dashboard: ${dashboardUrl}`] : []),
    ].join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:20px;margin:0;color:#1e293b;">
        <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <div style="background:#059669;color:#ffffff;padding:16px 22px;">
            <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;opacity:0.9;">
              HAPPY SCHOOL 4.0 · GIÁM SÁT THIẾT BỊ ESP32${schoolName ? ` · ${escapeHtml(schoolName)}` : ""}
            </div>
            <h2 style="margin:6px 0 0 0;font-size:19px;">Thiết bị ${escapeHtml(input.deviceId)} đã hoạt động trở lại</h2>
          </div>
          <div style="padding:20px 22px;">
            <p style="margin:0 0 14px 0;font-size:14px;color:#334155;">
              Mạch ESP32 <strong>${escapeHtml(input.deviceId)}</strong> vừa gửi tín hiệu trở lại lúc <strong>${escapeHtml(recoveredStr)}</strong> (trước đó mất kết nối từ ${escapeHtml(offlineStr)}).
            </p>
            ${
              dashboardUrl
                ? `<div style="text-align:center;">
                    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:600;">Mở Dashboard giám sát</a>
                  </div>`
                : ""
            }
          </div>
        </div>
      </div>
    `,
  });

  return { sent: true, recipients, subject };
}
