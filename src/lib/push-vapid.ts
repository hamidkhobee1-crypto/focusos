/**
 * VAPID keypair resolution for Web Push (wave #74b).
 *
 * Three sources, in priority order:
 *  1. ENV OVERRIDE (VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY) — the wrangler
 *     secrets path stays available; tests use it for determinism.
 *  2. THE DATABASE — a ServerConfig row (key "vapid_keypair") holding the
 *     generated pair. This is the production source: the Cloudflare
 *     secrets-PUT endpoint failed with account-wide "unknown error 10013" on
 *     every deploy attempt (raw REST too — GET ok, PUT 500), a documented CF
 *     failure mode (workers-sdk #8657/#16571, community Nov 2026), and push
 *     must not stay blocked on a broken external endpoint.
 *  3. ONE-TIME AUTO-GENERATION — no env, no row → generate a pair, store it
 *     race-safely (unique key), return it. Subsequent calls read the row.
 *
 * Honesty: an unresolvable keypair (DB failure) → null → the push surfaces
 * degrade to 503, never a fabricated enablement.
 */

import { db } from "@/lib/db";
import { generateVapidKeys, parseVapidKeys, type VapidKeys } from "@/lib/web-push";

export const VAPID_CONFIG_KEY = "vapid_keypair";

interface StoredKeypair {
  publicKey: string;
  privateKey: string;
  subject: string;
  createdAt: string;
}

function parseStored(value: string): VapidKeys | null {
  try {
    const parsed = JSON.parse(value) as Partial<StoredKeypair>;
    if (!parsed.publicKey || !parsed.privateKey) return null;
    // Strict structural validation (65-byte point, 32-byte scalar) — a
    // corrupted row must fail loudly, not half-work.
    parseVapidKeys({ publicKey: parsed.publicKey, privateKey: parsed.privateKey, subject: "" });
    return {
      publicKey: parsed.publicKey,
      privateKey: parsed.privateKey,
      subject: parsed.subject || "mailto:focusos@example.com",
    };
  } catch (error) {
    console.error("[push] stored VAPID keypair is invalid (honest refusal):", error);
    return null;
  }
}

/**
 * Resolve the VAPID keys. Best-effort and never-throwing: any failure along
 * the way (DB window, corrupted row) returns null and the callers answer 503.
 */
export async function resolveVapidKeys(): Promise<VapidKeys | null> {
  // 1. Env override — wrangler secrets path (also the deterministic test path).
  const envPub = process.env.VAPID_PUBLIC_KEY ?? "";
  const envPriv = process.env.VAPID_PRIVATE_KEY ?? "";
  if (envPub && envPriv) {
    return {
      publicKey: envPub,
      privateKey: envPriv,
      subject: process.env.VAPID_SUBJECT ?? "mailto:focusos@example.com",
    };
  }

  try {
    // 2. Stored pair.
    const row = await db.serverConfig.findUnique({ where: { key: VAPID_CONFIG_KEY } });
    if (row) return parseStored(row.value);

    // 3. One-time auto-generation, race-safe via the unique key: the loser of
    // a create race re-reads the winner's pair.
    const fresh = await generateVapidKeys();
    const payload: StoredKeypair = {
      publicKey: fresh.publicKey,
      privateKey: fresh.privateKey,
      subject: "mailto:focusos@example.com",
      createdAt: new Date().toISOString(),
    };
    try {
      await db.serverConfig.create({
        data: { key: VAPID_CONFIG_KEY, value: JSON.stringify(payload) },
      });
    } catch {
      // Lost the race — the winner's pair is authoritative.
    }
    const winner = await db.serverConfig.findUnique({ where: { key: VAPID_CONFIG_KEY } });
    return winner ? parseStored(winner.value) : null;
  } catch (error) {
    console.error("[push] VAPID resolution failed (honest 503 follows):", error);
    return null;
  }
}
