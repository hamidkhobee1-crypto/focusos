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
body.push(para("فاز C از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز دو دستور از شما داشت: نخست اجرای «فاز C» با محدودهٔ تعریف‌شدهٔ گزارش فاز B یعنی عمیق‌سازی Focus Mode و تکمیل UI مالی شش‌گانه، و دوم مجوز ساخت حساب آزمایشی در پایگاه دادهٔ عملیاتی برای اجرای آزمون E2E معتبرشده — همان اقدام معلقی که در گزارش فاز B صادقانه ثبت شده بود و طبق قاعدهٔ «عملیات حساس نیازمند تأیید کاربر» بدون اجازهٔ شما انجام نمی‌شد. هر دو اجرا شد و این گزارش هر مرحله را با شواهد واقعی مستند می‌کند."));
body.push(para("خروجی فاز C در سه لایه است. لایهٔ کد: صفحهٔ تمرکز اکنون آمار واقعی امروز و هفته، تاریخچهٔ هشت جلسهٔ اخیر با زمان واقعی و نتیجهٔ ثبت‌شده، و هشدار صادقانهٔ عبور از زمان برنامه‌ریزی‌شده را نشان می‌دهد؛ صفحهٔ مالی اکنون فیلتر نوع رقم (واقعی/برآوردی/بالقوه)، ویرایش کامل تراکنش و عملیات «تسویه» برای در انتظار دریافت‌ها با تأیید صریح دارد. لایهٔ کیفیت: ۱۱ تست یکپارچهٔ جدید روی پایگاه دادهٔ واقعی افزوده شد و مجموع تست‌ها به ۲۳۳ در ۱۹ فایل رسید با بررسی نوع و لینت صفر خطا. لایهٔ عملیات: نسخهٔ جدید از گردش‌کار رسمی روی Cloudflare Workers مستقر شد و چرخهٔ پذیرش کامل ۴۰چک با حساب آزمایشی واقعی روی دامنهٔ زنده اجرا و به‌طور کامل پاس شد."));
body.push(para("یک نکتهٔ صادقانه که پنهان نشده است: در نخستین اجرای smoke اختصاصی فاز C، یک چک از هفت چک شکست خورد. بررسی کد محاسبهٔ مالی نشان داد رفتار محصول دقیقاً طبق قرارداد مستند شش‌گانه است (ردیف «برآوردی» در هر وضعیتی هرگز وارد سبد دریافت‌شده نمی‌شود) و اشتباه از سناریوی تست بود که ردیف برآوردی را تسویه کرده بود؛ سناریو اصلاح شد و اجرای مجدد همهٔ هفت چک را پاس کرد. این روایت کامل — شکست، بررسی، اصلاح سناریو نه خم‌کردن کد — در بخش ۷ مستند است."));

// ۲. دامنه و روش
body.push(h1("۲. ممیزی پیش از اقدام — قاعدهٔ «اول ممیزی»"));
body.push(para("پیش از هر تغییر کد، وضعیت مخزن با شواهد بررسی شد. فاز B در نشست پیشین کامل و با کامیت a182c3f منتشر شده بود و HEAD محلی با origin/main هم‌تراز بود. درخت کاری ۳۹ فایل با تغییر نشان می‌داد که بررسی دقیق نشان داد تمام آن‌ها صرفاً تغییر مجوز فایل است (۶۴۴ به ۷۵۵) با صفر خط محتوایی — از جمله دو migration اعمال‌شده روی پایگاه دادهٔ عملیاتی که محتوایشان دست‌نخورده بود؛ این نویز شناخته‌شدهٔ محیط اجرا با نرمال‌سازی مجوزها به صفر رسید. اعتبار توکن گیت‌هاب پیش از هر عملیات انتشار با فراخوانی API آزموده شد (پاسخ ۲۰۰)."));
body.push(para("سپس ممیزی کد دو حوزهٔ هدف را دقیق خواند و شکاف‌های واقعی — نه حدسی — استخراج شد. در حوزهٔ تمرکز: مسیر GET /api/focus فقط جلسهٔ فعال را برمی‌گرداند؛ آمار امروز/هفته، تاریخچهٔ جلسات و نتیجهٔ ثبت‌شدهٔ جلسات گذشته (که در پایگاه داده ذخیره می‌شود) هیچ‌جا نمایش داده نمی‌شد. در حوزهٔ مالی: لایهٔ API فیلتر kind و ویرایش با PATCH را از قبل کامل داشت، اما UI هیچ‌کدام را در معرض نگذاشته بود و تراکنش «در انتظار» فقط با ویرایش دستی قابل تسویه نبود. بر این اساس محدودهٔ فاز C دقیقاً روی همین شکاف‌ها بسته شد و هیچ بازنویسی روی کد سالم انجام نشد؛ تغییر API فقط «افزودنی» بود تا سازگاری به‌روز حفظ شود."));

