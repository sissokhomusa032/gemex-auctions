import "server-only";
import type { SendMailOptions, Transporter } from "nodemailer";
import { getPool } from "./db";

// "sent" means the SMTP server or SMS provider accepted the message, not that it was delivered.
export type LogStatus = "sent" | "failed";

// Error text for logs, with the configured password removed.
export function describeError(error: unknown) {
  const e = error as { code?: string; responseCode?: number; message?: string };
  let text = [e.code, e.responseCode, e.message].filter(Boolean).join(" ");
  const secret = process.env.MAIL_PASSWORD;
  if (secret) text = text.split(secret).join("***");
  return text.slice(0, 1000);
}

// Logging must never break or repeat a send.
async function save(sql: string, values: (string | number | null)[]) {
  try {
    await getPool().execute(sql, values);
  } catch (error) {
    console.error("Message log failed:", (error as { code?: string }).code);
  }
}

export const logEmail = (userId: number | null, email: string, subject: string, status: LogStatus, remarks: string | null = null) =>
  save("INSERT INTO email_logs (user_id, email, subject, status, remarks) VALUES (?, ?, ?, ?, ?)",
    [userId, email.slice(0, 150), subject.slice(0, 255), status, remarks]);

// Ready for the SMS sender: call once for every attempt, including exceptions.
export const logSms = (userId: number | null, phone: string, message: string, status: LogStatus, remarks: string | null = null, raw: string | null = null) =>
  save("INSERT INTO sms_logs (user_id, phone, message, status, remarks, raw_response) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, phone.slice(0, 20), message, status, remarks, raw]);

export async function sendLogged(mail: Transporter, userId: number | null, options: SendMailOptions) {
  const to = String(options.to);
  const subject = String(options.subject ?? "");
  try {
    const info = await mail.sendMail(options);
    await logEmail(userId, to, subject, "sent", String(info.response ?? "").slice(0, 300) || null);
  } catch (error) {
    await logEmail(userId, to, subject, "failed", describeError(error));
    (error as { logged?: boolean }).logged = true;
    throw error;
  }
}
