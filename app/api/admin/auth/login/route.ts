import { NextRequest, NextResponse } from "next/server";
import {
  checkAdminLockout,
  clearAdminFailures,
  createAdminSession,
  recordAdminFailure,
  verifyAdminPassword,
} from "@/lib/admin-auth";

function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  const clientKey = getClientKey(req);
  const lockout = checkAdminLockout(clientKey);

  if (lockout.locked) {
    return NextResponse.json(
      {
        error: `Too many failed attempts. Try again in ${Math.ceil(lockout.retryAfterSec / 60)} minute(s).`,
        retryAfterSec: lockout.retryAfterSec,
      },
      { status: 429 }
    );
  }

  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!password) {
    return NextResponse.json({ error: "Password is required" }, { status: 400 });
  }

  const result = verifyAdminPassword(password);
  if (!result.configured) {
    return NextResponse.json(
      {
        error:
          "Admin authentication is not configured. Set ADMIN_PASSWORD_HASH or ADMIN_PASSWORD in your environment.",
      },
      { status: 503 }
    );
  }

  if (!result.valid) {
    // Small fixed delay to discourage rapid brute-force attempts
    await new Promise((r) => setTimeout(r, 250));
    const failState = recordAdminFailure(clientKey);
    if (failState.locked) {
      return NextResponse.json(
        {
          error: "Too many failed attempts. Locked for 15 minutes.",
          retryAfterSec: failState.retryAfterSec,
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      {
        error: `Invalid password (${failState.remainingAttempts} attempt${
          failState.remainingAttempts === 1 ? "" : "s"
        } remaining).`,
      },
      { status: 401 }
    );
  }

  clearAdminFailures(clientKey);
  await createAdminSession();
  return NextResponse.json({ success: true });
}