// ۳. تحویل‌دادنی ۱
body.push(h1("۳. تحویل‌دادنی ۱ — Focus Mode عمیق‌شده: آمار واقعی و تاریخچهٔ جلسات"));
body.push(para("سرویس تمرکز تابع جدید focusOverview را گرفت که همهٔ اعدادش از رکوردهای واقعی خود کاربر می‌آید — هیچ عددی تولید نمی‌شود. تعریف پنجره‌های زمانی عیناً همان تعریف ماژول گزارش‌ها است: روز کاری با منطقهٔ زمانی کاربر (پیش‌فرض Asia/Tehran) و هفتهٔ شنبه‌محور ایرانی؛ نتیجه این‌که عدد «تمرکز امروز» در صفحهٔ تمرکز، داشبورد و گزارش هفتگی همیشه یکی است و هیچ نسخهٔ دوم از تعریف ساخته نشد. دقیقه‌های جلسهٔ تکمیل‌شده با همان فرمول گردکردن stopFocus محاسبه می‌شود تا با TimeEntry ثبت‌شده منطبق بماند."));
body.push(bullet("چهار کارت آمار واقعی: تمرکز امروز، تمرکز این هفته (از TimeEntry)، جلسات تکمیل‌شدهٔ امروز و جلسات رهاشدهٔ امروز — رهاکرده‌ها با رنگ هشدار، چون رهاکردن هرگز موفقیت حساب نمی‌شود."));
body.push(bullet("جدول «هشت جلسهٔ اخیر»: زمان شروع، وظیفه، زمان برنامه، زمان واقعی، وضعیت و نتیجهٔ ثبت‌شده در پایان جلسه؛ جلسهٔ رهاشده صادقانه «ثبت نشد» می‌خورد و هیچ زمانی نمی‌گیرد؛ جلسهٔ فعال «در حال اجرا» است."));
body.push(bullet("هشدار عبور از برنامه: وقتی زمان واقعی از زمان برنامه‌ریزی‌شده گذشت، پیام صادقانهٔ «بیشتر از برنامه — X دقیقه گذشته» با رنگ کهربایی نمایش داده می‌شود؛ بدون قضاوت یا توقف اجباری، فقط حقیقت."));
body.push(para("مسیر GET /api/focus اکنون سه فیلد برمی‌گرداند: session (عین قرارداد قبلی)، stats و recent — تغییر کاملاً افزودنی است و هر مصرف‌کنندهٔ موجود که فقط session را می‌خواند بدون هیچ تغییری کار می‌کند. پس از پایان جلسه یا رهاکردن، آمار و تاریخچه در همان صفحه بدون اسکلت‌شدن تازه‌سازی می‌شود تا عددی که کاربر می‌بیند با سرور هم‌خوان بماند."));

