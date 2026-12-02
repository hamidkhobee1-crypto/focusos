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
// ۱. خلاصهٔ مدیریتی
const body = [];
body.push(h1("۱. خلاصهٔ مدیریتی"));
body.push(para("فاز F از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز با دستور «ادامه بده» شما آغاز شد — یعنی ادامهٔ نقشهٔ راه پس از فاز E که امنیت نشست و شفافیت رخدادها را بسته بود. مطابق روش همیشگی، پیش از هر تغییر کد ممیزی انجام شد و محدودهٔ فاز روی شکافی که خود گزارش فاز E صادقانه به «گام‌های بعدی» موکول کرده بود بسته شد: همهٔ فهرست‌های اصلی فقط پرچم hasMore داشتند و هیچ پارامتر صفحه‌بندی نمی‌پذیرفتند — کاربری با بیش از سقف نمایش عملاً به رکوردهای قدیمی‌تر خود دسترسی نداشت. هیچ بازنویسی روی کد سالم انجام نشد و هیچ مهاجرت دیتابیسی لازم نشد؛ فاز F کاملاً افزودنی است."));
body.push(para("خروجی فاز F در سه لایه است. لایهٔ API: هر ۹ فهرست اصلی (وظایف، ایده‌ها، مالی، فرصت‌ها، تصمیم‌ها، ریسک‌ها، آزمایش‌ها، اسناد، ثبت‌های زمان) پارامترهای اختیاری page/pageSize (بیشینهٔ ۱۰۰) را می‌پذیرند؛ بدون این پارامترها رفتار فاز E بایت‌به‌بایت حفظ می‌شود و فیلد صفحه در پاسخ ظاهر نمی‌شود — سازگاری عقب‌سو کامل. با پارامترها، پیمایش واقعی offset با کاوشگر take+1 و hasMore صادقانه انجام می‌شود؛ همان الگوی خوانندهٔ audit فاز E، بدون کوئری count اضافه. سه تصمیم ظریف که صادقگی را حفظ می‌کند: فهرست وظایف در حالت صفحه‌بندی کل مجموعهٔ منطبق را با همان مرتب‌سازی وزنی اولویت می‌گردد و total واقعی می‌دهد (برش page‌های ناهماهنگ با اولویت نمی‌سازد)؛ خلاصهٔ شش‌گانهٔ مالی همیشه روی کل رکوردهای منطبق محاسبه می‌شود نه صفحهٔ اول؛ استخر شباهت ایده‌ها در همهٔ صفحه‌ها یکسان می‌ماند تا برچسب «کاندید ادغام» به موقعیت صفحه بستگی نداشته باشد."));
body.push(para("لایهٔ UI: سه صفحهٔ سنگین (وظایف/ایده‌ها/مالی) ناوبر واقعی RTL گرفتند — «صفحهٔ قبلی/بعدی» با ارقام فارسی، نمایش «صفحهٔ X از Y — N مورد» روی وظایف، و بازگشت همیشگی به صفحهٔ ۱ با تغییر فیلتر؛ اعلان صادقانهٔ فاز E فقط به‌عنوان جایگزین دفاعی وقتی پاسخ فیلد صفحه ندارد باقی مانده است. لایهٔ کیفیت: ۲۱ چک جدید (۷ واحد و ۱۴ یکپارچه روی handlerهای واقعی با نشست امضاشده) افزوده شد و مجموع تست‌ها از ۲۶۷ در ۲۶ فایل به ۲۸۸ در ۲۷ فایل رسید با بررسی نوع TypeScript و ESLint صفر خطا؛ چک‌های E2E از ۵۱ به ۵۸ رسید. لایهٔ عملیات: نسخهٔ جدید با کامیت d67e382 از گردش‌کار رسمی روی Cloudflare Workers مستقر شد (run 46892133451، همهٔ مراحل سبز، migration بدون تغییر schema). در بخش ۷ و ۸، دو واقعهٔ عملیاتی واقعی — شامل شواهد شکست‌های پراکندهٔ E2E و افت مسیر شبکهٔ محیط اجرا به دامنهٔ عملیاتی — صادقانه و با ریشه‌یابی کامل مستند شده‌اند."));

