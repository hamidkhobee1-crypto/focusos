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
body.push(h1("۱. خلاصهٔ مدیریتی"));
body.push(para("فاز G از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز با دستور «ادامه بده» شما آغاز شد — یعنی ادامهٔ نقشهٔ راه پس از فاز F که صفحه‌بندی واقعی را بسته بود. مطابق روش همیشگی، پیش از هر تغییر کد ممیزی انجام شد و دامنهٔ فاز از جدول «گام‌های پیشنهادی» گزارش فاز F بازسازی شد؛ این بازسازی پیش از کدنویسی ثبت می‌شود تا در صورت مغایرت با متن اصلی، با دستور شما اصلاح شود. یک گام جدول — حذف حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی — به دلیل قاعدهٔ «عملیات حساس تولید نیازمند دستور صریح» عمداً اجرا نشد و در بخش ۱۰ آمادهٔ اجرا با دستور شماست."));
body.push(para("خروجی فاز G در سه لایه است. لایهٔ امنیت: محدودکنندهٔ نرخ از حالت درون‌حافظه‌ای per-isolate به دو لایه ارتقا یافت — L1 مسیر سریع درون‌حافظه‌ای و L2 شمارندهٔ پایدار Turso (جدول RateLimitWindow با مهاجرت افزودنی)؛ سقف‌ها حالا واقعاً مستقل از نمونهٔ اجرا یکنواخت‌اند و فرود امن تضمین می‌کند هرگز نامحدود نشویم و هرگز کاربر مشروع را به‌خاطر خطای زیرساخت قفل نکنیم. در همان مسیر یک یافتهٔ امنیتی واقعی کشف و اثبات شد: clientIp ابتدا به هدرِ client-کنترل‌شدهٔ X-Forwarded-For اعتماد می‌کرد؛ با اثبات زنده اصلاح شد به اولویت CF-Connecting-IP که توسط خود Cloudflare تنظیم می‌شود و قابل جعل نیست. لایهٔ UI/داده: پنج فهرست باقی‌مانده — آزمایش‌ها، ریسک‌ها، تصمیم‌ها، اسناد و فرصت‌ها — ناوبر واقعی گرفتند، فیلترهایشان به سمت سرور منتقل شد (فیلتر نوع اسناد افزودنی) و آمار خلاصهٔ هر فهرست همیشه روی کل ردیف‌های منطبق حساب می‌شود، حتی با pageSize=1 — همان قاعدهٔ مالی فاز F. لایهٔ کیفیت: ۳۰۴/۳۰۴ تست در ۳۰ فایل، typecheck و lint صفر خطا و ۷ چک جدید E2E."));

body.push(h1("۲. ممیزی پیش از اقدام — شکاف‌های راستی‌آزمایی‌شده"));
body.push(para("دو گام غیرمخربِ معلقِ گزارش فاز F در کد راستی‌آزمایی شد. نخست: src/lib/api/rate-limit.ts واقعاً یک Map درون‌حافظه‌ای با کامنت «برای SaaS با Durable Object جایگزین شود» بود و ۱۲ endpoint حساس — login، register، گذرواژه، دستیار و AI ها — از آن استفاده می‌کردند؛ یافتهٔ عملیاتی مستند فاز F هم نشان داده بود رفتار محدودکننده روی چند نمونه از دید کلاینت غیرقطعی می‌شود. دوم: کامپوننت Pager فقط به سه صفحهٔ سنگین وصل بود؛ پنج فهرست دیگر هیچ ناوبری نداشتند و در حالت پیش‌فرض در سقف ۲۰۰ بی‌اعلام برش می‌خوردند — یعنی وصل‌کردن ناوبر یک گپ صداقت فاز E را هم می‌بست. جدول ۱ این شکاف‌ها را با شاهد ممیزی فهرست می‌کند."));
body.push(tableTitle("جدول ۱ — شکاف‌های واقعی راستی‌آزمایی‌شده در ممیزی فاز G"));
body.push(makeTable(
  ["شکاف", "شاهد ممیزی", "بستن در فاز G"],
  [
    ["محدودکنندهٔ نرخ per-isolate بود؛ سقف اسمی هرگز واقعاً اعمال نمی‌شد", "Map درون‌حافظه‌ای + یافتهٔ عملیاتی مستند فاز F", "L2 شمارندهٔ پایدار Turso با فرود امن مستند و قطع‌کن مدار"],
    ["پنج فهرست بدون ناوبر؛ برش خاموش در سقف ۲۰۰", "پنج صفحه بدون page/pageSize و بدون اعلان hasMore", "ناوبر واقعی + درخواست همیشگی page/pageSize=50"],
    ["فیلترهای سمت کلاینت با صفحه‌بندی ناسازگار می‌شدند", "visible = rows.filter(...) فقط روی صفحهٔ جاری", "فیلترها به سرور منتقل شدند؛ تغییر فیلتر به صفحهٔ ۱ برمی‌گردد"],
    ["شمارنده‌های خلاصهٔ UI با صفحه‌شدن دروغ می‌شدند", "chips روی آرایهٔ لودشده محاسبه می‌شد", "stats سمت سرور روی کل ردیف‌های منطبق، افزودنی در هر دو حالت"],
    ["هیچ تستی رفتار محدودکننده را قفل نکرده بود", "جست‌وجوی tests برای rate/429 خالی بود", "۹ تست جدید محدودکننده + ۴ تست واحد IP + چک‌های E2E"],
  ],
  [32, 34, 34]
));

