import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  buildIdeaAutofillMessages,
  buildScoreSuggestionMessages,
  buildTaskSuggestionMessages,
  coerceNumber,
  extractModelJson,
  IDEA_CATEGORIES,
  ideaAutofillSchema,
  normalizeAutofill,
  normalizeDigits,
  normalizeScoreSuggestion,
  parseModelJson,
  scoreSuggestionSchema,
  snapTo5,
  taskSuggestionSchema,
} from "@/lib/ai/helpers";

/* ------------------------------- parseModelJson ------------------------------- */

const strictSchema = z.object({ name: z.string(), count: z.number() });

describe("parseModelJson", () => {
  it("parses a clean JSON object matching the schema", () => {
    const out = parseModelJson('{"name":"فروشگاه","count":3}', strictSchema);
    expect(out).toEqual({ name: "فروشگاه", count: 3 });
  });

  it("extracts JSON from markdown code fences", () => {
    const out = parseModelJson('```json\n{"name":"ایده","count":1}\n```', strictSchema);
    expect(out).toEqual({ name: "ایده", count: 1 });
  });

  it("extracts JSON surrounded by Persian prose", () => {
    const raw = 'بفرمایید، این خروجی است:\n{"name":"x","count":2}\nموفق باشید.';
    expect(parseModelJson(raw, strictSchema)).toEqual({ name: "x", count: 2 });
  });

  it("returns null on invalid JSON", () => {
    expect(parseModelJson("{name: بدون کوتیشن}", strictSchema)).toBeNull();
  });

  it("returns null when JSON violates the schema", () => {
    expect(parseModelJson('{"name":"x","count":"سه"}', strictSchema)).toBeNull();
  });

  it("returns null on empty input and input without braces", () => {
    expect(parseModelJson("", strictSchema)).toBeNull();
    expect(parseModelJson("سلام، هیچ JSONای نیست.", strictSchema)).toBeNull();
  });

  it("returns null on truncated JSON (missing closing brace)", () => {
    expect(parseModelJson('{"name":"x",', strictSchema)).toBeNull();
  });

  it("extracts JSON from an unclosed fence (truncated reply)", () => {
    const raw = '```json\n{"name":"ایده","count":5}';
    expect(parseModelJson(raw, strictSchema)).toEqual({ name: "ایده", count: 5 });
  });

  it("repairs a trailing comma after the last property", () => {
    const raw = '{"name":"ایده","count":2,}';
    expect(parseModelJson(raw, strictSchema)).toEqual({ name: "ایده", count: 2 });
  });

  it("extractModelJson rejects arrays and bare scalars", () => {
    expect(extractModelJson("[1,2,3]")).toBeNull();
    expect(extractModelJson("42")).toBeNull();
    expect(extractModelJson('{"a":1}')).toEqual({ a: 1 });
  });
});

/* ------------------------- digit normalization ------------------------- */

describe("normalizeDigits + coerceNumber", () => {
  it("maps Persian digits to ASCII", () => {
    expect(normalizeDigits("۷۵")).toBe("75");
    expect(normalizeDigits("۱٫۵".replace("٫", "."))).toBe("1.5");
    expect(normalizeDigits("بدون رقم")).toBe("بدون رقم");
  });

  it("coerces Persian-digit strings and plain strings to numbers", () => {
    expect(coerceNumber("۷۵")).toBe(75);
    expect(coerceNumber("45")).toBe(45);
    expect(coerceNumber(90)).toBe(90);
    expect(coerceNumber("۹۰ دقیقه")).toBe(90);
    expect(coerceNumber("هیچ")).toBe("هیچ");
  });

  it("score schema accepts Persian-digit scores", () => {
    const persian = {
      ...validScoreSuggestion,
      revenue: { score: "۷۵", reason: "حاشیه سود فروش مستقیم بالاست." },
    };
    const parsed = scoreSuggestionSchema.parse(persian);
    expect(parsed.revenue.score).toBe(75);
  });
});

/* ---------------------------------- snapTo5 ---------------------------------- */

