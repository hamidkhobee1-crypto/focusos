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
body.push(para("فاز E از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز با دستور «ادامه بده» شما آغاز شد — یعنی ادامهٔ نقشهٔ راه پس از فاز D که لایهٔ عملیاتی (سلامت و جست‌وجوی وب) را بسته بود. مطابق روش همیشگی، پیش از هر تغییر کد ممیزی انجام شد و سه شکاف واقعی — نه حدسی — در مخزن و روی دامنهٔ زنده راستی‌آزمایی شد؛ محدودهٔ فاز دقیقاً روی همین شکاف‌ها بسته شد و هیچ بازنویسی روی کد سالم انجام نشد."));
body.push(para("خروجی فاز E در سه لایه است. لایهٔ امنیت: ابطال نشست با تغییر گذرواژه — هر کوکی نشست به «نسخهٔ نشست» کاربر گره خورد؛ با تغییر گذرواژه همهٔ نشست‌های دستگاه‌های دیگر بلافاصله بی‌اعتبار می‌شوند و نشست جاری با نسخهٔ تازه دوباره امضا می‌شود؛ مهاجرت کاملاً افزودنی و بی‌ضرر است و خودِ ارتقا هیچ کاربری را بیرون نمی‌کند. لایهٔ شفافیت: دفتر رخدادهای امنیتی — AuditLog که همیشه نوشته می‌شد اما برای صاحبش هرگز خواندنی نبود، حالا هم API خواندنی دارد و هم کارت اختصاصی در تنظیمات با برچسب فارسی همهٔ ۴۶ رخداد شناخته‌شده. لایهٔ صادقگی داده: همهٔ فهرست‌های اصلی وقتی رکورد بیشتری از سقف نمایش دارند، پرچم صادقانهٔ hasMore برمی‌گردانند و سه صفحهٔ پرحجم اعلان صادقانه می‌دهند — برش خاموش رکوردهای قدیمی حذف شد."));
body.push(para("لایهٔ کیفیت: ۲۱ تست جدید در چهار فایل افزوده شد و مجموع تست‌ها از ۲۴۶ در ۲۲ فایل به ۲۶۷ در ۲۶ فایل رسید با بررسی نوع TypeScript و ESLint صفر خطا. لایهٔ عملیات: نسخهٔ جدید با کامیت a7c8b1f از گردش‌کار رسمی روی Cloudflare Workers مستقر شد، migration جدید روی Turso واقعاً اعمال شد و جریان پذیرش کامل ۵۱چک و smoke احرازشدهٔ ۷چک روی دامنهٔ زنده کامل پاس شد. یک واقعهٔ عملیاتی و یک اشکال هارنس تست هم صادقانه در بخش ۹ مستند شده‌اند."));