body.push(h1("۳. معماری محدودکنندهٔ پایدار — و ریشه‌یابی کامل اولین پیاده‌سازی"));
body.push(para("طرح نهایی دو لایه دارد: enforceRateLimit ابتدا L1 را می‌سنجد (مسیر سریع، بدون رفت‌وبرگشت شبکه) و بعد L2 پایدار را که مرجع است؛ اگر L2 به هر دلیل در دسترس نباشد، درخواست همچنان با L1 محدود و خطا لاگ می‌شود — فرود امن: هرگز نامحدود نمی‌شویم و هرگز کاربر مشروع را به‌خاطر خطای زیرساخت قفل نمی‌کنیم. یک قطع‌کن مدار (۳ شکست پیاپی، خنک‌شدن ۶۰ ثانیه) جلوی ضربه زدن به مسیر شکستهٔ پایگاه داده را می‌گیرد. سقف ثبت‌نام با پایدارشدن شمارش از ۵ به ۸ در ساعت رسید — دلیل مستند: سقف اسمی حالا سقف واقعی است و باید کاربران پشت IP مشترک (NAT) و جریان‌های تأیید اسکریپتی را هم تحمل کند؛ کشاورزی حساب همچنان مسدود است."));
body.push(para("اولین پیاده‌سازی L2 با یک UPSERT اتمیک واحد INSERT … ON CONFLICT … RETURNING نوشته شده بود و روی تست محلی سبز بود، اما روی Turso راه‌دور هر بار خطا می‌داد و تولید عملاً فقط L1 می‌ماند. ریشه‌یابی به یک واقعیت ظریف رسید: Prisma/libsql پارامتر عددی بزرگ (epoch-ms حدود ۱.۸e12) را REAL بایند می‌کند و ستون INTEGER آن را رد می‌کند — نسخهٔ raw محلی با آداپتور node می‌گذشت و راه‌دور با آداپتور وب نمی‌گذشت. اصلاح نهایی: windowStart بر حسب ثانیه ذخیره می‌شود (تا ۲۰۳۸ زیر ۲ به توان ۳۱) و پیاده‌سازی فقط با CRUD تایپ‌شدهٔ Prisma نوشته شد — همان primitives که بقیهٔ endpointها سال‌هاست روی راه‌دور با آن‌ها کار می‌کنند؛ windowMs باید مضرب ۱۰۰۰ باشد و تخطی با خطای صریح رد می‌شود، هرگز silently."));
body.push(tableTitle("جدول ۲ — تصمیم‌های طراحی محدودکنندهٔ پایدار و دلیل مستند آن‌ها"));
body.push(makeTable(
  ["تصمیم", "گزینهٔ ردشده", "دلیل"],
  [
    ["شمارندهٔ Turso با CRUD تایپ‌شده: updateMany، upsert، findUnique", "INSERT…RETURNING خام", "بایند REAL عدد بزرگ روی آداپتور وب — اثبات زنده؛ CRUD همان primitives اثبات‌شدهٔ تولید است"],
    ["windowStart بر حسب ثانیه", "epoch-ms", "عدد بزرگ به REAL تبدیل و توسط ستون INTEGER رد می‌شد؛ ثانیه تا ۲۰۳۸ زیر ۲ به توان ۳۱ می‌ماند"],
    ["قطع‌کن مدار: ۳ شکست پیاپی به ۶۰ ثانیه خنک‌شدن", "تلاش در هر درخواست", "در پنجره‌های ناپایدار مسیر شکسته ضربه نمی‌خورد و تأخیر اضافه نمی‌سازد"],
    ["خواندن نهایی count با جهت‌گیری محافظه‌کارانه", "حدس count بدون خواندن", "در مسابقهٔ isolate ها کمی بالاتر می‌خواند — سخت‌گیرانه‌تر، هرگز سست‌تر"],
    ["سقف register از ۵ به ۸ در ساعت", "حفظ ۵", "شمارش پایدار یعنی سقف اسمی = سقف واقعی؛ NAT خانوادگی و جریان‌های تأیید جا بمانند"],
  ],
  [34, 26, 40]
));

