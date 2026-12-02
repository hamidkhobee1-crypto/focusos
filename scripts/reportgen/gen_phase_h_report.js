// FocusOS — Phase H Delivery Report (Persian, RTL)
// docx-js generation script — follows docx skill: R1 cover recipe (RTL-mirrored),
// report scene (Template E review), common-rules (1.3x spacing, WPS-safe tables).
// Same helper set as gen_phase_g_report.js (the A–G pipeline).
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
body.push(para("فاز H از برنامهٔ تکامل محصول FocusOS با نتیجهٔ «انجام‌شده و مستقر در عملیات» به پایان رسید. این فاز با دستور «ادامه بده — حرفه‌ای عمل کن» شما آغاز شد و مطابق روش همیشگی، پیش از هر تغییر کد ممیزی انجام شد و دامنهٔ فاز از جدول «گام‌های پیشنهادی پس از فاز G» بازسازی شد؛ این بازسازی پیش از کدنویسی ثبت می‌شود تا در صورت مغایرت با متن اصلی، با دستور شما اصلاح شود. دو گام از جدول ۷ فاز G به دلیل پیش‌نیاز انسانی عمداً اجرا نشدند: فعال‌سازی Workers Logs نیازمند اعتبار Cloudflare است و حذف حساب‌های آزمایشی طبق قاعدهٔ «عملیات حساس تولید نیازمند دستور صریح» منتظر فرمان شماست. دو گام دیگر — بهینه‌سازی endpoint سنگین restore و اتصال ناوبر به دفتر audit تنظیمات — کامل و مستقر شدند."));
body.push(para("خروجی فاز H در دو لایه است. لایهٔ عملکرد/دوام: هزینهٔ بازیابی پشتیبان از «متناسب با کل دادهٔ کاربر» به «متناسب با اندازهٔ خود پشتیبان» کاهش یافت — پیش از این فاز، به‌ازای هر مجموعهٔ موجود در فایل پشتیبان، کل شناسه‌های آن مجموعه از پایگاه داده بارگذاری می‌شد حتی اگر فایل فقط برای بررسی تکرار آمده باشد؛ حالا ابتدا فیلتر مالکیت اجرا می‌شود و بعد فقط شناسه‌های ورودی، در دسته‌های ۴۰۰تایی امن برای سقف متغیر SQLite، پروب می‌شوند. همین الگو برای دو مجموعهٔ غیرمستقیم (وابستگی وظایف و موارد برنامهٔ روزانه) با فیلتر رابطه‌ای پیاده شد تا دیگر هرگز فهرست کامل وظایف کاربر بایند نشود. لایهٔ صداقت/ناوبری: دفتر رخدادهای امنیتی در تنظیمات — آخرین فهرست بدون ناوبر — ناوبر واقعی، فیلتر سمت سرور و «تعداد کل صادقانه» گرفت؛ total با یک کوئری count واقعی و موازی با پروب صفحه محاسبه می‌شود و همان گشایشی را می‌بندد که جدول محدودیت‌های فاز G ثبت کرده بود. کیفیت: ۳۱۰/۳۱۰ تست در ۳۱ فایل، typecheck و lint صفر خطا، build سبز و E2E تولید ۶۸ پاس از ۶۸ با دو چک جدید فاز H."));