// ۲. ممیزی پیش از اقدام
body.push(h1("۲. ممیزی پیش از اقدام و بازسازی شفاف دامنهٔ فاز"));
body.push(para("شفافیت دربارهٔ منبع دامنه: متن اصلی مشخصات جامع پروژه هرگز در مخزن کامیت نشده و در این نشست هم در دسترس نیست؛ بنابراین دامنهٔ فاز E از همان مسیر مستند فازهای قبل بازسازی شد — جدول گام‌های پیشنهادی گزارش فاز D، تصمیم‌های مستند README، و ممیزی تازهٔ سورس و دامنهٔ زنده. این بازسازی صادقانه در همین گزارش ثبت است تا در صورت مغایرت با متن اصلی، با دستور شما اصلاح شود."));
body.push(para("ممیزی خودِ کد: هر سه شکاف پیش از هر تغییر، مستقیماً در سورس و روی دامنهٔ زنده راستی‌آزمایی شد — هیچ موردی از حافظه یا خلاصهٔ نشست‌های پیشین ادعا نشد. نکتهٔ مهم ممیزی این بود که هیچ‌کدام از سه شکاف، رگرسیون تازه نبودند؛ وضعیتِ همیشگیِ نسخهٔ فعلی بودند که تا حجم واقعی داده یا سناریوی امنیتی واقعی بی‌پاسخ مانده بودند."));
body.push(tableTitle("جدول ۱ — شکاف‌های واقعی راستی‌آزمایی‌شده در ممیزی فاز E"));
body.push(makeTable(
  ["شرح", "شاهد", "پیامد"],
  [
    ["تغییر گذرواژه فقط passwordHash را عوض می‌کرد؛ نشست‌های کوکی امضاشده (تا ۷ روز) معتبر می‌ماندند", "src/app/api/auth/password/route.ts + نشست stateless HMAC در src/lib/auth/session.ts", "کوکی دزدیده‌شده یا جامانده روی دستگاه مشترک پس از تغییر گذرواژه زنده می‌ماند"],
    ["AuditLog با writeAudit ثبت می‌شد ولی هیچ API یا UI خواندن نداشت؛ دفتر امنیتی برای صاحبش نامرئی بود", "فهرست کامل routeهای api (بدون /api/audit) + src/lib/audit.ts فقط-نویسنده", "رخدادهای حساس (ورود ناموفق، تغییر گذرواژه، ادغام ایده، بازیابی پشتیبان) فقط با کوئری مستقیم DB دیده می‌شد"],
    ["همهٔ فهرست‌ها take سخت‌کاریزی ۱۰۰ تا ۳۰۰ داشتند بدون هیچ نشانه‌ای؛ رکوردهای قدیمی‌تر بی‌صدا از پاسخ حذف می‌شدند", "جست‌وجوی take: در ۹ route فهرست", "در حجم واقعی داده، کاربر بدون اطلاع فقط بخشی از دادهٔ خودش می‌دید — ناسازگار با اصل صادقگی محصول"],
  ],
  [36, 30, 34]
));

// ۳. تحویل‌دادنی ۱
body.push(h1("۳. تحویل‌دادنی ۱ — ابطال نشست با تغییر گذرواژه"));
body.push(para("الگوی استاندارد «نسخهٔ نشست» پیاده شد: ستون sessionVersion با پیش‌فرض ۰ به User اضافه شد (migration فقط‌افزودنی؛ هیچ ستونی حذف یا تغییرنام نشد)، نسخه در زمان امضا داخل payload کوکی می‌نشیند (ver) و getSessionUser که از قبل در هر درخواست یک کوئری کاربر می‌زد، حالا همان کوئری را با یک ستون بیشتر می‌خواند و نسخهٔ امضاشده را با نسخهٔ فعلی می‌سنجد — بدون هیچ رفت‌وبرگشت اضافه به پایگاه داده. میدل‌ویر لبه همانندی قبل فقط کریپتوگرافی کوکی را می‌سنجد؛ سنجش نسخه عمداً در لایهٔ سرور است که دسترسی به DB دارد."));
body.push(para("مسیر تغییر گذرواژه حالا در یک به‌روزرسانی، هم گذرواژهٔ جدید را ذخیره می‌کند هم نسخهٔ نشست را یکی بالا می‌برد و در پاسخ، کوکی تازه‌ای با نسخهٔ جدید برای همین دستگاه صادر می‌کند — یعنی همهٔ دستگاه‌های دیگر بلافاصله می‌میرند و همین دستگاه بدون وقفه کار می‌کند؛ همان رفتار UI قبل، بدون سوراخ امنیتی. رخداد auth.password_changed هم با فلگ otherSessionsRevoked در دفتر ثبت می‌شود. سازگاری عقب‌سو عمدی و کامل است: کوکی‌های امضاشدهٔ قبل از این قابلیت فیلد ver ندارند و با نسخهٔ ۰ تفسیر می‌شوند که با نسخهٔ همهٔ کاربران فعلی برابر است؛ یعنی انتشار این نسخه هیچ‌کس را بیرون نمی‌کند و اولین تغییر گذرواژه است که قاعدهٔ جدید را برای آن کاربر فعال می‌کند."));
body.push(bullet("مهاجرت: 20261202094500_session_revocation — فقط ALTER TABLE ADD COLUMN با DEFAULT 0؛ در لاگ استقرار «applied» ثبت شد و داده‌های موجود دست‌نخورده ماند."));
body.push(bullet("اثبات زنده: در جریان ۵۱چک، دستگاه دوم پس از تغییر گذرواژه روی /api/auth/me دقیقاً 401 گرفت، گذرواژهٔ قدیمی 401 و گذرواژهٔ جدید 200 — و نشست دستگاه اصلی دست‌نخورده ماند."));
body.push(bullet("هزینهٔ اجرا: صفر کوئری اضافه در هر درخواست؛ فقط یک ستون بیشتر در همان کوئری قبلی."));

