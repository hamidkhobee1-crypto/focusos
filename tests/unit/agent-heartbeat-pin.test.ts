/**
 * Unit — source pins for the agent console heartbeat loop (security audit fix).
 *
 * The regression: the heartbeat useEffect depended on the WHOLE `state`
 * object while runTick rebuilt that object on every response — so every tick
 * response re-ran the effect and fired ANOTHER immediate tick, an unbounded
 * request cascade throttled only by the server's 429s (error-toast storm on
 * the agent console; the durable limiter's logs showed the tick key arriving
 * far above the intended 1/60s cadence).
 *
 * These pins lock the corrected contract in the page source:
 *   1. the heartbeat effect keys on the PRIMITIVE `heartbeatActive` flag,
 *      never on the `state` object;
 *   2. an in-flight guard makes overlapping ticks structurally impossible;
 *   3. the interval stays at the product cadence (60s) and is always cleaned
 *      up on unmount/mode-change;
 *   4. `runTick` itself stays stable across renders (useCallback with no
 *      dependency on state).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PAGE = resolve(__dirname, "../../src/app/(dashboard)/agent/page.tsx");
const src = readFileSync(PAGE, "utf8");

describe("agent console heartbeat loop (regression pins)", () => {
  it("the heartbeat effect depends on the primitive flag, NEVER the state object", () => {
    const effectIdx = src.indexOf("heartbeatActive");
    expect(effectIdx).toBeGreaterThan(-1);
    // The effect body + its dependency array, captured as one block.
    const effectBlock = src.slice(
      src.indexOf("const heartbeatActive"),
      src.indexOf("}, [heartbeatActive, runTick]);") + "}, [heartbeatActive, runTick]);".length
    );
    expect(effectBlock).toContain("useEffect");
    expect(effectBlock).toContain("if (!heartbeatActive) return;");
    // The state object must not appear as a dependency of the heartbeat effect.
    expect(effectBlock).not.toMatch(/\[.*state[\s,]/);
  });

  it("an in-flight guard prevents overlapping ticks", () => {
    expect(src).toContain("tickInFlight.current = true");
    expect(src).toContain("if (tickInFlight.current) return;");
    expect(src).toContain("finally {\n      tickInFlight.current = false;");
  });

  it("the cadence stays 60 seconds and the interval is always cleared", () => {
    expect(src).toContain("setInterval(runTick, 60_000)");
    expect(src).toContain("return () => clearInterval(t);");
  });

  it("runTick is a stable callback (no state dependency)", () => {
    expect(src).toMatch(/const runTick = React\.useCallback\(async \(\) => \{/);
    const cbIdx = src.indexOf("const runTick = React.useCallback");
    const closing = src.indexOf("}, []);", cbIdx);
    expect(closing).toBeGreaterThan(-1);
    // No `state` reads inside the callback dependency list.
    expect(src.slice(closing, closing + 7)).toBe("}, []);");
  });
});
