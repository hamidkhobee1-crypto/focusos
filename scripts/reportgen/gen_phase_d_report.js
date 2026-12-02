// FocusOS — Phase C Delivery Report (Persian, RTL)
// docx-js generation script — follows docx skill: R1 cover recipe (RTL-mirrored),
// report scene (Template E review), common-rules (1.3x spacing, WPS-safe tables).
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, AlignmentType, HeadingLevel, WidthType,
  BorderStyle, ShadingType, SectionType, TableLayoutType, NumberFormat,
} = require("docx");
const fs = require("fs");

// ── Palette (FocusOS brand — user's fixed design system overrides defaults) ──
const P = {
  bg: "303A38", titleColor: "F1F2EF", subtitleColor: "B8C9BD",
  metaColor: "B8C9BD", accent: "C69B64", footerColor: "9BAFA6",
  primary: "303A38", body: "000000", secondary: "5C6B66",
  tableHeadFill: "E7EDE9", tableHeadText: "303A38", surface: "F1F2EF",
};

const NB = { style: BorderStyle.NONE, size: 0, color: "auto" };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };

const FONT = { ascii: "Calibri", hAnsi: "Calibri", cs: "Vazirmatn" };

// Persian text run — complex-script properties set explicitly (Word/WPS safe)
function fa(text, o = {}) {
  return new TextRun({
    text, rightToLeft: true, font: FONT,
    size: o.size ?? 24, sizeComplexScript: o.size ?? 24,
    bold: o.bold ?? false, boldComplexScript: o.bold ?? false,
    color: o.color ?? P.body,
  });
}
// LTR run for Latin tokens kept inside Persian paragraphs
function en(text, o = {}) {
  return new TextRun({
    text, font: FONT, size: o.size ?? 24, sizeComplexScript: o.size ?? 24,
    bold: o.bold ?? false, color: o.color ?? P.body,
  });
}

// Body paragraph — justified, 1.3x line spacing, bidirectional (no first-line indent: Persian convention)
function para(text, o = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: o.after ?? 140, before: o.before ?? 0 },
    children: [fa(text, o)],
  });
}
// Paragraph with mixed runs
function paraRuns(runs, o = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: o.after ?? 140, before: o.before ?? 0 },
    children: runs,
  });
}

function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { before: 360, after: 160, line: 380, lineRule: "atLeast" },
    children: [fa(text, { size: 30, bold: true, color: P.primary })],
  });
}
function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2, bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { before: 240, after: 120, line: 340, lineRule: "atLeast" },
    children: [fa(text, { size: 26, bold: true, color: P.primary })],
  });
}
function bullet(text, o = {}) {
  return new Paragraph({
    bidirectional: true, bullet: { level: 0 },
    alignment: AlignmentType.RIGHT,
    spacing: { line: 312, after: 80 },
    children: [fa(text, o)],
  });
}
// Table caption (keepNext binds caption to its table)
function tableTitle(text) {
  return new Paragraph({
    bidirectional: true, keepNext: true, alignment: AlignmentType.RIGHT,
    spacing: { line: 312, before: 120, after: 100 },
    children: [fa(text, { size: 21, bold: true, color: P.secondary })],
  });
}

// RTL table builder — logical order: first column displays rightmost
function makeTable(headers, rows, widths) {
  const headCells = headers.map((t, i) => new TableCell({
    width: { size: widths[i], type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.CLEAR, fill: P.tableHeadFill },
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({
      bidirectional: true, alignment: AlignmentType.CENTER, spacing: { line: 312 },
      children: [fa(t, { size: 21, bold: true, color: P.tableHeadText })],
    })],
  }));
  const bodyRows = rows.map(r => new TableRow({
    cantSplit: true,
    children: r.map((t, i) => new TableCell({
      width: { size: widths[i], type: WidthType.PERCENTAGE },
      margins: { top: 70, bottom: 70, left: 120, right: 120 },
      children: [new Paragraph({
        bidirectional: true, alignment: AlignmentType.RIGHT, spacing: { line: 312 },
        children: [fa(t, { size: 21 })],
      })],
    })),
  }));
  return new Table({
    visuallyRightToLeft: true,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "9AA6A2" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "9AA6A2" },
      left: NB, right: NB,
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "D0D8D4" },
      insideVertical: NB,
    },
    rows: [new TableRow({ tableHeader: true, cantSplit: true, children: headCells }), ...bodyRows],
  });
}