// ۴. تحویل‌دادنی ۲
body.push(h1("۴. تحویل‌دادنی ۲ — تکمیل UI مالی شش‌گانه: فیلتر نوع رقم، ویرایش و تسویه"));
body.push(para("سه شکاف UI که ممیزی نشان داد در این فاز بسته شد. نخست فیلتر «نوع رقم»: سرور از ابتدا پارامتر kind را می‌پذیرفت اما رابط کاربری فقط نوع و وضعیت را فیلتر می‌کرد؛ اکنون کاربر می‌تواند فقط تراکنش‌های واقعی، برآوردی یا بالقوه را ببیند و شش کارت خلاصه روی همان فیلتر محاسبه می‌شود — مثل قبل، خلاصه از همهٔ ردیف‌های منطبق محاسبه می‌شود نه فقط ۲۰۰ ردیف صفحه."));
body.push(para("دوم «ویرایش تراکنش»: مسیر PATCH /api/finance/[id] از قبل با اعتبارسنجی کامل، کنترل مالکیت و ثبت Audit وجود داشت اما UI فقط حذف داشت؛ اکنون دیالوگ همان فرم ثبت با پیش‌پرکردن فیلدها و ارسال PATCH استفاده می‌شود — هیچ منطق دوم یا مسیر دورزدنی ساخته نشد. سوم و مهم‌تر «تسویه»: تراکنش درآمدیِ در انتظار با دکمهٔ تسویه و دیالوگ تأیید صریح (متن تأکید: فقط وقتی پول واقعاً جابه‌جا شده تسویه کنید) به وضعیت تسویه‌شده می‌رود. قرارداد شش‌گانه دست‌نخورده ماند: فقط درآمد «واقعیِ» تسویه‌شده وارد سود می‌شود و ردیف برآوردی یا بالقوه در هر وضعیتی هرگز وارد دریافت‌شده یا سود نمی‌شود — همین قرارداد در بخش ۷ روی محیط عملیاتی هم راستی‌آزمایی شد."));

// ۵. کیفیت
body.push(h1("۵. کیفیت: ۲۳۳ تست، بررسی نوع و لینت صفر خطا"));
body.push(para("یازده تست یکپارچهٔ جدید در دو فایل افزوده شد و مجموع از ۲۲۲ در ۱۷ فایل به ۲۳۳ در ۱۹ فایل رسید؛ کل مجموعه سبز است و بررسی نوع TypeScript و ESLint صفر خطا دارند. تست‌های تمرکز، آمار و تاریخچه را با جلسات واقعی با زمان‌های کنترل‌شده می‌سازند (با انکر ساعت‌محور تهران تا اجرای نزدیک نیمه‌شب هم قطعی بماند)، جداسازی کاربران را در آمار می‌آزمایند و سازگاری به‌روز را قفل می‌کنند (currentFocus بدون جلسهٔ فعال همان null قراردادی را می‌دهد). تست‌های مالی، چرخهٔ تسویه را روی محاسبه‌گر واقعی شش‌گانه قفل می‌کنند: انتظارِ در انتظار به دریافت‌شده با دلتای دقیق مبلغ، جدایی همیشگی برآوردی، پذیرش payload جزئی status-only توسط اسکیمای به‌روزرسانی و نامرئی‌بودن تراکنش برای کاربر دیگر. مستندات README نیز با واقعیت جدید هم‌تراز شد (شمار تست‌ها و توصیف دو قابلیت)."));
body.push(tableTitle("جدول ۱ — تست‌های افزوده‌شده در فاز C"));
body.push(makeTable(
  ["فایل", "پوشش", "تعداد"],
  [
    ["tests/integration/focus-stats.test.ts", "آمار امروز/هفته از TimeEntry واقعی؛ شمارش جداگانهٔ تکمیل/رهاشده؛ تاریخچه با دقیقهٔ واقعی و نتیجه؛ null بودن دقیقهٔ رهاکرده؛ هم‌ترازی با قرارداد session؛ جداسازی کاربر", "۵"],
    ["tests/integration/finance-edit.test.ts", "قرارداد شش‌گانه پیش/پس از تسویه؛ جدایی برآوردی؛ فیلتر kind؛ اسکیمای ویرایش جزئی؛ گارد مالکیت", "۶"],
  ],
  [34, 54, 12]
));

