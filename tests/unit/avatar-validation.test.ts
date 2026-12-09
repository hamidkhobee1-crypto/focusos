// Decision #39 — avatar data-URL validation: mime whitelist, base64 shape,
// decoded size cap, and magic-byte sniffing. The server never trusts the
// client's declared mime, so a mislabeled or hostile payload must be refused.

import { describe, expect, it } from "vitest";
import { validateAvatarDataUrl, AVATAR_MAX_BYTES } from "@/lib/validation/avatar";

/** Build a valid data-URL from real magic bytes. */
function dataUrl(mime: string, bytes: number[]): string {
  const b64 = Buffer.from(bytes).toString("base64");
  return `data:${mime};base64,${b64}`;
}

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01];
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01];
const WEBP_HEAD = [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];

describe("validateAvatarDataUrl (decision #39)", () => {
  it("accepts a real PNG payload whose declared mime matches the sniffed bytes", () => {
    const result = validateAvatarDataUrl(dataUrl("image/png", PNG_HEAD));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe("image/png");
      expect(result.decodedBytes).toBe(PNG_HEAD.length);
    }
  });

  it("accepts real JPEG and WebP payloads", () => {
    expect(validateAvatarDataUrl(dataUrl("image/jpeg", JPEG_HEAD)).ok).toBe(true);
    expect(validateAvatarDataUrl(dataUrl("image/webp", WEBP_HEAD)).ok).toBe(true);
  });

  it("refuses non-string and malformed input with AVATAR_FORMAT", () => {
    expect(validateAvatarDataUrl(undefined).ok).toBe(false);
    expect(validateAvatarDataUrl(123).ok).toBe(false);
    const bad = validateAvatarDataUrl("not-a-data-url");
    expect(bad).toMatchObject({ ok: false, code: "AVATAR_FORMAT" });
    const noMime = validateAvatarDataUrl("data:text/html;base64,AAAA");
    expect(noMime).toMatchObject({ ok: false, code: "AVATAR_FORMAT" });
    // SVG is deliberately excluded — inline SVG in an <img> data-URL is a
    // script-execution vector.
    const svg = validateAvatarDataUrl("data:image/svg+xml;base64,AAAA");
    expect(svg).toMatchObject({ ok: false, code: "AVATAR_FORMAT" });
  });

  it("refuses a payload whose sniffed magic bytes contradict the declared mime", () => {
    // Declared PNG, bytes are actually JPEG.
    const result = validateAvatarDataUrl(dataUrl("image/png", JPEG_HEAD));
    expect(result).toMatchObject({ ok: false, code: "AVATAR_MIME_MISMATCH" });
    // Declared JPEG, bytes are text — matches NO image signature at all,
    // so this is a format refusal, not a mime mismatch.
    const text = validateAvatarDataUrl(
      `data:image/jpeg;base64,${Buffer.from("hello world", "utf8").toString("base64")}`
    );
    expect(text).toMatchObject({ ok: false, code: "AVATAR_FORMAT" });
  });

  it("refuses payloads over the decoded size cap with AVATAR_TOO_LARGE", () => {
    const big = Buffer.alloc(AVATAR_MAX_BYTES + 1, 0x00);
    // Prepend the PNG magic so size is the only failing dimension.
    const withMagic = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), big]);
    const result = validateAvatarDataUrl(`data:image/png;base64,${withMagic.toString("base64")}`);
    expect(result).toMatchObject({ ok: false, code: "AVATAR_TOO_LARGE" });
  });

  it("refuses empty/truncated base64 payloads", () => {
    const empty = validateAvatarDataUrl("data:image/png;base64,");
    expect(empty.ok).toBe(false);
    const tiny = validateAvatarDataUrl("data:image/png;base64,QUJD");
    expect(tiny).toMatchObject({ ok: false, code: "AVATAR_FORMAT" });
  });
});