// ── Cover title layout helpers (from design-system.md; charWidth adapted for Persian script) ──
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([..."،؛:!؟", ..."-_—–·/", ..." \t"]);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) {
        if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
      }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 36, minPt = 24) {
  // Persian glyphs (joined script) ≈ 0.6 em wide → charWidth = pt * 12 twips
  const charWidth = (pt) => pt * 12;
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / charWidth(pt));
  let titlePt = preferredPt, lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) {
    lines = splitTitleLines(title, charsPerLine(minPt));
    titlePt = minPt;
  }
  return { titlePt, titleLines: lines };
}
function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false,
    metaLineCount = 0, fixedHeight = 800, pageHeight = 16838, marginTop = 0, marginBottom = 0 } = params;
  const SAFETY = 1200;
  const usableHeight = pageHeight - marginTop - marginBottom - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishLabelHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicitParaHeight = 3 * 300;
  const contentHeight = titleHeight + subtitleHeight + englishLabelHeight + metaHeight + fixedHeight + implicitParaHeight;
  const remainingSpace = usableHeight - contentHeight;
  const safeRemaining = Math.max(remainingSpace, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(safeRemaining * 0.45);
  const rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  const midSpacing = Math.max(safeRemaining - topSpacing - bottomSpacing, 0);
  return { topSpacing, midSpacing, bottomSpacing };
}

// ── Cover R1 (RTL-mirrored: symmetric indents, accent bar on the right) ──
function buildCoverR1(config) {
  const C = config.palette;
  const padSide = 1100;
  const availableWidth = 11906 - padSide * 2 - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 36, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentBar = { style: BorderStyle.SINGLE, size: 8, color: C.accent, space: 12 };
  const children = [];

  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));

  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padSide, right: padSide }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: C.accent, font: { ascii: "Calibri", hAnsi: "Calibri" }, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      bidirectional: true, alignment: AlignmentType.RIGHT,
      indent: { left: padSide, right: padSide },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [fa(titleLines[i], { size: titleSize, bold: true, color: C.titleColor })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      bidirectional: true, alignment: AlignmentType.RIGHT,
      indent: { left: padSide, right: padSide }, spacing: { after: 800, line: 340, lineRule: "atLeast" },
      children: [fa(config.subtitle, { size: 24, color: C.subtitleColor })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      bidirectional: true, alignment: AlignmentType.RIGHT,
      indent: { left: padSide, right: padSide + 200 }, spacing: { after: 80, line: 300, lineRule: "atLeast" },
      border: { right: accentBar },
      children: [fa(line, { size: 22, color: C.metaColor })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    bidirectional: true, alignment: AlignmentType.RIGHT,
    indent: { left: padSide, right: padSide },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: C.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      fa(config.footerRight || "", { size: 16, color: C.footerColor }),
      new TextRun({ text: "        ", size: 16 }),
      en(config.footerLeft || "", { size: 16, color: C.footerColor }),
    ],
  }));

  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: C.bg }, borders: noBorders,
        children,
      })],
    })],
  })];
}

