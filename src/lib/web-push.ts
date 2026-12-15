/**
 * Real Web Push on WebCrypto — wave #74.
 *
 * The missing half of the notification system: until now every notification
 * lived only inside the app (bell + mobile top banner). This module implements
 * RFC 8030/8291/8292 (Web Push message encryption + VAPID) on the standard
 * WebCrypto API, so it runs unchanged on Cloudflare Workers — no Node crypto.
 *
 * The implementation is pinned BYTE-FOR-BYTE against a pywebpush-generated
 * reference vector (tests/fixtures/web-push-vector.json — fixed ephemeral key
 * and salt), so a subtle deviation in the HKDF chain or the aes128gcm header
 * fails the build instead of shipping undecryptable messages.
 *
 * Cryptographic chain (RFC 8291 §3.3, aes128gcm):
 *   ikm    = HKDF(salt=auth, ikm=ECDH(as_ephemeral_priv, ua_p256dh),
 *                 info="WebPush: info" 0x00 ua_pub(65) as_pub(65), L=32)
 *   cek    = HKDF(salt=message_salt, ikm=ikm,
 *                 info="Content-Encoding: aes128gcm" 0x00, L=16)
 *   nonce  = HKDF(salt=message_salt, ikm=ikm,
 *                 info="Content-Encoding: nonce" 0x00, L=12)
 *   record = payload || 0x02 (delimiter, last record) — AES-128-GCM(cek, nonce⊕seq)
 *   body   = salt(16) rs(4 BE) idlen(1) keyid(= as_pub, 65) || ciphertext
 *
 * Honesty contract: nothing here fabricates delivery. sendWebPush reports the
 * REAL push-service status; callers record lastSentAt/lastError and prune
 * 404/410 endpoints. Absent VAPID secrets mean push is OFF — degraded 503,
 * never a fake success.
 */

// ——— base64url (strict, no padding) ———————————————————————————————

export function bytesToB64u(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

// ——— HKDF (hand-rolled over HMAC-SHA256: empty/special IKM lengths must
// survive — WebCrypto's HKDF import rejects zero-length raw keys) ———

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
  );
  return new Uint8Array(sig);
}

