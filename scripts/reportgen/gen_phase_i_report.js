// FocusOS — Phase I Delivery Report (Persian, RTL)
// docx-js generation script — follows docx skill: R1 cover recipe (RTL-mirrored),
// report scene (Template E review), common-rules (1.3x spacing, WPS-safe tables).
// Same helper set as the A–H pipeline (gen_phase_h_report.js).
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
body.push(para("فاز I با دستور «ادامه بده» و در اختیار گذاشتن یک توکن جدید از سوی شما آغاز شد و با نتیجهٔ «انجام‌شده و مستقر در عملیات» بسته شد. مطابق روش همیشگی، پیش از هر تغییر، توکن ممیزی شد و دامنهٔ فاز از جدول «گام‌های پیشنهادی پس از فاز H» بازسازی شد: نخستین قفلِ آن جدول، فعال‌سازی Workers Logs روی Cloudflare بود که «منتظر اعتبار Cloudflare شما» ثبت شده بود — توکن تازه دقیقاً همان قفل را باز کرد. دو قفل دیگر عمداً دست‌نخورده ماند: حذف حساب‌های آزمایشی طبق قاعدهٔ «عملیات حساس تولید نیازمند دستور صریح» منتظر فرمان شماست و صفحه‌بندی cursor فقط با رشد واقعی داده توجیه دارد."));
body.push(para("خروجی فاز I در سه لایه است. لایهٔ رصد: Workers Logs روی Worker عملیاتی فعال شد — با نمونه‌برداری کامل (چون ترافیک فعلی کوچک است و هیچ رخدادی نباید از قلم بیفتد) و با redact_query_string برای حریم خصوصی، تا رشتهٔ کوئری که می‌تواند توکن یک‌بارمصرف یا شناسه داشته باشد هرگز در لاگ نماند؛ از این پس هر استثنای ثبت‌نشدهٔ کلاس 1101 با پیغام دقیق ذخیره می‌شود و ریشه‌یابی موج‌های ناپایداریِ مستند فاز G به‌جای حدس، شواهد واقعی دارد. لایهٔ عملیات: مسیر «استقرار مستقیم» بدون GitHub Actions با همان توکن اثبات شد و اسکریپت کوئری تله‌متری به مخزن اضافه شد تا شواهد لاگ همیشه قابل بازیابی باشد. لایهٔ هم‌ترازی: کامیت فاز I با توکن GitHub شما به مخزن رسمی push شد و استقرار CI روی همان کامیت ده گام سبز داشت — مخزن، CI و production اکنون هم‌ارزند."));

body.push(h1("۲. ممیزی پیش از اقدام — توکن، مخزن و خط پایه"));
body.push(para("توکن ارائه‌شده با پیشوند cfut_ بود و نکتهٔ اول ممیزی، شناسایی سرویس مالک آن بود: GitHub همان توکن را با HTTP 401 رد کرد و نقطهٔ پایانی verify احراز Cloudflare آن را «معتبر و active» اعلام کرد — یعنی یک Cloudflare API Token، نه توکن گیت. با همین توکن دسترسی حساب (یک حساب)، خواندن فهرست Workerها (شامل focusos) و — در عمل، در استقرار — نوشتن نسخهٔ جدید Worker راستی‌آزمایی شد. در مخزن، خط پایه سبز بود: ۳۱۰/۳۱۰ تست در ۳۱ فایل روی 57b63a7، working tree تمیز و HEAD برابر origin/main. در production، نخستین پروب سلامت یک 503 گذرا داد و پروب بعدی بدنهٔ صادقانهٔ ok:true با db و rateLimitTable سالم داد؛ پنج نمونهٔ پیاپی همه 200 بودند — همان خانوادهٔ ناپایداری سردی که فازهای G و H مستند کرده‌اند و موضوع دقیقاً همین گام رصد بود. جدول ۱ خلاصهٔ ممیزی است."));
body.push(tableTitle("جدول ۱ — ممیزی توکن، مخزن و خط پایه پیش از هر تغییر"));
body.push(makeTable(
  ["شاهد", "جزئیات", "نتیجه"],
  [
    ["GitHub GET /user با توکن cfut_…", "احراز هویت گیت با همین مقدار", "HTTP 401 — توکن گیت نیست"],
    ["Cloudflare /user/tokens/verify", "نقطهٔ پایانی رسمی اعتبارسنجی توکن", "معتبر و active — شناسهٔ توکن 7b9002c3… (ماسک‌شده)"],
    ["دسترسی حساب‌ها", "GET /accounts", "یک حساب؛ فهرست Workerها خوانا — شامل focusos"],
    ["خط پایهٔ تست", "npm test روی 57b63a7 پیش از هر تغییر", "۳۱۰/۳۱۰ در ۳۱ فایل — سبز"],
    ["سلامت ابتدای نشست", "پروب اول 503 گذرا؛ سپس بدنهٔ ok:true و ۵/۵ نمونهٔ 200", "همان کلاس سردیِ شناخته‌شده — موضوع این فاز"],
    ["پشتیبانی wrangler", "نسخهٔ 4.169.0 + schema رسمی Observability", "فیلدهای enabled/head_sampling_rate/redact_query_string موجود"],
  ],
  [26, 40, 34]
));