body.push(h1("۲. ممیزی پیش از اقدام — شکاف‌های راستی‌آزمایی‌شده"));
body.push(para("هر دو گام انتخابی در کد واقعی راستی‌آزمایی شد. نخست: در restoreBackup به‌ازای هر مجموعهٔ حاضر در فایل پشتیبان — حتی با آرایهٔ خالی، که خروجی همیشگی exportBackup است — یک findMany کامل از شناسه‌های همان مجموعه برای کاربر اجرا می‌شد؛ یعنی هجده اسکن کامل به‌ازای هر فراخوانی restore، و برای کاربر پر داده، بارگذاری ده‌ها هزار شناسه (ثبت‌های زمان و جلسات تمرکز سنگین‌ترین‌ها هستند) درون یک تراکنش تعاملی — همان الگویی که با موج‌های 1101 مستند فاز G روی این endpoint هم‌خوان است. دوم: کامپوننت مشترک Pager پس از فاز G به نُه فهرست وصل بود اما دفتر رخدادهای امنیتی تنظیمات هنوز الگوی قدیمی «نمایش رخدادهای قدیمی‌تر» را داشت — افزودن تراکنشی بدون شمارهٔ صفحه، بدون پرش مستقیم و بدون فیلتر، در حالی که API دفتر از فاز E هم فیلتر پیشوندی action را پشتیبانی می‌کرد و UI از آن استفاده نمی‌کرد. جدول ۱ این شکاف‌ها را با شاهد ممیزی فهرست می‌کند."));
body.push(tableTitle("جدول ۱ — شکاف‌های واقعی راستی‌آزمایی‌شده در ممیزی فاز H"));
body.push(makeTable(
  ["شکاف", "شاهد ممیزی", "بستن در فاز H"],
  [
    ["dedupe بازیابی O(کل دادهٔ کاربر) بود؛ حتی آرایهٔ خالی هم اسکن کامل می‌خواست", "findMany({ where: { userId } }) به‌ازای هر مجموعه، پیش از فیلتر ورودی", "فیلتر مالکیت اول، پروب فقط شناسه‌های ورودی در دستهٔ ۴۰۰تایی"],
    ["دو مجموعهٔ غیرمستقیم، فهرست کامل والد را بایند می‌کردند", "taskId: { in: [...taskIds] } با taskIds کامل کاربر", "پروب والد‌ها فقط از بین والد‌های ارجاع‌شده در فایل + فیلتر رابطه‌ای task/plan"],
    ["دفتر audit تنظیمات بدون ناوبر واقعی ماند", "دکمهٔ افزودنی «نمایش رخدادهای قدیمی‌تر» بدون شمارهٔ صفحه", "کامپوننت مشترک Pager با page/pageSize=15 و پرش واقعی صفحه"],
    ["فیلتر پیشوندی action در API موجود اما بدون UI", "querySchema فاز E فیلتر action را می‌پذیرفت؛ صفحه هرگز نمی‌فرستاد", "فیلتر سمت سرور با ۱۷ پیشوند واقعی writeAudit؛ تغییر فیلتر به صفحهٔ ۱"],
    ["total صادقانه در هیچ پاسخ audit نبود", "AuditPage فقط events/page/pageSize/hasMore", "count واقعی موازی با پروب صفحه؛ فیلد افزودنی — مصرف‌کنندهٔ قبلی نمی‌شکند"],
  ],
  [30, 34, 36]
));

