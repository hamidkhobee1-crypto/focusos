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
body.push(para("فاز B از برنامه تکامل محصول FocusOS با نتیجه «انجام‌شده و مستقر در عملیات» به پایان رسید. هر سه تحویل‌دادنی تعریف‌شده برای این فاز تکمیل شد: صفحهٔ مستقل پروفایل عملیاتی (/profile)، تکمیل و راستی‌آزمایی ادغام ایده‌های مشابه و صفحهٔ بازنگری هفتگی، و سناریوهای پذیرش ۱۷گانه به‌صورت تست‌های خودکار واقعی روی پایگاه داده و سرویس‌های واقعی. نسخهٔ نهایی با کامیت bf7636f به origin/main منتشر و از طریق گردش‌کار رسمی روی Cloudflare Workers مستقر شد (نسخهٔ فعال e123a320-4a46-45cc-a6d7-81d9765c48dd)."));
body.push(para("کیفیت: هر ۲۲۲ تست در ۱۷ فایل تست پاس شدند (۱۰ سناریوی پذیرش جدید A10 تا A17 در همین فاز افزوده شد)، بررسی نوع TypeScript با صفر خطا و ساخت نسخهٔ تولید با موفقیت انجام شد و مسیر جدید /profile در خروجی ساخت ثبت گردید. آزمون دود واقعی روی دامنهٔ زنده همهٔ معیارها را تأیید کرد: ریدایرکت احراز هویت برای صفحات محافظت‌شده (شامل مسیر جدید /profile)، پاسخ ۲۰۰ فارسی راست‌به‌چپ صفحهٔ ورود، کد ۴۰۱ برای همهٔ APIهای نیازمند نشست و کد ۴۰۵ برای مسیر فقط-POST ادغام ایده‌ها."));
body.push(para("دو محدودیت صادقانه باقی است و پنهان نشده: نخست، آزمون عملکردی با نشست معتبر روی محیط عملیاتی انجام نشد چون نیازمند ساخت حساب آزمایشی در پایگاه دادهٔ عملیاتی است و طبق قاعدهٔ «عملیات حساس نیازمند تأیید کاربر» بدون اجازهٔ شما اجرا نمی‌شود؛ پوشش معتبرشده در سطح تست‌های پذیرش (پایگاه داده و سرویس واقعی) انجام شده است. دوم، توکن گیت‌هاب استفاده‌شده در این نشست همان توکن افشاشدهٔ پیشین است و باید پس از پایان کار ابطال شود (اقدام A3، هنوز معلق)."));

// ۲. دامنه و روش
body.push(h1("۲. دامنه، روش و قاعدهٔ «اول ممیزی»"));
body.push(para("طبق قاعدهٔ الزامی برنامه، پیش از هر تغییر کد، ممیزی وضعیت فعلی انجام شد. در ابتدای فاز B مشخص شد که یک نشست پیشین (که به دلیل پایان ظرفیت گفتگو ناتمام مانده بود) بخشی از کار فاز B را انجام و با کامیت 49f55bf منتشر کرده است. این کامیت به‌جای بازنویسی، به‌طور کامل بازبینی و راستی‌آزمایی شد: صفحهٔ بازنگری هفتگی (۳۶۴ خط)، endpoints تشخیص و ادغام ایده‌های مشابه با رابط کاربری، ناوبری موبایل (چهار مسیر اصلی + «بیشتر») و سناریوهای پذیرش A1 تا A9 همگی سالم و کامل بودند؛ محتوا با مخزن یکسان بود و فقط اختلاف مجوز فایل (نویز chmod) میان نسخهٔ محلی و مخزن دیده می‌شد که با هم‌ترازی صفر حل گردید."));
body.push(para("در ممیزی دو «مشکوک» بررسی شد که هر دو محصول نقص نمایش خروجی ابزار در محیط اجرا بودند و نه خطای واقعی کد: نام پوشهٔ مسیر پویا milestones/[milestoneId] همیشه صحیح بوده و خط ۱۹۵ صفحهٔ ایده‌ها نیز سالم بوده است (راستی‌آزمایی با خواندن بایت‌به‌بایت نام پوشه با od). بر همین اساس هیچ بازنویسی روی کد سالم انجام نشد و تنها کار واقعی باقی‌مانده، سه مورد زیر بود: ساخت صفحهٔ مستقل پروفایل عملیاتی، افزودن سناریوهای پذیرش A10 تا A17 بر پایهٔ رفتار واقعی ماژول‌ها (نه حدس)، و استقرار نهایی با آزمون دود. روش نوشتن تست‌ها «صادقانه» بود: هر ادعا فقط بعد از خواندن کد ماژول مربوطه نوشته شد و دو فرض نادرست اولیه (فرمت الگوریتم هش و شباهت صفر‌ونه‌صددرصدی) پس از شکست تست، به رفتار واقعی اصلاح شد — یعنی تست‌ها کد را تأیید می‌کنند، نه اینکه کد برای پاس شدن تست خم شود."));

