// Google sign-in (OAuth) and API calls for the kids' sheet, with plain
// fetch - no Google SDK. One church Google account is connected by a song
// admin; its refresh token is stored encrypted in SongsConfig.
import crypto from 'crypto';
import SongsConfig from '../models/SongsConfig.js';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive'];

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = () => `${(process.env.FRONTEND_PUBLIC_URL || '').replace(/\/$/, '')}/api/google/callback`;

// AES-256-GCM with a key derived from the server's JWT secret.
const key = () => crypto.createHash('sha256').update(`google-token:${process.env.JWT_SECRET}`).digest();
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}
function decrypt(value) {
  const [iv, tag, data] = value.split('.').map((p) => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function authUrl(state) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // always return a refresh token
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.error || `Google sign-in failed (${res.status})`);
  return data;
}

// Callback: code -> { refreshToken, email }
export async function exchangeCode(code) {
  const data = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  if (!data.refresh_token) throw new Error('Google did not return offline access. Remove the app under your Google Account > Security > Third-party access, then connect again.');
  const payload = JSON.parse(Buffer.from(data.id_token.split('.')[1], 'base64url').toString('utf8'));
  return { refreshToken: data.refresh_token, email: payload.email };
}

let cached = null; // { token, expires }
export function forgetAccessToken() { cached = null; }

async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const config = await SongsConfig.findById('singleton').lean();
  const stored = config?.kidsSheet?.refreshToken;
  if (!stored) throw new Error('Google is not connected. A song admin can connect it under Songs > Setup.');
  try {
    const data = await tokenRequest({ refresh_token: decrypt(stored), grant_type: 'refresh_token' });
    cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
    return cached.token;
  } catch (err) {
    throw new Error(`Google access no longer works (${err.message}). A song admin needs to connect Google again under Songs > Setup.`);
  }
}

// Authorized JSON call to a Google API.
export async function google(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error?.message || `Google request failed (${res.status})`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  return data;
}

export async function revoke() {
  const config = await SongsConfig.findById('singleton').lean();
  const stored = config?.kidsSheet?.refreshToken;
  forgetAccessToken();
  if (!stored) return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(stored))}`, { method: 'POST' }).catch(() => {});
}

// "https://docs.google.com/presentation/d/<id>/edit", ".../folders/<id>" or a bare id -> id
export function idFromLink(value) {
  const text = String(value || '').trim();
  const m = text.match(/\/d\/([\w-]{20,})/) || text.match(/\/folders\/([\w-]{20,})/) || text.match(/[?&]id=([\w-]{20,})/);
  if (m) return m[1];
  return /^[\w-]{20,}$/.test(text) ? text : null;
}