export async function hkdf(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const prk = await hmacSha256(salt.length > 0 ? salt : new Uint8Array(32), ikm);
  const blocks: Uint8Array[] = [];
  let previous: Uint8Array = new Uint8Array(0);
  for (let t = 1; blocks.reduce((n, b) => n + b.length, 0) < length; t += 1) {
    const input = new Uint8Array(previous.length + info.length + 1);
    input.set(previous, 0);
    input.set(info, previous.length);
    input[previous.length + info.length] = t;
    previous = await hmacSha256(prk, input);
    blocks.push(previous);
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const block of blocks) {
    const take = Math.min(block.length, length - offset);
    out.set(block.slice(0, take), offset);
    offset += take;
    if (offset >= length) break;
  }
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ——— ECDH P-256 helpers ———————————————————————————————————————————

const P256_SPKI_PREFIX = new Uint8Array([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a,
  0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);

/** Import the RFC 8291 client key (65-byte uncompressed point 0x04…). */
function importEcdhPublic(raw: Uint8Array): Promise<CryptoKey> {
  const spki = concatBytes(P256_SPKI_PREFIX, raw);
  return crypto.subtle.importKey("spki", spki.buffer as ArrayBuffer, { name: "ECDH", namedCurve: "P-256" }, false, []);
}

/** Uncompressed 65-byte public point of a private JWK (d, x, y). */
async function publicPointFromJwk(jwk: JsonWebKey): Promise<Uint8Array> {
  const x = b64uToBytes(String(jwk.x));
  const y = b64uToBytes(String(jwk.y));
  if (x.length !== 32 || y.length !== 32) {
    throw new Error("invalid P-256 JWK coordinates");
  }
  return concatBytes(new Uint8Array([0x04]), x, y);
}

async function importEcdhPrivateJwk(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
}

/** Random ephemeral P-256 key pair, exported as (raw pub point, private JWK). */
async function generateEphemeralKey(): Promise<{ publicKeyRaw: Uint8Array; privateJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKeyRaw: publicRaw, privateJwk: privateJwk as JsonWebKey };
}

// ——— RFC 8291 aes128gcm payload encryption ————————————————————————

export interface WebPushEncryption {
  /** Complete request body (header + ciphertext). */
  body: Uint8Array;
  /** The 65-byte ephemeral sender public point (embeded in the header). */
  asPublicKey: Uint8Array;
}

export interface EphemeralOverride {
  publicKeyRaw: Uint8Array;
  privateJwk: JsonWebKey;
  /** Test-only fixed salt (16 bytes) for the deterministic reference vector. */
  saltOverride?: Uint8Array;
}

/**
 * Encrypt a payload to one subscription. `ephemeralOverride` is ONLY for the
 * deterministic reference-vector test — production always generates fresh
 * randomness (a reused ephemeral key would be a real crypto failure).
 */
export async function encryptWebPushPayload(
  payload: Uint8Array,
  uaP256dh: Uint8Array,
  auth: Uint8Array,
  ephemeralOverride?: EphemeralOverride,
): Promise<WebPushEncryption> {
  const { publicKeyRaw, privateJwk } = ephemeralOverride ?? (await generateEphemeralKey());
  const privKey = await importEcdhPrivateJwk(privateJwk);
  const uaPub = await importEcdhPublic(uaP256dh);
  const asPubPoint = await publicPointFromJwk(privateJwk);

  // Sanity: the injected JWK must match the raw point it claims (vector pin).
  for (let i = 0; i < 65; i += 1) {
    if (asPubPoint[i] !== publicKeyRaw[i]) throw new Error("ephemeral JWK/raw mismatch");
  }

  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaPub }, privKey, 256));

  // Layer 1 — RFC 8291 §3.3: ikm over the shared secret. Context is
  // "WebPush: info" || 0x00 || receiver_pub(65) || sender_pub(65).
  const webpushInfo = concatBytes(
    new TextEncoder().encode("WebPush: info\x00"),
    uaP256dh,
    publicKeyRaw,
  );
  const ikm = await hkdf(shared, auth, webpushInfo, 32);

  // Layer 2 — message-salt HKDF over the ikm.
  const salt = ephemeralOverride?.saltOverride ? ephemeralOverride.saltOverride.slice() : new Uint8Array(16);
  if (salt.length !== 16) throw new Error("salt override must be exactly 16 bytes");
  if (!ephemeralOverride?.saltOverride) crypto.getRandomValues(salt);
  const cek = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: aes128gcm\x00"), 16);
  const nonce = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: nonce\x00"), 12);

  // One record (payload ≤ rs − 17 is enforced by callers via MAX), delimiter
  // 0x02 marks the last record — compact, no filler padding (RFC 8188 §2).
  const RECORD_SIZE = 4096;
  if (payload.length > RECORD_SIZE - 17) {
    throw new Error("payload exceeds one aes128gcm record");
  }
  const key = await crypto.subtle.importKey("raw", cek.buffer as ArrayBuffer, "AES-GCM", false, ["encrypt"]);
  const plaintext = concatBytes(payload, new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce.buffer as ArrayBuffer }, key, plaintext.buffer as ArrayBuffer),
  );

  const header = concatBytes(
    salt,
    new Uint8Array([0x00, 0x00, 0x10, 0x00]), // rs = 4096
    new Uint8Array([publicKeyRaw.length]), // idlen
    publicKeyRaw, // keyid = the ephemeral sender public point
  );
  return { body: concatBytes(header, ciphertext), asPublicKey: publicKeyRaw };
}

// ——— RFC 8292 VAPID (ES256 JWT) —————————————————————————————————————

const JWT_LIFETIME_SECONDS = 12 * 3_600; // spec max is 24h — half of it.

export interface VapidKeys {
  /** base64url of the 65-byte uncompressed public point. */
  publicKey: string;
  /** base64url of the 32-byte private scalar d. */
  privateKey: string;
  subject: string;
}

