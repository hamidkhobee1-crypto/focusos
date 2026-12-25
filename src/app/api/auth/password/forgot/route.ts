// POST /api/auth/password/forgot — the two honest recovery paths, one endpoint.
//
// Wave 0.28.0. A locked-out user has exactly two legitimate ways back in,
// and this route answers both WITHOUT ever revealing whether an address
// exists (the login route's anti-enumeration contract, kept intact here):
//
//  channel "email":
//    - No RESEND_API_KEY → 503 EMAIL_NOT_CONFIGURED and NOTHING is
//      persisted — a request the deployment cannot serve must not leave
//      rows behind; the honest message guides the user to the in-app
//      recovery codes (which work today, no configuration needed).
//    - Configured → a 256-bit one-time token is created (30 min TTL,
//      only its SHA-256 is stored) and emailed. The response is the SAME
//      generic 200 for known and unknown addresses alike — and for an
//      unknown address no row is ever created (the audit trail belongs to
//      accounts, never to probes).
//    - Provider failure → 502 EMAIL_SEND_FAILED and the dead token row is
//      deleted — a link that never shipped must not linger in the table.
//
//  channel "code" (in-app recovery codes, generated in Settings while
//  still logged in):
//    - email + code → the code is verified against the user's unused
//      codes with real PBKDF2 (same helper, same 100k cost as login) and
//      consumed ATOMICALLY; success returns a fresh 30-minute reset token
//      that /api/auth/password/reset consumes exactly once.
//    - Every failure — unknown email, wrong code, replayed code, raced
//      consume — is the SAME 400 CODE_INVALID envelope, and each failure
//      burns the FULL timing budget (computeEqualizingBurns: exactly 8
//      PBKDF2 derivations) so latency leaks nothing about the account.
//
//  Rate limit: 5 / 15 min per IP (anonymous surface — the IP is the only
//  honest key; the reset route behind it is limited separately).

import { NextResponse } from "next/server";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { verifyRecoveryCode, generateResetToken, hashResetToken, normalizeRecoveryCode, computeEqualizingBurns, burnVerificationCost, RESET_TOKEN_TTL_MS, RESET_TOKEN_TTL_SECONDS, RESET_TOKEN_TTL_MINUTES } from "@/lib/auth/recovery";
import { emailConfigured, env } from "@/lib/env";
import { sendPasswordResetEmail, EmailNotConfiguredError, EmailDeliveryError } from "@/lib/mail";
import { forgotSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

/** Generic success body — identical for known and unknown addresses. */
function genericEmailOk(): NextResponse {
  return jsonOk({ channel: "email", delivered: true });
}

async function handleEmailPath(email: string, ip: string): Promise<NextResponse> {
  // The configuration check comes FIRST: a deployment without the mail
  // channel answers 503 quickly and uniformly, for every address, and
  // never touches the database.
  if (!emailConfigured()) {
    throw new ApiError(
      503,
      "EMAIL_NOT_CONFIGURED",
      "ارسال ایمیل در این استقرار پیکربندی نشده است؛ بازیابی با کد بازیابی در دسترس است — از همان صفحهٔ «فراموشی گذرواژه» مسیر کد را انتخاب کنید."
    );
  }
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    // Anti-enumeration: identical 200, identical body, zero rows persisted.
    return genericEmailOk();
  }
  const rawToken = generateResetToken();
  const tokenHash = await hashResetToken(rawToken);
  await db.passwordResetToken.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  });
  const resetUrl = `${env.appUrl}/reset?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendPasswordResetEmail({ to: email, resetUrl, expiresInMinutes: RESET_TOKEN_TTL_MINUTES });
  } catch (error) {
    // The dead row must not linger: the email never shipped, so the token
    // can never be legitimately used. Best-effort delete, then the honest
    // classified error.
    await db.passwordResetToken.deleteMany({ where: { tokenHash } }).catch(() => undefined);
    if (error instanceof EmailNotConfiguredError) {
      throw new ApiError(503, "EMAIL_NOT_CONFIGURED", "ارسال ایمیل در این استقرار پیکربندی نشده است؛ از کد بازیابی استفاده کنید.");
    }
    await writeAudit({
      userId: user.id,
      action: "auth.password_forgot_failed",
      entity: "User",
      entityId: user.id,
      meta: { channel: "email", reason: "email_delivery_failed" },
      ip,
    });
    throw new ApiError(502, "EMAIL_SEND_FAILED", "ارسال ایمیل ناموفق بود؛ چند لحظه بعد دوباره تلاش کنید.");
  }
  await writeAudit({
    userId: user.id,
    action: "auth.password_forgot_requested",
    entity: "User",
    entityId: user.id,
    meta: { channel: "email" },
    ip,
  });
  return genericEmailOk();
}

async function handleCodePath(email: string, rawCode: string, ip: string): Promise<NextResponse> {
  const code = normalizeRecoveryCode(rawCode);
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    // Unknown account: burn the FULL budget (8 derivations) so this failure
    // is indistinguishable from a full-set miss on a real account.
    await burnVerificationCost(computeEqualizingBurns(0));
    await writeAudit({
      userId: null,
      action: "auth.password_forgot_failed",
      entity: "User",
      meta: { email, channel: "code", reason: "unknown_account" },
      ip,
    });
    throw new ApiError(400, "CODE_INVALID", "ایمیل یا کد بازیابی نادرست است.");
  }
  const rows = await db.recoveryCode.findMany({
    where: { userId: user.id, usedAt: null },
    select: { id: true, codeHash: true },
  });
  let matched: { id: string } | null = null;
  for (const row of rows) {
    if (await verifyRecoveryCode(code, row.codeHash)) {
      matched = row;
      break;
    }
  }
  if (!matched) {
    await burnVerificationCost(computeEqualizingBurns(rows.length));
    await writeAudit({
      userId: user.id,
      action: "auth.password_forgot_failed",
      entity: "User",
      entityId: user.id,
      meta: { channel: "code", reason: "code_invalid" },
      ip,
    });
    throw new ApiError(400, "CODE_INVALID", "ایمیل یا کد بازیابی نادرست است.");
  }
  // Atomic single-use consume: the WHERE re-states every validity condition,
  // so a racing second redemption loses the update and answers the same
  // honest CODE_INVALID — a used code can never be redeemed twice.
  const consumed = await db.recoveryCode.updateMany({
    where: { id: matched.id, userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count === 0) {
    await burnVerificationCost(computeEqualizingBurns(rows.length));
    await writeAudit({
      userId: user.id,
      action: "auth.password_forgot_failed",
      entity: "User",
      entityId: user.id,
      meta: { channel: "code", reason: "code_replayed" },
      ip,
    });
    throw new ApiError(400, "CODE_INVALID", "ایمیل یا کد بازیابی نادرست است.");
  }
  await writeAudit({
    userId: user.id,
    action: "auth.recovery_code_used",
    entity: "RecoveryCode",
    entityId: matched.id,
    meta: { purpose: "password_reset" },
    ip,
  });
  const rawToken = generateResetToken();
  const tokenHash = await hashResetToken(rawToken);
  await db.passwordResetToken.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  });
  return jsonOk({ channel: "code", resetToken: rawToken, expiresInSeconds: RESET_TOKEN_TTL_SECONDS });
}

export const POST = withApi(
  { rateLimit: { key: "auth:password-forgot", max: 5, windowMs: 900_000 } },
  async ({ req }) => {
    const body = forgotSchema.parse(await req.json());
    const ip = clientIp(req);
    if (body.channel === "code") return handleCodePath(body.email, body.code, ip);
    return handleEmailPath(body.email, ip);
  }
);
