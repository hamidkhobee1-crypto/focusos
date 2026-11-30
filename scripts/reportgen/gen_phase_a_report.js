// FocusOS — Phase A Repository Audit Briefing (Persian, RTL)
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
body.push(h1("۱. خلاصه مدیریتی"));
body.push(para("ممیزی مخزن FocusOS (فاز A از برنامه تکامل محصول) با نتیجه «تأیید مشروط» به پایان رسید. پیش از هر تغییر کد، وضعیت کامل مخزن، معماری، طرح پایگاه داده، موتور امتیازدهی، لایه امنیت و پوشش تست بررسی و مستند شد. سه کامیت باقی‌مانده با موفقیت به شاخه main در گیت‌هاب منتقل شد و سپس کامیت تولید همین گزارش (24bd6b2) نیز منتشر گردید؛ اکنون مخزن محلی و مخزن راه دور کاملاً هم‌تراز هستند (HEAD = origin/main = 24bd6b2، فاصله صفر کامیت)."));
body.push(para("یافته اصلی مثبت این است که «هسته هوش» نسخه ۲ — شامل موتور امتیازدهی هشت‌معیاره با وزن‌های دقیق مشخصات، سه امتیاز مستقل، دفتر منشأ داده هفت‌برچسبی، گارد تزریق دستور، پروفایل عملیاتی شخصی، تفکیک شش‌گانه مالی و رادار فرصت — به‌طور کامل پیاده‌سازی شده و با ۱۹۵ تست پاس‌شده و خطای صفر در بررسی نوع (Typecheck) پشتیبانی می‌شود. مهاجرت‌های پایگاه داده به‌صورت دو مرحله‌ای و حافظِ داده طراحی شده‌اند و هیچ ستون قدیمی بدون انتقال مقدار حذف نشده است."));
body.push(para("دو شرط برای ادامه: نخست، وضعیت استقرار عملیاتی (اعمال دو مهاجرت جدید روی Turso و دیپلوی نسخه ۲ روی Cloudflare Workers) از داخل محیط اجرای این گزارش قابل راستی‌آزمایی نیست و به‌صورت صادقانه «نامشخص» ثبت شده؛ اجرای آن‌ها نیازمند تأیید صریح شماست. دوم، توکن گیت‌هاب ارائه‌شده در همین گفتگو افشا شده و باید پس از پایان کار ابطال یا چرخانده شود.", { bold: false }));

// ۲. دامنه، منابع و روش
body.push(h1("۲. دامنه، منابع و روش ممیزی"));
body.push(para("ممیزی بر اساس دستورکار اصلی «تکامل محصول» انجام شد که نخستین گام آن را «ممیزی مخزن پیش از هر تغییر کد» الزامی می‌کند. بنابراین در این فاز هیچ کدی نوشته یا ویرایش نشد؛ فقط خواندن، اجرای آزمون و مستندسازی انجام شد. دامنه بررسی شامل موارد زیر بود:"));
body.push(bullet("وضعیت گیت: شاخه فعال، تعداد کامیت‌های عقب‌مانده از origin/main، تمیزی درخت کاری و سلامت مسیر انتقال."));
body.push(bullet("معماری و وابستگی‌ها: package.json، پیکربندی OpenNext/Wrangler و لایه‌بندی src/modules و src/lib."));
body.push(bullet("پایگاه داده: طرح Prisma با ۲۳ مدل و هر سه مهاجرت، به‌ویژه دو مهاجرت جدید هسته هوش."));
body.push(bullet("موتور امتیازدهی، منشأ داده، گارد هوش مصنوعی و سرویس‌های اجرا/مالی/گزارش."));
body.push(bullet("سطح API با ۶۳ مسیر، ۱۶ صفحه داشبورد به‌همراه دو صفحه ورود/ثبت‌نام."));
body.push(bullet("پوشش تست با اجرای واقعی، بررسی نوع، و اسکن جای‌نگهدار/ماک در سراسر کد."));
body.push(para("روش کار: مطالعه مستقیم کد کلیدی (موتور امتیازدهی، منشأ داده، میان‌افزار، گارد، مهاجرت‌ها)، اجرای واقعی دستورات (typecheck و ۱۹۵ تست) و مقایسه یافته‌ها با مشخصات فنی پیام «تکامل محصول» (وزن معیارها، برچسب‌های هفت‌گانه منشأ، قانون مهاجرت بدون از دست رفتن داده). محدودیت روش: وضعیت نسخه مستقر روی Workers و اعمال مهاجرت‌ها روی Turso عملیاتی از این محیط قابل مشاهده نیست؛ این مورد به‌جای حدس زدن، «نامشخص» علامت خورده است.", { after: 200 }));

