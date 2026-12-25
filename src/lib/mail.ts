/**
 * Wave 0.28.0 — outbound email via the Resend HTTP API. This is the FIRST
 * and ONLY mail-sending path in FocusOS, kept deliberately thin:
 *
 *  - Workers-compatible: plain fetch against api.resend.com — no SDK, no
 *    native deps, no node-only transports;
 *  - honest three-state contract, decided by the CALLER's catch block:
 *      1. not configured (no RESEND_API_KEY)  → EmailNotConfiguredError
 *         → the forgot route answers 503 EMAIL_NOT_CONFIGURED and
 *         persists NOTHING (a request that cannot be served must not
 *         leave rows behind);
 *      2. provider rejected / network failed → EmailDeliveryError
 *         → 502 EMAIL_SEND_FAILED and the caller deletes the dead token
 *         row (a row whose email never shipped must not linger);
 *      3. delivered → resolves;
 *  - secrets are read at CALL time (never cached at module load) so tests
 *    can flip the environment per case and wrangler secret rotations are
 *    picked up without a redeploy of the isolate.
 *
 * The email copy is Persian, RTL, and states the honest expiry (۳۰ دقیقه,
 * Persian digits — the reader's number system, not the server's) and the
 * single-use rule. It never includes anything but the link and the safety
 * notice — never the recovery codes, never any other account data.
 */

import { resendApiKey, resendFrom } from "@/lib/env";

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("RESEND_API_KEY is not set — the email channel is honestly disabled");
    this.name = "EmailNotConfiguredError";
  }
}

export class EmailDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export interface PasswordResetEmailInput {
  to: string;
  resetUrl: string;
  expiresInMinutes: number;
}

/** ASCII → Persian digits for user-facing numbers inside the email copy. */
export function toFaDigits(value: string | number): string {
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  return String(value).replace(/[0-9]/g, (d) => fa[Number(d)]!);
}

function buildBody(input: PasswordResetEmailInput): { subject: string; html: string; text: string } {
  const minutes = toFaDigits(input.expiresInMinutes);
  const subject = "بازیابی گذرواژهٔ FocusOS";
  const html = `<div dir="rtl" style="font-family:Tahoma,Vazirmatn,sans-serif;line-height:1.9;color:#111">
<p>سلام،</p>
<p>برای بازنشانی گذرواژهٔ حساب FocusOS خود، روی دکمهٔ زیر بزنید:</p>
<p style="text-align:center;margin:24px 0"><a href="${input.resetUrl}" style="display:inline-block;padding:10px 22px;background:#111;color:#fff;border-radius:8px;text-decoration:none">بازنشانی گذرواژه</a></p>
<p>اگر دکمه کار نکرد، این نشانی را در مرورگر باز کنید:</p>
<p dir="ltr" style="word-break:break-all"><a href="${input.resetUrl}">${input.resetUrl}</a></p>
<p>این لینک تا <strong>${minutes} دقیقه</strong> معتبر است و <strong>فقط یک بار</strong> قابل استفاده است.</p>
<p>اگر شما این درخواست را نفرستاده‌اید، این ایمیل را نادیده بگیرید — گذرواژه‌تان بدون این لینک تغییر نمی‌کند.</p>
</div>`;
  const text = `بازیابی گذرواژهٔ FocusOS\n\nلینک بازنشانی (تا ${minutes} دقیقه معتبر، فقط یک بار):\n${input.resetUrl}\n\nاگر شما این درخواست را نفرستاده‌اید، این ایمیل را نادیده بگیرید.`;
  return { subject, html, text };
}

/**
 * Send the password-reset email. Throws EmailNotConfiguredError /
 * EmailDeliveryError — NEVER a bare Error the caller cannot classify.
 * `fetchImpl` is injectable for tests; production uses the global fetch.
 */
export async function sendPasswordResetEmail(
  input: PasswordResetEmailInput,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const key = resendApiKey();
  if (!key) throw new EmailNotConfiguredError();
  const { subject, html, text } = buildBody(input);
  let res: Response;
  try {
    res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resendFrom(),
        to: input.to,
        subject,
        html,
        text,
      }),
    });
  } catch (error) {
    throw new EmailDeliveryError(
      `resend request failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!res.ok) {
    // The response body may carry provider diagnostics; keep one honest line
    // for the server log, never the API key, never the recipient's inbox.
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      detail = "";
    }
    throw new EmailDeliveryError(`resend responded ${res.status}${detail ? `: ${detail}` : ""}`);
  }
}
