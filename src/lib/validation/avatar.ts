/**
 * Avatar (profile picture) validation — pure, unit-testable, honest.
 *
 * The client downscales any chosen image to 256×256 JPEG via canvas before
 * upload, but the SERVER never trusts that: every submitted data-URL is
 * re-validated here (mime whitelist, base64 shape, decoded size, decoded
 * magic bytes matching the declared mime). An attacker can't smuggle HTML/SVG
 * or an oversized payload through the profile-picture path.
 *
 * Storage shape: a `data:image/...;base64,...` string stored inline on the
 * User row. At 256×256 JPEG the realistic size is 10–40KB; the hard cap is
 * 120,000 bytes after decoding (≈160KB base64) — comfortably below Workers
 * request limits and row-size sanity.
 */

export const AVATAR_MAX_BYTES = 120_000;
export const AVATAR_ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export type AvatarMime = (typeof AVATAR_ALLOWED_MIME)[number];

const AVATAR_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

/** magic-byte signatures sniffed from the DECODED bytes (never trust the mime label) */
function sniffMime(bytes: Uint8Array): AvatarMime | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: RIFF....WEBP
  if (bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  return null;
}

export type AvatarValidationResult =
  | { ok: true; dataUrl: string; mime: AvatarMime; decodedBytes: number }
  | { ok: false; code: "AVATAR_FORMAT" | "AVATAR_TOO_LARGE" | "AVATAR_MIME_MISMATCH" };

/**
 * Validate a client-submitted image data-URL end to end. Returns a stable
 * error code that maps to honest Persian copy at the route boundary.
 */
export function validateAvatarDataUrl(raw: unknown): AvatarValidationResult {
  if (typeof raw !== "string") return { ok: false, code: "AVATAR_FORMAT" };
  const match = AVATAR_DATA_URL_RE.exec(raw);
  if (!match) return { ok: false, code: "AVATAR_FORMAT" };
  const [, declaredMime, base64] = match;

  let decoded: Buffer;
  try {
    decoded = Buffer.from(base64, "base64");
  } catch {
    return { ok: false, code: "AVATAR_FORMAT" };
  }
  // Buffer.from silently drops invalid base64 input — a length sanity check
  // catches silent truncation instead of accepting a corrupt payload. Three
  // bytes is the smallest sniffable image header (JPEG); anything shorter is
  // structurally not an image.
  if (decoded.length < 3 || Math.floor(base64.length * 0.75) < 3) {
    return { ok: false, code: "AVATAR_FORMAT" };
  }
  if (decoded.length > AVATAR_MAX_BYTES) {
    return { ok: false, code: "AVATAR_TOO_LARGE" };
  }
  const sniffed = sniffMime(decoded);
  if (!sniffed) {
    // The decoded bytes match NO known image signature — this is a format
    // refusal (the payload is simply not a PNG/JPEG/WebP image), not a
    // mime-vs-bytes mismatch.
    return { ok: false, code: "AVATAR_FORMAT" };
  }
  if (sniffed !== declaredMime) {
    return { ok: false, code: "AVATAR_MIME_MISMATCH" };
  }
  return { ok: true, dataUrl: raw, mime: sniffed, decodedBytes: decoded.length };
}
