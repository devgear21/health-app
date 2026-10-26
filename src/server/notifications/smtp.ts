import "server-only";

import nodemailer from "nodemailer";

import { env } from "@/server/env";

export function createSmtpTransport() {
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER && env.SMTP_PASSWORD
      ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
      : undefined,
  });
}

export async function deliverSmtpMessage(message: {
  recipientEmail: string;
  subject: string;
  textBody: string;
}): Promise<void> {
  const transport = createSmtpTransport();
  try {
    await transport.sendMail({
      from: env.MAIL_FROM,
      to: message.recipientEmail,
      subject: message.subject,
      text: message.textBody,
    });
  } finally {
    transport.close();
  }
}
