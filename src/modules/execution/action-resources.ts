/**
 * Action resources (decision #64) — pure, deterministic, AI-free.
 *
 * Owner request: «تولید اقدام امروز باید لینک و منابع احتمالی را به کاربر
 * بدهد… باید راه‌هایی که مخاطب آن را انجام می‌دهد را پیشنهاد بدهد — فقط
 * چک‌لیست ندهد.»
 *
 * Honesty contract (non-negotiable, mirrors src/lib/provenance.ts):
 *  - NO fabricated facts: the module never claims a number, price or result.
 *  - Links are SEARCH entry points built from the user's REAL task title
 *    (Google / YouTube / Google Trends / Google Scholar / Wikipedia-fa /
 *    Perplexity) — real, stable URL patterns that always resolve to a live
 *    search, honestly labeled as «منبع احتمالی», never as a verified source.
 *  - «راه انجام» steps are method guidance (how to approach the work), not
 *    claims about the world.
 *  - Deterministic: same input → same output; fully unit-tested.
 */

export type ActionResourceKind = "search" | "video" | "trends" | "scholar" | "wiki" | "ask";

export interface ActionResource {
  label: string;
  url: string;
  kind: ActionResourceKind;
}

export interface ActionResources {
  /** 2..4 concrete method steps — how to actually DO this action. */
  approach: string[];
  /** Honest, always-valid search links for this specific action. */
  resources: ActionResource[];
}

type Domain =
  | "study"
  | "market"
  | "interview"
  | "content"
  | "design"
  | "build"
  | "validation"
  | "growth"
  | "sales"
  | "general";

const DOMAIN_KEYWORDS: Array<{ domain: Domain; words: string[] }> = [
  {
    domain: "interview",
    words: ["مصاحبه", "گفتگو", "گفت‌وگو", "بازخورد", "نظرسنجی", "کاربر", "مشتری", "پرسشنامه"],
  },
  {
    domain: "market",
    words: ["قیمت", "قیمت‌گذاری", "رقبا", "رقیب", "بازار", "تحلیل", "سهم", "مطالعه بازار", "رادار"],
  },
  {
    domain: "content",
    words: ["محتوا", "متن", "مقاله", "نوشتن", "بنویس", "بلاگ", "معرفی", "کپی", "توضیحات"],
  },
  {
    domain: "design",
    words: ["طراحی", "ui", "رابط", "نمونه", "قالب", "رنگ", "پوسته", "چیدمان", "ux"],
  },
  {
    domain: "build",
    words: [
      "پیاده‌سازی",
      "کد",
      "ساخت",
      "راه‌اندازی",
      "هاست",
      "دامنه",
      "سرور",
      "درگاه",
      "api",
      "دیتابیس",
      "رفع",
      "باگ",
      "سبد خرید",
      "نصب",
      "پیکربندی",
    ],
  },
  {
    domain: "validation",
    words: ["تست", "آزمون", "آزمایش", "ابطال", "اثبات", "فرضیه", "mvp", "پیش‌فروش", "آزمایشی"],
  },
  {
    domain: "growth",
    words: [
      "کمپین",
      "تبلیغ",
      "بازاریابی",
      "رشد",
      "جذب",
      "اینستاگرام",
      "شبکه",
      "سئو",
      "انتشار",
      "لانچ",
      "عرضه",
      "خبرنامه",
    ],
  },
  {
    domain: "sales",
    words: ["فروش", "قرارداد", "درآمد", "سود", "پیشنهاد قیمت", "پروپوزال"],
  },
  {
    domain: "study",
    words: ["مطالعه", "یادگیری", "آموزش", "دوره", "کتاب", "تحقیق", "بررسی", "خواندن", "جستجو"],
  },
];

function detectDomain(title: string): Domain {
  const t = title.toLowerCase();
  for (const { domain, words } of DOMAIN_KEYWORDS) {
    if (words.some((w) => t.includes(w))) return domain;
  }
  return "general";
}