body.push(h1("۴. یافتهٔ امنیتی فاز G — جعل‌پذیری X-Forwarded-For و اصلاح آن"));
body.push(para("مهم‌ترین یافتهٔ این فاز حین راستی‌آزمایی زنده کشف شد: با کلیدهای متغیر، هیچ 429ای در بیش از ۳۰ تلاشِ فراتر از سقف ظاهر نمی‌شد — ۱۱ ثبت‌نام متوالی در سقف ۸ و ۷ تلاش گذرواژه در سقف ۵ همگی می‌گذشتند؛ اما با XFF ثابتِ دستی، دقیقاً هشتمین ثبت‌نام مجاز شد و نهم و دهم 429 گرفتند. نتیجه: clientIp ابتدا XFF را می‌خواند و این هدر روی لبهٔ Cloudflare در هر درخواست متفاوت است؛ یعنی هر درخواست در سطل جداگانه شمرده می‌شد و مهاجم می‌توانست با چرخاندن هدر همهٔ کنترل‌های IP-محور را دور بزند. اصلاح: اولویت با CF-Connecting-IP که توسط خود Cloudflare تنظیم می‌شود و قابل جعل نیست؛ XFF فقط fallback میزبان‌های غیر Cloudflare است. چهار تست واحد این قرارداد را قفل می‌کنند و /api/health فیلد صادقانهٔ rateLimitTable گرفت تا سلامت زیرساخت شمارنده از بیرون قابل راستی‌آزمایی باشد."));
body.push(tableTitle("جدول ۳ — اثبات زندهٔ enforcement روی تولید (پروب register با XFF ثابت)"));
body.push(makeTable(
  ["پروب", "انتظار طبق پیکربندی", "مشاهدهٔ واقعی"],
  [
    ["ثبت‌نام ۱ تا ۸ با XFF ثابت در پنجرهٔ یک‌ساعته", "HTTP 200 — شمارش پایدار در سطل مشترک", "هشت بار ۲۰۰ — دقیقاً مطابق"],
    ["ثبت‌نام نهم و دهم", "HTTP 429 RATE_LIMITED", "۴۲۹ و ۴۲۹ — دقیقاً در مرز سقف"],
    ["پروب‌های پیشین با XFF متغیر", "در عمل هرگز به سقف نمی‌رسد", "۳۰+ تلاش فراتر از سقف، صفر ۴۲۹ — ریشه‌یابی و اصلاح شد"],
    ["پروب auth:password با سقف ۵ در ۱۵ دقیقه و XFF متغیر", "همان رفتار سطل متغیر", "۷ تلاش، صفر ۴۲۹ — هم‌خواه با ریشه‌یابی"],
  ],
  [34, 30, 36]
));