body.push(h1("۳. بهینه‌سازی restore — خواندن‌های محدودشده به خود پشتیبان"));
body.push(para("طرح نهایی معناشناسی را بی‌کم‌وکاست حفظ می‌کند: افزودنی، مالکیت‌سنجی‌شده، یک تراکنش، همان خلاصه و همان ردیف audit. سه تغییر دقیق انجام شد. نخست، ترتیب: فیلتر مالکیت (فقط ردیف‌هایی که userId درخواست‌کننده را ادعا می‌کنند و id رشته‌ای واقعی دارند) پیش از هر خواندن اجرا می‌شود — آرایهٔ خالی دیگر هیچ کوئری‌ای نمی‌سازد، در حالی که قبلاً هجده اسکن کامل می‌ساخت. دوم، پروب محدود: به‌جای بارگذاری همهٔ شناسه‌های کاربر، فقط شناسه‌های ورودیِ یکتاشده در دسته‌های ۴۰۰تایی با شرط id: { in: chunk } و مالکیت در همان where پروب می‌شوند — ۴۰۰ زیر سقف متغیر SQLite امن است و هر دسته یک جست‌وجوی نمایه‌شدهٔ کلید اصلی است، نه اسکن. سوم، مجموعه‌های غیرمستقیم: والد‌های موردنیاز فقط از بین والد‌های ارجاع‌شده در فایل لود می‌شوند و موجودبودن خود ردیف با فیلتر رابطه‌ای task: { userId } و plan: { userId } سنجیده می‌شود — دیگر هیچ IN بزرگ والدِ بایند نمی‌شود؛ همان الگویی که روی راه‌دور Turso سال‌هاست اثبات‌شده کار می‌کند."));
body.push(para("رفتار مرزی بی‌تغییر ماند و با تست قفل شد: ردیفی که مالکیت دیگری را ادعا کند رد می‌شود؛ ردیفی که userId ما را ادعا کند اما id آن متعلق به ردیف کاربر دیگری باشد مثل قبل با نقض قید یکتایی و rollback کامل کل تراکنش رد می‌شود — نه درج بخشی و نه درج خاموش؛ و import دوبارهٔ همان فایل صفر ردیف می‌سازد. هزینه در بدترین حالت از متناسب با مجموع همهٔ شناسه‌های کاربر به متناسب با اندازهٔ پشتیبان رسید و در حالت رایج — همان پشتیبان بدون تغییر — از ۱۸+ رفت‌وبرگشت به صفر کوئری برای مجموعه‌های خالی رسید."));
body.push(tableTitle("جدول ۲ — تصمیم‌های طراحی بازیابی محدودشده و دلیل مستند آن‌ها"));
body.push(makeTable(
  ["تصمیم", "گزینهٔ ردشده", "دلیل"],
  [
    ["پروب id: { in: chunk } با مالکیت در همان where", "اسکن کامل شناسه‌های کاربر", "هزینهٔ O(اندازهٔ پشتیبان) به‌جای O(کل داده)؛ هر دسته جست‌وجوی نمایه‌شده است"],
    ["دستهٔ ۴۰۰تایی", "یک IN بزرگ برای همهٔ شناسه‌ها", "سقف متغیر SQLite؛ درخواست‌های بزرگ هرگز به مرز خطا نمی‌رسند"],
    ["فیلتر رابطه‌ای task/plan → userId برای مجموعه‌های غیرمستقیم", "taskId: { in: [...همهٔ وظایف] }", "بایند بزرگ والد حذف شد؛ همان primitives اثبات‌شدهٔ تولید"],
    ["فیلتر مالکیت پیش از هر خواندن", "خواندن اول، فیلتر بعد", "مجموعهٔ خالی = صفر کوئری؛ خروجی exportBackup همیشه ۱۸ آرایه دارد"],
    ["حفظ نقض قید و rollback برای id بیگانه با ادعای مالکیت ما", "پرش خاموش", "بدون تغییر رفتار؛ تزریق بین‌کاربری همچنان رسماً ناممکن و بلند"],
  ],
  [34, 26, 40]
));

