import crypto from 'node:crypto';
import type { Request } from 'express';
import nodemailer from 'nodemailer';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let externalSecretProvider: (() => string) | null = null;

export function registerSessionSecretProvider(fn: () => string): void {
  externalSecretProvider = fn;
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  const provided = externalSecretProvider?.().trim();
  if (provided) return provided;
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashOtp(otp: string, email: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${email.toLowerCase().trim()}:${otp}`)
    .digest('hex');
}

export function verifyOtpHash(otp: string, email: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(otp, email), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export interface TokenPayload {
  sub: number;
  role: 'user' | 'staff';
  email?: string;
  adminId?: string;
  isSuperAdmin?: boolean;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first.replace(/^::ffff:/, '');
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim().replace(/^::ffff:/, '');
  }
  const sockIp = req.ip || req.socket.remoteAddress || '127.0.0.1';
  return sockIp.replace(/^::ffff:/, '');
}

export async function dispatchOtpEmail(
  recipientEmail: string,
  otpCode: string,
  realmName: string
): Promise<{ deliveredViaSmtp: boolean; previewOtp?: string }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM?.trim() || `${realmName} <noreply@ironvalecraft.net>`;

  if (host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: recipientEmail,
      subject: `${realmName} — Password Reset OTP Code`,
      text: `Your ${realmName} verification code is: ${otpCode}\n\nThis code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#111417;color:#f0ede6;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#10b981;">${realmName} Password Reset</h2>
        <p style="margin:0 0 16px;color:#cbd5e1;">Use the 6-digit verification code below to reset your account password:</p>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 20px;background:#1b2024;border:1px solid #2d353c;border-radius:8px;text-align:center;color:#ffffff;">${otpCode}</div>
        <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">This OTP expires in 10 minutes and can only be used once.</p>
      </div>`,
    });

    return { deliveredViaSmtp: true };
  }

  // In preview before SMTP Secrets are configured, keep the OTP testable without breaking
  return { deliveredViaSmtp: false, previewOtp: otpCode };
}

export function verifyStaffPasscode(passcode: string, savedHash: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    const a = crypto.createHash('sha256').update(passcode).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!savedHash) return false;
  return verifyPassword(passcode, savedHash);
}