body.push(h1("۳. پیاده‌سازی — رصد با حریم خصوصی و ابزار کوئری"));
body.push(para("تغییر هسته‌ای فاز، یک بلوک پیکربندی افزودنی در wrangler.jsonc است: observability با enabled:true، head_sampling_rate:1 و redact_query_string:true. چرا نمونه‌برداری کامل؟ چون ترافیک فعلی کوچک است و هدف، ثبت «هر» استثنای آینده است؛ با رشد ترافیک واقعی، نرخ نمونه‌برداری می‌تواند با تصمیم شما کاهش یابد. چرا حذف رشتهٔ کوئری؟ چون URLهای این محصول می‌توانند توکن یک‌بارمصرف یا شناسه داشته باشند؛ ثبت مسیر و وضعیت برای ریشه‌یابی کافی است و لاگ هرگز مخزن ثانویهٔ دادهٔ حساس نمی‌شود — هم‌سو با قاعدهٔ همیشگی «هرگز لاگ = دادهٔ کاربر». متن پیکربندی به فارسی، کنار خود فایل، همین دو دلیل را برای بازبین‌های بعدی مستند می‌کند. اسکریپت کوئری تله‌متری (scripts/query-worker-logs.py) با دو حالت events و exceptions اضافه شد؛ توکن فقط از متغیر محیطی می‌خواند و هرگز چاپ نمی‌شود. شکل درست درخواست کوئری — قرارگیری view و limit در سطح بالا کنار queryId — از سند شکستهٔ شمارهٔ ۴۳۵ مخزن رسمی mcp-server-cloudflare استخراج و روی API واقعی راستی‌آزمایی شد؛ رویدادها در result.events.events می‌آیند. README هم دو افزودنی گرفت: گلولهٔ قابلیت Workers Logs و مستند استقرار مستقیم با اسکریپت deploy-cloudflare.sh."));
body.push(tableTitle("جدول ۲ — تصمیم‌های طراحی رصد و دلیل مستند آن‌ها"));
body.push(makeTable(
  ["تصمیم", "گزینهٔ ردشده", "دلیل"],
  [
    ["head_sampling_rate = 1 (نمونه‌برداری کامل)", "نرخ کمتر برای صرفه‌جویی", "ترافیک فعلی کوچک است؛ هیچ استثنایی نباید از قلم بیفتد — با رشد واقعی، تصمیم با شماست"],
    ["redact_query_string = true", "ثبت کامل URL", "رشتهٔ کوئری می‌تواند توکن یک‌بارمصرف/شناسه باشد؛ مسیر و وضعیت برای ریشه‌یابی کافی است"],
    ["فیلتر استثنا روی $workers.outcome = exception", "جست‌وجوی متنی در کل لاگ", "تعریف دقیق کلاس 1101؛ بدون نویز رخدادهای سالم"],
    ["کوئری با view/limit سطح‌بالا + queryId", "قرارداد حدسی داخل parameters", "شکل واقعی API با سند شمارهٔ ۴۳۵ مخزن MCP و اجرای واقعی راستی‌آزمایی شد"],
    ["توکن فقط از env، خروجی همیشه ماسک", "نگهداری توکن در فایل", "قاعدهٔ همیشگی؛ اسکریپت بدون CLOUDFLARE_API_TOKEN اصلاً اجرا نمی‌شود"],
  ],
  [30, 26, 44]
));

