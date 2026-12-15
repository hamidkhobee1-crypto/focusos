/**
 * Unit — real Web Push crypto (wave #74).
 *
 * The aes128gcm chain is pinned BYTE-FOR-BYTE against a pywebpush-generated
 * reference vector (fixed ephemeral key + salt): if the HKDF chain, the
 * context construction, or the aes128gcm header drifts even one byte, the
 * build fails instead of shipping undecryptable notifications. The VAPID JWT
 * is verified cryptographically with WebCrypto's own ECDSA verify.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  b64uToBytes,
  bytesToB64u,
  encryptWebPushPayload,
  generateVapidKeys,
  vapidAuthorizationHeader,
} from "@/lib/web-push";

interface VectorFixture {
  note: string;
  ua: { p256dh: string; auth: string };
  as: { privateKey: string; publicKey: string };
  payload_b64: string;
  ciphertext_b64: string;
  ciphertext_len: number;
}

const vector = JSON.parse(
  readFileSync(join(process.cwd(), "tests/fixtures/web-push-vector.json"), "utf8"),
) as VectorFixture;

describe("RFC 8291 aes128gcm — pywebpush reference vector", () => {
  it("reproduces the reference ciphertext byte-for-byte with the fixed ephemeral key", async () => {
    const { privateKey, publicKey } = vector.as;
    // Rebuild the private JWK (x,y from the public point + d) the way
    // production keys look; the encryptor must accept it untouched.
    const pub = b64uToBytes(publicKey);
    const ephemeral = {
      publicKeyRaw: pub,
      privateJwk: {
        kty: "EC",
        crv: "P-256",
        x: bytesToB64u(pub.slice(1, 33)),
        y: bytesToB64u(pub.slice(33, 65)),
        d: privateKey,
        ext: true,
      } as JsonWebKey,
      // The vector burned in salt 0x00..0x0f — inject it so the ciphertext is
      // reproducible (the ephemeral KEY override alone is not enough).
      saltOverride: b64uToBytes(vector.ciphertext_b64).slice(0, 16),
    };
    const { body } = await encryptWebPushPayload(
      b64uToBytes(vector.payload_b64),
      b64uToBytes(vector.ua.p256dh),
      b64uToBytes(vector.ua.auth),
      ephemeral,
    );
    expect(body.length).toBe(vector.ciphertext_len);
    expect(bytesToB64u(body)).toBe(vector.ciphertext_b64);
  });

  it("embeds the ephemeral sender key in the aes128gcm header (idlen=65, rs=4096)", async () => {
    const { privateKey, publicKey } = vector.as;
    const pub = b64uToBytes(publicKey);
    const ephemeral = {
      publicKeyRaw: pub,
      privateJwk: {
        kty: "EC",
        crv: "P-256",
        x: bytesToB64u(pub.slice(1, 33)),
        y: bytesToB64u(pub.slice(33, 65)),
        d: privateKey,
        ext: true,
      } as JsonWebKey,
      saltOverride: b64uToBytes(vector.ciphertext_b64).slice(0, 16),
    };
    const { body, asPublicKey } = await encryptWebPushPayload(
      b64uToBytes(vector.payload_b64),
      b64uToBytes(vector.ua.p256dh),
      b64uToBytes(vector.ua.auth),
      ephemeral,
    );
    expect(asPublicKey).toEqual(pub);
    expect(body[16]).toBe(0x00);
    expect(body[17]).toBe(0x00);
    expect(body[18]).toBe(0x10);
    expect(body[19]).toBe(0x00); // rs = 4096
    expect(body[20]).toBe(65); // idlen
    expect(body.slice(21, 86)).toEqual(pub); // keyid = sender public point
  });
});

describe("RFC 8292 VAPID — ES256 JWT", () => {
  it("produces a three-segment JWT whose signature verifies against the public key", async () => {
    const generated = await generateVapidKeys();
    const keys = { ...generated, subject: "mailto:focusos@example.com" };
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
    const header = await vapidAuthorizationHeader(endpoint, keys, 1_755_000_000_000);

    expect(header.startsWith("vapid t=")).toBe(true);
    const [, params] = header.split("vapid ");
    const t = params.split(", k=")[0].replace(/^t=/, "");
    const k = params.split(", k=")[1];
    expect(k).toBe(generated.publicKey);

    const [h, c, s] = t.split(".");
    const headerJson = JSON.parse(new TextDecoder().decode(b64uToBytes(h)));
    const claimsJson = JSON.parse(new TextDecoder().decode(b64uToBytes(c)));
    expect(headerJson).toEqual({ typ: "JWT", alg: "ES256" });
    expect(claimsJson.aud).toBe("https://fcm.googleapis.com");
    expect(claimsJson.sub).toBe("mailto:focusos@example.com");
    expect(claimsJson.exp).toBe(Math.floor(1_755_000_000_000 / 1000) + 12 * 3_600);

    const sig = b64uToBytes(s);
    expect(sig.length).toBe(64);
    const key = await crypto.subtle.importKey(
      "raw",
      b64uToBytes(generated.publicKey).buffer as ArrayBuffer,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      sig.buffer as ArrayBuffer,
      new TextEncoder().encode(`${h}.${c}`).buffer as ArrayBuffer,
    );
    expect(valid).toBe(true);
  });

  it("rejects a malformed VAPID public key instead of faking a header", async () => {
    const keys = {
      publicKey: bytesToB64u(new Uint8Array(64)), // wrong length + no 0x04 tag
      privateKey: bytesToB64u(new Uint8Array(32)),
      subject: "mailto:focusos@example.com",
    };
    await expect(
      vapidAuthorizationHeader("https://fcm.googleapis.com/fcm/send/abc", keys),
    ).rejects.toThrow(/65-byte/);
  });
});

describe("base64url helpers", () => {
  it("roundtrips arbitrary bytes", () => {
    const raw = new Uint8Array(256).map((_, i) => i);
    expect(Array.from(b64uToBytes(bytesToB64u(raw)))).toEqual(Array.from(raw));
  });
});