body.push(h1("۴. دفتر audit تنظیمات — ناوبر واقعی، فیلتر سمت سرور، total صادقانه"));
body.push(para("الگوی ناوبری فاز F و G به آخرین فهرست بدون ناوبر تعمیم یافت. در API: پاسخ GET /api/audit فیلد افزودنی total گرفت — یک کوئری count واقعی روی همان where صفحه (شامل فیلتر پیشوندی action) که هم‌زمان با پروب take+1 اجرا می‌شود؛ هرگز ساخته نمی‌شود و مالکیت روی شمارش هم برقرار است. در UI صفحهٔ تنظیمات: دکمهٔ افزودنی حذف شد و کامپوننت مشترک Pager با pageSize=15 جایش نشست — «صفحهٔ قبلی/بعدی» فقط وقتی فعال است که صفحهٔ واقعی وجود داشته باشد و وقتی total برسد، «صفحهٔ X از Y — N مورد» نشان می‌دهد؛ هر صفحه جدول را جایگزین می‌کند، نه افزودن بی‌پایان. فیلتر رخداد با یک Select ارائه شد که ۱۷ پیشوندِ واقعیِ writeAudit در کل کدبیس را پوشش می‌دهد — auth، backup، settings، profile، planner، focus، task، time_entry، idea، project، finance، experiment، evidence، risk، decision، opportunity و weekly_review — هیچ گزینه‌ای ساخته یا حذف نشده است؛ تغییر فیلتر همیشه به صفحهٔ ۱ برمی‌گردد، همان قاعدهٔ فهرست‌های فاز F/G. حالت خالی و حالت «خالی با فیلتر» پیام صادقانهٔ جدا دارند و پانوشت کارت به‌روزرسانی شد."));
body.push(tableTitle("جدول ۳ — قرارداد ناوبری/فیلتر/شمارش دفتر رخدادها پس از فاز H"));
body.push(makeTable(
  ["موضوع", "پیش از فاز H", "پس از فاز H"],
  [
    ["ناوبری", "دکمهٔ افزودنی «رخدادهای قدیمی‌تر» — بدون شمارهٔ صفحه، بدون پرش", "Pager مشترک؛ صفحهٔ واقعی قبلی/بعدی + «صفحهٔ X از Y — N مورد»"],
    ["فیلتر", "بدون UI؛ قابلیت API فاز E بلااستفاده", "Select سمت سرور با ۱۷ پیشوند واقعی؛ تغییر فیلتر = صفحهٔ ۱"],
    ["تعداد کل", "نداشت — فقط hasMore", "total واقعی با count موازی؛ فیلد افزودنی سازگار با عقب"],
    ["رفتار صفحه", "افزودن تراکنشی به جدول", "جایگزینی جدول با صفحهٔ درخواستی — دادهٔ کهنه نمی‌ماند"],
    ["حالت خالی/فیلترشده", "یک پیام عمومی", "دو پیام صادقانهٔ جدا؛ هیچ عدد یا ردیفی جعل نمی‌شود"],
  ],
  [18, 38, 44]
));

body.push(h1("۵. کیفیت — تست‌ها، E2E و بررسی نوع"));
body.push(para("مجموعهٔ تست از ۳۰۴ در ۳۰ فایل به ۳۱۰ در ۳۱ فایل رسید. پنج تست یکپارچهٔ جدید بازیابی را روی پایگاه دادهٔ واقعی قفل می‌کنند: import دوبارهٔ پشتیبان بزرگ‌تر از یک دسته (۴۵۰ ایده > ۴۰۰) به‌طور کامل no-op است — یعنی پروب چنددسته‌ای همهٔ شناسه‌ها را می‌یابد؛ ردیف جعلی با id بیگانه و ادعای مالکیت ما با نقض قید رد و تراکنش کامل rollback می‌شود و مالکیت ردیف دست‌نخورده می‌ماند؛ وابستگی وظایف فقط با والدِ متعلق به ما import می‌شود و والد بیگانه یا ناموجود پرش می‌شود؛ موارد برنامهٔ روزانه با همین قرارداد؛ و مجموعهٔ خالی هیچ کوئری‌ای نمی‌سازد. یک تست جدید هم معنای total را قفل می‌کند: شمارش کل ۲۵ رخداد کاربر، پیروی total از فیلتر پیشوندی، و حفظ مالکیت در شمارش کاربر دیگر. چک‌های E2E تولید از ۶۶ به ۶۸ رسید: total صحیح عددی در envelope و رعایت سقف total فیلترشده از total کل. بررسی نوع TypeScript و ESLint صفر خطا و build تولید سبز."));