body.push(h1("۴. استقرار مستقیم و شواهد زندهٔ تله‌متری"));
body.push(para("ساخت OpenNext سبز شد و Worker با wrangler deploy و همان توکن Cloudflare — بدون GitHub Actions — مستقر شد: نسخهٔ b8ad9c4a در 2026-12-02T18:07:59Z با منبع wrangler. شاهد تنظیمات از خود API: observability با enabled=true، head_sampling_rate=1، redact_query_string=true و logs با persist=true. سپس جریان واقعی لاگ با کوئری تله‌متری اثبات شد: در پنجرهٔ ۲۰ دقیقه، ده رخداد واقعی focusos — همه با outcome=ok و پیام‌های GET /api/health و /login و / — و پس از اجرای کامل E2E تولید، پنجاه رخداد در پنجرهٔ ۱۵ دقیقه، باز همهٔ ok با مسیرهای واقعی /api/audit و /api/opportunities و /api/risks. حالت exceptions روی بازهٔ در دسترس، صفر استثنای ثبت‌نشده داد — و این دقیقاً همان نکتهٔ صداقتی است که در بخش ۷ آمده: پنجرهٔ مؤثق از لحظهٔ فعال‌سازی آغاز می‌شود، نه قبل از آن. E2E کامل روی تولید ۶۸ پاس از ۶۸ داشت؛ سلامت نهایی ۳/۳ نمونهٔ 200 و فایل صوتی راهنما هم 200 با audio/mpeg — یعنی استقرار هیچ چیز موجودی را نشکسته است."));
body.push(tableTitle("جدول ۳ — استقرار مستقیم و شواهد زندهٔ Workers Logs"));
body.push(makeTable(
  ["شاهد", "جزئیات", "نتیجه"],
  [
    ["نسخهٔ b8ad9c4a — منبع wrangler", "2026-12-02T18:07:59Z؛ deploy مستقیم با توکن، بدون CI", "استقرار مستقیم اثبات شد"],
    ["GET settings روی Worker", "پاسخ رسمی API Cloudflare", "observability.enabled=true — logs.persist=true — redact=true"],
    ["کوئری events، پنجرهٔ ۲۰ دقیقه", "فیلتر service=focusos", "۱۰ رخداد واقعی — همهٔ outcome=ok"],
    ["کوئری events پس از E2E، ۱۵ دقیقه", "همان فیلتر", "۵۰ رخداد واقعی — همهٔ ok؛ مسیرهای /api/audit و /api/opportunities و /api/risks"],
    ["کوئری exceptions (24h با فیلتر outcome=exception)", "بازهٔ مؤثر از لحظهٔ فعال‌سازی", "صفر استثنای ثبت‌نشده — از این پس با پیغام دقیق ثبت می‌شوند"],
    ["E2E کامل روی تولید", "سناریوی پذیرش V1 + فازهای E/F/G/H", "۶۸ پاس / ۰ شکست"],
    ["سلامت و دارایی‌ها پس از استقرار", "health ۳/۳ نمونهٔ 200؛ کلیپ صوتی 200 audio/mpeg", "چیزی نشکسته"],
  ],
  [30, 38, 32]
));