const APPROACH_BY_DOMAIN: Record<Domain, string[]> = {
  study: [
    "سه پرسش دقیق از موضوع تعریف کن؛ جستجو را فقط برای پاسخ به همین پرسش‌ها انجام بده.",
    "حداکثر سه منبع را مرور کن و خلاصهٔ یک‌صفحه‌ای با نقل‌قول‌های مشخص بنویس.",
    "یافته‌ها و پیوند منابع را در بخش «شواهد» پروژه ثبت کن تا قابل استناد بماند.",
  ],
  market: [
    "ابتدا سه رقیب واقعی را فهرست کن و مدل قیمت هر یک را جدول کن.",
    "برای هر رقیب نقطهٔ تمایز خودت را در یک جمله بنویس (چرا مشتری به تو می‌آید؟).",
    "نتیجه را به‌صورت فرضیهٔ قابل‌آزمون در بیاور، مثلاً «مشتری حاضر است X بپردازد».",
  ],
  interview: [
    "فهرست ۵ مصاحبه‌شوندهٔ واقعی و پرسش‌های باز (بدون سؤال القایی) آماده کن.",
    "در هر مصاحبه فقط گوش بده و جمله‌های دردِ واقعی را عیناً ثبت کن، نه تفسیرت را.",
    "الگوهای تکراری را استخراج کن و در بخش «شواهد» با تاریخ ثبت کن.",
  ],
  content: [
    "پیام اصلی و مخاطب دقیق را در دو خط بنویس؛ بدون مخاطب، متن فروش نمی‌کند.",
    "اسکلت متن را با سه بخش (درد، راه‌حل، دعوت به اقدام) بچین و بعد پرش کن.",
    "یک نسخهٔ کوتاه برای شبکهٔ اجتماعی و یک نسخهٔ کامل برای صفحهٔ فرود بساز.",
  ],
  design: [
    "با کاغذ یا وایرفریم ساده شروع کن؛ در این مرحله رنگ و فوت مهم نیست.",
    "مهم‌ترین مسیر کاربر (ورود تا نتیجهٔ مطلوب) را طراحی و با یک نفر واقعی تست کن.",
    "بازخورد را فهرست کن و فقط موارد مسدودکننده را در همین نسخه اصلاح کن.",
  ],
  build: [
    "نتیجهٔ قابل‌نمایش را در یک جمله تعریف کن؛ «کار می‌کند» یعنی چه؟",
    "کوچک‌ترین گام کارا را انتخاب و در یک بازهٔ تمرکز (۲۵ دقیقه) اجرا کن.",
    "پس از هر گام، خروجی را واقعاً اجرا/باز کن و نتیجه را ثبت کن؛ نه «فکر می‌کنم کار می‌کند».",
  ],
  validation: [
    "فرضیه را قابل‌ابطال بنویس: «اگر تا تاریخ X، شاخص Y اتفاق بیفتد، فرضیه تأیید است».",
    "کوچک‌ترین آزمون کم‌هزینه (پیش‌فروش، صفحهٔ فرود، مصاحبه) را اجرا کن.",
    "عدد واقعی را با تاریخ در بخش «آزمایش‌ها» ثبت کن؛ موفقیت و شکست هر دو شواهداند.",
  ],
  growth: [
    "یک کانال و یک پیام را انتخاب کن؛ هم‌زمان دو کانال، نتیجه را نامفهوم می‌کند.",
    "بودجهٔ/زمان سقف‌دار مشخص کن و هدف عددی کوچک بگذار (مثلاً ۱۰۰ بازدید، ۱۰ ثبت‌نام).",
    "بعد از اجرا، دو عدد را مقایسه کن (رسیده/ثبت‌نام) و کانال را نگه دار یا کنار بگذار.",
  ],
  sales: [
    "فهرست ۱۰ خریدار احتمالی واقعی بنویس؛ فروش از فهرست شروع می‌شود نه از انتظار.",
    "برای ۵ نفر اول، پیشنهاد مشخص (قیمت، تحویل، تضمین) بفرست و پاسخ‌ها را ثبت کن.",
    "اعتراض‌های تکراری را استخراج و پاسخ استاندارد برای هر کدام بنویس.",
  ],
  general: [
    "نتیجهٔ مشخص این اقدام را در یک جمله بنویس؛ «پیشرفت» یعنی چه خروجی؟",
    "کوچک‌ترین گام قابل‌انجام را انتخاب و در یک بازهٔ تمرکز اجرا کن.",
    "نتیجه و آموخته را ثبت کن تا تصمیم بعدی بر پایهٔ واقعیت باشد.",
  ],
};