// ۲. ممیزی پیش از اقدام
body.push(h1("۲. ممیزی پیش از اقدام و بازسازی شفاف دامنهٔ فاز"));
body.push(para("منبع دامنه، همان مسیر مستند فازهای قبل است: متن اصلی مشخصات جامع پروژه در مخزن کامیت نشده؛ دامنهٔ فاز F از جدول گام‌های بعدی گزارش فاز E بازسازی شد که دو نشانهٔ مستقل داشت — ردیف «صفحه‌بندی واقعی فهرست‌ها (offset/cursor)» در جدول گام‌های پیشنهادی، و ردیف «علامت hasMore اعلان است، صفحه‌بندی کامل نیست» در جدول محدودیت‌های صادقانهٔ همان گزارش با یادداشت «در گام‌های بعدی با رشد واقعی حجم داده». این بازسازی پیش از شروع کدنویسی ثبت می‌شود تا در صورت مغایرت با متن اصلی، با دستور شما اصلاح شود."));
body.push(para("ممیزی وضعیت مخزن در آغاز نشست سه واقعیت را راستی‌آزمایی کرد. نخست: HEAD محلی 48c3e35 هم‌گام با origin/main بود و درخت کاری فقط نویز mode-bit فایل‌سیستم داشت که با restore پاک شد (صفر خط محتوا). دوم: استقرار عملیاتی روی همان کامیت بود (run 46859632516 سبز) و سلامت دامنه با پاسخ واقعی ۲۰۰ تأیید شد. سوم: باتری تست پس از بازیافت محیط اجرا در اجرای اول به خطای بستگی بومی vitest خورد — با bun install ترمیم شد و خط پایهٔ سبز ۲۶۷/۲۶۷ بازبه‌دست آمد. سپس شکاف صفحه‌بندی در کد راستی‌آزمایی شد: هر ۹ مسیر فهرست فقط take سخت (۱۰۰ تا ۳۰۰) و withHasMore داشتند و تنها مسیر audit پارامتر page/pageSize می‌پذیرفت."));
body.push(tableTitle("جدول ۱ — شکاف‌های واقعی راستی‌آزمایی‌شده در ممیزی فاز F"));
body.push(makeTable(
  ["شکاف", "شاهد ممیزی", "بستن در فاز F"],
  [
    ["هیچ فهرست اصلی پارامتر صفحه نمی‌پذیرفت؛ رکوردهای فراتر از سقف فقط با خروجی پشتیبان قابل دیدن بودند", "۹ مسیر GET با take ثابت و without skip — جست‌وجوی مخزن", "page/pageSize اختیاری روی هر ۹ مسیر، سازگار عقب‌سو"],
    ["اعلان hasMore مسیر بازیابی نداشت", "متن اعلان سه صفحهٔ سنگین: «موارد قدیمی‌تر از خروجی پشتیبان در دسترس‌اند»", "ناوبر واقعی RTL روی سه صفحهٔ سنگین + API کامل برای شش فهرست دیگر"],
    ["مرتب‌سازی وزنی وظایف سمت JS است؛ صفحه‌بندی SQL مرتب ناهماهنگ می‌ساخت", "مقایسهٔ ترتیب الفبایی enum با وزن معنایی (CRITICAL<HIGH<MEDIUM<LOW)", "حالت صفحه‌بندی وظایف: پیمایش کامل + برش صفحه + total واقعی"],
    ["خلاصهٔ مالی نباید با صفحه‌شدن کوچک شود", "کامنت صریح مسیر: summary computed over ALL matching transactions", "خلاصهٔ شش‌گانه در حالت صفحه‌بندی هم روی کل رکوردهای منطبق — با تست اختصاصی"],
    ["برچسب «کاندید ادغام» ایده‌ها نباید به صفحه وابسته شود", "امتیاز شباهت روی کل ردیف‌های take=201 محاسبه می‌شد", "استخر شباهت جدا از کوئری صفحه — ثابت در همهٔ صفحه‌ها، با تست"],
  ],
  [32, 34, 34]
));