// ۶. استقرار
body.push(h1("۶. استقرار عملیاتی با شواهد گردش‌کار"));
body.push(para("انتشار با دو کامیت انجام شد: کامیت اصلی فاز C (85e6d04 — سرویس، API، دو صفحه، دو فایل تست، README و به‌روزرسانی اسکریپت E2E) و کامیت اسکریپت smoke اختصاصی فاز C (42a384c). دیپلوی با فراخوانی workflow_dispatch روی گردش‌کار رسمی deploy.yml انجام شد؛ run 46562660096 با نتیجهٔ success و هر ده مرحلهٔ سبز به پایان رسید. چون فاز C هیچ تغییری در طرح پایگاه داده ندارد، هر سه مهاجرت با وضعیت «قبلاً اعمال‌شده» رد شدند و «migration: OK» ثبت شد — دقیقاً رفتار مورد انتظار. نسخهٔ فعال کناری Workers پس از انتشار: eebf2744-994c-43ef-9ad6-545fe4c1266e."));

// ۷. E2E معتبرشده
body.push(h1("۷. E2E معتبرشده روی محیط عملیاتی — با حساب آزمایشی مجازشده"));
body.push(para("با مجوز صریح شما، حساب آزمایشی از جریان واقعی ثبت‌نام (POST /api/auth/register) روی دامنهٔ زنده ساخته شد — نه با دستکاری پایگاه داده. سپس جریان پذیرش کامل ۴۰چک اجرا شد: ثبت‌نام و نشست، ایده و امتیازدهی نسخهٔ ۲ با معیارهای نامشخص صادقانه، رادار فرصت‌ها، جداسازی مالی برآوردی، دروازه‌بان و تعویض صریح پروژه، قاعدهٔ تکمیل وظیفه، جلسهٔ تمرکز و ثبت زمان واقعی، برنامهٔ روزانه، گزارش سه‌شاخص مستقل، پشتیبان‌گیری و بازیابی idempotent، خروج/ورود مجدد و دوام داده، جداسازی IDOR با کاربر دوم و هدرهای امنیتی. نتیجه: ۴۰ از ۴۰ پاس. حساب دوم هم برای آزمون جداسازی ساخته شد و هر دو ایمیل در خروجی اسکریپت ثبت و در جدول ۳ آمده است."));
body.push(tableTitle("جدول ۲ — آزمون دود اولیه و smoke اختصاصی فاز C روی دامنهٔ زنده"));
body.push(makeTable(
  ["بررسی", "انتظار", "واقعی", "معنا"],
  [
    ["GET / بدون نشست", "307 به ورود", "307", "محافظت ریشه فعال"],
    ["GET /api/ideas بدون نشست", "401", "401", "هستهٔ نسخهٔ ۲ زنده"],
    ["GET /api/focus بدون نشست", "401", "401", "مسیر گسترش‌یافته زنده و محافظت‌شده"],
    ["صفحهٔ ورود", "200 + RTL + Vazirmatn", "برقرار", "رابط فارسی سالم"],
    ["GET /api/focus با نشست", "فیلدهای stats و recent حاضر", "برقرار (آمار واقعی جلسهٔ E2E)", "نسخهٔ مستقر شامل کد فاز C است"],
    ["GET /api/finance?kind=ESTIMATED", "فقط ردیف برآوردی", "برقرار", "فیلتر نوع رقم عملیاتی"],
    ["تسویهٔ ردیف ACTUAL در انتظار", "جابه‌جایی دقیق مبلغ از در انتظار به دریافت‌شده", "برقرار (۳۰۰٬۰۰۰ منتقل شد، در انتظار صفر)", "قرارداد شش‌گانه روی عملیات برقرار"],
  ],
  [28, 26, 24, 22]
));
body.push(para("روایت صادقانهٔ شکست میانی: در نخستین اجرای smoke، چک تسویه شکست خورد چون سناریو ردیف «برآوردی» را تسویه کرده بود و انتظار جابه‌جایی به سبد دریافت‌شده داشت. خواندن محاسبه‌گر مالی نشان داد که ردیف برآوردی در هر وضعیتی فقط در سبد برآوردی می‌ماند — یعنی محصول طبق قرارداد مستند و تست A4 درست رفتار کرد و نقص در سناریوی تست بود. سناریو اصلاح شد (تسویه فقط روی ردیف ACTUAL، با ساخت ردیف واقعی در حساب آزمایشی) و اجرای مجدد هر هفت چک را پاس کرد. هیچ رفتار محصولی برای سبز شدن تغییر نکرد — همان روش همیشگی: تست باید واقعیت را تأیید کند، نه اینکه کد برای تست خم شود.", { before: 140 }));

