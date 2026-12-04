// FocusOS — Phase J Delivery Report (Persian, RTL)
// docx-js generation script — follows docx skill: R1 cover recipe (RTL-mirrored),
// report scene (Template E review), common-rules (1.3x spacing, WPS-safe tables).
// Same helper set as the A–I pipeline (gen_phase_i_report.js).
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

// Body paragraph — justified, 1.3x line spacing, bidirectional
function para(text, o = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    spacing: { line: 312, after: o.after ?? 140, before: o.before ?? 0 },
    children: [fa(text, o)],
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
body.push(para("فاز J با دستور «حرفه‌ای عمل کن و ادامه بده» آغاز شد و با نتیجهٔ «نگهبان پایداری زنده است و در نخستین اجرا دو استثنای واقعی گرفته» بسته شد. مطابق روش همیشگی، پیش از هر اقدام، توکن تازهٔ GitHub ممیزی شد و دامنهٔ فاز از جدول «گام‌های پیشنهادی پس از فاز I» بازسازی شد: ردیف دوم آن جدول — «هشدار خودکار روی استثناها با Workers Issues / Monitors» — تنها گامی بود که نه به فرمان حذف داده نیاز داشت و نه به رشد داده یا ترافیک؛ دو قفل دیگر همان جدول عمداً و با دلیل مستند باز ماندند. خروجی فاز، یک مانیتور خارجی زمان‌بندی‌شدهٔ فقط‌خواندنی است که هر ۶ ساعت دو بررسی می‌کند — پروب سلامت واقعی و شکار استثنای ۲۴ساعت تله‌متری — و یافتهٔ واقعی را با Issue برچسب‌خورده و بدون تکرار گزارش می‌دهد."));
body.push(para("سه مشخصهٔ این فاز آن را از یک «اسکریپت ساده» متمایز می‌کند. نخست، در نخستین اجرای عملیاتی، نگهبان دو استثنای ثبت‌نشدهٔ واقعی در پنجرهٔ ۲۴ ساعت یافت — یعنی همان کاری که برایش ساخته شده بود، از روز اول انجام شد و Issue شمارهٔ ۱ مخزن به شواهد واقعی رسید. دوم، رزمایش هشدار (تزریق عمدی خرابی با ورودی probe_url) مسیر کامل هشدار را سربه‌سر اثبات کرد و هم‌زمان یک باگ واقعی در dedupe را لو داد که در همین فاز رفع و با اجرای چهارم اثبات شد. سوم، یک ناهنجاری واقعی GitHub ثبت شد: هیچ‌یک از سه push امروز CI خودکار نینداخت، درحالی‌که push دیروز اثر مستند دارد؛ به‌جای حدس، اصلاح مؤثر (اجرای دستی CI) اضافه شد و هر دو اجرا سبز مستند شدند؛ و پیگیری زندهٔ پایان نشست نشان داد runهای pushِ هر چهار کامیت با تأخیر ظاهر شده و همگی سبزند — ناهنجاری برطرف، ریشه از بیرون اثبات‌نشدنی، trigger دستی به‌عنوان دفاع‌درعمق ماندگار. در همین پیگیری، نگهبان در اجرای پنجم امضای سومی یافت — استثنای تازهٔ /api/tasks روی همان میزبان ناشناخته — و فقط همان را روی Issue #1 کامنت کرد، بی‌تکرار دو امضای شناخته‌شده: کشف تازه و dedupe، هر دو در یک اجرا زنده."));

body.push(h1("۲. ممیزی پیش از اقدام — توکن، مخزن و بازسازی دامنه"));
body.push(para("توکن ارائه‌شده با پیشوند ghp_ بود و ممیزی آن سه چیز را نشاند: GET /user با HTTP 200 پاس داد و لاگین hamidkhobee1-crypto را داد؛ نقطهٔ پایانی مخزن، دسترسی push و admin روی hamidkhobee1-crypto/focusos را تأیید کرد؛ و مخزن خصوصی است — که برای هزینهٔ دقیقه‌های Actions مهم است و در بخش ۸ مستند شده. خط پایهٔ مخزن کاملاً هم‌تراز بود: HEAD محلی برابر origin/main برابر f25ee98 (گزارش‌ساز docx/pdf فارسی فاز I که در نشست قبل اضافه شده بود)، working tree با صفر تغییر و core.fileMode=false همچنان برای مصونیت از نویز sandbox. یک هشدار نمایشی هم ثبت شد و رد شد: در خروجی ترمینال، trigger فایل ci.yml به‌شکل بریده دیده شد و احتمال رفت شکستن CI مطرح شد؛ بررسی بایت‌به‌بایت (od) همان خط «[main]» سالم را نشان داد و فهرست ۴۹ اجرای push تاریخی — با آخرین اجرا سبز روی f25ee98 — گواه سالم‌بودن trigger بود؛ نتیجه صادقانه ثبت شد: خطای نمایش ابزار، نه اشکال مخزن. جدول ۱ خلاصهٔ ممیزی است."));
body.push(tableTitle("جدول ۱ — ممیزی توکن، مخزن و خط پایه پیش از هر تغییر"));
body.push(makeTable(
  ["شاهد", "جزئیات", "نتیجه"],
  [
    ["GitHub GET /user با توکن ghp_…YGFx", "احراز هویت API گیت", "HTTP 200 — لاگین hamidkhobee1-crypto"],
    ["دسترسی مخزن", "GET /repos/…/focusos", "push=true و admin=true — مخزن خصوصی"],
    ["هم‌ترازی خط پایه", "HEAD و origin/main", "هر دو f25ee98 — worktree صفر تغییر"],
    ["مصونیت sandbox", "core.fileMode", "false — حفظ‌شده از فاز I"],
    ["اظهارن ظاهری ci.yml", "بررسی بایت‌به‌بایت od + فهرست اجراها", "branches:[main] سالم — خطای نمایش ابزار بود؛ ۴۹ اجرای push تاریخی گواه"],
    ["بازسازی دامنه", "بخش ۸ گزارش فاز I، ردیف ۲", "هشدار خودکار روی استثناها — تنها قفل قابل‌بازکردن با ابزارهای موجود"],
  ],
  [26, 40, 34]
));

body.push(h1("۳. پیاده‌سازی — نگهبان پایداری فقط‌خواندنی"));
body.push(para("هستهٔ فاز، اسکریپت scripts/monitor-worker.py است — فقط با کتابخانهٔ استاندارد Python، بدون وابستگی جدید. دو بررسی دارد: پروب سلامت روی /api/health با سه تلاش و فاصلهٔ ۱۰ ثانیه که «هر تلاش» را جداگانه ثبت می‌کند — یک 5xx گذرای بین موفقیت‌ها پنهان نمی‌شود؛ همین کلاسِ «503 ساعت ۱۸:۰۴ِ ثبت‌نشدهٔ فاز I» است که از این پس گرفته می‌شود؛ و شکار استثنای تله‌متری با همان شکل درخواست تأییدشدهٔ فاز I (قرارگیری view و limit در سطح بالا کنار queryId) با فیلتر outcome=exception روی پنجرهٔ ۲۴ ساعت. منطق هشدار بر پایهٔ «یافتهٔ واقعی» است نه «داشتن چیزی برای گفتن»: اجرای تمیز ساکت است؛ یافتهٔ واقعی Issue با برچسب‌های monitor-alert و monitor-exception/monitor-health می‌سازد؛ استثناها با امضای یکتا (sha1 از پیام، مارکر HTML ماشین‌خوان در بدنه) dedupe می‌شوند تا هر یافته فقط یک‌بار گزارش شود؛ و خطای پیکربندی — نبود توکن یا نداشتن مجوز تله‌متری — هرگز Issue نمی‌سازد و با exit 2 و run قرمز خودش را نشان می‌دهد. کدهای خروج سه‌تایی و صادقانه‌اند: ۰ تمیز، ۱ یافتهٔ واقعی، ۲ خطای پیکربندی."));
body.push(para("پایپ‌لاین alert پشت یک نکتهٔ امنیتی کلیدی است: توکن GitHub داخل workflow از github.token می‌آید که در همان فایل به issues:write محدود شده — نه PAT شخصی؛ و توکن Cloudflare همان Secret موجود deploy است که قبلاً برای استقرار روی مخزن ثبت شده بود، یعنی هیچ اعتبار جدیدی نگهداری نشد. ورودی probe_url اجرای دستی برای «رزمایش هشدار» گذاشته شد: مسیر شکست واقعی بدون دست‌زدن به Worker واقعی. README هم دو افزودنی گرفت — گلولهٔ قابلیت فاز J در فهرست ویژگی‌ها و بخش عملیاتی کامل با قواعد هشدار، اعتبارها و محدودیت‌ها. جدول ۲ تصمیم‌های طراحی و دلیل مستند هر یک است."));
body.push(tableTitle("جدول ۲ — تصمیم‌های طراحی نگهبان و دلیل مستند آن‌ها"));
body.push(makeTable(
  ["تصمیم", "گزینهٔ ردشده", "دلیل"],
  [
    ["پروب خارجی از GitHub Actions، سه تلاش با ثبت هر تلاش", "پروب تک‌نمونه یا مخفی‌کردن گذرای 5xx", "گذرای ناپایدار همان کلاسِ ثبت‌نشدهٔ فاز I است؛ پنهان‌کردن آن یعنی بازگشت به حدس"],
    ["dedupe با مارکر sig:sha1 در بدنه و کامنت‌ها", "Issue تازه در هر اجرا", "استثنای ماندگار در پنجرهٔ ۲۴ساعت نباید هر ۶ ساعت Issue اسپم بسازد"],
    ["خطای پیکربندی → exit 2 و run قرمز، بدون Issue", "Issue برای خطای خودِ مانیتور", "یافته باید دربارهٔ Worker باشد نه دربارهٔ پایپ‌لاین؛ run قرمز + لاگ نشانهٔ رفع است"],
    ["GH_TOKEN = github.token با issues:write", "PAT شخصی در Secret", "کمترین سطح دسترسی ممکن؛ بدون اعتبار جدید برای نگهداری"],
    ["ورودی probe_url در اجرای دستی", "ساخت خطای مصنوعی در کد", "رزمایش واقعی بدون آلوده‌کردن کد محصول — شکست واقعی، Issue واقعی"],
    ["تنها کتابخانهٔ استاندارد Python", "وابستگی جدید", "نگهبان باید مثل یک ابزار ممیزی بی‌تکیف باشد و سریع‌ترین CI را بگیرد"],
  ],
  [30, 26, 44]
));

body.push(h1("۴. شواهد زنده — پنج اجرا و دو Issue واقعی"));
body.push(para("پس از سه آزمون محلی صادقانه — پروب واقعی تولید با ۳×HTTP 200 و ok:true، مسیر بدون توکن با skip صریح، و مسیر سخت‌گیرانه با exit 2 — برچسب‌ها با API ساخته شدند (سه‌بار HTTP 201) و کامیت فاز J با سه فایل و ۵۰۶ خط به origin/main رفت. سپس پنج اجرای نگهبان در Actions رخ داد. اجرای اول: پروب از رانر GitHub هم ۳×۲۰۰ بود و شکار استثنا با matched=2 و دو امضای یکتا دو استثنای واقعی یافت — exit 1 قرمزِ طبق‌طرح و Issue #1 که github-actions[bot] در 2026-12-04T01:08:24Z ساخت؛ توکن Cloudflare در Secret مخزن مجوز خواندن تله‌متری داشت و شناسهٔ اکانت با lookup رسمی /accounts به‌دست آمد. اجرای دوم رزمایش بود و بخش ۵ همین گزارش به آن اختصاص دارد. اجرای سوم پس از رفع باگ، مارکرها را در کامنت تازه گذاشت و اجرای چهارم سکوت را اثبات کرد — بازخوانی لاگ خام هر دو اجرا در پیگیری همین نشست، هر دو عبارت «commented 2 new signature(s)» و «already open — no new signatures, silence» را واژه‌به‌واژه تأیید کرد. اجرای پنجم در پیگیری: پروب ۳×۲۰۰ و شکار با matched=4 و سه امضای یکتا — فقط امضای تازه کامنت شد و اجرای قرمز، یافتهٔ باز را صادقانه نگه داشت. جدول ۳ زنجیرهٔ اجراهاست."));
body.push(tableTitle("جدول ۳ — زنجیرهٔ پنج اجرای نگهبان در Actions"));
body.push(makeTable(
  ["اجرا", "شناسه و ورودی", "نتیجهٔ صادقانه"],
  [
    ["اول — عملیاتی", "run 47240686475 — بدون ورودی", "پروب ۳×۲۰۰؛ matched=2 — دو استثنای واقعی؛ exit 1 طبق‌طرح؛ Issue #1 ساخته شد"],
    ["دوم — رزمایش", "run 47241937114 — probe_url=invalid", "۳×CONN-ERROR واقعی → Issue #2؛ باگ dedupe لو رفت (بدون مارکر، یافتهٔ تکراری کامنت گرفت)"],
    ["سوم — پس از رفع", "run 47242298109 — روی 0732840", "پروب ۳×۲۰۰؛ همان ۲ امضا با مارکر کامنت شد — آخرین کامنت مارکرها را دارد"],
    ["چهارم — اثبات dedupe", "run 47243172717 — بدون ورودی", "پیام «already open — no new signatures, silence» — تعداد کامنت‌ها همان ۲ ماند"],
    ["پنجم — پیگیری زنده", "run 47273800295 — dispatch در 05:25 UTC", "پروب ۳×۲۰۰ سالم؛ matched=4 / سه امضای یکتا — امضای سوم تازه؛ فقط ۱ کامنت تازه؛ exit 1 به‌خاطر یافتهٔ باز"],
  ],
  [20, 30, 50]
));

body.push(h1("۵. رزمایش هشدار و باگ واقعی که لو رفت"));
body.push(para("هدف رزمایش، اثبات سربه‌سرِ مسیر هشدار بود: اجرای دستی workflow با ورودی probe_url=https://invalid.invalid. پروب سه تلاش واقعی و واقعاً ناموفق گرفت (CONN-ERROR — نه شبیه‌سازی، نه فیک)، نگهبان دستهٔ «دردسترس‌ناپذیر» را درست تشخیص داد، exit 1 داد و Issue #2 را ساخت — همان لحظه‌ای که Worker واقعی در همان run، از تله‌متری هم ۲ استثنای شناخته‌شده داشت و مسیر دوگانهٔ «سلامت + استثنا» هم‌زمان آزموده شد. اما رزمایش یک چیز دیگر هم لو داد: dedupe کار نکرد — کامنت «۲ امضای تازه» روی Issue #1 نوشته شد درحالی‌که همان دو امضا از اجرای اول گزارش شده بودند. ریشه: مارکرهای sig فقط باید در متن Issue و کامنت‌ها جست‌وجو می‌شدند، ولی تابع exception_body مارکری در بدنه نمی‌نوشت — یافتهٔ جدول هرگز ماشین‌خوان نبود. رفع در کامیت 0732840: هر بدنهٔ استثنای تولیدی حالا مارکرهای sig هر امضا را در انتها دارد؛ آزمون محلی مارکرها را از بدنهٔ تولیدی می‌خواند و dedupe خالی را اثبات می‌کند. اجرای سوم کامنتِ مارکردار را گذاشت و اجرای چهارم دقیقاً پیام «already open — no new signatures, silence» داد و تعداد کامنت‌ها روی ۲ ماند — یعنی باگ با شواهد live بسته شد؛ و اجرای پنجم الگو را تکرار کرد: دو امضای شناخته‌شده ساکت ماندند و فقط امضای تازهٔ سوم کامنت گرفت — dedupe هم‌زمان با کشف تازه، در عمل. Issue #2 هم با کامنت کامل توضیح رزمایش، به‌صورت not_planned بسته شد تا اثر ماندگار باشد و نویز باز نماند."));
body.push(tableTitle("جدول ۴ — چرخهٔ عمر باگ dedupe از کشف تا اثبات"));
body.push(makeTable(
  ["گام", "شاهد", "نتیجه"],
  [
    ["کشف در رزمایش", "کامنت «۲ امضای تازه» روی Issue #1 در run 47241937114", "دیده‌شدن باگ به‌جای پنهان‌کردنش"],
    ["ریشه", "exception_body مارکر sig نمی‌نوشت؛ SIG_RE هیچ‌چیز نمی‌یافت", "reported خالی — همه‌چیز «تازه» می‌شد"],
    ["رفع", "کامیت 0732840 — مارکر در هر بدنهٔ استثنای", "آزمون محلی: مارکرها خوانده شدند، dedupe=empty"],
    ["اثبات زنده", "run 47242298109 کامنت مارکردار؛ run 47243172717 ساکت", "تعداد کامنت‌های Issue #1 همان ۲ ماند"],
  ],
  [22, 44, 34]
));

body.push(h1("۶. یافتهٔ واقعی: سه استثنای ثبت‌نشده و میزبانی ناشناخته"));
body.push(para("دو استثنای یافته‌شده در 2026-12-03T23:12:38.946 و 2026-12-03T23:12:38.985 UTC — با فاصلهٔ فقط ۳۹ میلی‌ثانیه رخ داده‌اند و پیام هر دو به‌شکل خطِ درخواستِ GET https://foco.xxx2.qzz.io/api/auth/me است. آنچه صادقانه دانسته است: هر دو رخداد واقعاً outcome=exception دارند، فیلتر سرویس روی focusos اعمال شده و در همان ثانیه رخ داده‌اند؛ فیلد مسیر در dataset برای این رخدادها خالی آمد — همان تغییرشکلی که فاز I هم مستند کرده بود. آنچه صادقانه نمی‌دانیم: میزبان foco.xxx2.qzz.io در هیچ نشستی از این پروژه ثبت نشده و ریشهٔ دقیق (درخواست بیرونی؟ fetch داخلی؟ پروب شخص ثالث؟) بدون توکن Cloudflare قابل‌احراز نیست — پایهٔ لاگ از 18:07 فاز I فقط ۱۲ ساعت قبل از این رخداد شروع شده بود. در پیگیری ۰۵:۲۶ UTC، نگهبان امضای سوم را گرفت: یک استثنای تازه در ۰۵:۲۰:۴۸ UTC روی همان میزبان ناشناخته اما با مسیر متفاوت — GET /api/tasks — یعنی الگوی «میزبان ناشناخته، چند مسیر» تکرار شد و ریشه‌یابی اکنون دو مسیر نمونه برای بررسی دارد. تصمیم درست، همان بود که انجام شد: Issue #1 عمداً باز ماند تا بازبینی انسانی شود؛ اجراهای بعدی نگهبان به‌خاطر همین یافته قرمز می‌مانند تا امضاها از پنجرهٔ ۲۴ ساعت خارج شوند یا انسان ببندد — قرمزِ ماندگار، هزینهٔ صادق‌ماندن است و ارادهٔ پنهان‌کردن نیست. جدول ۵ مرز دانستن و ندانستن را ثبت می‌کند."));
body.push(tableTitle("جدول ۵ — یافتهٔ استثنا: آنچه دانسته است و آنچه ندانسته می‌ماند"));
body.push(makeTable(
  ["بُعد", "آنچه دانسته است", "آنچه ندانسته می‌ماند"],
  [
    ["زمان", "23:12:38.946 و .985 UTC در 2026-12-03 — فاصلهٔ ۳۹ms؛ رخداد سوم: 2026-12-04T05:20:48.544Z", "چرا دقیقاً آن لحظه‌ها — بدون لاگ لحظهٔ قبل از فعال‌سازی رصد"],
    ["پیام", "GET …/api/auth/me برای دو رخداد اول؛ GET …/api/tasks برای رخداد سوم", "اینکه پیام، خط درخواست است یا متن استثنای واقعی"],
    ["میزبان", "foco.xxx2.qzz.io در dataset هر سه رخداد — در هیچ نشستی از پروژه ثبت نشده", "ریشه با توکن Cloudflare ریشه‌یابی می‌شود؛ الگوی چندمسیر، احتمال کلاینت بیرونی را پررنگ‌تر می‌کند"],
    ["وضعیت رصد", "Issue #1 باز با ۳ کامنت ربات؛ اجراهای بعدی تا خروج امضاها از پنجره قرمزند", "بدنهٔ رخداد فیلد مسیر/وضعیت HTTP را خالی داد — متغیر بودن شکل رخداد مستند فاز I"],
  ],
  [14, 44, 42]
));

body.push(h1("۷. ناهنجاری push-CI و اصلاح مؤثر"));
body.push(para("در همین نشست سه push پیاپی به main رفت — 9dac027 در 01:06، 8e5a3ab در 01:12 و 0732840 در 01:15 UTC — و هیچ‌کدام CI خودکار نینداخت، درحالی‌که push f25ee98 در نشست قبل (23:21 روز قبل) run 47226645936 را بلافاصله ساخت و سبز کامل داد. شواهد: فهرست runها برای هر سه SHA حداکثر یک run dispatch نگهت داشت؛ هر سه workflow در وضعیت active بودند؛ و صفحهٔ وضعیت GitHub برای بررسی احتمال اختلال سمت سرویس، دسترسی خودکار را با CAPTCHA بست. به‌جای حدس دربارهٔ سمت GitHub، اصلاح مؤثر در مخزن انجام شد: trigger دستی workflow_dispatch به ci.yml اضافه شد تا درگاه کیفیت هرگز وابسته به رسيدن event push نباشد؛ سپس CI دو بار دستی اجرا شد — روی 8e5a3ab با run 47241933718 و روی HEAD نهایی 0732840 با run 47243519688 — هر دو success. نکتهٔ صادقانهٔ دیگر: در پاسخ API، فهرست گام‌های run آخر خالی آمد و مرجع، نتیجهٔ رسمی job (quality → success) است. تولید هم اصلاً مستقر مجدد نشد — فاز J صفر خط به کد Worker تغییر داد و استقرار مجددِ بی‌دلیل یعنی ریسک بی‌دلیل؛ نسخهٔ عملیاتی همان de37646b فاز I است و در هر پنج اجرای نگهبان سالم گزارش شد."));
body.push(para("پیگیری پس از انتشار (۰۵:۲۶ UTC): فهرست runها اکنون برای هر چهار push اجرای خودکارِ سبز نشان می‌دهد — 9dac027 با run 47242068793 در 01:17، 8e5a3ab با run 47242537164 در 01:19، 0732840 با run 47242602987 در 01:20 و 383b553 با run 47255592423 در 02:57 — فقط ۲ ثانیه پس از push. یعنی event push سرانجام برای همهٔ کامیت‌ها رسید و همه سبز شدند؛ فاصلهٔ push تا ساخت run از ~۱۱ دقیقه در اولین مورد به ۲ ثانیه در آخرین رسید. آنچه صادقانه می‌ماند: علت تأخیرِ اولیه از بیرون قابل‌احراز نیست (محدودیت CAPTCHA در جدول ۷) و trigger دستی به‌عنوان دفاع‌درعمق حذف نمی‌شود.", { before: 140 }));
body.push(tableTitle("جدول ۶ — هم‌ترازی پس از فاز J و وضعیت تولید"));
body.push(makeTable(
  ["حلقه", "شاهد", "وضعیت"],
  [
    ["push", "چهار کامیت فاز J روی origin/main: 9dac027، 8e5a3ab، 0732840، 383b553", "مخزن رسمی به‌روز؛ push→CI در پیگیری ۴/۴ سبز — ناهنجاری اولیه برطرف (به‌روزرسانی در همین بخش)"],
    ["CI", "دستی: 47241933718 و 47243519688 — خودکارِ push: 47242068793، 47242537164، 47242602987، 47255592423", "هر شش run success — درگاه کیفیت با دو مسیر trigger سبز"],
    ["نگهبان", "پنج اجرا — دو Issue واقعی، اثبات dedupe و کشف امضای سوم در پیگیری", "هشدار خودکار فاز I، اکنون زنده و با شواهد روز"],
    ["تولید", "بدون استقرار مجدد — صفر تغییر Worker؛ سلامت ۳×۲۰۰ در هر پنج اجرا", "نسخهٔ de37646b فاز I همچنان عملیاتی"],
  ],
  [16, 46, 38]
));

body.push(h1("۸. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۷ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["ریشهٔ میزبان foco.xxx2.qzz.io احراز نشد", "توکن Cloudflare در این نشست در اختیار نبود؛ لاگ هم از 18:07 فاز I شروع می‌شود — اکنون با سه رخداد و دو مسیر نمونه", "Issue #1 باز ماند — با توکن، کوئری events هر سه رخداد را با جزئیات می‌دهد"],
    ["قرمز ماندن اجراهای نگهبان تا خروج امضاها", "استثناهای واقعی (۴ رخداد، ۳ امضا) در پنجرهٔ ۲۴ساعت زنده‌اند", "قرمزِ ماندگار یعنی یافتهٔ باز؛ بستن با انسان پس از بازبینی"],
    ["ریشهٔ تأخیر اولیهٔ push-CI از بیرون اثبات‌نشدنی", "صفحهٔ status با CAPTCHA بسته؛ در پیگیری، runهای push با تأخیر ۵–۱۱ دقیقه‌ای ظاهر و سبز شدند", "۴/۴ push سبز مستند؛ trigger دستی به‌عنوان دفاع‌درعمق ماندگار"],
    ["فهرست گام‌های run CI آخر در API خالی آمد", "رفتار متغیر پاسخ API گیت‌هاب", "مرجع، نتیجهٔ رسمی job (success) است — کافی و قابل‌استناد"],
    ["هزینهٔ دقیقهٔ Actions روی مخزن خصوصی", "cron هر ۶ ساعت ≈ ۱۲۰ اجرا در ماه × ~۱-۲ دقیقه", "حدود ۱۵۰ دقیقه در ماه — از سهم رایگان ۲۰۰۰ دقیقه‌ای جا می‌شود؛ با pushهای عادی هم زنده می‌ماند (قانون توقف ۶۰ روزه)"],
    ["حساب‌های آزمایشی هنوز در DB عملیاتی‌اند", "حذف دادهٔ تولید نیازمند دستور صریح شما — قاعدهٔ مستند فاز G", "دستور حذف امن با رعایت FK آمادهٔ ارائه در صورت فرمان"],
  ],
  [30, 36, 34]
));