// ══════════════════════════════ BODY CONTENT ══════════════════════════════
const body = [];
// ۱. خلاصه مدیریتی
body.push(h1("۱. خلاصهٔ مدیریتی"));
body.push(para("فاز D از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز با دستور «ادامه بده» شما آغاز شد — یعنی ادامهٔ نقشهٔ راه پس از فازهای B و C که تمرکز و مالی را عمیق کرده بودند. مطابق روش همیشگی، پیش از هر تغییر کد ممیزی انجام شد و سه شکاف واقعی — نه حدسی — در مخزن راستی‌آزمایی شد؛ محدودهٔ فاز دقیقاً روی همین شکاف‌ها بسته شد و هیچ بازنویسی روی کد سالم انجام نشد."));
body.push(para("خروجی فاز D در سه لایه است. لایهٔ کد: نقطهٔ پایانی سلامت واقعی (GET /api/health) که خرابی پایگاه داده را صادقانه 503 گزارش می‌کند و هیچ دادهٔ حساسی افشا نمی‌کند؛ و آداپتور جست‌وجوی وب واقعی و Secret-محور برای رادار فرصت‌های درآمدی — هم‌آینهٔ همان الگویی که لایهٔ هوش مصنوعی با موفقیت مستقر کرده بود: نتایج واقعی فقط «پیش‌نویس» هستند، ثبت نهایی فقط با تأیید صریح شما از مسیر موجود انجام می‌شود و در نبود پیکربندی، وضعیت به‌صورت صادقانه «غیرفعال» نمایش داده می‌شود. لایهٔ کیفیت: ۱۳ تست جدید در سه فایل افزوده شد و مجموع تست‌ها از ۲۳۳ در ۱۹ فایل به ۲۴۶ در ۲۲ فایل رسید با بررسی نوع و لینت صفر خطا. لایهٔ عملیات: نسخهٔ جدید با کامیت 911868d از گردش‌کار رسمی روی Cloudflare Workers مستقر شد و جریان پذیرش کامل ۴۰چک و smoke احرازشدهٔ ۷چک روی دامنهٔ زنده به‌طور کامل پاس شد."));
body.push(para("یک واقعهٔ عملیاتی هم صادقانه مستند می‌شود: بین دو نشست، محیط اجرا بازیافت شد و کامیت محلی گزارش فاز C (aa7c758) از تاریخچهٔ گیت محلی گم شد در حالی که روی GitHub سالم مانده بود. بازسازی با fetch از ریموت، مقایسهٔ بایت‌به‌بایت محتوا و ادغام سریعِ فقط-افزودنی انجام شد؛ صفر داده از دست رفت و مخزن محلی با ریموت هم‌تراز شد (بخش ۸)."));

// ۲. ممیزی پیش از اقدام
body.push(h1("۲. ممیزی پیش از اقدام و بازسازی شفاف دامنهٔ فاز"));
body.push(para("دو نکته پیش از شرح ممیزی. نخست، شفافیت دربارهٔ منبع دامنه: متن اصلی مشخصات جامع پروژه هرگز در مخزن کامیت نشده و در نشست فعلی در دسترس نیست؛ بنابراین دامنهٔ فاز D از مسیر مستند بازسازی شد — جدول گام‌های بعدی گزارش فاز C («ادامهٔ نقشهٔ راه پس از تمرکز و مالی»)، تصمیم مستند شمارهٔ ۸ در README دربارهٔ رادار فرصت‌ها، و مورد انحرافی که در بازراستی‌آزمایی 2026-12-02 دربارهٔ نقطهٔ پایانی سلامت ثبت شده بود. همین بازسازی صادقانه در این گزارش ثبت می‌شود تا در صورت مغایرت با متن اصلی، با دستور شما اصلاح شود."));
body.push(para("دوم، ممیزی خودِ کد: هر سه شکاف پیش از هر تغییر، مستقیماً در سورس و روی دامنهٔ زنده راستی‌آزمایی شد — هیچ موردی از حافظه یا خلاصهٔ نشست‌های پیشین ادعا نشد. نکتهٔ مهم ممیزی این بود که وضعیت 404 نقطهٔ سلامت، «رگرسیون» نبود؛ مسیر هرگز در مخزن وجود نداشته و نسخهٔ مستقر دقیقاً با main هم‌خوان بود — یعنی شاهدی مثبت بر هم‌ترازی production با مخزن."));
body.push(tableTitle("جدول ۱ — شکاف‌های واقعی راستی‌آزمایی‌شده در ممیزی فاز D"));
body.push(makeTable(
  ["شرح", "شاهد", "پیامد"],
  [
    ["هیچ نقطهٔ پایانی سلامتی در مخزن وجود ندارد؛ GET /api/health روی دامنهٔ زنده 404 می‌دهد", "فهرست کامل routeهای api + curl زنده", "پایش عملیات بدون سیگنال سلامت ممکن نیست"],
    ["رادار فرصت‌ها فقط جملهٔ ثابت «غیرفعال» دارد؛ هیچ مسیر ساختاری برای فعال‌شدن واقعی جست‌وجو وجود ندارد", "src/app/(dashboard)/opportunities/page.tsx سطر پیام ثابت", "مسیر درآمدی محصول ناقص می‌ماند؛ افزودن بدون سرویس واقعی جعل منبع است"],
    ["مستندات (env نمونه، تصمیم #۸، جدول متغیرها) با این وضعیت هم‌تراز نبود", "README + .env.example", "پیکربندی آینده مبهم می‌ماند"],
  ],
  [40, 30, 30]
));