// ۸. حساب آزمایشی + محدودیت‌ها + گام بعد
body.push(h1("۸. حساب آزمایشی، محدودیت‌های صادقانه و گام‌های بعدی"));
body.push(para("آنچه اکنون در پایگاه دادهٔ عملیاتی از این نشست باقی است، فقط داده‌های حساب‌های آزمایشی است: دو کاربر با ایمیل‌های مشخص در جدول ۳ و داده‌های کمّی متعلق به خودشان (یک ایده، یک پروژه، وظایف، یک جلسهٔ تمرکز، چند تراکنش آزمون). این حساب‌ها هیچ اشتراکی با داده‌های شما ندارند و جداسازی مالکیت آن‌ها در همان جریان ۴۰چک اثبات شد. حذف کاملشان از کنسول Turso ممکن است؛ در صورت درخواست، دستور دقیق حذف با رعایت روابط کلید خارجی ارائه می‌شود. محدودیت دیگر که پنهان نشده و وضعیتش تغییر کرده: توکن گیت‌هاب استفاده‌شده در این نشست همان توکن افشاشدهٔ پیشین بود و نسخهٔ انتشار هم با همان انجام شد؛ اما در بازراستی‌آزمایی 2026-12-02 مشخص شد این توکن اکنون باطل شده است — گیت‌هاب هر تلاش احراز هویت با آن را با پیام «Invalid username or token» رد می‌کند. یعنی نیمهٔ ابطالِ اقدام A3 عملاً بسته شده و ریسک استفادهٔ غیرمجاز از همان رشتهٔ افشاشده منتفی است. آنچه باقی می‌ماند در اختیار شماست: صدور توکن جدید و قرار دادن آن فقط در Secrets گردش‌کار؛ تا آن زمان pushهای تازه — از جمله کامیت به‌روزرسانی همین گزارش — در مخزن محلی می‌ماند و بازبینی وضعیت remote هم فنی ممکن نیست (بخش ۹)."));
body.push(tableTitle("جدول ۳ — حساب‌های آزمایشی ساخته‌شده روی محیط عملیاتی (با اجازهٔ شما)"));
body.push(makeTable(
  ["ایمیل حساب", "هدف", "سرنوشت داده"],
  [
    ["e2e-1796093021338@focusos.test", "جریان پذیرش کامل ۴۰چک + smoke فاز C", "داده‌های کمّی E2E؛ قابل حذف از کنسول Turso"],
    ["other-1796093021338@focusos.test", "آزمون جداسازی IDOR (دسترسی بین‌کاربری)", "فقط کاربر خالی؛ قابل حذف"],
  ],
  [40, 32, 28]
));
body.push(tableTitle("جدول ۴ — گام‌های پیشنهادی پس از فاز C"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["A3 — تکمیل چرخش توکن (نیمهٔ ابطال محقق شده)", "صدور توکن جدید از سوی شما", "ازسرگیری push و dispatch استقرار؛ توکن جدید فقط در Secrets گردش‌کار، هرگز در کد یا گزارش"],
    ["فاز D طبق برنامهٔ تکامل محصول (ادامهٔ نقشهٔ راه پس از تمرکز و مالی)", "دستور «فاز D» از سوی شما", "پیشرفت نقشهٔ راه با همان قواعد: اول ممیزی، بدون بازنویسی کد سالم، بدون ماک"],
    ["حذف حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی", "درخواست شما (دستور حذف ارائه می‌شود)", "پاک‌سازی کامل ردیف‌های آزمون با رعایت روابط کلید خارجی"],
  ],
  [40, 26, 34]
));
body.push(h1("۹. بازراستی‌آزمایی مجدد در روز تحویل — 2026-12-02"));
body.push(para("پیش از تحویل نهایی، همهٔ ادعاهای قابل بازآزماییِ این گزارش در همان روز تحویل دوباره اجرا شد تا گزارش به شواهد امروز تکیه کند نه به حافظهٔ نشست پیشین. مجموعهٔ کامل تست روی HEAD محلی (143f17f) یک‌بار دیگر سبز شد؛ رفتار امنیتی دامنهٔ زنده با درخواست‌های واقعی HTTP راستی‌آزمایی شد و صفحهٔ ورود با RTL و فونت وزیرمتن پاسخ داد. دو مورد عمداً تکرار نشد و علتش پنهان نیست: smoke احرازشدهٔ ۷چک و جریان ۴۰چک به اعتبارنامهٔ حساب آزمایشی نیاز دارند که فقط در متغیرهای محیطی نشست 2026-12-01 بود و ذخیرهٔ رمز نقض قواعد پروژه است؛ بنابراین نتایج احرازشده به اجرای همان روز تعلق دارد. بازبینی وضعیت remote هم ناممکن بود: مخزن خصوصی است و تنها توکن موجود باطل شده؛ رکورد محلی push موفقِ 143f17f معتبرترین شاهد موجود است."));
body.push(tableTitle("جدول ۵ — بازراستی‌آزمایی 2026-12-02 (شواهد جاری)"));
body.push(makeTable(
  ["بررسی", "روش", "نتیجهٔ امروز", "وضعیت"],
  [
    ["کل مجموعه تست", "bun run test روی 143f17f", "۱۹ فایل، ۲۳۳/۲۳۳ پاس", "برقرار"],
    ["GET / بدون نشست", "curl روی دامنهٔ زنده", "307 ریدایرکت به /login", "برقرار"],
    ["GET /api/focus بدون نشست", "curl روی دامنهٔ زنده", "401", "برقرار"],
    ["GET /api/ideas بدون نشست", "curl روی دامنهٔ زنده", "401", "برقرار"],
    ["صفحهٔ /login", "curl روی دامنهٔ زنده", "200 + dir=rtl + پیش‌بارگذاری Vazirmatn", "برقرار"],
    ["GET /api/health", "curl روی دامنهٔ زنده", "404 — مسیر از ابتدا در مخزن وجود نداشته (شکاف مستند گزارش ممیزی، نه رگرسیون)", "شکاف شناخته‌شده"],
    ["بازبینی وضعیت remote", "API عمومی گیت‌هاب", "مخزن خصوصی + توکن باطل — ناممکن؛ رکورد محلی push موفق 143f17f", "محدودیت صادقانه"],
    ["smoke احرازشدهٔ ۷چک و جریان ۴۰چک", "نیازمند اعتبارنامهٔ حساب آزمایشی", "فقط در env نشست 2026-12-01 بود؛ ذخیرهٔ رمز نقض قواعد است", "به اجرای 2026-12-01 تعلق دارد"],
  ],
  [24, 22, 34, 20]
));
body.push(para("جمع‌بندی: فاز C طبق تعریف خودش کامل شد — Focus Mode عمیق‌شده با آمار و تاریخچهٔ واقعی، UI مالی شش‌گانه با فیلتر نوع رقم و ویرایش و تسویه، ۲۳۳ تست سبز، استقرار با شواهد گردش‌کار، و برای نخستین بار آزمون E2E معتبرشدهٔ کامل با حساب آزمایشی واقعی روی دامنهٔ زنده. مخزن با آخرین push موفق (143f17f) هم‌تراز ثبت شده است و همهٔ دروازه‌های صادقگی — بدون ماک، بدون فیک، بدون درصد ساختگی، شکست نمی‌پوشد — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز C — FocusOS",
        subtitle: "آمار و تاریخچهٔ واقعی Focus Mode، تکمیل UI مالی شش‌گانه و آزمون E2E معتبرشده روی محیط عملیاتی",
        englishLabel: "PHASE C - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD محلی 143f17f؛ آخرین push ثبت‌شده موفق",
          "نسخهٔ عملیاتی: eebf2744-994c-43ef-9ad6-545fe4c1266e روی Cloudflare Workers",
          "تاریخ گزارش: 2026-12-01 — بازراستی‌آزمایی مجدد: 2026-12-02",
          "نتیجه: انجام‌شده — ۲۳۳/۲۳۳ تست، E2E عملیاتی ۴۰/۴۰، smoke فاز C ۷/۷",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase C Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز C", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-C-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
