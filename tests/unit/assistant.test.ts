import { describe, expect, it } from "vitest";
import {
  ASSISTANT_KB,
  ASSISTANT_MAX_CONTENT,
  ASSISTANT_MAX_MESSAGES,
  ASSISTANT_MAX_REPLY,
  ASSISTANT_MODELS,
  ASSISTANT_OFFLINE_REPLY,
  ASSISTANT_SYSTEM_PROMPT,
  assistantRequestSchema,
  buildLlmMessages,
  fallbackAnswer,
  sanitizeReply,
  type AssistantChatMessage,
} from "@/lib/assistant";

describe("assistantRequestSchema", () => {
  it("accepts a valid single-user message", () => {
    const parsed = assistantRequestSchema.parse({
      messages: [{ role: "user", content: "چطور شروع کنم؟" }],
    });
    expect(parsed.messages).toHaveLength(1);
  });

  it("accepts an alternating user/assistant history", () => {
    const messages: { role: "user" | "assistant"; content: string }[] = [];
    for (let i = 0; i < 5; i++) {
      messages.push({ role: "user", content: `سؤال ${i}` });
      messages.push({ role: "assistant", content: `پاسخ ${i}` });
    }
    expect(() => assistantRequestSchema.parse({ messages })).not.toThrow();
  });

  it("rejects an empty message list", () => {
    expect(() => assistantRequestSchema.parse({ messages: [] })).toThrow();
  });

  it("rejects more messages than the cap", () => {
    const messages = Array.from(
      { length: ASSISTANT_MAX_MESSAGES + 1 },
      (_, i) => ({ role: "user" as const, content: `م ${i}` })
    );
    expect(() => assistantRequestSchema.parse({ messages })).toThrow();
  });

  it("rejects oversized content and system role", () => {
    const long = "ا".repeat(ASSISTANT_MAX_CONTENT + 1);
    expect(() =>
      assistantRequestSchema.parse({ messages: [{ role: "user", content: long }] })
    ).toThrow();
    expect(() =>
      assistantRequestSchema.parse({ messages: [{ role: "system", content: "hack" }] })
    ).toThrow();
  });

  it("rejects empty/whitespace content", () => {
    expect(() =>
      assistantRequestSchema.parse({ messages: [{ role: "user", content: "   " }] })
    ).toThrow();
  });
});

describe("fallbackAnswer (local Persian knowledge base)", () => {
  it("answers a how-to-start question with the 6-step path", () => {
    const answer = fallbackAnswer("من تازه‌کارم، از کجا شروع کنم؟");
    expect(answer).not.toBeNull();
    expect(answer!).toContain("۶ گام");
    expect(answer!).toContain("صندوق ایده‌ها");
  });

  it("answers scoring questions with transparent weights", () => {
    const answer = fallbackAnswer("امتیازدهی چطور انجام می‌شود؟");
    expect(answer).not.toBeNull();
    // Scoring engine v2: EIGHT criteria, revenue weight 20%, weights sum 100.
    expect(answer!).toContain("۸ معیار");
    expect(answer!).toContain("۲۰٪");
    expect(answer!).toContain("۱۰۰");
  });

  it("answers focus-mode questions", () => {
    const answer = fallbackAnswer("حالت تمرکز و تایمر چیه؟");
    expect(answer).not.toBeNull();
    expect(answer!).toContain("۲۴۰ دقیقه");
  });

  it("answers theme questions", () => {
    const answer = fallbackAnswer("میخوام تم برنامه رو عوض کنم");
    expect(answer).not.toBeNull();
    expect(answer!).toContain("کاغذی");
  });

  it("answers backup questions with latin keyword (csv)", () => {
    const answer = fallbackAnswer("می‌تونم CSV بگیرم؟");
    expect(answer).not.toBeNull();
    expect(answer!).toContain("JSON");
  });

  it("picks the entry with the most keyword hits", () => {
    const answer = fallbackAnswer("امتیاز و معیارهای وزن‌دهی چگونه است؟");
    expect(answer).not.toBeNull();
    expect(answer!).toContain("وزن‌ها");
  });

  it("covers every KB entry and returns null for unrelated text", () => {
    expect(ASSISTANT_KB.length).toBeGreaterThanOrEqual(10);
    expect(fallbackAnswer("هوا امروز چطوره؟")).toBeNull();
    expect(fallbackAnswer("")).toBeNull();
  });

  it("never exceeds sensible answer length", () => {
    for (const entry of ASSISTANT_KB) {
      expect(entry.answer.length).toBeLessThan(1200);
    }
  });
});

describe("buildLlmMessages", () => {
  it("always starts with the hardened Persian system prompt", () => {
    const out = buildLlmMessages([{ role: "user", content: "سلام" }]);
    expect(out[0]!.role).toBe("system");
    expect(out[0]!.content).toContain(ASSISTANT_SYSTEM_PROMPT);
    expect(out[0]!.content).toContain("هشدار امنیتی");
    expect(out[1]).toEqual({ role: "user", content: "سلام" });
  });

  it("caps visible history and trims content", () => {
    const history: AssistantChatMessage[] = [];
    for (let i = 1; i <= 10; i++) {
      history.push({ role: "user", content: `  سؤال ${i}  ` });
      history.push({ role: "assistant", content: `پاسخ ${i}` });
    }
    const out = buildLlmMessages(history);
    // system + last 6 messages only
    expect(out).toHaveLength(1 + 6);
    expect(out.at(-1)).toEqual({ role: "assistant", content: "پاسخ 10" });
    expect(out[1]!.content).not.toContain("  ");
  });

  it("skips empty messages", () => {
    const out = buildLlmMessages([
      { role: "user", content: "   " },
      { role: "user", content: "سؤال واقعی" },
    ]);
    expect(out).toHaveLength(2);
    expect(out[1]!.content).toBe("سؤال واقعی");
  });

  it("system prompt pins the key product facts", () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("۱۸۰ دقیقه");
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("۲۰٪");
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("۸ معیار");
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("PBKDF2");
    expect(ASSISTANT_SYSTEM_PROMPT).toContain("۱۷ تا ۷۰");
  });
});

describe("sanitizeReply", () => {
  it("trims whitespace and keeps normal answers", () => {
    expect(sanitizeReply("  پاسخ تستی  ")).toBe("پاسخ تستی");
  });

  it("returns empty string for whitespace-only replies", () => {
    expect(sanitizeReply("   \n  ")).toBe("");
  });

  it("caps runaway replies with an ellipsis", () => {
    const huge = "خ".repeat(ASSISTANT_MAX_REPLY + 500);
    const out = sanitizeReply(huge);
    expect(out.length).toBeLessThanOrEqual(ASSISTANT_MAX_REPLY + 1);
    expect(out.endsWith("…")).toBe(true);
  });

  it("strips NUL bytes injected by broken model output", () => {
    expect(sanitizeReply("abc\u0000def")).toBe("abcdef");
  });
});

describe("model chain + offline reply", () => {
  it("has a 70B-first chain with a smaller fallback", () => {
    expect(ASSISTANT_MODELS.length).toBeGreaterThanOrEqual(2);
    expect(ASSISTANT_MODELS[0]).toContain("70b");
    expect(ASSISTANT_MODELS[1]).toContain("8b");
  });

  it("offline reply offers concrete next steps", () => {
    expect(ASSISTANT_OFFLINE_REPLY).toContain("راهنما");
    expect(ASSISTANT_OFFLINE_REPLY).toContain("چطور شروع کنم؟");
  });
});