// ۳. تحویل‌دادنی ۱
body.push(h1("۳. تحویل‌دادنی ۱ — نقطهٔ پایانی سلامت واقعی: GET /api/health"));
body.push(para("قرارداد عمداً مینیمم و صادقانه است: پاسخ ۲۰۰ با چهار فیلد ok و service و db و checkedAt وقتی پایگاه داده با پروب واقعی «SELECT 1» پاسخ می‌دهد؛ و ۵۰۳ با db:\"error\" وقتی پاسخ نمی‌دهد — خرابی هرگز به‌صورت سالم ماسک نمی‌شود. هیچ احراز هویتی لازم نیست (سیگنال پایش باید از بیرون قابل خواندن باشد)، اما هیچ دادهٔ حساسی هم افشا نمی‌شود: نه شمار کاربران، نه ایمیل، نه اثر انگشت نسخه. هدر cache-control: no-store پاسخ‌های کهنه را از مانیتورینگ دور می‌کند."));
body.push(para("برای تست‌پذیری، منطق در تابع buildHealthResponse با پروب تزریق‌پذیر جداشده است: تست یکپارچه با پایگاه دادهٔ واقعی ۲۰۰ را قفل می‌کند و تست دوم با پروبِ عمداً خراب ۵۰۳ صادقانه را. درخواست‌های زنده روی دامنهٔ عملیاتی پس از انتشار، هر دو لایهٔ پاسخ و DB را تأیید کرد: پاسخ ۲۰۰ با db:\"ok\" در همان دقیقهٔ استقرار ثبت شد (بخش ۷)."));
body.push(bullet("مصرف‌کنندهٔ هدف: هر مانیتور uptime خارجی — بدون کوکی، بدون نشست، بدون افشای داده."));
body.push(bullet("هزینهٔ اجرا: یک پرس‌وجوی سادهٔ SELECT 1 به‌ازای هر فراخوانی؛ بدون رشد داده."));
body.push(bullet("سازگاری: هیچ مسیر یا قرارداد موجودی تغییر نکرده؛ فایل جدید route.ts است و middleware فقط هدرهای امنیتی را همانند سایر مسیرها می‌افزاید."));

