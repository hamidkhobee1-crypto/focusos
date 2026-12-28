/**
 * The upgrade log (P2 wave 0.35.0 — «دفترچهٔ ارتقا»).
 *
 * The single, checked-in source of truth for "what changed in FocusOS".
 * It is rendered in the help section (راهنما → ارتقا) so the owner can
 * always see the real, shipped history of the product inside the product
 * itself — not in a chat, not in a repo.
 *
 * The standing contract that makes this honest (enforced by
 * tests/unit/changelog-entries.test.ts):
 *  - EVERY shipped wave MUST add its entry here before the tag is pushed.
 *  - The newest entry MUST equal the package.json version (the running
 *    version always has its own entry — a released build never renders a
 *    log that does not describe it).
 *  - Entries are hand-written from the real wave content (commit subjects,
 *    added files, verified gates). No invented numbers, no marketing copy.
 *  - Versions strictly descending, one entry per version.
 */

import pkg from "../../../package.json";

export const CURRENT_APP_VERSION: string = pkg.version;

export type UpgradeEntry = {
  /** Semver version, equals the git tag `v<version>` for the wave. */
  version: string;
  /** Real merge date of the wave (UTC), formatted YYYY-MM-DD. */
  releasedAt: string;
  /** Short Persian title of the wave — the real merge subject distilled. */
  title: string;
  /** Which master-upgrade phase produced the wave. */
  phase: string;
  /** Real shipped highlights (2–4 items), verified against the wave diff. */
  highlights: string[];
};

