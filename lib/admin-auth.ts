import crypto from "node:crypto";
import { cookies } from "next/headers";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_MS,
  signAdminJwt,
  verifyAdminJwt,
} from "./admin-jwt";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

interface AttemptRecord {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number | null;
}

const attemptStore = new Map<string, AttemptRecord>();

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyScryptHash(password: string, encodedHash: string): boolean {
  const parts = encodedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, storedHex] = parts;
  if (!salt || !storedHex) return false;
  try {
    const storedBuf = Buffer.from(storedHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, storedBuf.length);
    if (storedBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(storedBuf, derivedBuf);
  } catch {
    return false;
  }
}

function timingSafeStringCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function isAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD);
}

export function verifyAdminPassword(password: string): {
  valid: boolean;
  configured: boolean;
} {
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (hash) {
    return { valid: verifyScryptHash(password, hash), configured: true };
  }

  const plain = process.env.ADMIN_PASSWORD?.trim();
  if (plain) {
    return { valid: timingSafeStringCompare(password, plain), configured: true };
  }

  return { valid: false, configured: false };
}

export function checkAdminLockout(clientKey: string, now = Date.now()): {
  locked: boolean;
  retryAfterSec: number;
} {
  const record = attemptStore.get(clientKey);
  if (!record) return { locked: false, retryAfterSec: 0 };

  if (record.lockedUntil && record.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000),
    };
  }

  if (now - record.firstFailureAt > LOCKOUT_WINDOW_MS) {
    attemptStore.delete(clientKey);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAdminFailure(clientKey: string, now = Date.now()): {
  locked: boolean;
  remainingAttempts: number;
  retryAfterSec: number;
} {
  const existing = attemptStore.get(clientKey);
  if (!existing || now - existing.firstFailureAt > LOCKOUT_WINDOW_MS) {
    attemptStore.set(clientKey, {
      failures: 1,
      firstFailureAt: now,
      lockedUntil: null,
    });
    return {
      locked: false,
      remainingAttempts: MAX_FAILED_ATTEMPTS - 1,
      retryAfterSec: 0,
    };
  }

  const failures = existing.failures + 1;
  const lockedUntil = failures >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_WINDOW_MS : null;
  attemptStore.set(clientKey, {
    failures,
    firstFailureAt: existing.firstFailureAt,
    lockedUntil,
  });

  return {
    locked: Boolean(lockedUntil),
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
    retryAfterSec: lockedUntil ? Math.ceil(LOCKOUT_WINDOW_MS / 1000) : 0,
  };
}

export function clearAdminFailures(clientKey: string): void {
  attemptStore.delete(clientKey);
}

export function resetAllAdminAttemptsForTest(): void {
  attemptStore.clear();
}

export async function createAdminSession(): Promise<void> {
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS);
  const token = await signAdminJwt(expiresAt);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    sameSite: "strict",
    path: "/",
  });
}

export async function getAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminJwt(token);
}

export async function destroyAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
}