// ۳. وضعیت مخزن و عملیات Push
body.push(h1("۳. وضعیت مخزن و عملیات انتشار (Push)"));
body.push(para("پیش از ممیزی، سه کامیت در مخزن محلی از origin/main جلوتر بودند. احراز هویت گیت از طریق helper موجود در پیکربندی مخزن انجام شد که توکن را فقط از متغیر محیطی گذرا می‌خواند؛ تلاش نخست به این دلیل ناموفق بود که متغیر در نشست فعلی خالی بود و اعتبارنامه خالی ارسال می‌شد. با تنظیم همان متغیر در همان نشست، انتشار در یک مرحله انجام شد. توکن در هیچ فایل، کامیت یا لاگ دائمی نوشته نشد و پس از پایان نشست از حافظه محیط پاک می‌شود."));
body.push(tableTitle("جدول ۱ — کامیت‌های منتشرشده به origin/main"));
body.push(makeTable(
  ["کامیت", "موضوع", "وضعیت"],
  [
    ["07024a7", "امتیازدهی نسخه ۲ (۸ معیار + ۳ امتیاز مستقل + دسته‌بندی)، ثبت یک‌خطی هوشمند، رادار فرصت، مالی شش‌گانه، پروفایل عملیاتی", "منتشرشده"],
    ["5e24ddf", "به‌روزرسانی مستندات README برای هسته هوش نسخه ۲", "منتشرشده"],
    ["291e962", "منشأ داده هفت‌برچسبی، گارد تزریق دستور، آداپتور ارائه‌دهنده AI، بازنگری هفتگی", "منتشرشده"],
    ["24bd6b2", "مولد گزارش ممیزی فاز A (docx-js فارسی راست‌به‌چپ)", "منتشرشده — HEAD فعلی"],
  ],
  [18, 60, 22]
));
body.push(para("وضعیت نهایی پس از انتشار: درخت کاری کاملاً تمیز (بدون تغییرات ذخیره‌نشده)، فاصله با origin/main برابر صفر، و سایت مستقر در focusos.hamid-khobee1.workers.dev پاسخ‌گو (کد وضعیت 307 و ریدایرکت به مسیر احراز هویت). این پاسخ فقط نشان‌دهنده زنده بودن سرویس است؛ نسخه مستقر احتمالاً پیش از هسته هوش نسخه ۲ است (بند ۷). در بازبینی مجدد در تاریخ 2026-12-01، هر ۱۹۵ تست در ۱۵ فایل تست و بررسی نوع TypeScript یک‌بار دیگر با صفر خطا اجرا شد و کامیت مولد گزارش (24bd6b2) منتشر و هم‌ترازی نهایی با origin/main راستی‌آزمایی شد.", { before: 140 }));