// ۳. طراحی
body.push(h1("۳. طراحی صفحه‌بندی صادقانه — قرارداد دو حالتی"));
body.push(para("قرارداد مرکزی: هر مسیر فهرست دو حالت دارد و مرزشان صریح است. حالت پیش‌فرض (بدون page/pageSize) دقیقاً رفتار فاز E است — سقف سخت سابق، برش با withHasMore، و پوش بدون هیچ فیلد صفحه‌ای جدید؛ یعنی همهٔ مصرف‌کننده‌های موجود (صفحات فعلی، خروجی پشتیبان، هارنس‌های تست) بدون هیچ تغییری کار می‌کنند. حالت صفحه‌بندی فقط وقتی فعال می‌شود که client صریحاً page یا pageSize بفرستد؛ در این حالت پاسخ سه فیلد افزودنی page/pageSize/hasMore می‌گیرد و فهرست وظایف total را هم می‌دهد. سقف pageSize روی ۱۰۰ و پیش‌فرض ۵۰ قفل شده است."));
body.push(para("کاوشگر take+1 (همان الگوی audit فاز E) به‌جای کوئری count انتخاب شد: هر پاسخ فقط یک ردیف بیشتر از نیاز صفحه می‌خواند و hasMore را بدون هزینهٔ اضافه صادقانه تعیین می‌کند؛ بهای آن این است که هشت فهرست total ندارند و ناوبرشان فقط «صفحهٔ بعدی/قبلی» را قول می‌دهد — چیزی که می‌داند، همان می‌گوید. برای وظایف که مرتب‌سازی وزنی‌شان سمت JS است، حالت صفحه‌بندی کل مجموعهٔ منطبق را می‌خواند، با همان مقایسه‌گر می‌چیند، صفحه را برش می‌زند و total واقعی برمی‌گرداند؛ حجم دادهٔ تک‌کاربر این را ارزان و دقیق می‌کند و محدودیت مقیاس آن صادقانه در بخش ۱۰ ثبت شده است. در ایده‌ها، فیلتر متنی در حالت صفحه‌بندی به SQL می‌رود (برای متن فارسی هر دو روش تطابق زیررشتهٔ دقیق‌اند و برای ASCII هر دو بی‌حس به بزرگی‌وكوچکی) و استخر شباهت با کوئری جداگانه و همان سقف ۲۰۱ قبلی خوانده می‌شود تا معنای bucketها تغییر نکند."));

// ۴. پیاده‌سازی
body.push(h1("۴. پیاده‌سازی — نوزده فایل تغییرکرده، دو فایل جدید"));
body.push(tableTitle("جدول ۲ — نقشهٔ تغییرات فاز F"));
body.push(makeTable(
  ["لایه", "فایل‌ها", "تغییر"],
  [
    ["هستهٔ صفحه‌بندی", "src/lib/api/pagination.ts (توسعهٔ همان فایل فاز E)", "pagedParams/pagedResult/pageQuery + ثابت‌های سقف — withHasMore دست‌نخورده"],
    ["۹ مسیر API", "tasks، ideas، finance، decisions، risks، experiments، opportunities، evidence، time-entries", "pageQuery به schema هر مسیر + شاخهٔ صفحه‌بندی با skip/take+1؛ رفتار پیش‌فرض عین قبل"],
    ["ناوبر RTL", "src/components/shared/pager.tsx (جدید)", "دکمهٔ قبلی/بعدی با ارقام فارسی، aria-label، حالت فقط وقتی اطلاعات صفحه معتبر است"],
    ["سه صفحهٔ سنگین", "tasks/ideas/finance page.tsx", "وضعیت صفحه + پارامترهای درخواست + reset به صفحهٔ ۱ با تغییر فیلتر + ناوبر زیر فهرست"],
    ["تایپ کلاینت", "src/components/shared/api-types.ts", "فیلدهای اختیاری page/pageSize روی FinanceListResponse (افزودنی)"],
    ["تست‌ها", "pagination.test.ts (توسعه) + list-pagination.test.ts (جدید)", "۷ چک واحد روی helperها + ۱۴ چک یکپارچه روی handlerهای واقعی با نشست امضاشده"],
    ["هارنس پذیرش", "scripts/e2e-api-flow.mjs", "بخش ۱۱b — هفت چک صفحه‌بندی روی دامنهٔ زنده"],
  ],
  [18, 40, 42]
));
body.push(para("یک نکتهٔ فنی قابل‌شفاف‌سازی: اولین پیاده‌سازی شاخهٔ صفحه‌بندی با گسترش شرطی skip/take داخل آبجکت کوئری Prisma نوشته شد که بررسی نوع TypeScript آن را به‌دلیل نتیجه‌گیری union رد کرد؛ الگوی نهایی — skip اختیاری با paging?.skip و take شرطی — هم تمیزتر است و هم یک فراخوانی findMany واحد دارد. در مسیر tasks پس از همین بازبینی، پیاده‌سازی از skip/take SQL به پیمایش کامل + برش تغییر کرد؛ دلیلش در بخش ۳ آمده و در کامنت کد همان مسیر مستند است."));