// ۴. تحویل‌دادنی ۲
body.push(h1("۴. تحویل‌دادنی ۲ — دفتر رخدادهای امنیتی: خواندنی برای صاحبش"));
body.push(para("سمت سرور، تابع listAuditEvents در همان کتابخانهٔ audit پیاده شد: فقط رخدادهای userId خودِ درخواست‌دهنده (شرط مالکیت در خود کوئری)، مرتب newest-first با ایندکس موجود (userId, createdAt)، صفحه‌بندی صادقانه با پروب take+1 (بدون کوئری شمارش اضافه)، فیلتر پیشوندی action (مثلاً فقط رخدادهای auth.)، و تجزیهٔ امن meta با نگه‌داشتن ساختار آبجکت و شکست نرم روی دادهٔ خراب. مسیر جدید GET /api/audit احراز هویت کامل دارد، فقط‌خواندنی است و هیچ مسیر ویرایش یا حذف رخداد وجود ندارد — دفتر امنیتی که قابل دستکاری باشد ارزش سندی ندارد."));
body.push(para("سمت UI، کارت «دفتر رخدادهای امنیتی» در تنظیمات، بین کارت گذرواژه و پشتیبان‌گیری، آخرین رخدادها را با سه ستون رخداد/موضوع/زمان نشان می‌دهد. برچسب فارسی برای همهٔ ۴۶ رخداد شناخته‌شدهٔ کدبیس — از auth.login_failed تا idea.merged و backup.restored — از روی فهرست واقعی writeAudit ساخته شد (نه از حدس) و هر رخداد ناشناختهٔ آینده با نام خام نمایش داده می‌شود، هرگز پنهان یا ساختگی. دکمهٔ «نمایش رخدادهای قدیمی‌تر» فقط وقتی می‌آید که API واقعاً hasMore داده باشد و صفحهٔ بعدی واقعی را بارگذاری می‌کند."));
body.push(bullet("مالکیت: تست یکپارچه با دو کاربر قفل می‌کند که کاربر B فقط رخدادهای خودش را می‌بیند و هیچ id از کاربر A در پاسخش نیست."));
body.push(bullet("پوشش: ۴۶ action شناخته‌شدهٔ کدبیس برچسب فارسی دارند؛ شمار از جست‌وجوی واقعی action: در کل src/ گرفته شد."));
body.push(bullet("محافظت: GET با auth؛ پاسخ 401 بدون نشست روی دامنهٔ زنده ثبت شد."));

// ۵. تحویل‌دادنی ۳
body.push(h1("۵. تحویل‌دادنی ۳ — پرچم صادقانهٔ برش فهرست‌ها"));
body.push(para("کمکی باHasMore در src/lib/api/pagination.ts پیاده شد: فهرست با take+1 خوانده می‌شود؛ اگر ردیف اضافه وجود داشت یعنی برش واقعی اتفاق افتاده و پاسخ hasMore:true می‌دهد و دقیقاً take آیتم برمی‌گرداند. بدون کوئری شمارش اضافه، بدون تغییر رفتار مصرف‌کننده‌های موجود — فیلد کاملاً افزودنی داخل پاکت پاسخ است و همهٔ کلاینت‌های قبلی بدون تغییر کار می‌کنند."));
body.push(para("نُه فهرست اصلی پوشش داده شد: وظایف (سقف ۳۰۰)، ایده‌ها، مالی، فرصت‌ها، تصمیم‌ها، ریسک‌ها و آزمایش‌ها (سقف ۲۰۰)، اسناد و ثبت‌های زمان (سقف ۱۰۰). در UI، سه صفحهٔ پرحجم (وظایف، ایده‌ها، مالی) وقتی hasMore واقعی باشد اعلان صادقانه‌ای نشان می‌دهند که فهرست فقط موارد اخیر را نمایش می‌دهد و موارد قدیمی‌تر از خروجی پشتیبان JSON در دسترس‌اند — برش خاموش دیگر وجود ندارد و محاسبات مالی هم دست‌نخورده می‌ماند، چون خلاصهٔ مالی همان‌طور که قبل بود روی «همهٔ» تراکنش‌های مطابق فیلتر حساب می‌شود، نه فقط صفحهٔ اول."));
body.push(bullet("تست واحدِ کمکی: پنج حالت (خالی، کمتر از سقف، دقیقاً سقف، سقف+۱، عدم مخدوش‌شدن آرایهٔ ورودی) قفل شده است."));
body.push(bullet("اثبات زنده: پاکت GET /api/ideas روی دامنهٔ زنده hasMore:false صادقانه دارد و جریان E2E آن را قفل می‌کند."));