// ۴. تحویل‌دادنی ۲
body.push(h1("۴. تحویل‌دادنی ۲ — جست‌وجوی وب واقعی رادار فرصت‌ها: Secret-محور و صادقانه"));
body.push(para("شکافی که ممیزی نشان داد ساختاری بود، نه صرفاً متنی: صفحهٔ فرصت‌ها عبارت «سرویس جست‌وجوی وب فعال نیست» را هاردکد داشت و هیچ مسیری برای فعال‌شدن واقعی وجود نداشت، در حالی که تصمیم مستند شمارهٔ ۸ درست می‌گفت «افزودن جست‌وجو بدون سرویس واقعی یعنی جعل منبع». راه‌حل فاز D، تکرار الگوی اثبات‌شدهٔ لایهٔ هوش مصنوعی است: یک آداپتور ارائه‌دهندهٔ جست‌وجو که فقط با Secretها پیکربندی می‌شود، با هر سرویس سازگار با قرارداد Brave Search API کار می‌کند و در نبود پیکربندی به‌جای جعل، صادقانه «unconfigured» می‌گوید."));
body.push(para("قرارداد امنیتی عیناً از آداپتور AI کپی شده است: کلید فقط با x-subscription-token سفر می‌کند و هرگز در URL، بدنه، پایگاه داده یا لاگ نمی‌آید؛ پایهٔ سرویس فقط https پذیرفته می‌شود؛ جزئیات خطاها پیش از رسیدن به لاگ ماسک می‌شوند؛ و timeout پانزده‌ثانیه‌ای جلوی آویزان‌شدن درخواست را می‌گیرد. تعداد نتیجه بین ۱ تا ۲۰ محدود می‌شود (پیش‌فرض ۱۰)."));
body.push(para("حفظ صادقگی محصول: نتایج جست‌وجو فقط «پیش‌نویس» هستند. هیچ نتیجه‌ای خودکار ذخیره نمی‌شود؛ دکمهٔ «پیش‌ثبت» فیلدهای واقعی نتیجه (عنوان، توضیح، URL) را در فرم ثبت موجود می‌نشاند و ثبت نهایی همان POST /api/opportunities قبلی با تأیید شماست؛ قابلیت اعتماد هر منبع تا تصمیم خودتان «نامشخص» می‌ماند. مسیر API جدید (GET /api/opportunities/search) احراز هویت و سقف نرخ ۲۰ درخواست در دقیقه دارد و پرس‌وجوها هیچ‌جا ذخیره نمی‌شوند. فیلد افزودنی search.configured روی پاسخ GET /api/opportunities وضعیت واقعی را به UI می‌دهد — تغییر کاملاً افزودنی است و هر مصرف‌کنندهٔ موجود بدون تغییر کار می‌کند."));
body.push(bullet("فعال‌سازی در عملیات فقط با دو Secret: ‏SEARCH_API_BASE (مثلاً https://api.search.brave.com/res/v1) و SEARCH_API_KEY با wrangler secret put."));
body.push(bullet("در نبود Secret: کارت جست‌وجو در UI ظاهر نمی‌شود و همان پیام صادقانهٔ «پیکربندی نشده» با دستورالعمل فعال‌سازی نمایش داده می‌شود — به‌روزرسانی وضعیت از API، نه متن هاردکد."));
body.push(bullet("در صورت خطای سرویس پیکربندی‌شده: پیام صادقانهٔ خطا و صفر نتیجهٔ ساختگی — هرگز نتیجهٔ جعلی نمایش داده نمی‌شود."));

// ۵. کیفیت
body.push(h1("۵. کیفیت: ۲۴۶ تست، بررسی نوع و لینت صفر خطا"));
body.push(para("سیزده تست جدید در سه فایل افزوده شد و مجموع از ۲۳۳ در ۱۹ فایل به ۲۴۶ در ۲۲ فایل رسید؛ کل مجموعه سبز است و بررسی نوع TypeScript و ESLint صفر خطا دارند. تست‌های آداپتور، قرارداد را با fetch تزریق‌شده می‌آزمایند (بدون شبکهٔ واقعی): فعال‌سازی فقط با base و کلید روی https، محدودسازی count به بازهٔ ۱..۲۰، مپینگ درست نتایج واقعی، سفر کلید فقط در هدر توکن (هرگز در URL)، خطاهای http و bad_output و ماسک کلید در جزئیات خطا. تست‌های سرویس، سه وضعیت صادقانه — unconfigured و ok و error — را با صفر نتیجهٔ ساختگی قفل می‌کنند و تست‌های سلامت، هم پاسخ ۲۰۰ با پایگاه دادهٔ واقعی و هم ۵۰۳ صادقانه با پروب خراب را. مستندات README و .env.example با واقعیت جدید هم‌تراز شدند (شمار تست‌ها، متغیرهای SEARCH_API_*، به‌روزرسانی تصمیم #۸ و توصیف دو قابلیت)."));
body.push(tableTitle("جدول ۲ — تست‌های افزوده‌شده در فاز D"));
body.push(makeTable(
  ["فایل", "پوشش", "تعداد"],
  [
    ["tests/unit/search-provider.test.ts", "فعال‌سازی https-only و حذف اسلش پایه؛ clamp count؛ مپینگ نتایج؛ کلید فقط در هدر؛ خطاهای http/bad_output؛ ماسک کلید", "۷"],
    ["tests/integration/opportunity-search.test.ts", "سه وضعیت صادقانهٔ سرویس (unconfigured/ok/error) با صفر نتیجهٔ ساختگی؛ عدم ذخیره‌سازی هر نتیجه", "۴"],
    ["tests/integration/health.test.ts", "۲۰۰ با پایگاه دادهٔ واقعی؛ ۵۰۳ صادقانه با پروب خراب؛ بدون هیچ ایمیل/شناسه در payload", "۲"],
  ],
  [34, 54, 12]
));

