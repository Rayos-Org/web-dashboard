import { SignJWT, jwtVerify } from "jose";

export const ADMIN_COOKIE_NAME = "rayos_admin_session";
export const ADMIN_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface AdminSessionPayload {
  role: "admin";
  iat?: number;
  exp?: number;
}

function getAdminJwtSecret(): Uint8Array {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    "default_development_admin_secret_do_not_use_in_prod";
  return new TextEncoder().encode(secret);
}

export async function signAdminJwt(expiresAt: Date): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getAdminJwtSecret());
}

export async function verifyAdminJwt(
  token: string | undefined = ""
): Promise<AdminSessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getAdminJwtSecret(), {
      algorithms: ["HS256"],
    });
    if (payload.role !== "admin") return null;
    return payload as unknown as AdminSessionPayload;
  } catch {
    return null;
  }
}