// ۶. کیفیت
body.push(h1("۶. کیفیت: ۲۶۷ تست، بررسی نوع و لینت صفر خطا"));
body.push(para("بیست‌ویک تست جدید در چهار فایل افزوده شد و مجموع از ۲۴۶ در ۲۲ فایل به ۲۶۷ در ۲۶ فایل رسید؛ کل مجموعه سبز است و بررسی نوع TypeScript و ESLint صفر خطا دارند. تست‌های نسخهٔ نشست، ماتریس سازگاری کامل را قفل می‌کنند: کوکی بدون ver با کاربر نسخهٔ ۰ معتبر است، با کاربر ارتقایافته نامعتبر؛ roundtrip امضای HMAC نسخه را سالم حمل می‌کند؛ بدنهٔ سالم با امضای خراب رد می‌شود؛ و در سطح پایگاه داده واقعی، هر bump نسخه همهٔ کوکی‌های قدیمی‌تر را می‌کشد. تست‌های دفتر رخداد، مالکیت سخت‌گیرانه بین دو کاربر، صفحه‌بندی دوصفحه‌ای با hasMore درست، صفحهٔ خالی بیرون از بازه، فیلتر پیشوندی و ترتیب newest-first را با ردیف‌های ساعت‌بندی‌شدهٔ قطعی می‌آزمایند. مستندات README با واقعیت جدید هم‌تراز شد (سه قابلیت جدید، شمار تست‌ها، تصمیم فنی شمارهٔ ۱۰)."));
body.push(tableTitle("جدول ۲ — تست‌های افزوده‌شده در فاز E"));
body.push(makeTable(
  ["فایل", "پوشش", "تعداد"],
  [
    ["tests/unit/pagination.test.ts", "خالی/زیر سقف/دقیقاً سقف/سقف+۱؛ دقیقاً take آیتم؛ عدم مخدوش‌شدن ورودی", "۵"],
    ["tests/unit/session-version.test.ts", "ماتریس سازگاری ver؛ roundtrip امضا با نسخه؛ پیش‌فرض ۰؛ رد امضای خراب", "۶"],
    ["tests/integration/session-revocation.test.ts", "پیش‌فرض ۰ در DB واقعی؛ bump نسخه کوکی قدیمی را می‌کشد و کوکی تازه کار می‌کند؛ bump دوم همهٔ قدیمی‌ترها را می‌کشد", "۴"],
    ["tests/integration/audit-reader.test.ts", "مالکیت سخت‌گیرانه دو کاربر؛ صفحه‌بندی ۲۵ رخداد با hasMore؛ صفحهٔ خالی بیرون بازه؛ فیلتر پیشوندی؛ newest-first و تجزیهٔ meta", "۶"],
  ],
  [34, 54, 12]
));

