import nodemailer from 'nodemailer';
import Setting, { SINGLETON_ID } from '../models/Setting.js';

let transporter;

// Lazily created so a missing SMTP config only breaks the code paths that
// actually try to send mail, not the whole server on startup.
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true', // false = STARTTLS on 587, true = implicit TLS on 465
      // For an IP-allowlisted relay that doesn't require/offer STARTTLS at all
      // (e.g. Google's SMTP relay service configured for "specified IP
      // addresses" instead of SMTP AUTH), set SMTP_IGNORE_TLS=true to skip it.
      ignoreTLS: process.env.SMTP_IGNORE_TLS === 'true',
      // Hostname sent in the SMTP EHLO/HELO greeting. Defaults to the machine's OS
      // hostname (e.g. "DESKTOP-AB12CD3" on Windows) if unset, which isn't a real
      // domain and some mail servers penalize; set it to the sending domain instead.
      name: process.env.SMTP_CLIENT_NAME || undefined,
      // Omitted entirely (rather than sent with empty values) when SMTP_USER
      // isn't set, so an IP-allowlisted relay that expects no authentication
      // at all doesn't get an AUTH attempt it wasn't configured for.
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
}

function sendMail({ to, bcc, subject, html }) {
  return getTransporter().sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to,
    bcc,
    subject,
    html,
  });
}

const FALLBACK_SITE_NAME = 'Our Church';

// For modules' own emails (e.g. a published song list). On the test stack
// (EMAIL_TEST_MODE=true, whose users are a copy of the real ones) the email
// goes only to `testRecipient` - whoever caused it - marked as a test and
// listing who it would have gone to. Returns the addresses actually used.
export async function sendEmail({ to, subject, html, testRecipient }) {
  const recipients = [...new Set(to)].filter(Boolean);
  if (process.env.EMAIL_TEST_MODE === 'true') {
    if (!testRecipient) return [];
    const note = `<p style="font-family:sans-serif;background:#fef3c7;padding:8px 12px;border-radius:6px;">`
      + `TEST SITE: this email went only to you. On the real site it would go to: ${escapeHtml(recipients.join(', ') || '(nobody)')}</p>`;
    await sendMail({ to: testRecipient, subject: `[TEST] ${subject}`, html: note + html });
    return [testRecipient];
  }
  if (!recipients.length) return [];
  // One message, recipients hidden from each other.
  await sendMail({ to: process.env.EMAIL_FROM || process.env.SMTP_USER, bcc: recipients, subject, html });
  return recipients;
}

export const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

// The church's name (Settings > Church Name), as on every page of the site.
// One account covers every tool, so emails name the church, not a tool.
export async function siteName() {
  try {
    const settings = await Setting.findById(SINGLETON_ID).select('siteName').lean();
    return settings?.siteName || FALLBACK_SITE_NAME;
  } catch {
    return FALLBACK_SITE_NAME;
  }
}

export function button(url, label) {
  return `<p><a href="${url}" style="display:inline-block;padding:10px 22px;background:#aa3bff;color:#fff;text-decoration:none;border-radius:6px;font-family:sans-serif;">${label}</a></p>
    <p style="font-family:sans-serif;font-size:0.85em;color:#666;">Or copy this link into your browser:<br>${url}</p>`;
}

export async function sendVerificationEmail(to, firstName, token) {
  const url = `${process.env.BACKEND_PUBLIC_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
  const name = await siteName();
  return sendMail({
    to,
    subject: `Verify your email - ${name}`,
    html: `
      <p style="font-family:sans-serif;">Hi ${firstName},</p>
      <p style="font-family:sans-serif;">Thanks for requesting a ${escapeHtml(name)} member account. Please confirm your email address to continue:</p>
      ${button(url, 'Verify Email')}
    `,
  });
}

export async function sendApprovalEmail(to, firstName, token) {
  const url = `${process.env.FRONTEND_PUBLIC_URL}/?setPasswordToken=${encodeURIComponent(token)}`;
  const name = await siteName();
  return sendMail({
    to,
    subject: `Your ${name} account has been approved`,
    html: `
      <p style="font-family:sans-serif;">Hi ${firstName},</p>
      <p style="font-family:sans-serif;">Your registration has been approved. Click below to set your password:</p>
      ${button(url, 'Set Password')}
    `,
  });
}

export async function sendPasswordResetEmail(to, firstName, token, expiresInText) {
  const url = `${process.env.FRONTEND_PUBLIC_URL}/?setPasswordToken=${encodeURIComponent(token)}`;
  const name = await siteName();
  return sendMail({
    to,
    subject: `Reset your ${name} password`,
    html: `
      <p style="font-family:sans-serif;">Hi${firstName ? ` ${firstName}` : ''},</p>
      <p style="font-family:sans-serif;">We received a request to reset the password for your ${escapeHtml(name)} account. Click below to choose a new password:</p>
      ${button(url, 'Reset Password')}
      <p style="font-family:sans-serif;font-size:0.85em;color:#666;">This link expires in ${expiresInText}. If you didn't request a password reset, you can ignore this email - your password won't change.</p>
    `,
  });
}

export async function sendAdminNotificationEmail(to, registrant) {
  const url = `${process.env.FRONTEND_PUBLIC_URL}/users`;
  const name = await siteName();
  return sendMail({
    to,
    subject: `New registration awaiting approval - ${name}`,
    html: `
      <p style="font-family:sans-serif;">A new user has verified their email and is awaiting approval:</p>
      <table style="font-family:sans-serif;border-collapse:collapse;">
        <tr><td style="padding:4px 12px 4px 0;color:#666;">Name</td><td>${registrant.firstName} ${registrant.lastName}</td></tr>
        <tr><td style="padding:4px 12px 4px 0;color:#666;">Email</td><td>${registrant.username}</td></tr>
        <tr><td style="padding:4px 12px 4px 0;color:#666;">Requested</td><td>${registrant.createdAt.toLocaleString('en-US')}</td></tr>
      </table>
      ${button(url, 'Review Pending Users')}
    `,
  });
}

export async function sendDenialEmail(to, firstName) {
  const name = await siteName();
  return sendMail({
    to,
    subject: `Your ${name} registration request`,
    html: `
      <p style="font-family:sans-serif;">Hi ${firstName},</p>
      <p style="font-family:sans-serif;">Your request for a ${escapeHtml(name)} account was not approved.</p>
      <p style="font-family:sans-serif;">If you believe this was in error, please contact the Church Office.</p>
    `,
  });
}
