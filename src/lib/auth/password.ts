/**
 * Password hashing with PBKDF2-SHA256, implemented on WebCrypto so it runs
 * identically on Node, Bun and Cloudflare Workers (workerd) — no native deps.
 *
 * Iterations: Cloudflare Workers hard-caps PBKDF2 at 100,000 iterations
 * (NotSupportedError above that), so the default here is the platform-safe
 * maximum of 100k. On environments without the cap you can raise it via the
 * PBKDF2_ITERATIONS env var (e.g. 600_000 locally, per OWASP 2023).
 *
 * The stored format is self-describing — verification always uses the
 * iteration count recorded inside the hash, so hashes created on any platform
 * remain verifiable wherever that count is supported.
 *
 * Stored format: pbkdf2$sha256$<iterations>$<saltB64>$<hashB64>
 */

const ALGO = "SHA-256";
const DEFAULT_ITERATIONS = 100_000; // Workers-safe maximum; PBKDF2_ITERATIONS env overrides
const ITERATIONS = (() => {
  const n = Number(process.env.PBKDF2_ITERATIONS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_ITERATIONS;
})();
const KEY_LENGTH = 32; // bytes
const SALT_LENGTH = 16; // bytes

const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: ALGO, salt: salt as BufferSource, iterations },
    keyMaterial,
    KEY_LENGTH * 8
  );
  return new Uint8Array(bits);
}

/** Constant-time comparison to avoid timing oracles. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ALGO}$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

/**
 * Smooth legacy-hash upgrade (hardening wave): true when a stored hash was
 * created with FEWER iterations than the current target — i.e. it should be
 * transparently re-hashed at the current parameters right after a SUCCESSFUL
 * verification (never before: the stored hash must stay verifiable until the
 * new one exists). Never suggests a downgrade: a hash created with MORE
 * iterations stays exactly as it is. A malformed/foreign-format hash returns
 * false — verification already failed for those, so there is nothing to
 * upgrade.
 */
export function hashNeedsUpgrade(stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== ALGO) return false;
    const iterations = Number(parts[2]);
    if (!Number.isFinite(iterations) || iterations < 1) return false;
    return iterations < ITERATIONS;
  } catch {
    return false;
  }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split("$");
    if (parts.length !== 5 || parts[0] !== "pbkdf2") return false;
    const algo = parts[1]!;
    const iterations = Number(parts[2]);
    const salt = fromBase64(parts[3]!);
    const expected = fromBase64(parts[4]!);
    if (!Number.isFinite(iterations) || iterations < 1) return false;
    if (algo !== ALGO) return false;
    const actual = await derive(password, salt, iterations);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