// ۶. استقرار
body.push(h1("۶. استقرار عملیاتی با شواهد گردش‌کار"));
body.push(para("انتشار با کامیت 911868d انجام شد (آداپتور جست‌وجو، سرویس، دو مسیر API جدید، فیلد افزودنی GET، UI، سه فایل تست، README و .env.example). دیپلوی با فراخوانی workflow_dispatch روی گردش‌کار رسمی deploy.yml انجام شد؛ run 46846437183 با نتیجهٔ success و هر ده مرحلهٔ سبز به پایان رسید. فاز D هیچ تغییری در طرح پایگاه داده ندارد؛ مهاجرت‌های موجود با وضعیت «قبلاً اعمال‌شده» رد شدند و «migration: OK» ثبت شد — دقیقاً رفتار مورد انتظار و بدون هیچ ریسکی برای داده‌های عملیاتی."));

// ۷. E2E معتبرشده
body.push(h1("۷. E2E معتبرشده روی محیط عملیاتی — دیپلوی فاز D"));
body.push(para("با مجوز پیشین شما برای حساب‌های آزمایشی، جریان پذیرش کامل ۴۰چک (e2e-api-flow.mjs) روی نسخهٔ مستقر جدید اجرا شد: ثبت‌نام و نشست، امتیازدهی نسخهٔ ۲، رادار فرصت‌ها، قرارداد مالی شش‌گانه و تسویه، دروازه‌بان، جلسهٔ تمرکز با زمان واقعی، برنامهٔ روزانه، گزارش، پشتیبان‌گیری و بازیابی، خروج/ورود مجدد، جداسازی IDOR با کاربر دوم و هدرهای امنیتی — نتیجه: ۴۰ از ۴۰ پاس. سپس smoke اختصاصی فاز C (هفت چک احرازشده) روی همان دیپلوی کامل پاس شد تا عمیق‌سازی تمرکز و مالی هم روی نسخهٔ جدید تأیید شود. مسیرهای فاز D هم روی دامنهٔ زنده راستی‌آزمایی شدند: سلامت با پاسخ واقعی ۲۰۰، مسیر جست‌وجو با ۴۰۱ بدون نشست و پاسخ صادقانهٔ unconfigured با نشست واقعی."));
body.push(tableTitle("جدول ۳ — شواهد عملیاتی روی دیپلوی 911868d (2026-12-02)"));
body.push(makeTable(
  ["بررسی", "روش", "نتیجه", "وضعیت"],
  [
    ["GET /api/health", "curl روی دامنهٔ زنده", "200 — ok:true، db:\"ok\"، checkedAt واقعی", "برقرار"],
    ["GET / بدون نشست", "curl روی دامنهٔ زنده", "307 ریدایرکت به /login", "برقرار"],
    ["GET /login", "curl روی دامنهٔ زنده", "200 با RTL و فونت وزیرمتن", "برقرار"],
    ["GET /api/focus و /api/auth/me بدون نشست", "curl روی دامنهٔ زنده", "401 برای هر دو", "برقرار"],
    ["GET /api/opportunities/search بدون نشست", "curl روی دامنهٔ زنده", "401 — گارد احراز هویت فعال", "برقرار"],
    ["GET /api/opportunities/search با نشست واقعی", "curl با کوکی نشست حساب آزمایشی", "200 با status:\"unconfigured\" و پیام فارسی و صفر نتیجه", "صادقانه"],
    ["جریان پذیرش کامل ۴۰چک", "e2e-api-flow.mjs روی دامنهٔ زنده", "۴۰/۴۰ پاس؛ حساب‌های واقعی جدید ساخته شد", "برقرار"],
    ["smoke احرازشدهٔ فاز C (۷چک)", "smoke-phase-c.mjs با حساب آزمایشی", "۷/۷ پاس", "برقرار"],
  ],
  [26, 24, 34, 16]
));
body.push(para("حساب‌های آزمایشی جدید این نشست: e2e-1796202054244@focusos.test و other-1796202054244@focusos.test — ساخته‌شده از جریان واقعی ثبت‌نام، جداسازی‌شان در جریان ۴۰چک اثبات شد و در صورت درخواست شما دستور حذف امن‌شان ارائه می‌شود. مجموع حساب‌های آزمایشی موجود در پایگاه دادهٔ عملیاتی اکنون چهار ردیف کاربر است (دو ردیف نشست 2026-12-01 و دو ردیف این نشست)؛ هیچ اشتراکی با داده‌های شما ندارند.", { before: 140 }));

