// /api/auth/recovery-codes — the in-app recovery path for a forgotten
// password (wave 0.28.0).
//
//  GET     — counts only (total / used / unused). The server stores ONLY
//            PBKDF2 hashes of the codes; the plaintext existed exactly
//            once, in the generation response, and can never be shown
//            again. An endpoint that could "re-show" them would be lying
//            about its own storage.
//  POST    — rotate: requires the CURRENT password, replaces the whole
//            set with 8 fresh codes (old set stops working immediately)
//            and returns the plaintext ONCE — the caller renders it with
//            the honest warning and offers copy + TXT download.
//  DELETE  — revoke every code of the account (two-step confirm in the
//            UI); counts go to zero and no code path works anymore.
//
// The audit trail records the ACTION and the count — never a code, never
// a hash: the log is readable by the user and must stay innocent of any
// credential material.
//
// Rate limits (authenticated → per-USER identity, not per-IP):
//  generate/revoke 5 / 15 min — deliberate, rare, destructive actions.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { verifyPassword } from "@/lib/auth/password";
import { generateRecoveryCodes, recoveryCodeHash, RECOVERY_CODES_PER_SET } from "@/lib/auth/recovery";
import { recoveryRotateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const uid = user.id;
  const [total, used] = await Promise.all([
    db.recoveryCode.count({ where: { userId: uid } }),
    db.recoveryCode.count({ where: { userId: uid, usedAt: { not: null } } }),
  ]);
  return jsonOk({ total, used, unused: total - used });
});

export const POST = withApi(
  { auth: true, rateLimit: { key: "auth:recovery-codes-generate", max: 5, windowMs: 900_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const uid = user.id;
    const body = recoveryRotateSchema.parse(await req.json());
    const row = await db.user.findUnique({
      where: { id: uid },
      select: { passwordHash: true },
    });
    if (!row || !(await verifyPassword(body.currentPassword, row.passwordHash))) {
      throw new ApiError(400, "WRONG_PASSWORD", "گذرواژه فعلی نادرست است.");
    }
    const codes = generateRecoveryCodes(RECOVERY_CODES_PER_SET);
    // Hash BEFORE the transaction — 8 real PBKDF2 derivations (~0.5s total)
    // must not hold the interactive transaction open.
    const hashes: string[] = [];
    for (const code of codes) hashes.push(await recoveryCodeHash(code));
    await db.$transaction(async (tx) => {
      // Rotate = replace: the previous set (used or not) leaves the table
      // entirely — the counts always describe exactly one live set.
      await tx.recoveryCode.deleteMany({ where: { userId: uid } });
      for (const hash of hashes) {
        await tx.recoveryCode.create({ data: { userId: uid, codeHash: hash } });
      }
    });
    await writeAudit({
      userId: uid,
      action: "auth.recovery_codes_generated",
      entity: "User",
      entityId: uid,
      meta: { count: codes.length, previousSetRemoved: true },
      ip: clientIp(req),
    });
    // The ONLY plaintext exposure: this one response body.
    return jsonOk({ codes, count: codes.length });
  }
);

export const DELETE = withApi(
  { auth: true, rateLimit: { key: "auth:recovery-codes-revoke", max: 5, windowMs: 900_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const uid = user.id;
    const removed = await db.recoveryCode.deleteMany({ where: { userId: uid } });
    await writeAudit({
      userId: uid,
      action: "auth.recovery_codes_revoked",
      entity: "User",
      entityId: uid,
      meta: { removed: removed.count },
      ip: clientIp(req),
    });
    return jsonOk({ revoked: removed.count });
  }
);
