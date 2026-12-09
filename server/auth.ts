import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, UserRecord, UserRole } from './types.ts';

export interface ActiveSession {
  token: string;
  userId: string;
  username: string;
  role: UserRole;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const sessions = new Map<string, ActiveSession>();

// Lightweight login attempt tracker to mitigate brute-force login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

// Periodic pruning to prevent unbounded memory growth
function pruneExpiredAuthMaps(): void {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (now > session.expiresAt) sessions.delete(token);
  }
  for (const [key, entry] of loginAttempts.entries()) {
    if (now > entry.resetAt) loginAttempts.delete(key);
  }
}

export function checkLoginRateLimit(key: string): boolean {
  if (loginAttempts.size > 500) pruneExpiredAuthMaps();
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count++;
  return true;
}

export function clearLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function toPublicUser(user: UserRecord): PublicUser {
  const { PASSWORD_HASH: _h, SALT: _s, ...pub } = user;
  return pub;
}

export function createSession(user: UserRecord): ActiveSession {
  if (sessions.size > 500) pruneExpiredAuthMaps();
  const token = crypto.randomBytes(32).toString('hex');
  const session: ActiveSession = {
    token,
    userId: user.USER_ID,
    username: user.USERNAME,
    role: user.ROLE,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

export function getSession(token: string): ActiveSession | null {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return session;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}

export function revokeUserSessions(userId: string): void {
  for (const [t, s] of sessions.entries()) {
    if (s.userId === userId) {
      sessions.delete(t);
    }
  }
}

export function revokeUserSessionsExcept(userId: string, keepToken?: string): void {
  for (const [t, s] of sessions.entries()) {
    if (s.userId === userId && t !== keepToken) {
      sessions.delete(t);
    }
  }
}

export function revokeAllSessionsExcept(keepToken?: string): void {
  for (const t of sessions.keys()) {
    if (t !== keepToken) {
      sessions.delete(t);
    }
  }
}

export interface AuthenticatedRequest extends Request {
  authSession?: ActiveSession;
  authUser?: UserRecord;
}

export function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export function createAuthMiddleware(
  getUserById: (id: string) => UserRecord | undefined,
  options?: { allowPendingPasswordChange?: boolean }
) {
  const allowPending = Boolean(options?.allowPendingPasswordChange);
  return function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const token = extractBearerToken(req);
    const session = getSession(token);
    if (!session) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
      return;
    }
    const user = getUserById(session.userId);
    if (!user || user.STATUS !== 'AKTIF') {
      revokeSession(token);
      res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }
    if (user.MUST_CHANGE_PASSWORD && !allowPending) {
      res.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'Anda wajib mengganti password awal terlebih dahulu sebelum mengakses data SITAB.',
      });
      return;
    }
    req.authSession = session;
    req.authUser = user;
    next();
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowedRoles.includes(user.ROLE)) {
      res.status(403).json({
        error: `Akses ditolak. Fitur ini hanya tersedia untuk peran: ${allowedRoles.join(', ')}.`,
      });
      return;
    }
    next();
  };
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 6) {
    return 'Password minimal harus terdiri dari 6 karakter.';
  }
  if (password.length > 128) {
    return 'Password terlalu panjang.';
  }
  return null;
}