// ۳. تحویل‌دادنی ۱: صفحهٔ پروفایل عملیاتی
body.push(h1("۳. تحویل‌دادنی ۱ — صفحهٔ مستقل پروفایل عملیاتی (/profile)"));
body.push(para("پیش از این فاز، ده فیلد پروفایل عملیاتی شخصی (مهارت‌ها، ساعات آزاد هفتگی، سقف سرمایه، دستگاه‌ها، سطح تجربه، ترجیح پروژه، سطح خودکارسازی، محدودیت‌ها، اهداف کوتاه‌مدت و بلندمدت) فقط داخل صفحهٔ تنظیمات قابل ویرایش بود و هیچ نمای یکپارچه و مستقلی نداشت. صفحهٔ جدید /profile یک نمای صادقانه و فقط-خواندنی از همین داده‌هاست که از همان منبع واحد (context تنظیمات متصل به /api/auth/me) می‌خواند؛ بنابراین فرم ویرایش تکرار نشده و هیچ نسخهٔ دوم از داده ساخته نشده است."));
body.push(bullet("هر فیلد یا مقدار واقعی دارد یا صراحتاً «نامشخص» نشان داده می‌شود — خالی/صفر/UNKNOWN هرگز به مقدار جعلی تبدیل نمی‌شود (هم‌راستا با پیش‌فرض‌های پایگاه داده و رفتار موتور امتیازدهی)."));
body.push(bullet("شمارش تکمیل واقعی («X از ۱۰») فقط با شمردن فیلدهای پرشدهٔ واقعی محاسبه می‌شود؛ نوار پیشرفت از همین عدد می‌آید و درصد ساختگی وجود ندارد."));
body.push(bullet("زمان آخرین «ذخیرهٔ صریح پروفایل» (profileCompletedAt) در صورت وجود نشان داده می‌شود و در نبود آن، صادقانه اعلام می‌شود که ذخیرهٔ کامل انجام نشده است."));
body.push(bullet("کارت «این پروفایل کجا به کار می‌رود؟» وزن‌های واقعی امتیاز «تناسب با شرایط شما» را از کد موتور امتیازدهی توضیح می‌دهد: توان فنی ۳۰٪، سرمایهٔ کم ۲۵٪، سرعت آزمایش ۲۵٪، خودکارسازی ۲۰٪ — و این‌که معیار نامعلوم حذف و وزنش بازتوزیع می‌شود و این امتیاز جایگزین شواهد واقعی نمی‌شود."));
body.push(para("اتصال‌های ناوبری کامل شد: مسیر /profile به فهرست محافظت‌شدهٔ میان‌افزار افزوده شد (کاربر بدون نشست به /login با پارامتر next هدایت می‌شود)، آیتم «پروفایل عملیاتی» به نوار کناری و منوی «بیشتر» موبایل اضافه شد (تا سقف مشخصات: ۴ مسیر اصلی + بیشتر) و صفحهٔ راهنما نیز این صفحه را معرفی می‌کند. متن README نیز به‌روزرسانی شد تا مستندات با واقعیت کد هم‌خوان بماند."));