body.push(h1("۶. استقرار و شواهد زندهٔ عملیاتی"));
body.push(para("یک استقرار با گردش‌کار رسمی انجام شد و همهٔ گام‌ها سبز بود؛ مهاجرت جدیدی نداشت — فاز H فقط کد و تست است. شواهد تولید با کاربر واقعی تازه‌ثبت‌شده جمع شد: ثبت‌نام HTTP 200؛ پاسخ audit صفحهٔ ۱ دارای total صحیح (برای کاربر تازه = ۱ و فقط auth.registered) و فیلتر auth. دقیقاً همان ردیف‌ها؛ خروجی export واقعی و بازیابی دوبارهٔ همان فایل دو بار پشت‌سرهم ok=True با خلاصهٔ صفر — یعنی پروب محدودشده روی Turso راه‌دور هم درست dedupe می‌کند و برای مجموعه‌های خالی صفر کوئری اجرا شده است. اجرای کامل E2E روی تولید: ۶۸ پاس از ۶۸."));
body.push(tableTitle("جدول ۴ — استقرار فاز H و شواهد زندهٔ تولید"));
body.push(makeTable(
  ["شاهد", "جزئیات", "نتیجه"],
  [
    ["GitHub Actions run 46933954021", "کامیت b2f3fec روی origin/main — ده گام گردش‌کار", "سبز — Deploy success"],
    ["ثبت‌نام کاربر واقعی phaseh-*@focusos.test", "POST /api/auth/register روی تولید", "HTTP 200 — سقف پایدار register دست نخورده"],
    ["GET /api/audit?page=1&pageSize=15", "کاربر تازه؛ total=1 — فقط auth.registered", "total واقعی و سازگار با محتوا"],
    ["GET /api/audit?action=auth.", "همان کاربر؛ فیلتر پیشوندی", "فقط ردیف‌های auth.* و total فیلترشده"],
    ["export → restore دو بار", "پشتیبان واقعی ۵۰۹ بایتی کاربر تازه، با پوش {data}", "هر دو پاس ok=True و خلاصهٔ صفر — no-op اثبات‌شده روی Turso"],
    ["E2E کامل روی تولید", "۶۸ چک شامل ۲ چک جدید فاز H", "۶۸ پاس / ۰ شکست"],
  ],
  [26, 40, 34]
));

body.push(h1("۷. محدودیت‌های صادقانه"));
body.push(tableTitle("جدول ۵ — آنچه عمداً این‌گونه ماند و چرا"));
body.push(makeTable(
  ["مورد", "دلیل", "وضعیت"],
  [
    ["کاربر آزمایشی فاز H (سه حساب امروز) در DB عملیاتی ماند", "حذف دادهٔ تولید نیازمند دستور صریح شماست — قاعدهٔ مستند فاز G", "دستور حذف امن با رعایت FK آمادهٔ ارائه در صورت فرمان شما"],
    ["موج‌های 1101 بدون استثنای دقیق همچنان ناشناخته‌اند", "Workers Logs نیازمند اعتبار Cloudflare شماست — این فاز فقط هزینهٔ سنگین‌ترین مسیر را کوتاه کرد", "با فعال‌سازی Workers Logs، ریشه‌یابی قطعی ممکن می‌شود"],
    ["پروب نخست بازیابی از سوی ما ۴۰۰ گرفت", "curl ما پشتیبان را بدون پوش {data} فرستاد — خطای پروب بود نه محصول؛ E2E با پوش صحیح سبز است", "مستند شد تا امضای BACKUP_INVALID گم نشود"],
    ["صفحه‌بندی cursor هنوز پیاده نشد", "دادهٔ واقعی فعلی کوچک است؛ گام فقط با رشد واقعی داده توجیه دارد", "در گام‌های پیشنهادی بعدی با شرط رشد داده"],
    ["total برای هفت فهرست دیگر اضافه نشد", "همان قرارداد hasMore فاز E–G؛ total جعلی هرگز نمی‌سازیم و count بی‌نیاز هزینه می‌سازد", "در صورت نیاز واقعی به «صفحهٔ X از Y» برای فهرست دیگر، همان الگوی فاز H تکرار می‌شود"],
  ],
  [30, 38, 32]
));

