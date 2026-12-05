// Email delivery. Messages never contain GBV details — only codes/links and neutral wording.
import nodemailer from 'nodemailer';
import { config } from '../config/env.js';

let transport = null;
if (config.smtp.host) {
  transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

/** Captured outbox for automated tests (NODE_ENV=test only). */
export const testOutbox = [];

export async function sendMail({ to, subject, text }) {
  if (config.isTest) {
    testOutbox.push({ to, subject, text });
    return { delivered: true, channel: 'test' };
  }
  if (transport) {
    await transport.sendMail({ from: config.smtp.from, to, subject, text });
    return { delivered: true, channel: 'smtp' };
  }
  if (!config.isProd) {
    // DEVELOPMENT ONLY: no SMTP configured — print to the server console so the flow can be demoed.
    console.log(`\n[DEV MAIL — not sent] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { delivered: true, channel: 'dev-console' };
  }
  throw new Error('Email transport not configured');
}

export function isMailConfigured() {
  return Boolean(transport) || !config.isProd;
}