// ۴. تحویل‌دادنی ۲: ادغام ایده‌ها و بازنگری هفتگی
body.push(h1("۴. تحویل‌دادنی ۲ — راستی‌آزمایی ادغام ایده‌ها و بازنگری هفتگی"));
body.push(para("هر دو قابلیت در نشست پیشین ساخته شده بودند و در این فاز با تست‌های پذیرش جدید قفل شدند تا رفتارشان تضمین‌شده بماند. ادغام ایده‌های مشابه: ایدهٔ جذب‌شده هرگز حذف نمی‌شود و با وضعیت ARCHIVED و یادداشت صریح فارسی دربارهٔ محل ادغام باقی می‌ماند؛ فقط فیلدهای خالی ایدهٔ اصلی از ایدهٔ دوم پر می‌شود (هیچ محتوایی بازنویسی نمی‌شود)؛ برچسب‌ها و لینک‌های تحقیق اجتماع و بدون تکرار می‌شوند؛ برچسب منشأ هر فیلد منتقل‌شده با خود فیلد می‌آید (تأیید ساختگی ساخته نمی‌شود)؛ کل عملیات در یک تراکنش انجام و در Audit Log با شناسهٔ هر دو ایده ثبت می‌شود؛ و ادغام بین دو کاربر متفاوت با ۴۰۴، ادغام ایده با خودش با ۴۰۰ و ادغام ایدهٔ غیر-صندوق با ۴۰۹ مسدود است."));
body.push(para("بازنگری هفتگی: قید یکتایی (کاربر، هفته) در سطح پایگاه داده تضمین می‌کند برای هر هفته فقط یک رکورد وجود دارد؛ ذخیرهٔ مجدد همان هفته فقط همان هفته را جایگزین می‌کند و هفته‌های دیگر دست‌نخورده می‌مانند؛ و مقدار زمان واقعی دقیقاً همان چیزی است که کاربر نوشته — حتی وقتی زمان تمرکز واقعی ثبت شده باشد، رکورد تازهٔ بازنگری بدون عدد، صفر می‌ماند و هرگز از داده‌های دیگر «پر» نمی‌شود. صفحهٔ مستقل /weekly-review با انتخاب هفته، ویرایش با تأیید صریح و فهرست مرورهای قبلی نیز از نشست پیشین تأیید شد."));

// ۵. سناریوهای پذیرش
body.push(h1("۵. سناریوهای پذیرش ۱۷گانه — همه سبز"));
body.push(para("فهرست کامل سناریوها در جدول ۱ آمده است. سناریوهای A1 تا A9 در نشست پیشین ساخته شده بودند و A10 تا A17 در این نشست افزوده شدند؛ هر ۱۷ سناریو در اجرای نهایی پاس شدند. هر سناریو به‌جای شبیه‌سازی، پایگاه دادهٔ واقعی آزمون (LibSQL) و سرویس‌های واقعی ماژول‌ها را به کار می‌گیرد."));
body.push(tableTitle("جدول ۱ — سناریوهای پذیرش ۱۷گانه و آنچه اثبات می‌کنند"));
body.push(makeTable(
  ["سناریو", "تضمین اصلی", "وضعیت"],
  [
    ["A1 — قطع هوش مصنوعی", "جریان ایده (ثبت/ویرایش/حذف) و امتیازدهی بدون هیچ فراخوانی AI کار می‌کند", "پاس (قبلی)"],
    ["A2 — جداسازی کاربران", "کاربر B در هیچ ماژولی ردیفی از کاربر A نمی‌بیند؛ حذف ایدهٔ دیگری ۴۰۴ است", "پاس (قبلی)"],
    ["A3 — پشتیبان/بازیابی", "چرخهٔ خروجی/حذف/بازیابی بدون از دست رفتن داده؛ بازیابی ردیف بیگانه را وارد نمی‌کند", "پاس (قبلی)"],
    ["A4 — مالی شش‌گانه", "بالقوه/برآوردی هرگز وارد سود خالص نمی‌شوند؛ ردیف قدیمی واقعی لحاظ می‌شود", "پاس (قبلی)"],
    ["A5 — استخراج ≠ تأیید", "فیلدهای AI تا تأیید صریح «استخراج‌شده» می‌مانند", "پاس (قبلی)"],
    ["A6 — نامعلوم صادقانه", "مقدار خنثی ۵۰ + پرچم صریح + بازتوزیع وزن در امتیازهای مستقل", "پاس (قبلی)"],
    ["A7 — گارد تزریق", "ماسک عبارت‌های تزریق فارسی/انگلیسی، حفظ نیم‌فاصله، حذف کنترلی‌ها", "پاس (قبلی)"],
    ["A8 — محدودیت نرخ", "دقیقاً تا سقف پنجره مجاز، سپس بلاک با retryAfter", "پاس (قبلی)"],
    ["A9 — زمان تمرکز واقعی", "جلسهٔ رهاشده هرگز موفقیت حساب نمی‌شود؛ شروع دوباره idempotent", "پاس (قبلی)"],
    ["A10 — بازنگری هفتگی", "یک رکورد برای هر هفته؛ جایگزینی فقط همان هفته؛ صفر هرگز خودکار پر نمی‌شود", "پاس (جدید)"],
    ["A11 — ادغام ایده‌ها", "آرشیو نه حذف؛ فقط فیلد خالی؛ اجتماع برچسب/لینک؛ منشأ می‌آید؛ Audit؛ گاردها", "پاس (جدید)"],
    ["A12 — تشخیص مشابه", "نرمال‌سازی فارسی (نیم‌فاصله، ی/ک عربی، ارقام)؛ آستانهٔ ۲۰٪؛ فقط صندوق خودش؛ excludeId", "پاس (جدید)"],
    ["A13 — حافظهٔ تصمیم", "پیش‌بینی و واقعیت عیناً نمایش داده می‌شوند؛ هیچ درصد دقت ساختگی در قرارداد نیست", "پاس (جدید)"],
    ["A14 — اعتبار شواهد", "بدون شواهد واقعی صفر است؛ منبع AI هیچ امتیازی نمی‌دهد؛ سقف ۱۰۰", "پاس (جدید)"],
    ["A15 — دسته‌بندی قطعی", "ترتیب و آستانه‌های مستند (۶۵/۶۰/۴۰ و...) با دلیل فارسی غیرخالی", "پاس (جدید)"],
    ["A16 — برنامهٔ روزانه", "ظرفیت واقعی ۱۲۰ دقیقه؛ روز استراحت صریح؛ علت انتقال الزامی؛ مالکیت", "پاس (جدید)"],
    ["A17 — امنیت احراز هویت", "هش PBKDF2 خودتوصیفی با نمک یکتا؛ نشست دستکاری/انقضا را رد می‌کند؛ کوکی سخت‌گیرانه", "پاس (جدید)"],
  ],
  [24, 56, 20]
));