body.push(h1("۸. گام‌های پیشنهادی پس از فاز H"));
body.push(tableTitle("جدول ۶ — گام‌های پیشنهادی"));
body.push(makeTable(
  ["اقدام", "پیش‌نیاز", "خروجی مورد انتظار"],
  [
    ["فعال‌سازی Workers Logs روی Cloudflare برای ثبت استثنای دقیق موج‌های 1101", "اعتبار Cloudflare یا تصمیم شما", "ریشه‌یابی قطعی کلاس ناپایداری به‌جای حدس"],
    ["حذف امن حساب‌های آزمایشی از پایگاه دادهٔ عملیاتی", "دستور صریح شما — دستور حذف با رعایت FK ارائه می‌شود", "DB عملیاتی فقط با دادهٔ واقعی شما می‌ماند"],
    ["صفحه‌بندی cursor برای دادهٔ بزرگ پس از رشد واقعی", "رشد واقعی داده یا دستور شما", "دسترسی با هزینهٔ ثابت به رکوردهای قدیمی‌تر"],
    ["ارتقای پلن Workers در صورت رشد بار واقعی", "تصمیم شما", "سقف CPU و منابع بالاتر برای مسیرهای سنگین"],
  ],
  [36, 28, 36]
));
body.push(para("جمع‌بندی: فاز H طبق دامنهٔ بازسازی‌شدهٔ مستند خودش کامل شد — بازیابی پشتیبان با پروب‌های dedupe محدودشده به خود پشتیبان و دسته‌های امن ۴۰۰تایی با معناشناسی بی‌تغییر، و دفتر رخدادهای امنیتی تنظیمات با ناوبر واقعی، فیلتر سمت سرور روی ۱۷ پیشوند واقعی و total صادقانهٔ count-محور — با ۳۱۰ تست سبز در ۳۱ فایل، build و typecheck و lint صفر خطا، یک استقرار کامل سبز و شواهد زندهٔ تولید شامل E2E ۶۸/۶۸. دو گام جدول فاز G که نیازمند اعتبار یا فرمان شماست عمداً باز ماند و در بخش ۸ آمادهٔ اجراست. همهٔ دروازه‌های صداقت — بدون ماک، بدون فیک، شکست نمی‌پوشد و خطای پروب خودمان هم پنهان نمی‌شود — در این فاز هم رعایت شد.", { before: 140 }));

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
        title: "گزارش تحویل فاز H — FocusOS",
        subtitle: "بازیابی پشتیبان با پروب‌های dedupe محدودشده به خود پشتیبان، و دفتر رخدادهای امنیتی با ناوبر واقعی، فیلتر سمت سرور و total صادقانه — با شواهد زندهٔ تولید",
        englishLabel: "PHASE H - DELIVERY REPORT",
        metaLines: [
          "مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD b2f3fec روی origin/main (یک کامیت فاز H)",
          "نسخهٔ عملیاتی: استقرار run 46933954021 روی Cloudflare Workers — بدون مهاجرت جدید",
          "تاریخ گزارش: 2026-12-02",
          "نتیجه: انجام‌شده — ۳۱۰/۳۱۰ تست در ۳۱ فایل، E2E تولید ۶۸/۶۸، بازیابی no-op اثبات‌شده روی Turso",
        ],
        footerRight: "FocusOS · گزارش داخلی",
        footerLeft: "Phase H Delivery Report",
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
            children: [fa("FocusOS — گزارش تحویل فاز H", { size: 18, color: "808080" })],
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
  const out = "/home/z/my-project/download/FocusOS-Phase-H-Delivery-Report.docx";
  fs.writeFileSync(out, buf);
  console.log("WROTE", out, buf.length, "bytes");
});