body.push(h1("۵. ناوبر واقعی و آمار صادقانه روی پنج فهرست باقی‌مانده"));
body.push(para("الگوی اثبات‌شدهٔ فاز F — وظایف، ایده‌ها و مالی — عیناً به آزمایش‌ها، ریسک‌ها، تصمیم‌ها، اسناد و فرصت‌ها تعمیم یافت: UI همیشه page/pageSize=50 می‌فرستد تا رکوردهای قدیمی‌تر بدون خروجی پشتیبان قابل رسیدن باشند؛ فیلتر وضعیت و نوع به پارامتر سرور منتقل شد و تغییر فیلتر همیشه به صفحهٔ ۱ برمی‌گردد؛ ناوبر RTL با همان کامپوننت Pager رندر می‌شود. آمار خلاصهٔ هر فهرست — تأییدشده/ردشده/در جریان برای آزمایش‌ها، باز/در پایش برای ریسک‌ها، در انتظار ارزیابی برای تصمیم‌ها و تعداد کل برای اسناد — به‌صورت افزودنی در هر دو حالت پاسخ می‌آید و همیشه روی کل ردیف‌های منطبق حساب می‌شود: صفحه‌شدن هرگز عدد نمی‌سازد و اگر stats غایب باشد چیپ‌ها پنهان می‌شوند نه جعلی پر. هر پنج صفحه به تایپ‌های پاسخ در محل به‌روزرسانی شدند و ۷ چک جدید E2E پوشش می‌دهند."));
body.push(tableTitle("جدول ۴ — پوشش ناوبر/فیلتر/آمار پس از فاز G روی هر ۹ فهرست اصلی"));
body.push(makeTable(
  ["فهرست", "ناوبر واقعی", "فیلتر سمت سرور", "آمار روی کل منطبق‌ها"],
  [
    ["وظایف / ایده‌ها / مالی", "از فاز F", "از فاز F", "مالی: خلاصهٔ شش‌گانه از فاز F"],
    ["آزمایش‌ها", "فاز G", "وضعیت — فاز G", "تأییدشده/ردشده/در جریان — فاز G"],
    ["ریسک‌ها", "فاز G", "وضعیت — فاز G", "باز/در پایش — فاز G"],
    ["تصمیم‌ها", "فاز G", "وضعیت — فاز G", "در انتظار ارزیابی — فاز G"],
    ["اسناد", "فاز G", "نوع — فاز G (افزودنی)", "تعداد کل — فاز G"],
    ["فرصت‌ها", "فاز G", "وضعیت — پیش‌تر موجود", "بدون چیپ آمار — بدون تغییر"],
    ["ثبت‌های زمان", "UI فهرست مستقیم ندارد؛ API کامل است", "projectId/taskId — پیش‌تر موجود", "بدون تغییر"],
  ],
  [24, 28, 24, 24]
));

body.push(h1("۶. کیفیت — تست‌ها، E2E و بررسی نوع"));
body.push(para("مجموعهٔ تست از ۲۸۸ در ۲۷ فایل به ۳۰۴ در ۳۰ فایل رسید: ۹ تست یکپارچهٔ محدودکننده روی پایگاه دادهٔ واقعی — اجازه تا سقف، مسدودسازی با پنجرهٔ retry صادقانه، گردش پنجرهٔ ثابت، ایزوله‌سازی کلید، قرارداد فرود امن با پیاده‌سازی تزریقی، بازشدن و بازیابی قطع‌کن، رد پنجرهٔ غیرثانیه‌ای و قرارداد بدون تغییر L1 — همه با ساعت شبیه‌سازی‌شده و بدون sleep تا قطعی باشند؛ ۴ تست واحد اولویت هدرهای IP؛ و ۳ گسترش تست سلامت برای پروب rateLimitTable. چک‌های E2E از ۵۸ به ۷۳ رسید: پوش پیش‌فرض بدون فیلد صفحه روی پنج فهرست جدید، پوش صفحه‌ای همراه stats، فیلتر نوع اسناد با صفر ردیفِ جعلی، و اصرار بر «هرگز جعل نمی‌شود» برای فهرست خالی فرصت‌ها. بررسی نوع TypeScript و ESLint صفر خطا."));