// ۶. کیفیت
body.push(h1("۶. کیفیت: تست، بررسی نوع و ساخت"));
body.push(para("در پایان فاز، هر ۲۲۲ تست در ۱۷ فایل تست پاس شدند — ده تست بیشتر از ابتدای فاز (۲۱۲). بررسی نوع TypeScript با صفر خطا به پایان رسید. ساخت نسخهٔ تولید (next build) با موفقیت انجام شد و مسیر جدید /profile در فهرست مسیرهای داینامیک خروجی ثبت شد. یک اصلاح تایپی کوچک و بدون تغییر رفتار در planner.ts انجام شد: در شاخهٔ روز استراحت، آرایهٔ خالی پیشنهادها با نوع درست Suggestion[] برگردانده می‌شود (پیش‌تر SuggestionTask[] بود که نوع ورودی است) — این تغییر صرفاً قرارداد نوع را با واقعیت زمان اجرا هم‌راستا کرد."));

// ۷. استقرار و آزمون دود
body.push(h1("۷. استقرار عملیاتی و آزمون دود واقعی"));
body.push(para("استقرار از گردش‌کار رسمی deploy.yml با فراخوانی workflow_dispatch انجام شد و مسیر کامیت bf7636f را می‌سازد. اجرای run 46550196864 با نتیجهٔ success به پایان رسید؛ همهٔ مراحل (نصب، تولید Prisma Client، اعمال مهاجرت‌ها به Turso، ساخت OpenNext، دیپلوی) سبز بودند. هر سه مهاجرت با وضعیت «قبلاً اعمال‌شده» رد شدند — دقیقاً درست، چون این نسخه تغییر طرح پایگاه داده ندارد — و خروجی «migration: OK» ثبت شد. نسخهٔ فعال کناری Workers پس از انتشار: e123a320-4a46-45cc-a6d7-81d9765c48dd."));
body.push(tableTitle("جدول ۲ — آزمون دود واقعی روی دامنهٔ زنده (focusos.hamid-khobee1.workers.dev)"));
body.push(makeTable(
  ["مسیر", "کد انتظار", "کد واقعی", "معنا"],
  [
    ["/", "307 → /login", "307 → /login", "محافظت ریشه فعال است"],
    ["/login", "200 + RTL + Vazirmatn", "200 + RTL + Vazirmatn", "رابط فارسی سالم"],
    ["/profile (مسیر جدید)", "307 → /login?next=/profile", "307 → /login?next=/profile", "صفحهٔ جدید محافظت‌شده مستقر است"],
    ["/weekly-review", "307 → /login", "307 → /login", "صفحهٔ مستقل مستقر است"],
    ["GET /api/ideas/similar", "401", "401", "مسیر هوشمند نسخه ۲ زنده است"],
    ["GET /api/weekly-review", "401", "401", "مسیر بازنگری زنده و نیازمند نشست"],
    ["GET /api/settings", "401", "401", "منبع پروفایل زنده و محافظت‌شده"],
    ["GET /api/reports/summary", "401", "401", "گزارش سه‌شاخص زنده"],
    ["GET /api/ideas/merge", "405", "405", "ادغام فقط با POST مجاز است"],
  ],
  [26, 22, 24, 28]
));
body.push(para("هدرهای امنیتی نیز روی پاسخ زنده بررسی شد: CSP با nonce به‌ازای هر درخواست و strict-dynamic، X-Frame-Options: DENY و Referrer-Policy: strict-origin-when-cross-origin همگی حضور دارند.", { before: 140 }));