export const UPGRADE_ENTRIES: UpgradeEntry[] = [
  {
    version: "0.39.0",
    releasedAt: "2026-12-28",
    title: "هیچ یافتهٔ شکست بی‌صدا حذف نمی‌شود — افشای شمارش واقعی الگوها",
    phase: "master-upgrade P2",
    highlights: [
      "ممیزی پیشا-تغییر نقص صداقت کارت «هوش شکست» را بست: کارت فقط ۴ الگوی نخست را رندر می‌کرد و پس از موج ۰.۳۸.۰ موتور ۱۵ آشکارساز + HEALTHY دارد — حسابی درگیر اما فعال می‌توانست ۶ تا ۹ الگو را همزمان روشن کند و بقیه بی‌کلمه حذف می‌شد؛ همان جنس «دروغ با حذف» که موتور خودش تازه رندرش را قطع کرده بود.",
      "از این پس ۴ الگوی نخست (به ترتیب اولویت موتور) پیش‌فرض است و هر یافتهٔ باقی‌مانده پشت یک افشای صریح با شمارش واقعی می‌نشیند: «و N الگوی دیگر در همین گزارش — نمایش همهٔ یافته‌ها»؛ دکمهٔ جمع‌شدنی با aria-expanded، کنترل دست کاربر است و هیچ چیز دور از دسترس نیست.",
      "هم‌الگوِ ثبت‌شدهٔ موجود رعایت شد (کارت رجیستر ناتمام‌ها از قبل برشش را با «و N مورد دیگر» افشا می‌کرد)؛ بدون تغییر API، بدون تغییر اسکیما، فقط-خواندنی، بدون AI و بدون هیچ اقدام خودکار — پین تستی جدید برچسب‌گذاری برش بی‌صدا را می‌بندد.",
    ],
  },
  {
    version: "0.38.0",
    releasedAt: "2026-12-28",
    title: "سکوت دیگر «سلامت» رندر نمی‌شود — بازیابی شتاب (بند ۵.۴)",
    phase: "master-upgrade P2",
    highlights: [
      "سه آشکارساز بند ۵.۴ وصل شد: بی‌فعالیتی غیرعادی (INACTIVITY_SILENCE)، جابه‌جایی مکرر تسک (TASK_SWITCHING) و گسترش دامنه (SCOPE_EXPANSION) — همه فقط از ردیف‌های واقعی: برنامهٔ روزانه، ثبت‌های زمان، تسک‌ها و پروژهٔ اصلی فعال.",
      "رفع نقص صداقت موتور شکست: کاربرِ کاملاً ساکت به‌خاطر مخرج صفرِ نرخ‌ها برچسب «سلامت» می‌گرفت؛ حالا سکوت یافتهٔ صادقانه است (INACTIVITY_SILENCE/SILENT_START/EMPTY_LEDGER) و «سلامت» فقط با نشانگر فعالیت واقعی کسب می‌شود.",
      "اقدام بازیابی، کوچک و واقعی: کوچک‌ترین تسک باز پروژهٔ فعال با زمان واقعی‌اش نام برده می‌شود؛ همه‌چیز فقط-خواندنی، بدون AI و بدون هیچ اقدام خودکار.",
    ],
  },
  {
    version: "0.37.0",
    releasedAt: "2026-12-28",
    title: "راهنما دیگر دیوارِ متن نیست — همهٔ بخش‌ها کشویی شدند",
    phase: "master-upgrade P2",
    highlights: [
      "۱۲ بخش صفحهٔ راهنما در یک آکاردئون واحد سازمان‌دهی شد؛ به‌صورت پیش‌فرض فقط «شروع سریع» باز است و «اصل راهنما» بالای فهرست دیده می‌شود — صفحهٔ اول یک فهرست خلوت است، نه دیوار کارت.",
      "کنترل «باز کردن همه / بستن همه» بالای فهرست اضافه شد؛ همهٔ متن‌ها، جدول‌ها، مثال‌ها و ۴۵ راهنمای صوتی بدون حذف حفظ شده‌اند.",
      "محتوای بخش‌ها همچنان سمت سرور رندر می‌شود؛ فقط وضعیت باز/بسته در یک کامپوننت کوچک کلاینت است و آیتم‌های بسته از رندر اولیه سبک‌تر مانده‌اند.",
    ],
  },
  {
    version: "0.36.0",
    releasedAt: "2026-12-28",
    title: "رجیستر ناتمام‌ها به جلسهٔ دفاع هفتگی می‌رسد",
    phase: "master-upgrade P2",
    highlights: [
      "دستور جلسهٔ دفاع در تب «بازنگری هفتگی»: سه زنجیره به‌ترتیب ثابت با شمارش واقعی و چند مورد بالای هر زنجیره، به‌همراه «اولین اقدام جلسه».",
      "بازاستفاده از همان موتور رجیستر داشبورد (بدون موتور موازی) — فقط-خواندنی، مشتق در لحظه، بدون هیچ اقدام خودکار.",
      "شکست صادقانه: اگر رجیستر در دسترس نشود، هیچ دستور جلسهٔ فرضی‌ای ساخته نمی‌شود.",
    ],
  },
  {
    version: "0.35.0",
    releasedAt: "2026-12-28",
    title: "دفترچهٔ ارتقا — تاریخچهٔ واقعی محصول، داخل خودِ محصول",
    phase: "master-upgrade P2",
    highlights: [
      "بخش «ارتقا» در راهنما اضافه شد: فهرست نسخه‌ها با تغییرات واقعی هر موج.",
      "قرارداد ماندگار: از این بعد هر انتشار باید ورودی خودش را همین‌جا ثبت کند — تست واحد، نسخهٔ فعال را به بالای این فهرست گره زده است.",
      "ورودی‌ها از پیام‌های واقعی کامیت‌ها و فایل‌های واقعاً اضافه‌شده نوشته می‌شوند؛ بدون عدد و ادعای جعلی.",
    ],
  },
  {
    version: "0.34.0",
    releasedAt: "2026-12-28",
    title: "ثبتِ ناتمام‌ها — فهرست واقعیِ کارهای مانده",
    phase: "master-upgrade P2",
    highlights: [
      "گاردین تکمیل: فهرستی فقط-خواندنی از کارهای نیمه‌کارهٔ واقعی، مشتق در لحظه از ردیف‌های واقعی.",
      "هیچ مسیر نوشتنی و هیچ AI در مسیر نیست؛ ترتیب قطعی (شدت → عمر → شناسه).",
      "کامل‌کردن واقعیِ همان کار، آیتم را از فهرست حذف می‌کند — نه ادعا، فقط مدرک.",
    ],
  },
  {
    version: "0.33.0",
    releasedAt: "2026-12-27",
    title: "حلقهٔ بازخورد در جلسهٔ دفاع پروژه",
    phase: "master-upgrade P1",
    highlights: [
      "قالب مالی پایلوت (pilot-template): ساختار واقعی اجرای آزمایشی با هزینه و نتیجه.",
      "حلقهٔ بازخورد اجرا (launch feedback loop): نتیجهٔ اجرا به صفحهٔ پروژه برمی‌گردد تا جلسهٔ دفاع روی داده بسته شود، نه روی حس.",
    ],
  },
  {
    version: "0.32.0",
    releasedAt: "2026-12-27",
    title: "میز مشتری‌ها — موتور جذب به میز کار می‌رسد",
    phase: "master-upgrade P1",
    highlights: [
      "بخش «مشتری‌ها» در مالی: میز کار واقعی برای پیگیری مشتری‌های درگیر.",
      "ثبت بازخورد هر مشتری با API اختصاصی (افزودن/ویرایش/حذف) و مهاجرت customer_feedback.",
      "راهنمای صوتی بخش مشتری‌ها.",
    ],
  },
  {
    version: "0.31.0",
    releasedAt: "2026-12-27",
    title: "دست‌های موتور جذب — نقشهٔ راه مشتری اول",
    phase: "master-upgrade P1",
    highlights: [
      "نقشهٔ راه جذب مشتری اول: پلکانی ۱۰ گامی از «مشتری هدف تعریف‌شده» تا «پیشنهاد اصلاح‌شده با مدرک».",
      "هر گام فقط با مدرک واقعی DONE می‌شود: فیلد برنامهٔ نوشته‌شده، ردیف مشتری منتسب، مدرک یا تراکنش واقعی — پیش‌بینی‌ها (ESTIMATED/POTENTIAL) هرگز گام را کامل نمی‌کنند.",
      "گام بعدیِ همیشه‌مشخص: فقط یک حرکت معنادار جلوتر، مشتق از اولین گام ناتمام.",
    ],
  },
  {
    version: "0.30.0",
    releasedAt: "2026-12-27",
    title: "ستون فقرات دفتر مالی",
    phase: "master-upgrade P1",
    highlights: [
      "مدل مشتری + پنج وضعیت درآمد (ACTUAL/ESTIMATED/POTENTIAL/COMMITTED/INVOICED).",
      "سود خالص فقط از پولِ واقعاً دریافتی؛ نرخ تبدیل همیشه مشتق، هرگز ذخیره‌شونده.",
      "انتساب تراکنش به مشتری/فرصت/مدل درآمد/کانال؛ زنجیرهٔ قابل ردگیری ایده → فرصت → آزمایش → مدرک → تراکنش.",
      "سطوح L1 تا L6 سمت سرور مشتق می‌شوند و هرگز AI-ساختنی نیستند.",
    ],
  },
  {
    version: "0.29.0",
    releasedAt: "2026-12-26",
    title: "موتور درآمد دیگر تظاهر نمی‌کند",
    phase: "master-upgrade P0",
    highlights: [
      "حذف پیش‌فرض‌های جعلی: فالبک بازار عمومی، اجبارِ ۵ فرضیهٔ درآمدی، اجبارِ ترکیب ایران+جهان.",
      "گارد Digikala/Torob و اجازهٔ صفر پیشنهاد با گیت قطعی (deterministic).",
      "رادار غنی‌تر + تفکیک مدل/کانال/مارکت‌پلیس؛ مبنای مدرک سمت سرور محاسبه می‌شود.",
    ],
  },
  {
    version: "0.28.0",
    releasedAt: "2026-12-25",
    title: "بازگشت امن به حساب — دو مسیر صادقانه",
    phase: "hardening",
    highlights: [
      "بازیابی گذرواژه با توکن یک‌بارمصرف ۲۵۶بیتی ایمیلی.",
      "کدهای بازیابی داخل برنامه برای زمانی که به ایمیل دسترسی نیست.",
      "+۴۸ تست؛ کل مجموعه به ۱۴۵۴ تست در ۱۴۵ فایل رسید.",
    ],
  },
];