// ۴. هسته هوش نسخه ۲ — یافته‌های اصلی
body.push(h1("۴. یافته‌های اصلی: معماری و هسته هوش نسخه ۲"));
body.push(para("معماری کلی مطابق هدف است: Next.js 16 با خروجی OpenNext روی Cloudflare Workers، پایگاه داده Turso/LibSQL از طریق Prisma با آداپتور libsql، مدیریت وابستگی و اجرای تست با Bun/Vitest، و فونت فارسی Vazirmatn با چیدمان راست‌به‌چپ. لایه‌بندی ماژولار (scoring، execution، finance، reports، ideas، projects، backups) و لایه اشتراکی lib (auth، api، ai، provenance، audit) از تمایز وظایف منظم برخوردار است: ۶۳ مسیر API، ۱۶ صفحه داشبورد، ۳۲ فایل ماژول و کتابخانه."));
body.push(h2("۴-۱. موتور امتیازدهی هشت‌معیاره"));
body.push(para("موتور امتیازدهی در src/modules/scoring/engine.ts دقیقاً همان وزن‌های مشخصات را پیاده می‌کند؛ جمع وزن‌ها با یک کنترل fail-fast در زمان بارگذاری ماژول به ۱۰۰ گره خورده است. هر معیار در بازه ۰ تا ۱۰۰ تعریف شده و «بالاتر همیشه بهتر» است. سه امتیاز مستقل (جاذبه ایده، تناسب با پروفایل کاربر، اعتبار شواهد) هرگز در یک عدد ادغام نمی‌شوند؛ امتیاز جاذبه و تناسب فقط روی معیارهای «معلوم» محاسبه می‌شوند و وزن معیارهای نامعلوم بازتوزیع می‌گردد. برای امتیاز نهایی قابل مقایسه، معیار نامعلوم با مقدار خنثی مستندشده ۵۰ لحاظ می‌شود اما در فیلد unknownCriteria صراحتاً «ارزیابی‌نشده» علامت می‌خورد."));
body.push(tableTitle("جدول ۲ — وزن معیارهای هشت‌گانه در موتور امتیازدهی (مطابق مشخصات)"));
body.push(makeTable(
  ["معیار", "وزن", "جهت‌گیری"],
  [
    ["پتانسیل درآمد (revenue)", "۲۰", "بالاتر = بهتر"],
    ["شدت مسئله (problemIntensity)", "۱۵", "درد شدیدتر = امتیاز بالاتر"],
    ["امکان اجرای فنی (technicalFeasibility)", "۱۵", "بالاتر = بهتر"],
    ["نیاز به سرمایه کم (lowCapital)", "۱۵", "سرمایه کمتر = امتیاز بالاتر"],
    ["قابلیت خودکارسازی (automation)", "۱۰", "بالاتر = بهتر"],
    ["سهولت دسترسی به مشتری (customerReach)", "۱۰", "آسان‌تر = امتیاز بالاتر"],
    ["سرعت آزمون (testSpeed)", "۱۰", "سریع‌تر = امتیاز بالاتر"],
    ["مزیت رقابتی (competitiveEdge)", "۵", "بالاتر = بهتر"],
    ["جمع وزن‌ها (با کنترل fail-fast)", "۱۰۰", "برابر بودن با ۱۰۰ الزامی است"],
  ],
  [44, 16, 40]
));
body.push(h2("۴-۲. منشأ داده، گارد هوش مصنوعی و سایر اجزا"));
body.push(para("دفتر منشأ داده در src/lib/provenance.ts هر فیلد ایده را با یکی از هفت برچسب (استخراج‌شده، تحقیق‌شده با منبع، استنباطی، برآوردی، تأیید کاربر، نامشخص، ردشده) به‌همراه اطمینان، لینک منبع، زمان بازنگری و شماره نسخه تغییر ذخیره می‌کند. ردیف‌های قدیمی نسخه ۱ نیز از طریق همان پارسر خوانده می‌شوند و تا اقدام خود کاربر بازنویسی نمی‌شوند؛ «استخراج هوش مصنوعی هرگز معادل تأیید کاربر نیست» در کد و تست تثبیت شده است.", { before: 140 }));
body.push(para("گارد تزریق دستور در src/lib/ai/guard.ts دو لایه دارد: پاک‌سازی متن نامعتبر (حذف نویسه‌های کنترلی و دوجهته با حفظ عمدی نیم‌فاصله فارسی، خنثی‌سازی محصورکننده‌های کد و جعل سرنویس نقش) و الحاق یک قاعده تقویتی فارسی به همه پرامپت‌های سیستم؛ الگوها شامل عبارت‌های انگلیسی و فارسی است و هر پرچم در لاگ AIRequest ثبت می‌شود. آداپتور ارائه‌دهنده AI، سقف مصرف ماهانه و ثبت درخواست‌ها نیز پیاده شده‌اند. تفکیک مالی شش‌گانه (بالقوه/برآوردی/واقعی × درآمد/هزینه × در انتظار/تسویه‌شده) با فیلد kind پشتیبانی می‌شود، مدل Opportunity منبع را بدون جعل ثبت می‌کند (خالی برای ورودی دستی و اعتبار پیش‌فرض نامشخص)، و مدل بازنگری هفتگی با API و تست آماده است."));