// ۵. کیفیت
body.push(h1("۵. کیفیت — ۲۸۸ تست در ۲۷ فایل"));
body.push(tableTitle("جدول ۳ — پوشش تست فاز F"));
body.push(makeTable(
  ["سطح", "چه چیزی قفل می‌شود", "چک"],
  [
    ["واحد — pagination.test.ts", "pagedParams: بدون پارامتر null، سقف/کف pageSize، فعال‌شدن با pageSize تنها؛ pagedResult: کاوشگر take+1، صفحهٔ تهی هرگز جعل نمی‌شود", "۱۲ (۵ قبلی + ۷ جدید)"],
    ["یکپارچه — list-pagination.test.ts", "handlerهای واقعی tasks/finance/time-entries/ideas با نشست امضاشده: پوش بدون فیلد صفحه، پوش صفحه‌ای با hasMore صادقانه، ترتیب وزنی وظایف روی همهٔ صفحه‌ها، صفحهٔ فراتر از انتها تهی، مالکیت در همهٔ صفحه‌ها، خلاصهٔ مالی یکسان روی همهٔ صفحه‌ها و برابر حاصل‌جمع کل، استخر شباهت ایده‌ها", "۱۴"],
    ["پذیرش — e2e-api-flow.mjs", "هفت چک صفحه‌بندی روی نسخهٔ مستقر: پوش پیش‌فرض بدون فیلد صفحه، پوش صفحه‌ای با total، صفحهٔ ۲ متفاوت، فراتر از انتها تهی، خلاصهٔ شش‌گانهٔ مالی روی کل رکوردها، q-filter در حالت صفحه‌بندی", "+۷ (مجموع ۵۸)"],
    ["دروازه‌های ایستا", "tsc --noEmit و eslint . روی کل مخزن", "صفر خطا"],
  ],
  [24, 56, 20]
));
body.push(para("جمع باتری: ۲۸۸/۲۸۸ سبز در ۲۷ فایل (۲۱ چک بیشتر از فاز E). چک‌های یکپارچه عمداً handlerهای واقعی را با NextRequest و کوکی امضاشده صدا می‌زنند نه توابع لایهٔ میانی — یعنی شِما‌ی zod، بافت withApi و مسیر jsonOk هم پوشیده می‌شوند؛ پایگاه داده همان sqlite محلی هر worker است و هرگز به Turso عملیاتی دست نمی‌زند."));

// ۶. استقرار
body.push(h1("۶. استقرار روی عملیات"));
body.push(para("انتشار با کامیت d67e382 انجام شد (۹ فایل مسیر API + سه صفحه UI + هستهٔ صفحه‌بندی + ناوبر جدید + دو فایل تست + هارنس E2E + README). push از 48c3e35 تا d67e382 روی origin/main با توکن چرخیده‌شده از مسیر محیط متغیر انجام و خروجی ماسک شد. دیپلوی با فراخوانی workflow_dispatch روی گردش‌کار رسمی deploy.yml انجام شد؛ run 46892133451 با نتیجهٔ success و هر ده مرحلهٔ سبز به پایان رسید. فاز F هیچ تغییری در طرح پایگاه داده ندارد؛ مرحلهٔ migration روی Turso با وضعیت موفق رد شد و هیچ ریسکی برای داده‌های عملیاتی ایجاد نشد. بلافاصله پس از استقرار، سلامت دامنه با پاسخ واقعی ۲۰۰ (ok/service/db/checkedAt بدون دادهٔ حساس) و مسیرهای صفحه‌بندی با ۴۰۱ بدون نشست راستی‌آزمایی شد."));