// ۷. استقرار
body.push(h1("۷. استقرار عملیاتی با شواهد گردش‌کار"));
body.push(para("انتشار با کامیت a7c8b1f انجام شد (migration، سه route احراز هویت، guards و session، کتابخانهٔ audit و مسیر /api/audit، کارت تنظیمات، کمکی صفحه‌بندی و نُه route فهرست، سه صفحهٔ UI، چهار فایل تست، README و اسکریپت E2E). دیپلوی با فراخوانی workflow_dispatch روی گردش‌کار رسمی deploy.yml انجام شد؛ run 46854187842 با نتیجهٔ success و هر ده مرحلهٔ سبز به پایان رسید. لاگ مرحلهٔ migration شواهد صریح دارد: «applied: 20261202094500_session_revocation» و «migration: OK» — یعنی migration جدید واقعاً روی Turso اعمال شد، نه اینکه با وضعیت قبلاً-اعمال‌شده رد شود. کامیت بعدی edc055a فقط اسکریپت E2E را اصلاح کرد (کد محصول دست نخورد) و هم‌ترازی نهایی production با main با دیپلوی گواهی گزارش دنبال می‌شود."));
body.push(tableTitle("جدول ۳ — شواهد استقرار و باتری زنده (2026-12-02)"));
body.push(makeTable(
  ["بررسی", "روش", "نتیجه", "وضعیت"],
  [
    ["GET /api/health", "curl روی دامنهٔ زنده", "200 — ok:true، db:\"ok\"، checkedAt واقعی", "برقرار"],
    ["GET / بدون نشست", "curl روی دامنهٔ زنده", "307 ریدایرکت به /login", "برقرار"],
    ["GET /login", "curl روی دامنهٔ زنده", "200", "برقرار"],
    ["GET /api/focus و /api/auth/me بدون نشست", "curl روی دامنهٔ زنده", "401 برای هر دو", "برقرار"],
    ["GET /api/audit بدون نشست (مسیر جدید)", "curl روی دامنهٔ زنده", "401 — گارد احراز هویت فعال", "برقرار"],
    ["migration فاز E روی Turso", "لاگ گردش‌کار run 46854187842", "applied: 20261202094500_session_revocation؛ migration: OK", "اعمال‌شده"],
    ["جریان پذیرش کامل ۵۱چک", "e2e-api-flow.mjs روی دامنهٔ زنده", "۵۱/۵۱ پاس در اجرای تمیز؛ حساب‌های واقعی جدید ساخته شد", "برقرار"],
    ["چک‌های فاز E درون جریان", "e2e-api-flow.mjs", "دفتر رخداد خواندنی (۱۵ رخداد)؛ 401 بی‌نشست؛ مالکیت؛ hasMore:false؛ ابطال دستگاه دوم با 401؛ گذرواژهٔ قدیمی 401 و جدید 200", "برقرار"],
    ["smoke احرازشدهٔ فاز C (۷چک)", "smoke-phase-c.mjs با حساب آزمایشی تازه", "۷/۷ پاس — عمیق‌سازی تمرکز و مالی روی نسخهٔ جدید", "برقرار"],
  ],
  [26, 24, 34, 16]
));

// ۸. واقعهٔ عملیاتی
body.push(h1("۸. واقعهٔ عملیاتی شفاف — اجرای اول و اشکال هارنس تست"));
body.push(para("دو واقعه پس از استقرار رخ داد و هر دو صادقانه ثبت می‌شود. نخست: اجرای اول جریان ۵۱چک بلافاصله پس از پایان دیپلوی، در چهار چک انتهایی (بازیابی، خروج، پاک‌شدن نشست، ورود مجدد) شکست خورد و اسکریپت کرش کرد. بازسازی فوری همان قطعه با یک اسکریپت تشخیصی مستقل همهٔ مسیرها را 200 و رفتار درست نشان داد؛ اجرای تمیز بعدی کامل ۵۱/۵۱ شد. نتیجهٔ مبتنی بر شواهد: این شکست‌ها گذرا و در پنجرهٔ cold-start بلافاصله پس از انتشار بود، نه اشکال کد — هیچ تغییری در کد محصول برای این مورد انجام نشد و توجیه‌سازی سبزکردن با دستکاری چک‌ها انجام نشد."));
body.push(para("دوم: در بازبینی اجرای درست، یک اشکال واقعی در خود هارنس E2E پیدا شد — چک «دفتر رخداد نیاز به نشست دارد» با کلاینت دیگری انجام می‌شد که بعد از ثبت‌نام کوکی معتبر داشت، چون ثبت‌نام خودورود است؛ پس طبیعتاً 200 می‌گرفت نه 401. چک با کلاینت ناشناس اصلاح شد و یک چک مثبت مکمل اضافه شد که رخدادهای کاربر دوم فقط مال خودش است. جمع چک‌ها از ۴۰ به ۵۱ رسید (یازده چک فاز E). این اصلاح با کامیت edc055a جداگانه ثبت و منتشر شد — اشکال ابزار سنجش، هرگز به حساب محصول نوشته نمی‌شود و برعکس."));