// ۵. ایمنی مهاجرت پایگاه داده
body.push(h1("۵. ایمنی مهاجرت پایگاه داده (قانون بدون از دست رفتن داده)"));
body.push(para("مهاجرت نخست (20261201090000_intelligence_core) فقط افزودنی است: هیچ ستونی حذف یا تغییرنام نمی‌شود. مقادیر سه ستون قدیمی (feasibility، capital، speed) به ستون‌های نسخه ۲ (technicalFeasibility، lowCapital، testSpeed) منتقل می‌شوند، دو معیار هرگز ارزیابی‌نشده (problemIntensity و competitiveEdge) با مقدار خنثی ۵۰ مقداردهی و در unknownCriteria صراحتاً ثبت می‌شوند، و منبع ردیف به MIGRATED تغییر می‌کند تا رابط کاربری آن‌ها را صادقانه «نامشخص» نشان دهد. تراکنش‌های مالی موجود با پیش‌فرض ACTUAL طبقه‌بندی می‌شوند که با ماهیت واقعی آن‌ها سازگار است."));
body.push(para("مهاجرت دوم (20261201093000_drop_legacy_score_columns) پیش از حذف ستون‌های قدیمی، یک‌بار دیگر انتقال مقادیر را برای ردیف‌های MIGRATED تکرار می‌کند (حاشیه امنیت مضاعف) و سپس سه ستون قدیمی را حذف می‌کند؛ حذف پس از اطمینان از وجود کامل داده در ستون‌های نسخه ۲ انجام می‌شود، پس هیچ داده کاربری از بین نمی‌رود. ارزیابی: طراحی مهاجرت با قانون «مهاجرت کنترل‌شده و بدون از دست رفتن داده» سازگار است. تنها اقدام باقی‌مانده، اعمال همین دو مهاجرت روی پایگاه داده عملیاتی Turso پس از تأیید شماست؛ وضعیت فعلی اعمال آن‌ها نامشخص است و به‌جای فرض، صادقانه ثبت شده است."));

// ۶. وضعیت امنیت و کیفیت
body.push(h1("۶. وضعیت امنیت و کیفیت"));
body.push(para("پایه امنیتی قابل قبول و مستند است: میان‌افزار هدرهای امنیتی با CSP دارای nonce به‌ازای هر درخواست و strict-dynamic می‌سازد؛ نشست با کوکی امضاشده HMAC و بررسی انقضا اعتبارسنجی می‌شود؛ مجوزدهی واقعی در سمت سرور انجام می‌شود و بررسی نمونه‌ای مسیرهای پویا (مانند /api/ideas/[id]) نشان داد همه پرس‌وجوها با شرط مالکیت userId محدود شده‌اند (ضد IDOR)؛ ورودی‌ها با Zod در مرز API اعتبارسنجی می‌شوند؛ محدودیت نرخ به‌صورت پنجره لغزان در حافظه اجرا می‌شود که محدودیت آن برای محیط تک‌کاربر صادقانه مستند شده؛ و گزارش حسابرسی و سقف مصرف AI نیز فعال است."));
body.push(para("کیفیت: هر ۱۹۵ تست در ۱۵ فایل تست پاس شدند (شامل ۱۹ تست موتور امتیازدهی، ۱۵ تست منشأ داده، ۱۳ تست گارد تزریق، ۱۳ تست جریان پایگاه داده و ۵ تست مالی) و بررسی نوع TypeScript با صفر خطا به پایان رسید. اسکن کل src برای نشانه‌های جای‌نگهدار، ماک یا کد ساختگی فقط دو دسته مجاز را یافت: ویژگی placeholder در فرم‌های فارسی و مقدار TODO به‌عنوان وضعیت وظیفه — هیچ ماک، فیک یا جای‌نگهدار واقعی در کد وجود ندارد. دو آزمون مهم هنوز انجام نشده و طبق مشخصات به فازهای بعدی موکول است: سناریوهای پذیرش ۱۷گانه و آزمون امنیت متمرکز پس از استقرار نسخه ۲.", { after: 200 }));