body.push(h1("۵. هم‌ترازی مخزن ↔ CI ↔ تولید"));
body.push(para("کامیت 9026c04 (فاز I) با توکن GitHub شما — که پیش از push با GET /user احراز و لاگین hamidkhobee1-crypto تأیید شد — به origin/main فرستاد: 57b63a7..9026c04. رفرش محلی origin/main بلافاصله به همان SHA اصلاح شد (درس ثبت‌شدهٔ نشست‌های قبل دربارهٔ stale ref). سپس گردش‌کار رسمی deploy.yml با dispatch اجرا شد: run 46954275128 — هر ده گام سبز، از checkout و نصب تا مهاجرت Turso و build و Deploy. نتیجهٔ CI نسخهٔ جدید de37646b در 2026-12-02T19:39:59Z روی Worker نشاند و پس از آن هم observability.enabled=true ماند — یعنی پیکربندی رصد از خود مخزن در مسیر رسمی CI هم جاری است. سلامت پس از CI: ۳/۳ نمونهٔ 200. اکنون مخزن رسمی، آخرین اجرای CI و نسخهٔ عملیاتی همه بر کدِ واحدی سنگ می‌خورند و هیچ شکاف «پروی زنده اما بدون کامیت» باقی نمانده است."));
body.push(tableTitle("جدول ۴ — زنجیرهٔ هم‌ترازی پس از فاز I"));
body.push(makeTable(
  ["حلقه", "شاهد", "وضعیت"],
  [
    ["push", "57b63a7..9026c04 روی origin/main؛ رفرش محلی اصلاح شد", "کامیت فاز I روی مخزن رسمی"],
    ["CI", "run 46954275128 — dispatch 204 — ده گام، همهٔ success", "مهاجرت، build و deploy سبز"],
    ["تولید", "نسخهٔ de37646b در 19:39:59Z؛ health ۳/۳ 200", "production روی همان کامیت"],
    ["رصد", "observability.enabled=true پس از استقرار CI", "پیکربندی از مخزن در مسیر رسمی هم اعمال شد"],
    ["دروازه‌های کیفیت روی HEAD نهایی", "npm test + typecheck + lint روی 9026c04", "۳۱۰/۳۱۰ در ۳۱ فایل؛ tsc و eslint صفر خطا"],
  ],
  [22, 44, 34]
));

body.push(h1("۶. کیفیت — دامنهٔ تغییر و چرایی کم‌حرفی"));
body.push(para("فاز I عمداً فاز «زیرساخت رصد» بود، نه فاز ویژگی: هیچ فایل src/ تغییر نکرد و سطح نوع برنامه دست‌نخورده ماند؛ تغییرات سه فایل بود — wrangler.jsonc (بلوک رصد با توضیح فارسی)، README.md (گلولهٔ قابلیت + مستند استقرار مستقیم) و scripts/query-worker-logs.py (ابزار کوئری تله‌متری جدید). با همین دامنه، مجموعهٔ تست انتظار تغییری ندارد و همین انتظار آزموده شد: روی HEAD نهایی دوباره ۳۱۰/۳۱۰ در ۳۱ فایل سبز شد و typecheck و lint صفر خطا دادند. تعهد «هرگز خرابی را موفقیت جعل نکن» در جهت معکوس هم رعایت شد: چون کد برنامه تغییر نکرده، هیچ ادعایی از جنس «قابلیت جدید محصول» ثبت نشده است — خروجی فاز، دیدِ اپراتور به رفتار واقعی تولید است."));

body.push(h1("۷. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۵ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["503 گذرای ساعت 18:04 ثبت نشد", "قبل از فعال‌سازی رصد رخ داد؛Workers Logs گذشته را ندارد", "تک‌رخدادِ مشاهده‌شده؛ اگر تکرار شود حالا با استثنای دقیق ثبت می‌شود"],
    ["شکار استثنای «۲۴ ساعته» واقعاً از 18:07 آغاز می‌شود", "قدرت نگاه لاگ به گذشته صفر است — پیش‌ینه‌ای وجود ندارد", "صفر استثنا در بازهٔ موجود؛ خط پایهٔ استثنا از این پس انباشته می‌شود"],
    ["پروب‌های تله‌متری، فیلد وضعیت HTTP برخی رخدادها را خالی دادند", "شکل رخدادهای invocation در dataset رسمی متغیر است", "outcome=ok شاهد اصلی است؛ مسیرها از پیام‌ها استخراج شد"],
    ["خلاصهٔ لاگ گام ۷ اجرای CI خالی آمد", "الگوی rg روی لاگ فشردهٔ GitHub چیزی نگرفت", "نتیجهٔ گام‌به‌گام رسمی (همهٔ success) مرجع است و کافی"],
    ["sandbox بین پیام‌ها بازیافت شد؛ ۱۵ فایل فقط بیت اجرایی جابه‌جا شدند", "صفر خط محتوایی — بازآفرینی محیط؛ با checkout از index بازگردانده شد و core.fileMode=false گذاشته شد", "worktree تمیز؛ محتوای migration هرگز دست نخورد"],
    ["پوشهٔ download/ بازیافت شد (فایل‌های docx/pdf فاز H)", "خروجی‌های بازیافت‌پذیرند — مولدشان در مخزن است", "در این فاز بازساخته شد؛ فایل‌های فاز H در صورت نیاز با همان پایپ‌لاین تولید می‌شوند"],
    ["حساب‌های آزمایشی (۴ حساب امروزِ E2E/فازها) در DB عملیاتی ماندند", "حذف دادهٔ تولید نیازمند دستور صریح شماست — قاعدهٔ مستند فاز G", "دستور حذف امن با رعایت FK آمادهٔ ارائه در صورت فرمان شما"],
  ],
  [32, 38, 30]
));