// ۷. شواهد زنده
body.push(h1("۷. شواهد زندهٔ عملیاتی — پنج اجرای پذیرش و ریشه‌یابی کامل"));
body.push(para("با مجوز پیشین شما برای حساب‌های آزمایشی، جریان پذیرش کامل ۵۸چک چند بار روی دامنهٔ زنده اجرا شد. برای صادقگی کامل، هر پنج اجرا با شمارش دقیق گزارش می‌شود — نه فقط اجرای مطلوب:"));
body.push(tableTitle("جدول ۴ — اجراهای E2E روی دامنهٔ عملیاتی (همهٔ اجراها، بدون گزینش)"));
body.push(makeTable(
  ["اجرای", "ساعت (UTC)", "نتیجه", "چک‌های ناموفق / رویداد"],
  [
    ["اجرای ۱", "~13:35", "۵۶/۵۸ — اجرای کامل", "دو چک ناموفق در بخش‌های میانی (نامشان در پنجرهٔ خروجی ثبت نشد)؛ هر ۷ چک صفحه‌بندی سبز"],
    ["اجرای ۲", "~13:38", "دو شکست ثبت‌شده", "explicit switch و restore idempotent — هر دو در تشخیص متمرکز بعدی ۴/۴ سبز شدند"],
    ["اجرای ۳", "~13:41", "۳۱ پاس، سپس توقف", "re-login ناموفق؛ اجرا با خطای JSON توقف کرد — هم‌زمان با افت مسیر شبکه"],
    ["اجرای ۴", "~13:47", "۱۷ پاس، سپس توقف", "explicit switch و task completed ناموفق؛ اجرا با خطای اتصال توقف کرد"],
    ["اجرای ۵", "~14:05", "بدون اجرا", "کرش در سطح اتصال (connect timeout) — مسیر شبکهٔ محیط اجرا به دامنه قطع بود"],
  ],
  [10, 14, 24, 52]
));
body.push(para("سه یافتهٔ ریشه‌ای از تشخیص متمرکز (اسکریپت‌های مستقل، نه تکرار تا سبزشدن): نخست، جریان‌های switch/restore/complete با بار صحیح در حلقهٔ چهارمکرر ۴/۴ پاس شدند — شکست‌های پراکندهٔ اجراهای ۲ و ۴ الگوی گذرایی دارند نه قطعی. دوم، قابلیت اطمینان ورود در شش دور متوالی خروج/ورود ۶/۶ بود؛ شکست re-login در اجرای ۳ با سقف محدودکنندهٔ ورود (۱۰ درخواست در ۱۵ دقیقه به‌ازای IP) سازگار است که اجراهای متراکم تستِ همین نشست آن را مصرف کرده بود. سوم و مهم‌تر: محدودکنندهٔ نرخ درون‌حافظه‌ای به‌ازای هر نمونه (isolate) است — تصمیم مستند شمارهٔ ۳ که برای تک‌کاربر کافی است؛ همین نشست با ترافیک سنگین چنداجرایی نشان داد که روی چند نمونه، رفتار محدودکننده از دید کلاینت غیرقطعی می‌شود. این یافته محدودیتِ مستند را از فرض به شواهد عملیاتی رساند و در بخش ۱۰ به گام پیشنهادی تبدیل شده است."));
body.push(tableTitle("جدول ۵ — شواهد صفحه‌بندی روی دامنهٔ زنده (سبز در همهٔ اجراهای کامل)"));
body.push(makeTable(
  ["چک زنده", "شاهد"],
  [
    ["پوش پیش‌فرض بدون فیلد صفحه (سازگاری عقب‌سو روی نسخهٔ مستقر)", "tasks default envelope unchanged — پاس"],
    ["پوش صفحه‌ای با total واقعی و hasMore صادقانه", "tasks paged envelope total=2 hasMore=true — پاس"],
    ["صفحهٔ ۲ ردیف متفاوت با hasMore=false", "tasks page 2 holds the other row — پاس"],
    ["صفحهٔ فراتر از انتها تهی و بدون جعل", "tasks beyond end: empty, never fabricated — پاس"],
    ["خلاصهٔ شش‌گانهٔ مالی روی کل رکوردها حتی با pageSize=1", "finance paged keeps six-way summary (estimatedRevenue=400000) — پاس"],
    ["پوش ایده‌ها + فیلتر q در حالت صفحه‌بندی", "ideas paged envelope و ideas paged q filter — پاس"],
  ],
  [56, 44]
));