const RESOURCE_EXTRA: Partial<Record<Domain, ActionResourceKind[]>> = {
  market: ["trends", "scholar"],
  study: ["scholar", "wiki"],
  interview: ["trends"],
  growth: ["trends"],
  validation: ["scholar"],
  sales: ["trends"],
};

const KIND_META: Record<ActionResourceKind, { label: string; build: (q: string) => string }> = {
  search: { label: "جستجو در وب", build: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  video: {
    label: "ویدیوهای آموزشی",
    build: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  trends: {
    label: "روندهای جستجو",
    build: (q) => `https://trends.google.com/trends/explore?q=${encodeURIComponent(q)}`,
  },
  scholar: {
    label: "مقالات علمی",
    build: (q) => `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`,
  },
  wiki: {
    label: "دانش ویکی‌پدیا",
    build: (q) => `https://fa.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`,
  },
  ask: {
    label: "پرسش هوشمند",
    build: (q) => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}`,
  },
};

const UNIVERSAL_KINDS: ActionResourceKind[] = ["search", "video", "ask"];

function cleanQuery(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function buildActionResources(input: {
  title: string;
  notes?: string | null;
}): ActionResources {
  const title = (input.title ?? "").trim();
  const domain = detectDomain(title);
  const approach = APPROACH_BY_DOMAIN[domain];
  const q = cleanQuery(title);
  const kinds: ActionResourceKind[] = [...UNIVERSAL_KINDS, ...(RESOURCE_EXTRA[domain] ?? [])];
  const resources = kinds.map((kind) => ({ ...KIND_META[kind], kind })).map(
    ({ kind, label, build }) => ({ kind, label, url: build(q) })
  );
  return { approach, resources };
}

/**
 * Honest founder-study suggestions for an EMPTY day (no ranked tasks).
 * Derived ONLY from the user's real project/idea titles + generic founder
 * study actions — never fabricated data, clearly labeled in the UI as
 * «پیشنهاد عمومی». Each carries the same approach + resources contract.
 */
export interface StudySuggestion {
  title: string;
  approach: string[];
  resources: ActionResource[];
}

export function buildFounderStudySuggestions(
  primaryTitle: string | null | undefined
): StudySuggestion[] {
  const base: Array<{ title: string; domainHint: string }> = primaryTitle
    ? [
        { title: `مطالعهٔ بازار هدف برای «${primaryTitle}»`, domainHint: "market" },
        { title: `بررسی سه رقیب «${primaryTitle}»`, domainHint: "market" },
        { title: `تعریف گام بعدی قابل‌آزمون برای «${primaryTitle}»`, domainHint: "validation" },
      ]
    : [
        { title: "مطالعهٔ اصول اعتبارسنجی ایدهٔ استارتاپی", domainHint: "study" },
        { title: "مطالعهٔ روش مصاحبه با مشتری (۵ نفر اول)", domainHint: "interview" },
        { title: "مطالعهٔ طراحی MVP کم‌هزینه و قابل‌آزمون", domainHint: "validation" },
      ];
  return base.map(({ title }) => {
    const r = buildActionResources({ title });
    return { title, approach: r.approach, resources: r.resources };
  });
}