// ۸. محدودیت‌ها و گام بعد
body.push(h1("۸. محدودیت‌های صادقانه و گام‌های بعدی"));
body.push(para("آنچه انجام نشد و چرا: آزمون عملکردی با نشست معتبر روی محیط عملیاتی (ورود واقعی، ثبت ایده، ادغام، ذخیرهٔ بازنگری) اجرا نشد؛ دلیل این است که نیازمند ساخت یک حساب آزمایشی در پایگاه دادهٔ عملیاتی است و طبق قاعدهٔ «عملیات حساس نیازمند تأیید کاربر» بدون اجازهٔ شما انجام نمی‌شود. پوشش معتبرشده به‌جای آن در سطح تست‌های پذیرش روی پایگاه داده و سرویس واقعی انجام شده است. در صورت موافقت شما، یک حساب آزمایشی مشخص در محیط عملیاتی ساخته، جریان کامل با نشست معتبر اجرا و سپس داده‌های همان حساب پاک‌سازی می‌شود."));
body.push(tableTitle("جدول ۳ — گام‌های پیشنهادی پس از فاز B"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["A3 — ابطال/چرخش توکن گیت‌هاب (دو توکن در گفتگو افشا شده‌اند)", "تصمیم شما؛ پس از پایان کارهای مخزن", "حذف ریسک استفادهٔ غیرمجاز؛ توکن جدید فقط در Secrets گردش‌کار"],
    ["آزمون E2E معتبرشده روی عملیات با حساب آزمایشی تأییدشده", "اجازهٔ ساخت حساب آزمایشی در پایگاه دادهٔ عملیاتی", "اثبات چرخهٔ کامل ثبت‌نام تا ادغام با نشست واقعی روی دامنهٔ زنده"],
    ["فاز C طبق برنامهٔ تکامل محصول (Focus Mode عمیق، تکمیل UI مالی شش‌گانه و...)", "دستور «فاز C» از سوی شما", "پیشرفت نقشهٔ راه با همان قواعد: اول ممیزی، بدون بازنویسی کد سالم"],
  ],
  [40, 26, 34]
));
body.push(para("جمع‌بندی: فاز B طبق تعریف خودش کامل شد — سه صفحه/قابلیت باقی‌مانده، سناریوهای پذیرش ۱۷گانه، و استقرار عملیاتی با آزمون دود واقعی. مخزن هم‌تراز است (bf7636f روی origin/main)، نسخهٔ عملیاتی تازه (e123a320) و همهٔ دروازه‌های صادقگی (بدون ماک، بدون فیک، بدون درصد ساختگی) در تست‌ها قفل شده‌اند.", { before: 140 }));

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
        title: "گزارش تحویل فاز B — FocusOS",
        subtitle: "صفحهٔ پروفایل عملیاتی، ادغام ایده‌های مشابه، بازنگری هفتگی و سناریوهای پذیرش ۱۷گانه",
        englishLabel: "PHASE B - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — شاخه main هم‌تراز با origin/main (bf7636f)",
          "نسخهٔ عملیاتی: e123a320-4a46-45cc-a6d7-81d9765c48dd روی Cloudflare Workers",
          "تاریخ گزارش: 2026-12-01",
          "نتیجه: انجام‌شده — ۲۲۲/۲۲۲ تست پاس، آزمون دود عملیاتی سبز",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase B Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز B", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-B-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});