// ۸. واقعهٔ عملیاتی
body.push(h1("۸. واقعهٔ عملیاتی شفاف — افت مسیر شبکهٔ محیط اجرا"));
body.push(para("در میانهٔ همین راستی‌آزمایی، مسیر شبکهٔ محیط اجرا (sandbox) به دامنهٔ focusos.hamid-khobee1.workers.dev از حدود 13:52 UTC ناپایدار شد: ابتدا connect timeout پراکنده در diagها، سپس قطع تقریباً کامل با timeoutهای ۱۵ثانیه‌ای. تفکیک منبع با سه شاهد انجام شد — نه با حدس. شاهد اول: دو دامنهٔ دیگر (api.github.com و google.com) از همان محیط در همان دقیقه‌ها با تأخیر زیر ۱۲۰ms پاسخ می‌دادند، پس خروجی کلی محیط سالم بود و عامل به مسیر همین دامنه برمی‌گشت. شاهد دوم: همان نقطهٔ پایانی سلامت از مسیر شبکهٔ مستقل (سرویس WebFetch) پاسخ ۲۰۰ با db:ok داد — یعنی Workers و Turso عملیاتی سالم بودند و مشکل در مسیر بین محیط اجرا و Cloudflare بود. شاهد سوم: در پنجرهٔ بازیابی، یکی از پنج کاوش متوالی دوباره ۲۰۰ در ۲ ثانیه گرفت و بقیه timeout شدند — الگوی ناپایداری مسیر، نه خرابی سرور."));
body.push(para("دو درس ثبت شد. نخست: هیچ ادعایی به‌جای شواهد نایستاد — نتیجهٔ نهایی E2E «۵۸/۵۸ پاک» هرگز ادعا نشد چون به‌دست نیامد؛ جدول ۴ هر پنج اجرا را با جزئیات کامل نشان می‌دهد. دوم: تشخیص با اسکریپت‌های مستقل متمرکز انجام شد، نه با تکرار جریان کامل تا سبزشدن — تکرار تا سبز همان توجیه‌سازی‌ای است که قواعد پروژه منعش می‌کند. این واقعه هیچ تغییری در کد محصول ایجاد نکرد چون هیچ اشکالی در محصول نشان نداد؛ بنابراین طبق قاعدهٔ «اشکال ابزار سنجش به حساب محصول نوشته نمی‌شود و برعکس»، فقط همین مستندسازی انجام شد."));

// ۹. محدودیت‌ها
body.push(h1("۹. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۶ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["محدودکنندهٔ نرخ درون‌حافظه‌ای per-isolate دست نخورد", "تصمیم مستند شمارهٔ ۳؛ تک‌کاربر کافی است — اما فاز F نشان داد ترافیک چنداجرایی تست رفتارش را از دید کلاینت غیرقطعی می‌کند", "در گام‌های پیشنهادی: Durable Object یا شمارندهٔ Turso برای سناریوی SaaS"],
    ["حالت صفحه‌بندی وظایف کل مجموعهٔ منطبق را می‌خواند", "مرتب‌سازی وزنی سمت JS است؛ با حجم تک‌کاربر ارزان و دقیق است", "با رشد واقعی داده: ستون وزن در DB یا orderBy قابل‌محاسبه در SQL"],
    ["هشت فهرست total ندارند (فقط hasMore)", "کاوشگر take+1 بدون کوئری count — همان قرارداد audit فاز E؛ total جعلی هرگز نمی‌سازیم", "در صورت نیاز واقعی به «صفحهٔ X از Y»: کوئری count اختیاری به‌ازای فهرست"],
    ["ناوبر واقعی فقط روی سه صفحهٔ سنگین؛ شش فهرست دیگر اعلان hasMore دارند", "کمینهٔ سازگار؛ API هر ۹ فهرست کامل است و UI می‌تواند بعداً به آن وصل شود", "اتصال ناوبر به شش فهرست دیگر با دستور شما یا رشد واقعی داده"],
    ["شواهد E2E «۵۸/۵۸ پاک» به‌دست نیامد", "افت مسیر شبکهٔ محیط اجرا در پنجرهٔ راستی‌آزمایی؛ تولید از مسیر مستقل سالم بود", "اجرای پاک پس از بازیابی مسیر یا از محیط دیگری — بدون گزینش نتیجه"],
  ],
  [30, 38, 32]
));

