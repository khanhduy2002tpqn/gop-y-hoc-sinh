import "server-only";
import nodemailer from "nodemailer";
import { CATEGORIES, PRIORITIES, SENTIMENTS, type Category, type Feedback } from "./types";
import { getGroupRecipients, parseEmailList } from "./teacher-config";

export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

export function getConfiguredSmtpSender(): string | null {
  const user = process.env.SMTP_USER?.trim();
  return user && process.env.SMTP_PASS?.trim() ? user : null;
}

function createSmtpTransporter() {
  const smtpUser = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !rawPass) {
    throw new Error("Chưa cấu hình SMTP_USER và SMTP_PASS trong .env.local (hoặc trên Vercel).");
  }

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const pass = host.toLowerCase().includes("gmail") ? rawPass.replace(/\s+/g, "") : rawPass;
  const from = process.env.SMTP_FROM?.trim() || `"Hộp thư góp ý học sinh" <${smtpUser}>`;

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
): Promise<{ sent: boolean; reason?: string }> {
  if (feedback.category === "spam") {
    return { sent: false, reason: "spam" };
  }

  const recipients = await getGroupRecipients(feedback.category);
  if (recipients.length === 0) {
    return { sent: false, reason: "no_recipient" };
  }

  if (!isMailConfigured()) {
    console.info(
      `[mail] Chưa cấu hình SMTP_USER / SMTP_PASS – bỏ qua gửi thông báo cho ${feedback.category}.`,
    );
    return { sent: false, reason: "smtp_not_configured" };
  }

  const { transporter, from } = createSmtpTransporter();

  const categoryLabel = CATEGORIES[feedback.category]?.label ?? feedback.category;
  const priorityLabel = PRIORITIES[feedback.priority]?.label ?? feedback.priority;
  const sentimentLabel = SENTIMENTS[feedback.sentiment]?.label ?? feedback.sentiment;
  const createdTime = formatVietnamTime(feedback.createdAt);

  const baseUrl = (process.env.APP_URL || originUrl || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";

  const subjectPrefix =
    feedback.priority === "khan_cap"
      ? "[KHẨN CẤP] "
      : feedback.priority === "cao"
        ? "[Ưu tiên cao] "
        : "[Góp ý mới] ";
  const subject = `${subjectPrefix}${categoryLabel}`;

  const textLines = [
    "HỘP THƯ GÓP Ý DÀNH CHO HỌC SINH",
    "----------------------------------------",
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
        <h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">Hộp thư góp ý dành cho học sinh</h2>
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
): Promise<{ recipients: string[] }> {
  const recipients = parseEmailList(rawEmail);
  if (recipients.length === 0) {
    throw new Error("Vui lòng nhập ít nhất một địa chỉ email hợp lệ trước khi gửi thử.");
  }

  const { transporter, from } = createSmtpTransporter();
  const categoryLabel = CATEGORIES[category]?.label ?? category;
  const nowStr = formatVietnamTime(new Date().toISOString());
  const baseUrl = (process.env.APP_URL || originUrl || "").replace(/\/+$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/giao-vien` : "";

  await transporter.sendMail({
    from,
    to: recipients.join(", "),
    subject: `[Kiểm tra kết nối] ${categoryLabel}`,
    text: [
      "HỘP THƯ GÓP Ý DÀNH CHO HỌC SINH",
      "----------------------------------------",
      `Đây là email kiểm tra cấu hình thông báo cho: ${categoryLabel}`,
      `Thời gian gửi thử: ${nowStr}`,
      "",
      "Nếu thầy/cô nhận được email này, hệ thống gửi thông báo tự động đã hoạt động chính xác.",
      ...(dashboardUrl ? [`Trang giáo viên: ${dashboardUrl}`] : []),
    ].join("\n"),
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#1e293b;line-height:1.6;">
        <div style="border:1px solid #e2e8f0;border-radius:12px;padding:24px;background:#ffffff;">
          <h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">Kiểm tra gửi email thành công</h2>
          <p style="margin:0 0 12px 0;font-size:14px;color:#475569;">
            Địa chỉ email này đã được cấu hình để nhận thông báo tự động cho nhóm:
          </p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;font-weight:600;color:#0f172a;margin-bottom:16px;">
            ${escapeHtml(categoryLabel)}
          </div>
          <p style="margin:0;font-size:13px;color:#64748b;">Thời gian kiểm tra: ${escapeHtml(nowStr)}</p>
        </div>
      </div>
    `,
  });

  return { recipients };
}
