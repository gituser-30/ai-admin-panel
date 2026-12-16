import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

let transport = null;
let override = null;

/** Tests inject a fake transport here. */
export function setMailTransport(t) {
  override = t;
}

export function isMailConfigured() {
  return Boolean(override || env.SMTP_HOST);
}

function getTransport() {
  if (override) return override;
  if (!env.SMTP_HOST) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      pool: true,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
    });
  }
  return transport;
}

/** Returns true when handed to the mail server. Never throws (callers must answer identically either way). */
export async function sendMail({ to, subject, text }) {
  const t = getTransport();
  if (!t) return false;
  try {
    await t.sendMail({
      from: env.SMTP_FROM,
      to,
      subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 200),
      text
    });
    return true;
  } catch {
    return false;
  }
}