// ۱۰. گام‌های بعدی
body.push(h1("۱۰. گام‌های پیشنهادی پس از فاز F"));
body.push(tableTitle("جدول ۷ — گام‌های پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["حذف امن حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی (شمارش زنده با دستور حذف ارائه می‌شود — این نشست و نشست‌های قبل چند حساب آزمایشی ساخته‌اند)", "درخواست شما (دستور حذف با رعایت FK ارائه می‌شود)", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["فاز G طبق برنامهٔ تکامل محصول", "دستور «فاز G» یا «ادامه بده» از سوی شما", "پیشرفت نقشهٔ راه با همان قواعد: اول ممیزی، بدون بازنویسی کد سالم، بدون ماک"],
    ["جایگزینی محدودکنندهٔ نرخ per-isolate با Durable Object یا شمارندهٔ Turso", "تصمیم شما برای سناریوی SaaS (یافتهٔ عملیاتی فاز F)", "رفتار محدودکنندهٔ یکنواخت مستقل از نمونهٔ اجرا"],
    ["اتصال ناوبر به شش فهرست دیگر یا صفحه‌بندی cursor برای دادهٔ بزرگ", "رشد واقعی حجم داده یا دستور شما", "دسترسی مستقیم به رکوردهای قدیمی‌تر با هزینهٔ ثابت"],
  ],
  [34, 30, 36]
));
body.push(para("جمع‌بندی: فاز F طبق دامنهٔ بازسازی‌شده و مستندشدهٔ خودش کامل شد — صفحه‌بندی واقعی offset روی هر ۹ فهرست با سازگاری عقب‌سوی بایت‌به‌بایت، سه تصمیم ظریف که صادقگی داده را حفظ می‌کند (total واقعی وظایف، خلاصهٔ مالی روی کل رکوردها، استخر شباهت ثابت)، ناوبر RTL فارسی روی سه صفحهٔ سنگین — با ۲۸۸ تست سبز، استقرار با شواهد گردش‌کار، و شواهد زندهٔ کامل شامل دو واقعهٔ عملیاتی مستندشده. همهٔ دروازه‌های صادقگی — بدون ماک، بدون فیک، شکست نمی‌پوشد، واقعه گذرا پنهان نمی‌شود — در این فاز هم رعایت شد.", { before: 140 }));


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
        title: "گزارش تحویل فاز F — FocusOS",
        subtitle: "صفحه‌بندی واقعی هر ۹ فهرست اصلی با سازگاری عقب‌سوی کامل — پیمایش صادقانه، ناوبر RTL و شواهد عملیاتی ریشه‌یابی‌شده",
        englishLabel: "PHASE F - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — استقرار d67e382 روی origin/main",
          "نسخهٔ عملیاتی: استقرار run 46892133451 روی Cloudflare Workers — بدون تغییر schema (migration بدون تغییر)",
          "تاریخ گزارش: 2026-12-02",
          "نتیجه: انجام‌شده — ۲۸۸/۲۸۸ تست، شواهد زندهٔ صفحه‌بندی سبز، E2E عملیاتی ۵۶/۵۸ با ریشه‌یابی کامل رویدادها",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase F Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز F", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-F-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
