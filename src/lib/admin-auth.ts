import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings } from '../db/schema.ts';
import { adminAuth } from './firebase-admin.ts';
import { getOrCreateProfile } from '../db/queries.ts';

const ADMIN_PASS_KEY = 'admin_password_hash';
const ADMIN_EMAIL_KEY = 'admin_email';
const DEFAULT_ADMIN_EMAIL = 'rishirajtiwari404@gmail.com';

// Ephemeral in-memory fallback secret (not hardcoded or written to disk)
const SESSION_SECRET =
  process.env['ADMIN_SESSION_SECRET']?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signAdminToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'platform_admin', email, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `ksadmin.${payload}.${sig}`;
}

function verifyAdminToken(token: string): { email: string } | null {
  if (!token.startsWith('ksadmin.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      email?: string;
      exp?: number;
    };
    if (parsed.role !== 'platform_admin' || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return { email: parsed.email ?? DEFAULT_ADMIN_EMAIL };
  } catch {
    return null;
  }
}

export async function getAdminSetupState() {
  const envPasscode = process.env['ADMIN_PASSCODE']?.trim();
  const [hashRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_PASS_KEY))
    .limit(1);
  const [emailRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_EMAIL_KEY))
    .limit(1);

  return {
    configuredViaEnv: Boolean(envPasscode),
    needsFirstRunSetup: !envPasscode && !hashRow,
    adminEmailHint:
      emailRow?.value ||
      process.env['ADMIN_EMAIL']?.split(',')[0]?.trim() ||
      DEFAULT_ADMIN_EMAIL,
  };
}

export async function claimFirstRunAdmin(email: string, password: string): Promise<string> {
  const state = await getAdminSetupState();
  if (!state.needsFirstRunSetup) {
    throw new Error('Admin credentials are already configured.');
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);

  await db
    .insert(appSettings)
    .values({ key: ADMIN_PASS_KEY, value: passwordHash })
    .onConflictDoNothing({ target: appSettings.key });

  const [check] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_PASS_KEY))
    .limit(1);
  if (!check || check.value !== passwordHash) {
    throw new Error('Admin credentials were already claimed.');
  }

  await db
    .insert(appSettings)
    .values({ key: ADMIN_EMAIL_KEY, value: normalizedEmail })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: normalizedEmail, updatedAt: new Date() },
    });

  return signAdminToken(normalizedEmail);
}

export async function verifyAdminLogin(email: string, password: string): Promise<string | null> {
  const envPasscode = process.env['ADMIN_PASSCODE']?.trim();
  const normalizedEmail = email.trim().toLowerCase();

  // Configured process.env ADMIN_PASSCODE always overrides any claimed fallback hash
  if (envPasscode) {
    const providedBuf = Buffer.from(password);
    const expectedBuf = Buffer.from(envPasscode);
    const validPass =
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf);
    if (!validPass) return null;

    const allowedEmails = `${process.env['ADMIN_EMAIL'] ?? ''},${DEFAULT_ADMIN_EMAIL}`
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (normalizedEmail && !allowedEmails.includes(normalizedEmail)) return null;
    return signAdminToken(normalizedEmail || DEFAULT_ADMIN_EMAIL);
  }

  const [hashRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_PASS_KEY))
    .limit(1);
  if (!hashRow) return null;

  const [emailRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_EMAIL_KEY))
    .limit(1);

  if (emailRow && emailRow.value.toLowerCase() !== normalizedEmail) {
    return null;
  }

  if (!verifyPassword(password, hashRow.value)) {
    return null;
  }

  return signAdminToken(normalizedEmail);
}

export interface AdminRequest extends Request {
  adminEmail?: string;
}

export const requireAdmin = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();

  // Path 1: Custom signed admin session token (held in memory)
  const adminPayload = verifyAdminToken(token);
  if (adminPayload) {
    req.adminEmail = adminPayload.email;
    next();
    return;
  }

  // Path 2: Firebase ID token belonging to a platform admin
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const profile = await getOrCreateProfile({
      uid: decoded.uid,
      email: decoded.email ?? '',
      fullName: decoded.name ?? 'Admin',
      avatarUrl: decoded.picture ?? null,
    });
    if (!profile.isPlatformAdmin) {
      res.status(403).json({ error: 'This account does not have administrator access.' });
      return;
    }
    req.adminEmail = profile.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
  }
};
