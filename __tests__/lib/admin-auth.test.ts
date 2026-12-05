// @vitest-environment node
import { describe, expect, test, beforeEach, afterEach } from "vitest";
import {
  checkAdminLockout,
  clearAdminFailures,
  hashAdminPassword,
  recordAdminFailure,
  resetAllAdminAttemptsForTest,
  verifyAdminPassword,
} from "@/lib/admin-auth";
import { signAdminJwt, verifyAdminJwt } from "@/lib/admin-jwt";

describe("admin-auth", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetAllAdminAttemptsForTest();
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_SESSION_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("returns configured=false when neither hash nor password is set", () => {
    const res = verifyAdminPassword("anything");
    expect(res).toEqual({ valid: false, configured: false });
  });

  test("verifies scrypt ADMIN_PASSWORD_HASH accurately", () => {
    const hash = hashAdminPassword("super-secret-passphrase");
    expect(hash.startsWith("scrypt$")).toBe(true);
    process.env.ADMIN_PASSWORD_HASH = hash;

    expect(verifyAdminPassword("super-secret-passphrase")).toEqual({
      valid: true,
      configured: true,
    });
    expect(verifyAdminPassword("wrong-passphrase")).toEqual({
      valid: false,
      configured: true,
    });
  });

  test("verifies plaintext ADMIN_PASSWORD fallback in constant time", () => {
    process.env.ADMIN_PASSWORD = "dev-password-123";
    expect(verifyAdminPassword("dev-password-123")).toEqual({
      valid: true,
      configured: true,
    });
    expect(verifyAdminPassword("dev-password-124")).toEqual({
      valid: false,
      configured: true,
    });
  });

  test("locks out client IP after 5 consecutive failures", () => {
    const ip = "203.0.113.10";
    for (let i = 0; i < 4; i++) {
      const f = recordAdminFailure(ip, 1_000_000);
      expect(f.locked).toBe(false);
    }
    const fifth = recordAdminFailure(ip, 1_000_000);
    expect(fifth.locked).toBe(true);
    expect(fifth.remainingAttempts).toBe(0);
    expect(checkAdminLockout(ip, 1_000_100).locked).toBe(true);

    clearAdminFailures(ip);
    expect(checkAdminLockout(ip, 1_000_100).locked).toBe(false);
  });

  test("signs and verifies admin JWT tokens", async () => {
    process.env.ADMIN_SESSION_SECRET = "test_admin_jwt_secret_for_vitest";
    const token = await signAdminJwt(new Date(Date.now() + 60_000));
    const verified = await verifyAdminJwt(token);
    expect(verified?.role).toBe("admin");

    const invalid = await verifyAdminJwt("not-a-valid-jwt");
    expect(invalid).toBeNull();
  });
});