// ۷. شکاف‌ها و ریسک‌ها
body.push(h1("۷. شکاف‌ها، ریسک‌ها و موارد نامشخص"));
body.push(para("شکاف‌های شناسایی‌شده در جدول ۳ فهرست و بر اساس شدت رتبه‌بندی شده‌اند. اصل راهنما «جدول‌های صادقانه» است: هیچ موردی پنهان یا کم‌رنگ نشده و مواردی که اطلاعاتی درباره آن‌ها در دسترس نیست، صراحتاً نامشخص علامت خورده‌اند."));
body.push(tableTitle("جدول ۳ — شکاف‌ها و ریسک‌های شناسایی‌شده"));
body.push(makeTable(
  ["شرح", "شدت", "اقدام لازم"],
  [
    ["نسخه ۲ (هسته هوش) احتمالاً روی Workers مستقر نشده و وضعیت اعمال دو مهاجرت روی Turso عملیاتی نامشخص است", "بالا", "پس از تأیید شما: اعمال مهاجرت‌ها با turso-migrate و سپس build/deploy:cf"],
    ["توکن گیت‌هاب ارائه‌شده در متن گفتگو افشا شده است", "بالا", "ابطال یا چرخش فوری توکن پس از پایان کار توسط شما"],
    ["بازنگری هفتگی API و تست دارد اما صفحه مستقل رابط کاربری ندارد", "متوسط", "افزودن صفحه در فاز B طبق فهرست ۲۴ صفحه‌ای"],
    ["رابط کاربری ثبت پروفایل عملیاتی شخصی و فرایند ادغام ایده‌های مشابه نیازمند راستی‌آزمایی و تکمیل است", "متوسط", "بررسی در فاز B و تکمیل بر اساس فهرست صفحات"],
    ["محدودکننده نرخ در حافظه و به‌ازای هر نمونه اجرا است", "پایین", "برای تک‌کاربر کافی؛ برای چندمستأجری به Turso/Durable Object منتقل شود (مستندشده)"],
  ],
  [52, 14, 34]
));

// ۸. نتیجه‌گیری و گام بعدی
body.push(h1("۸. نتیجه‌گیری، تصمیم مورد نیاز و گام‌های بعدی"));
body.push(para("نتیجه ممیزی: «تأیید مشروط». مخزن سالم، هم‌تراز و مستند است؛ هسته هوش نسخه ۲ کامل، تست‌شده و سازگار با مشخصات است؛ مهاجرت‌ها حافظِ داده‌اند؛ و پایه امنیتی برای استقرار شخصی کافی است. شرط ادامه، دو تصمیم عملیاتی از سوی شماست که در جدول ۴ فهرست شده‌اند: هیچ‌یک از این اقدامات بدون تأیید شما اجرا نخواهد شد، چون تغییر وضعیت عملیاتی و پایگاه داده عملیاتی از عملیات حساس است."));
body.push(tableTitle("جدول ۴ — برنامه اقدام پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "نتیجه مورد انتظار"],
  [
    ["A1 — تأیید اعمال دو مهاجرت روی Turso عملیاتی", "تصمیم شما", "طرح پایگاه داده هم‌تراز با نسخه ۲، بدون از دست رفتن داده"],
    ["A2 — ساخت و استقرار نسخه ۲ روی Workers و بررسی زنده‌بودن", "A1", "هم‌ترازی کامل نسخه مستقر با شاخه main"],
    ["A3 — ابطال/چرخش توکن گیت‌هاب در تنظیمات گیت‌هاب", "پس از پایان امور مخزن", "حذف ریسک استفاده غیرمجاز از توکن افشاشده"],
    ["A4 — فاز B: تکمیل صفحات باقی‌مانده، UI پروفایل و ادغام ایده‌ها، سناریوهای پذیرش ۱۷گانه", "تأیید شما پس از A1 و A2", "پیشرفت نقشه راه تکامل محصول طبق مشخصات"],
    ["A5 — آزمون دودی E2E روی محیط عملیاتی پس از استقرار", "A2", "اثبات عملکرد واقعی روی دامنه زنده"],
  ],
  [46, 20, 34]
));
body.push(para("بر اساس پاسخ شما، اجرای A1 و A2 بلافاصله آغاز می‌شود و سپس فاز B طبق مشخصات اصلی ادامه می‌یابد. تا آن زمان، طبق قاعده «بدون ممیزی، تغییر کد ممنوع»، هیچ تغییری در کد اعمال نشده و نخواهد شد.", { before: 140 }));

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
        title: "گزارش ممیزی مخزن FocusOS",
        subtitle: "ممیزی پیش از آغاز تکامل محصول به سیستم اجرا و درآمد شخصی",
        englishLabel: "PHASE A - REPOSITORY AUDIT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — شاخه main",
          "کامیت مرجع ممیزی: 291e962 — هم‌ترازی نهایی: 24bd6b2 (HEAD = origin/main)",
          "تاریخ گزارش: 2026-12-01",
          "نتیجه: تأیید مشروط — در انتظار تصمیم کاربر",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase A Repository Audit Briefing",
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
            children: [fa("FocusOS — گزارش ممیزی فاز A", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-A-Audit-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