// ۸. واقعهٔ عملیاتی
body.push(h1("۸. واقعهٔ عملیاتی شفاف — بازیابی هم‌ترازی مخزن پس از بازیافت محیط"));
body.push(para("در آغاز این نشست، ممیزی روتین وضعیت مخزن نشان داد که کامیت گزارش فاز C (aa7c758) در تاریخچهٔ گیت محلی موجود نیست در حالی که روی origin/main سالم منتشر شده بود — محیط اجرا بین دو نشست بازیافت شده و تصویر بازگردانده‌شده به وضعیتی قدیمی‌تر برمی‌گشت که فایل‌های کارشدهٔ آن کامیت در درخت کاری به‌صورت تغییرات نانوشته دیده می‌شدند. بازسازی بدون هیچ اتلافی انجام شد: fetch از ریموت، مقایسهٔ بایت‌به‌بایت هر فایل بین درخت کاری و کامیت ریموت (همگی IDENTICAL)، حذف امن نسخه‌های تکراری untracked و ادغام سریعِ فقط-افزودنی (ff-only) تا HEAD محلی دوباره aa7c758 شد."));
body.push(para("دو درس ثبت شد. نخست: مرجع حقیقت، ریموت GitHub است — هر ادعای «پوش شده» با API راستی‌آزمایی می‌شود و بود. دوم: هیچ عملیات بازسازی بدون مقایسهٔ محتوا انجام نشد؛ هیچ فایلی بازنویسی یا overwrite نشد مگر پس از اثبات یکسانی بایت‌به‌بایت. سپس تغییرات فاز D روی این پایهٔ هم‌تراز کامیت و منتشر شد (911868d)."));

// ۹. محدودیت‌ها
body.push(h1("۹. محدودیت‌های صادقانه"));
body.push(para("سه محدودیت پنهان نشده است. نخست: سرویس جست‌وجو در عملیات پیکربندی نشده است — فعال‌سازی نیازمند کلید واقعی شماست (سرویس سازگار با Brave Search API) و تا آن زمان، UI صادقانه غیرفعال می‌ماند؛ مسیر واقعی آداپتور با تست‌های تزریق‌شدهٔ fetch اثبات شده، نه با فراخوانی زندهٔ بدون کلید — فراخوانی زندهٔ جعلی برای «سبز شدن» انجام نشد و نخواهد شد. دوم: payload سلامت عمداً بدون نسخهٔ نرم‌افزار است تا اثر انگشت استقرار ندهد؛ شناسهٔ نسخه از کنسول Workers یا تاریخچهٔ workflow قابل استخراج است. سوم: مانیتورینگ خارجی (مانند uptime مبتنی بر این endpoint) باید نرخ پایش معقول داشته باشد، چون هر فراخوانی یک پروب واقعی به پایگاه داده می‌زند."));
body.push(tableTitle("جدول ۴ — آنچه عمداً انجام نشد و چرا"));
body.push(makeTable(
  ["اقدام", "دلیل", "وضعیت"],
  [
    ["فراخوانی زندهٔ جست‌وجو روی عملیات", "کلید سرویس در اختیار نیست؛ شبیه‌سازی نتیجه یعنی جعل منبع", "مسیر واقعی با تست تزریق‌شده اثبات شده؛ با Secret شما زنده می‌شود"],
    ["افزودن نسخه/متادیتا به payload سلامت", "اثر انگشت استقرار برای پایش بیرونی", "مینیمم: ok/service/db/checkedAt"],
    ["ذخیرهٔ پرس‌وجوهای جست‌وجو یا ثبت خودکار نتایج", "حریم خصوصی + صادقگی محصول", "پرس‌وجو ذخیره نمی‌شود؛ ثبت فقط با تأیید کاربر"],
  ],
  [30, 38, 32]
));