body.push(h1("۹. گام‌های پیشنهادی پس از فاز J"));
body.push(tableTitle("جدول ۸ — گام‌های پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["ریشه‌یابی Issue #1 (سه استثنا روی میزبان ناشناخته: /api/auth/me ×۲ و /api/tasks ×۱)", "توکن Cloudflare با مجوز خواندن تله‌متری — مثل فاز I", "پیام دقیق، مسیر و منبع سه رخداد؛ بستن آگاهانه یا ادامهٔ ردگیری"],
    ["حذف امن حساب‌های آزمایشی از DB عملیاتی", "دستور صریح شما — دستور حذف با رعایت FK ارائه می‌شود", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["بازبینی نتیجهٔ خودکارِ cron (اجرای 06:00 UTC)", "هیچ — به‌محض رسیدن زمان", "اولین اجرای زمان‌بندی‌شدهٔ واقعی؛ سکوت یعنی تکرارپذیر سبز"],
    ["صفحه‌بندی cursor برای دادهٔ بزرگ پس از رشد واقعی", "رشد واقعی داده یا دستور شما", "دسترسی با هزینهٔ ثابت به رکوردهای قدیمی‌تر"],
    ["فاز بعدی محصولی", "جهت شما — جدول گام‌های هر فاز در گزارش همان فاز است", "ادامهٔ همان روش: ممیزی، بازسازی دامنه، شواهد زنده"],
  ],
  [36, 28, 36]
));
body.push(para("جمع‌بندی: فاز J با بازسازی دامنه از جدول گام‌های فاز I آغاز شد و قفل «هشدار خودکار روی استثناها» کامل بسته شد: نگهبان خارجی فقط‌خواندنی هر ۶ ساعت با دو بررسی مستقل اجرا می‌شود؛ در نخستین اجرا دو استثنای واقعی گرفت و Issue #1 با شواهد زنده ساخت؛ رزمایش هشدار مسیر کامل را با شکست واقعی و Issue واقعی اثبات کرد و در همان مسیر باگی واقعی را لو داد که با کامیت 0732840 رفع و در اجرای چهارم با سکوت اثبات شد؛ ناهنجاری push-CI با شواهد ثبت و با trigger دستی CI اصلاح شد، دو اجرای دستی CI سبز مستند شدند (runهای 47241933718 و 47243519688) و پیگیری زندهٔ پایان نشست، چهار سبزیِ خودکارِ push را نیز مستند کرد؛ نگهبان در اجرای پنجم، امضای سوم استثنا را یافت و با dedupe درست — بدون تکرار امضاهای شناخته‌شده — گزارش داد؛ و تولید با نسخهٔ de37646b و صفر تغییر کد، دست‌نخورده و سالم ماند. همهٔ دروازه‌های صداقت — بدون ماک، شکست واقعی در رزمایش، پنهان‌نکردن باگ خودمان، ثبت صادقانهٔ ندانستنی‌ها و باز گذاشتن Issue برای بازبینی انسانی — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز J — FocusOS",
        subtitle: "نگهبان پایداری زمان‌بندی‌شده: پروب سلامت واقعی و شکار استثنای تله‌متری با هشدار Issue بدون تکرار — رزمایش هشدار، کشف و رفع باگ dedupe، و یافتهٔ دو استثنای واقعی از نخستین اجرا",
        englishLabel: "PHASE J - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD 383b553 روی origin/main (چهار کامیت فاز J؛ پیگیری زنده تا ۰۵:۲۶ UTC در همین گزارش)",
          "تولید: بدون استقرار مجدد — صفر تغییر کد Worker؛ نسخهٔ de37646b فاز I عملیاتی و سالم",
          "تاریخ گزارش: 2026-12-04 — نسخهٔ بازبینی‌شده با شواهد پیگیری",
          "نتیجه: نگهبان زنده — سه امضای یکتای استثنا در دو اجرا (Issue #1 باز)، مسیر هشدار اثبات‌شده با رزمایش و پیگیری",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase J Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز J", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-J-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