export function parseVapidKeys(raw: VapidKeys): {
  publicKeyRaw: Uint8Array;
  privateScalar: Uint8Array;
  publicJwk: JsonWebKey;
} {
  const publicKeyRaw = b64uToBytes(raw.publicKey);
  const privateScalar = b64uToBytes(raw.privateKey);
  if (publicKeyRaw.length !== 65 || publicKeyRaw[0] !== 0x04) {
    throw new Error("VAPID public key must be the 65-byte uncompressed P-256 point");
  }
  if (privateScalar.length !== 32) {
    throw new Error("VAPID private key must be the 32-byte P-256 scalar");
  }
  const publicJwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: bytesToB64u(publicKeyRaw.slice(1, 33)),
    y: bytesToB64u(publicKeyRaw.slice(33, 65)),
    ext: true,
  };
  return { publicKeyRaw, privateScalar, publicJwk };
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

async function ecdsaSignP256(jwk: JsonWebKey, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, data.buffer as ArrayBuffer);
  return new Uint8Array(sig);
}

/** Build the RFC 8292 Authorization header for one endpoint origin. */
export async function vapidAuthorizationHeader(
  endpoint: string,
  keys: VapidKeys,
  nowMs: number = Date.now(),
): Promise<string> {
  const { publicKeyRaw, privateScalar, publicJwk } = parseVapidKeys(keys);
  const origin = new URL(endpoint).origin;
  const aud = origin;
  const exp = Math.floor(nowMs / 1000) + JWT_LIFETIME_SECONDS;

  const headerB64 = bytesToB64u(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claimsB64 = bytesToB64u(utf8(JSON.stringify({ aud, exp, sub: keys.subject })));
  const signingInput = concatBytes(utf8(`${headerB64}.${claimsB64}`), new Uint8Array(0));

  const privJwk: JsonWebKey = {
    ...publicJwk,
    d: bytesToB64u(privateScalar),
  };
  const rawSig = await ecdsaSignP256(privJwk, signingInput);
  // WebCrypto ECDSA returns IEEE P1363 r||s already (64 bytes for P-256) —
  // exactly what RFC 8292 requires.
  if (rawSig.length !== 64) throw new Error("unexpected ECDSA signature length");
  const jwt = `${headerB64}.${claimsB64}.${bytesToB64u(rawSig)}`;
  return `vapid t=${jwt}, k=${bytesToB64u(publicKeyRaw)}`;
}

// ——— RFC 8030 sender ———————————————————————————————————————————————————

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSendResult {
  ok: boolean;
  status: number;
  /** 404/410 → the subscription is dead and must be pruned honestly. */
  shouldPrune: boolean;
  error?: string;
}

export const PUSH_TTL_SECONDS = 4 * 3_600; // 4h — a stale nudge is no nudge.

/**
 * Encrypt + POST one message. `fetchImpl` injectable for tests. NEVER retries:
 * the push service may have applied the message before timing out — same
 * rule as the database write path (one bounded attempt, honest result).
 */
export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: Uint8Array,
  keys: VapidKeys,
  fetchImpl: typeof fetch = fetch,
): Promise<PushSendResult> {
  const authHeader = await vapidAuthorizationHeader(subscription.endpoint, keys);
  const { body } = await encryptWebPushPayload(payload, b64uToBytes(subscription.p256dh), b64uToBytes(subscription.auth));
  try {
    const response = await fetchImpl(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        TTL: String(PUSH_TTL_SECONDS),
        Urgency: "normal",
      },
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
    });
    const ok = response.status === 201 || response.status === 200;
    return {
      ok,
      status: response.status,
      shouldPrune: response.status === 404 || response.status === 410,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      shouldPrune: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// ——— VAPID key generation (scripts/tests) ————————————————————————————

export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateJwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return {
    publicKey: bytesToB64u(publicRaw),
    privateKey: String(privateJwk.d ?? ""),
  };
}