body.push(h1("۸. گام‌های پیشنهادی پس از فاز I"));
body.push(tableTitle("جدول ۶ — گام‌های پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["حذف امن حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی", "دستور صریح شما — دستور حذف با رعایت FK ارائه می‌شود", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["هشدار خودکار روی استثناها با Workers Issues / Monitors", "تصمیم شما — زیرساخت رصد اکنون آماده است", "موج بعدی 1101 به‌جای کشف دستی، با هشدار زنده دیده می‌شود"],
    ["صفحه‌بندی cursor برای دادهٔ بزرگ پس از رشد واقعی", "رشد واقعی داده یا دستور شما", "دسترسی با هزینهٔ ثابت به رکوردهای قدیمی‌تر"],
    ["کاهش head_sampling_rate در صورت رشد ترافیک", "تصمیم شما بر پایهٔ حجم واقعی لاگ", "هزینهٔ رصد کنترل‌شده بدون از دست دادن استثناها (Issues مستقل از نمونه‌برداری سراسری است)"],
    ["فاز بعدی محصولی", "جهت شما — جدول گام‌های هر فاز در گزارش همان فاز است", "ادامهٔ همان روش: ممیزی، بازسازی دامنه، شواهد زنده"],
  ],
  [36, 28, 36]
));
body.push(para("جمع‌بندی: فاز I با بازسازی دامنه از جدول گام‌های فاز H آغاز شد و قفل اول آن — فعال‌سازی Workers Logs — کامل بسته شد: رصد با نمونه‌برداری کامل و redact_query_string فعال، جریان واقعی لاگ با ۱۰ و سپس ۵۰ رخداد اثبات‌شده، مسیر استقرار مستقیم با توکن Cloudflare اثبات‌شده، کامیت 9026c04 روی origin/main، استقرار CI با ده گام سبز روی نسخهٔ de37646b، و ۳۱۰/۳۱۰ تست با typecheck و lint صفر روی HEAD نهایی. دو قفل دیگر جدول — حذف حساب‌های آزمایشی و صفحه‌بندی cursor — عمداً و با دلیل مستند باز ماندند و در بخش ۸ آمادهٔ اجرا هستند. همهٔ دروازه‌های صداقت — بدون ماک، بدون فیک، پنهان‌نکردن خطای پروب خودمان، و شفاف‌گفتن اینکه پنجرهٔ استثنا از لحظهٔ فعال‌سازی آغاز می‌شود — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز I — FocusOS",
        subtitle: "فعال‌سازی Workers Logs با نمونه‌برداری کامل و redact_query_string، مسیر استقرار مستقیم با توکن Cloudflare، و هم‌ترازی کامل مخزن ↔ CI ↔ تولید — با شواهد زندهٔ تله‌متری",
        englishLabel: "PHASE I - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD 9026c04 روی origin/main (push موفق فاز I)",
          "نسخهٔ عملیاتی: de37646b از استقرار CI (run 46954275128) — بدون مهاجرت جدید",
          "تاریخ گزارش: 2026-12-03",
          "نتیجه: انجام‌شده — ۳۱۰/۳۱۰ تست، E2E تولید ۶۸/۶۸، تله‌متری ۵۰ رخداد واقعی همهٔ ok",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase I Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز I", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-I-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
