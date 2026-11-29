/* eslint-disable no-console */
import nodemailer, { type Transporter } from "nodemailer";
import httpStatus from "http-status-codes";
import { envVars } from "../config/env";
import AppError from "../errorHelpers/AppError";

const { HOST, PORT, USER, PASS, FROM } = envVars.SMTP;

export const isSmtpConfigured = Boolean(HOST && USER && PASS);

let transporter: Transporter | null = null;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: HOST,
      port: PORT,
      secure: PORT === 465, // 465 = SSL, 587 = STARTTLS
      auth: { user: USER, pass: PASS },
    });
  }
  return transporter;
};

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}

/**
 * Sends an email over SMTP.
 * In development without SMTP settings, the email is printed to the console instead
 * so the register → verify flow can still be tested.
 */
export const sendEmail = async ({ to, subject, html, text, attachments }: SendEmailOptions) => {
  if (!isSmtpConfigured) {
    if (envVars.NODE_ENV === "development") {
      const files = attachments?.length ? `\nAttachments: ${attachments.map((a) => `${a.filename} (${a.content.length} bytes)`).join(", ")}` : "";
      console.log(`\n📧 [dev email — SMTP not configured]\nTo: ${to}\nSubject: ${subject}${files}\n${text}\n`);
      return;
    }
    throw new AppError(httpStatus.SERVICE_UNAVAILABLE, "Email service is not configured");
  }

  try {
    await getTransporter().sendMail({ from: FROM, to, subject, html, text, attachments });
  } catch (error) {
    console.error("SMTP send failed:", (error as Error).message);
    throw new AppError(httpStatus.BAD_GATEWAY, "Could not send the email. Please try again shortly.");
  }
};