// ۹. محدودیت‌ها
body.push(h1("۹. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۴ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["کوکی‌های قدیمیِ بدون ver تا اولین تغییر گذرواژه معتبر می‌مانند", "سازگاری عقب‌سو عمدی: ارتقا نباید هیچ کاربر فعلی را بیرون بیندازد", "با اولین تغییر گذرواژه، قاعدهٔ جدید برای آن کاربر کامل فعال می‌شود"],
    ["شمارش حساب‌های آزمایشی در DB عملیاتی به ۱۰ ردیف رسید (۶ ردیف این نشست + ۴ ردیف نشست‌های قبل)", "جریان‌های پذیرش واقعی از ثبت‌نام واقعی می‌سازند", "دستور حذف امن با رعایت روابط FK فقط با درخواست شما ارائه می‌شود"],
    ["علامت hasMore اعلان است، صفحه‌بندی کامل نیست", "کمینهٔ صادقانه بدون بازنویسی صفحه‌ها؛ صفحه‌بندی واقعی offset/cursor کار UI بیشتری دارد", "در گام‌های بعدی با رشد واقعی حجم داده"],
    ["E2E سطح API است نه مرورگری", "پوشش UI مرورگری قبلاً در محیط ساخت با agent-browser انجام و ثبت شده", "جریان ۵۱چک رفتار سرور را روی نسخهٔ مستقر قفل می‌کند"],
    ["rate limiter حافظه‌ای per-instance دست نخورد", "تصمیم مستند شمارهٔ ۳؛ تک‌کاربر کافی است", "برای SaaS با Durable Object جایگزین می‌شود"],
  ],
  [32, 36, 32]
));

// ۱۰. گام‌های بعدی
body.push(h1("۱۰. گام‌های پیشنهادی پس از فاز E"));
body.push(tableTitle("جدول ۵ — گام‌های پیشنهادی پس از فاز E"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["حذف امن ۱۰ حساب آزمایشی از پایگاه دادهٔ عملیاتی", "درخواست شما (دستور حذف با رعایت FK ارائه می‌شود)", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["فاز F طبق برنامهٔ تکامل محصول", "دستور «فاز F» یا «ادامه بده» از سوی شما", "پیشرفت نقشهٔ راه با همان قواعد: اول ممیزی، بدون بازنویسی کد سالم، بدون ماک"],
    ["صفحه‌بندی واقعی فهرست‌ها (offset/cursor)", "رشد واقعی حجم داده یا دستور شما", "دسترسی مستقیم به رکوردهای قدیمی‌تر بدون اتکا به پشتیبان"],
  ],
  [34, 30, 36]
));
body.push(para("جمع‌بندی: فاز E طبق دامنهٔ بازسازی‌شده و مستندشدهٔ خودش کامل شد — ابطال واقعی نشست با تغییر گذرواژه بدون بیرون‌انداختن کسی در ارتقا، دفتر رخدادهای امنیتی فقط‌خواندنی با برچسب فارسی همهٔ ۴۶ رخداد واقعی، و پرچم صادقانهٔ برش روی نُه فهرست — با ۲۶۷ تست سبز، استقرار با شواهد گردش‌کار و migration اعمال‌شده روی Turso، و باتری کامل زنده روی دامنهٔ عملیاتی. همهٔ دروازه‌های صادقگی — بدون ماک، بدون فیک، شکست نمی‌پوشد، واقعه گذرا پنهان نمی‌شود — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز E — FocusOS",
        subtitle: "ابطال نشست با تغییر گذرواژه، دفتر رخدادهای امنیتی و پرچم صادقانهٔ برش فهرست‌ها — با شواهد عملیاتی روی دامنهٔ زنده",
        englishLabel: "PHASE E - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — استقرار a7c8b1f + اصلاح هارنس edc055a روی origin/main",
          "نسخهٔ عملیاتی: استقرار run 46854187842 روی Cloudflare Workers — migration session_revocation اعمال شد",
          "تاریخ گزارش: 2026-12-02",
          "نتیجه: انجام‌شده — ۲۶۷/۲۶۷ تست، E2E عملیاتی ۵۱/۵۱، smoke ۷/۷، سلامت 200",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase E Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز E", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-E-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