describe("snapTo5", () => {
  it("snaps to the nearest multiple of 5", () => {
    expect(snapTo5(72)).toBe(70);
    expect(snapTo5(73)).toBe(75);
    expect(snapTo5(75)).toBe(75);
    expect(snapTo5(98)).toBe(100);
  });

  it("clamps into 0..100", () => {
    expect(snapTo5(-7)).toBe(0);
    expect(snapTo5(150)).toBe(100);
    expect(snapTo5(0)).toBe(0);
    expect(snapTo5(100)).toBe(100);
  });

  it("returns 0 for non-finite numbers", () => {
    expect(snapTo5(Number.NaN)).toBe(0);
    expect(snapTo5(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

/* ------------------------------- idea autofill ------------------------------- */

const validAutofill = {
  description: "فروشگاه اینترنتی برای فروش کیف‌های دست‌دوز با طراحی محدود.",
  problem: "دسترسی آسان به کیف دست‌دوز اصل با قیمت منصفانه وجود ندارد.",
  targetCustomer: "خانم‌های ۲۵ تا ۴۵ سال اهل استایل در شهرهای بزرگ",
  revenueModel: "فروش مستقیم آنلاین با حاشیه سود ۴۰ درصد",
  capitalNotes: "حدود ۱۵ میلیون تومان برای مواد اولیه و سایت",
  difficultyNotes: "یافتن صنعتگرهای قابل اعتماد و تأمین پایدار",
  riskNotes: "نوسان قیمت مواد اولیه و رقبای وارداتی",
  category: "فروشگاه آنلاین",
  tags: ["کیف دست‌دوز", "فروش آنلاین", "استایل"],
};

describe("ideaAutofillSchema + normalizeAutofill", () => {
  it("accepts a complete valid autofill object", () => {
    expect(() => ideaAutofillSchema.parse(validAutofill)).not.toThrow();
  });

  it("rejects too-short description and empty tags", () => {
    expect(
      ideaAutofillSchema.safeParse({ ...validAutofill, description: "کوتاه" }).success
    ).toBe(false);
    expect(
      ideaAutofillSchema.safeParse({ ...validAutofill, tags: [] }).success
    ).toBe(false);
  });

  it("accepts a single tag and pads it in normalizeAutofill", () => {
    const single = ideaAutofillSchema.parse({ ...validAutofill, tags: ["دست‌دوز"] });
    const normalized = normalizeAutofill(single);
    expect(normalized.tags.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps a category that is in the curated list", () => {
    const normalized = normalizeAutofill(
      ideaAutofillSchema.parse(validAutofill)
    );
    expect(normalized.category).toBe("فروشگاه آنلاین");
  });

  it("maps an unknown LLM category onto سایر", () => {
    const normalized = normalizeAutofill(
      ideaAutofillSchema.parse({ ...validAutofill, category: "کسب‌وکار پنهانی" })
    );
    expect(normalized.category).toBe("سایر");
  });

  it("covers all curated categories with non-empty strings", () => {
    expect(IDEA_CATEGORIES.length).toBeGreaterThanOrEqual(10);
    for (const cat of IDEA_CATEGORIES) expect(cat.length).toBeGreaterThan(1);
  });
});

describe("buildIdeaAutofillMessages", () => {
  it("starts with a system prompt demanding strict JSON without fences", () => {
    const messages = buildIdeaAutofillMessages("کیف دست‌دوز", "");
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toContain("JSON");
    expect(messages[0].content).toContain("هیچ متن اضافه");
  });

  it("mentions the curated categories inside the system prompt", () => {
    const { content } = buildIdeaAutofillMessages("t", "")[0];
    expect(content).toContain(IDEA_CATEGORIES[0]);
    expect(content).toContain("سایر");
  });

  it("passes the user description when given and notes its absence otherwise", () => {
    const withDesc = buildIdeaAutofillMessages("عنوان", "برای دانشجوها");
    expect(withDesc[1].content).toContain("برای دانشجوها");

    const withoutDesc = buildIdeaAutofillMessages("عنوان", "   ");
    expect(withoutDesc[1].content).toContain("توضیحی نداده");
  });
});

/* ------------------------------ score suggestion ------------------------------ */

const validScoreSuggestion = {
  revenue: { score: 75, reason: "حاشیه سود فروش مستقیم بالاست." },
  problemIntensity: { score: 70, reason: "درد فروش دشوار صنایع‌دستی واقعی است." },
  technicalFeasibility: { score: 80, reason: "مهارت لازم قابل یادگیری است." },
  lowCapital: { score: 85, reason: "سرمایه اولیه کم است." },
  automation: { score: 45, reason: "سفارشی‌سازی دستی زیادی دارد." },
  customerReach: { score: 60, reason: "اینستاگرام کانال اصلی جذب است." },
  testSpeed: { score: 70, reason: "در دو ماه اولین فروش ممکن است." },
  competitiveEdge: { score: 40, reason: "تمایز اصلی داستان صنایع‌دستی است." },
  rationale: "جمع‌بندی: ایده امتیاز قابل قبولی دارد؛ قبل از تصمیم قیمت رقبا را تحقیق کنید.",
};

describe("scoreSuggestionSchema + normalizeScoreSuggestion", () => {
  it("accepts a valid 8-criteria suggestion", () => {
    expect(() => scoreSuggestionSchema.parse(validScoreSuggestion)).not.toThrow();
  });

  it("accepts the full profile with the 8 drafted review fields (decision #24)", () => {
    const full = {
      ...validScoreSuggestion,
      strengths: "سرمایه اولیه کم و شبکه فروش آنلاین مستقیم.",
      weaknesses: "وابستگی به تأمین‌کننده صنایع‌دستی.",
      costEstimate: "حدود ۱۵ میلیون تومان برای مواد اولیه و سایت.",
      timeEstimate: "۴ تا ۶ هفته تا اولین فروش.",
      assumptions: "فرض تقاضای پایدار در اینستاگرام.",
      missingInfo: "قیمت رقبا و هزینه تبلیغات معلوم نیست.",
      risks: "نوسان قیمت مواد اولیه و رقبای وارداتی.",
      nextResearchAction: "قیمت ۵ فروشگاه رقیب را جمع‌آوری کن.",
    };
    const parsed = scoreSuggestionSchema.parse(full);
    expect(parsed.strengths).toContain("سرمایه اولیه کم");
    expect(parsed.nextResearchAction).toContain("قیمت ۵ فروشگاه رقیب");
  });

  it("still accepts the legacy shape without the text fields (nullish)", () => {
    const parsed = scoreSuggestionSchema.parse(validScoreSuggestion);
    expect(parsed.strengths).toBeUndefined();
  });

  it("normalizes nullish review fields into trimmed empty strings", () => {
    const normalized = normalizeScoreSuggestion(
      scoreSuggestionSchema.parse(validScoreSuggestion)
    );
    expect(normalized.strengths).toBe("");
    expect(normalized.costEstimate).toBe("");
    for (const key of ["strengths", "weaknesses", "costEstimate", "timeEstimate", "assumptions", "missingInfo", "risks", "nextResearchAction"] as const) {
      expect(typeof normalized[key]).toBe("string");
    }
  });

  it("clamps drafted review fields to their hard caps", () => {
    const parsed = scoreSuggestionSchema.parse({
      ...validScoreSuggestion,
      costEstimate: "ه".repeat(900),
    });
    const normalized = normalizeScoreSuggestion(parsed);
    expect(normalized.costEstimate.length).toBe(500);
  });

  it("rejects a missing criterion or too-short reason", () => {
    const missing = { ...validScoreSuggestion } as Record<string, unknown>;
    delete missing.competitiveEdge;
    expect(scoreSuggestionSchema.safeParse(missing).success).toBe(false);
    expect(
      scoreSuggestionSchema.safeParse({
        ...validScoreSuggestion,
        revenue: { score: 75, reason: "کم" },
      }).success
    ).toBe(false);
  });

  it("snaps every score onto the 5-grid and trims reasons", () => {
    const normalized = normalizeScoreSuggestion({
      ...validScoreSuggestion,
      revenue: { score: 73, reason: "  دلیل آزمایشی  " },
    });
    expect(normalized.revenue.score).toBe(75);
    expect(normalized.revenue.reason).toBe("دلیل آزمایشی");
  });

  it("names exactly the eight weighted criteria keys", () => {
    const { content } = buildScoreSuggestionMessages({
      title: "t",
      description: "",
      problem: "",
      targetCustomer: "",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      category: "",
    })[0];
    for (const key of [
      "revenue",
      "problemIntensity",
      "technicalFeasibility",
      "lowCapital",
      "automation",
      "customerReach",
      "testSpeed",
      "competitiveEdge",
    ]) {
      expect(content).toContain(key);
    }
  });

  it("demands the full analytical profile in the system prompt (decision #24)", () => {
    const { content } = buildScoreSuggestionMessages({
      title: "t",
      description: "",
      problem: "",
      targetCustomer: "",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      category: "",
    })[0];
    for (const key of [
      "strengths",
      "weaknesses",
      "costEstimate",
      "timeEstimate",
      "assumptions",
      "missingInfo",
      "risks",
      "nextResearchAction",
    ]) {
      expect(content).toContain(key);
    }
    expect(content).toContain("هیچ فیلدی را خالی");
  });
});

describe("buildScoreSuggestionMessages", () => {
  it("includes only non-empty idea fields in the user message", () => {
    const messages = buildScoreSuggestionMessages({
      title: "کیف دست‌دوز",
      description: "فروش آنلاین",
      problem: "",
      targetCustomer: "خانم‌های جوان",
      revenueModel: "",
      capitalNotes: "",
      difficultyNotes: "",
      riskNotes: "",
      category: "فروشگاه آنلاین",
    });
    expect(messages[1].content).toContain("کیف دست‌دوز");
    expect(messages[1].content).toContain("خانم‌های جوان");
    expect(messages[1].content).not.toContain("مسئله:");
  });
});

/* ------------------------------- task suggestion ------------------------------ */

describe("taskSuggestionSchema + buildTaskSuggestionMessages", () => {
  const validTasks = {
    tasks: [
      { title: "تماس با ۳ صنعتگر تأمین‌کننده", estimatedMinutes: 45, priority: "HIGH" },
      { title: "عکس‌گذاری از ۱۰ محصول اول", estimatedMinutes: 90.4, priority: "MEDIUM" },
    ],
    note: "با تماس تأمین‌کننده شروع کنید.",
  };

  it("accepts a valid list and rounds fractional minutes", () => {
    const parsed = taskSuggestionSchema.parse(validTasks);
    expect(parsed.tasks[1].estimatedMinutes).toBe(90);
  });

  it("accepts Persian-digit minute estimates", () => {
    const parsed = taskSuggestionSchema.parse({
      tasks: [
        { title: "تماس با ۳ صنعتگر تأمین‌کننده", estimatedMinutes: "۴۵", priority: "HIGH" },
        { title: "عکس‌گذاری از ۱۰ محصول اول", estimatedMinutes: 90.4, priority: "MEDIUM" },
      ],
      note: "",
    });
    expect(parsed.tasks[0].estimatedMinutes).toBe(45);
  });

  it("rejects fewer than 2 tasks or a bad priority", () => {
    expect(
      taskSuggestionSchema.safeParse({ tasks: [validTasks.tasks[0]], note: "" }).success
    ).toBe(false);
    expect(
      taskSuggestionSchema.safeParse({
        tasks: [...validTasks.tasks, { title: "سومی با اولویت عجیب", estimatedMinutes: 30, priority: "URGENT" }],
        note: "",
      }).success
    ).toBe(false);
  });

  it("lists existing tasks as do-not-repeat in the user message", () => {
    const messages = buildTaskSuggestionMessages({
      title: "پروژه کیف",
      description: "",
      targetMetric: "اولین ۱۰ فروش",
      existingTasks: ["ثبت دامنه", "ساخت صفحه فروش"],
    });
    expect(messages[1].content).toContain("ثبت دامنه");
    expect(messages[1].content).toContain("تکرار نکن");
  });

  it("says the project has no tasks yet when the list is empty", () => {
    const messages = buildTaskSuggestionMessages({
      title: "پروژه تازه",
      description: "",
      targetMetric: "",
      existingTasks: [],
    });
    expect(messages[1].content).toContain("هنوز وظیفه‌ای ندارد");
  });

  it("bounds each task to one 15-120 minute session in the system prompt", () => {
    const { content } = buildTaskSuggestionMessages({
      title: "t",
      description: "",
      targetMetric: "",
      existingTasks: [],
    })[0];
    expect(content).toContain("۱۵ تا ۱۲۰");
    expect(content).toContain("JSON");
  });
});
