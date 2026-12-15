/**
 * Generate a VAPID key pair for Web Push (RFC 8292) — wave #74.
 *
 * The pair is generated ONCE and stored as Worker secrets; regenerating it
 * invalidates every existing push subscription (the browser bound its
 * subscription to the old applicationServerKey), so the deploy pipeline only
 * generates when BOTH secrets are absent.
 *
 * Usage:
 *   bun scripts/generate-vapid-keys.ts                # print JSON (stdout)
 *   bun scripts/generate-vapid-keys.ts --out-json P   # write JSON to path P, print nothing
 *
 * The keys are base64url: publicKey = 65-byte uncompressed P-256 point,
 * privateKey = the 32-byte scalar d. Store with:
 *   printf '%s' "$PUB"  | bunx wrangler secret put VAPID_PUBLIC_KEY
 *   printf '%s' "$PRIV" | bunx wrangler secret put VAPID_PRIVATE_KEY
 */
import { writeFileSync } from "node:fs";
import { generateVapidKeys } from "../src/lib/web-push";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out-json");
const outPath = outIndex !== -1 ? args[outIndex + 1] : undefined;

const keys = await generateVapidKeys();
const json = JSON.stringify({
  publicKey: keys.publicKey,
  privateKey: keys.privateKey,
  subject: "mailto:focusos@example.com",
});

if (outPath) {
  writeFileSync(outPath, json);
} else {
  console.log(json);
}