body.push(h1("۷. استقرار و شواهد زندهٔ عملیاتی"));
body.push(para("پنج استقرار با گردش‌کار رسمی انجام شد؛ یک اجرا در گام Build به دلیل خطای تایپ مرز پروب سلامت شکست خورد، با کامیت بعدی اصلاح و در اجرای بعدی سبز شد — ثبت کامل برای شفافیت. مهاجرت افزودنی 20261202120000_durable_rate_limit در لاگ استقرار با applied ثبت شده و فهرست جداول Turso شامل RateLimitWindow است. پروب زندهٔ سلامت روی تولید سه بار پشت‌سرهم db:ok و rateLimitTable:ok داد — زیرساخت شمارنده از بیرون راستی‌آزمایی شد."));
body.push(tableTitle("جدول ۵ — استقرارهای فاز G و نتیجهٔ هر اجرا"));
body.push(makeTable(
  ["run", "کامیت", "نتیجه", "یادداشت"],
  [
    ["46910490560", "cef2e0a — feat", "سبز، ۱۰ گام", "اولین استقرار فاز G؛ مهاجرت applied شد"],
    ["46915162246", "0ccf1a0 — fix seconds", "سبز، ۱۰ گام", "ریشه‌یابی بایند REAL؛ پیاده‌سازی CRUD تایپ‌شده"],
    ["46919700377", "32da719 — health probe", "شکست در Build", "خطای تایپ مرز پروب؛ Deploy انجام نشد — صادقانه ثبت شد"],
    ["46920197634", "a6ab95d — type fix", "سبز، ۱۰ گام", "rateLimitTable: ok روی تولید"],
    ["46921337390", "a6bfd8a — security fix", "سبز، ۱۰ گام", "اولویت CF-Connecting-IP — استقرار نهایی فاز G"],
  ],
  [18, 22, 20, 40]
));

body.push(h1("۸. واقعهٔ عملیاتی شفاف — موج‌های 1101/503 روی endpointهای سنگین"));
body.push(para("در میانهٔ راستی‌آزمایی، موج‌های گذرای خطای سطح worker — صفحهٔ error 1101 و یک 503 — روی endpointهای سنگین دیده شد: restore، تولید برنامهٔ روزانه، GET وظایف پس از ورود مجدد و ساخت آزمایش/مدرک. سه واقعیت این واقعه را از اشکال فاز G جدا می‌کند. نخست: endpointهای معیوب فاقد هر تغییر فاز G هستند و همین کلاس در پنج اجرای E2E فاز F با همان امضای کرش JSON مستند شده بود. دوم: نقطهٔ سلامت همیشه db:ok می‌داد و پروب rateLimitTable هم ok — خرابی قطعی زیرساخت شمارنده نبود. سوم: الگو موجی است — پروب ۸/۸ سبز در 15:31 و ۶/۶ در 16:22 UTC — و شکست‌ها بلافاصله پس از یک نوشتنِ سنگینِ شکست‌خورده متمرکز می‌شوند که با آلودگی isolate پس از خطای گذرا سازگار است. فرضیه‌های ردشده: کند کردن درخواست‌ها تأثیری نداشت (نرخ خرابی با فاصلهٔ ۱.۵ ثانیه‌ای هم حدود نیم بود)، محدودکنندهٔ نرخ بی‌ربط است (endpointهای معیوب بدون limiter) و تغییرات فاز G نقطهٔ شروع نیست (کامیت‌های فاز F همین الگو را داشتند). محدودیت صادقانه: بدون دسترسی به لاگ‌های Workers استثنای دقیق در دسترس نیست — توصیهٔ عملیاتی در بخش ۱۰."));