// ۱۰. گام‌های بعدی
body.push(h1("۱۰. گام‌های پیشنهادی پس از فاز D"));
body.push(tableTitle("جدول ۵ — گام‌های پیشنهادی پس از فاز D"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["فعال‌سازی جست‌وجوی واقعی رادار فرصت‌ها", "کلید سرویس جست‌وجو از شما + دو Secret روی Worker", "کارت جست‌وجو در UI فعال می‌شود؛ نتایج واقعی به‌عنوان پیش‌نویس می‌آیند"],
    ["فاز E طبق برنامهٔ تکامل محصول", "دستور «فاز E» از سوی شما", "پیشرفت نقشهٔ راه با همان قواعد: اول ممیزی، بدون بازنویسی کد سالم، بدون ماک"],
    ["حذف حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی", "درخواست شما (دستور حذف ارائه می‌شود)", "پاک‌سازی کامل چهار کاربر آزمون با رعایت روابط کلید خارجی"],
  ],
  [34, 30, 36]
));
body.push(para("جمع‌بندی: فاز D طبق دامنهٔ بازسازی‌شده و مستندشدهٔ خودش کامل شد — نقطهٔ پایانی سلامت واقعی با ۵۰۳ صادقانه، آداپتور جست‌وجوی وب واقعی Secret-محور با صادقگی کامل محصول، ۲۴۶ تست سبز، استقرار با شواهد گردش‌کار، و راستی‌آزمایی کامل روی دامنهٔ زنده. همهٔ دروازه‌های صادقگی — بدون ماک، بدون فیک، بدون درصد ساختگی، شکست نمی‌پوشد — در این فاز هم رعایت شد.", { before: 140 }));

// ══════════════════════════════ DOCUMENT ══════════════════════════════
const doc = new Document({
  styles: {
    default: {
      document: {
        run: { font: FONT, size: 24, color: P.body },
        paragraph: { spacing: { line: 312 } },
      },
      heading1: {
        run: { font: FONT, size: 30, bold: true, color: P.primary },
        paragraph: { spacing: { before: 360, after: 160 } },
      },
      heading2: {
        run: { font: FONT, size: 26, bold: true, color: P.primary },
        paragraph: { spacing: { before: 240, after: 120 } },
      },
    },
  },
  sections: [
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        palette: P,
        title: "گزارش تحویل فاز D — FocusOS",
        subtitle: "نقطهٔ پایانی سلامت واقعی و جست‌وجوی وب Secret-محور رادار فرصت‌ها — با شواهد عملیاتی روی دامنهٔ زنده",
        englishLabel: "PHASE D - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD 911868d روی origin/main",
          "نسخهٔ عملیاتی: استقرار run 46846437183 روی Cloudflare Workers",
          "تاریخ گزارش: 2026-12-02",
          "نتیجه: انجام‌شده — ۲۴۶/۲۴۶ تست، E2E عملیاتی ۴۰/۴۰، smoke ۷/۷، سلامت 200",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase D Delivery Report",
      }),
    },
    {
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, bottom: 1440, left: 1417, right: 1701 },
          pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            bidirectional: true, alignment: AlignmentType.RIGHT,
            border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: "C9D4CE", space: 4 } },
            spacing: { after: 0 },
            children: [fa("FocusOS — گزارش تحویل فاز D", { size: 18, color: "808080" })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "808080", font: FONT })],
          })],
        }),
      },
      children: body,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  const out = "/home/z/my-project/download/FocusOS-Phase-D-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