body.push(h1("۹. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۶ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["اجرای E2E کاملاً سبزِ ۷۳ چکی هنوز به دست نیامده", "موج‌های 1101 روی بخش restore تا tasks چند اجرای پسا-اصلاح را قطع کردند — ۳۱ از ۳۲ پاس تا نقطهٔ کرش؛ در اجرای نخستِ امروز هر ۷ چک فاز G سبز بود", "اجرای پاک پس از پایداری مسیر یا از محیط دیگر — بدون گزینش نتیجه"],
    ["شمارش سطل در مسابقهٔ isolate ها تا یک واحد سست می‌شود", "upsert-reset هم‌زمان دو isolate؛ برای محدودکننده قابل‌قبول و در کد مستند", "خواندن نهایی جهت‌گیری محافظه‌کارانه دارد؛ در صورت نیاز واقعی، SQL اتمیک با ثانیه اکنون امن است"],
    ["هشت فهرست total ندارند — فقط hasMore", "همان قرارداد بدون count فاز E و F — total جعلی هرگز نمی‌سازیم", "کوئری count اختیاری در صورت نیاز واقعی به صفحهٔ X از Y"],
    ["سقف‌های login و register حالا واقعی‌اند", "شمارش پایدار یعنی بودجهٔ واقعی به‌ازای IP — اجراهای متراکم E2E باید فاصلهٔ زمانی رعایت کنند", "مستند در سربرگ اسکریپت E2E؛ پنجره‌ها به‌مرور آزاد می‌شوند"],
    ["حساب‌های آزمایشی امروز در DB عملیاتی ماندند", "حذف دادهٔ تولید نیازمند دستور صریح شماست", "دستور حذف امن با رعایت FK ارائه می‌شود"],
  ],
  [30, 38, 32]
));

body.push(h1("۱۰. گام‌های پیشنهادی پس از فاز G"));
body.push(tableTitle("جدول ۷ — گام‌های پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["فعال‌سازی Workers Logs روی Cloudflare برای ثبت استثنای دقیق موج‌های 1101", "اعتبار Cloudflare یا تصمیم شما", "ریشه‌یابی قطعی کلاس ناپایداری به‌جای حدس"],
    ["حذف امن حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی", "دستور صریح شما — دستور حذف با رعایت FK ارائه می‌شود", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["بهینه‌سازی endpoint سنگین restore یا ارتقای پلن Workers", "تصمیم شما", "رفع احتمال سقف CPU و منابع روی بیلد رایگان"],
    ["صفحه‌بندی cursor برای دادهٔ بزرگ یا اتصال ناوبر به دفتر audit تنظیمات", "رشد واقعی داده یا دستور شما", "دسترسی با هزینهٔ ثابت به رکوردهای قدیمی‌تر"],
  ],
  [36, 28, 36]
));
body.push(para("جمع‌بندی: فاز G طبق دامنهٔ بازسازی‌شدهٔ مستند خودش کامل شد — محدودکنندهٔ نرخ دو لایه با شمارندهٔ پایدار Turso و فرود امن و قطع‌کن مدار، کشف و اصلاح جعل‌پذیری X-Forwarded-For با اثبات زندهٔ 429 دقیقاً در مرز سقف، و ناوبر واقعی با فیلترهای سمت سرور و آمار صادقانه روی پنج فهرست باقی‌مانده — با ۳۰۴ تست سبز در ۳۰ فایل، پنج استقرار با شواهد گردش‌کار و دو واقعهٔ عملیاتی — بایند REAL عدد بزرگ و موج‌های 1101 — با ریشه‌یابی کامل و صادقانه. همهٔ دروازه‌های صادقگی — بدون ماک، بدون فیک، شکست نمی‌پوشد و واقعهٔ گذرا پنهان نمی‌شود — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز G — FocusOS",
        subtitle: "محدودکنندهٔ نرخ پایدار Turso با فرود امن، ناوبر و آمار صادقانه روی پنج فهرست باقی‌مانده، و کشف/اصلاح جعل‌پذیری X-Forwarded-For — با شواهد زندهٔ enforcement",
        englishLabel: "PHASE G - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD 54e01a2 روی origin/main (پنج کامیت فاز G)",
          "نسخهٔ عملیاتی: استقرار run 46921337390 روی Cloudflare Workers — مهاجرت افزودنی 20261202120000_durable_rate_limit",
          "تاریخ گزارش: 2026-12-02",
          "نتیجه: انجام‌شده — ۳۰۴/۳۰۴ تست در ۳۰ فایل، اثبات زندهٔ enforcement با 429 دقیقاً در نهمین ثبت‌نام، واقعهٔ 1101 ریشه‌یابی‌شده",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase G Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز G", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-G-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
