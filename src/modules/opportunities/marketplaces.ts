/**
 * Real-marketplace directory (decision #40, #44) — upgraded by wave 0.29.0
 * (master-upgrade P0): the three CONCEPTS stay separate — a REVENUE MODEL is
 * how money arrives, an ACQUISITION CHANNEL is where customers are found and
 * contacted, and a MARKETPLACE is where a product/service is actually listed.
 * This module owns ONLY the third concept.
 *
 * P0 honesty upgrades (breaking the old behavior ON PURPOSE):
 * - NO generic fallback: an idea whose category matches nothing gets an EMPTY
 *   list plus an honest note — never a “sensible default mix” that would
 *   recommend irrelevant platforms (Digikala/Torob for SaaS, consulting, APIs…).
 * - Relevance precedence: a digital/services signal wins over the generic
 *   product words (محصول/تولید) — software products never trigger the
 *   physical marketplaces unless an explicit physical noun is present.
 * - No forced IRAN+GLOBAL mix: a category lists only what genuinely fits it;
 *   global entries stay where they are real, not sprinkled by mandate.
 *
 * Honesty contract (unchanged DNA): these are real, long-established public
 * platforms; the module invents NO statistics, NO fees, NO rankings and NO
 * guaranteed outcomes. The signup/customer strings are general orientation —
 * the UI shows the standing disclaimer that each platform's CURRENT terms,
 * fees and access rules must be checked by the user (especially relevant for
 * cross-border payments).
 */

export type MarketplaceRegion = "IRAN" | "GLOBAL";

export interface MarketplaceEntry {
  name: string;
  url: string;
  /** What fits this channel — honest, one line. */
  bestFor: string;
  /** Where the market sits — IRAN (داخلی) or GLOBAL (فرامرزی). */
  region: MarketplaceRegion;
  /** Short registration orientation — 2..4 advisory steps. */
  signup: string[];
  /** Short first-customer orientation — 1..4 advisory tips. */
  customers: string[];
}

/** Category keywords → marketplace list. Matched on the idea's category text. */
const DIRECTORY: Record<string, MarketplaceEntry[]> = {
  physical: [
    {
      name: "دیجی‌کالا", url: "https://www.digikala.com/seller/", region: "IRAN",
      bestFor: "فروش کالای فیزیکی به‌صورت آنلاین در بزرگ‌ترین مارکت‌پلیس ایران",
      signup: [
        "ثبت‌نام فروشنده در دیجی‌کالا و تکمیل اطلاعات هویتی و بانکی",
        "بارگذاری مدارک مجوز کسب‌وکار برای دستهٔ محصول",
        "تعریف محصول با تصویر، قیمت و توضیح کامل",
      ],
      customers: [
        "تصویر باکیفیت و توضیح دقیق، نرخ تبدیل را بالا می‌برد",
        "قیمت رقابتی و ارسال سریع رتبهٔ جست‌وجو را حفظ می‌کند",
        "نظرات خریداران را فعالانه پیگیری و پاسخ دهید",
      ],
    },
    {
      name: "باسلام", url: "https://basalam.com", region: "IRAN",
      bestFor: "فروش محصولات خانگی، دست‌ساز و غذایی با فروشگاه مستقل",
      signup: [
        "ساخت فروشگاه در باسلام با شمارهٔ موبایل",
        "تکمیل پروفایل فروشگاه و شرح حوزهٔ کار",
        "تعریف محصول با عکس واقعی و شرح صادقانه",
      ],
      customers: [
        "عکس واقعی از محصول، اعتماد خریدار می‌سازد",
        "پاسخ سریع به پیام‌ها فروش تکراری می‌آورد",
        "در رویدادهای فصلی پلتفرم مشارکت کنید",
      ],
    },
    {
      name: "ترب", url: "https://torob.com", region: "IRAN",
      bestFor: "قرار گرفتن در مقایسه‌گر قیمت برای دیده‌شدن خریداران",
      signup: [
        "ثبت‌نام فروشندگان در ترب",
        "افزودن کالا با مشخصات و قیمت دقیق",
      ],
      customers: [
        "قیمت رقابتی مهم‌ترین عامل دیده‌شدن در مقایسه است",
        "اطلاعات کامل محصول، تماس خریدار را بیشتر می‌کند",
      ],
    },
    {
      name: "ایمالز", url: "https://emalls.ir", region: "IRAN",
      bestFor: "درج فروشگاه و کالا در فهرست خرید و قیمت‌ها",
      signup: [
        "ثبت فروشگاه در ایمالز",
        "درج کالاها با قیمت به‌روز",
      ],
      customers: [
        "به‌روزرسانی منظم قیمت، بازدید بیشتری می‌آورد",
        "مشخصات کامل، تماس خریدار را بیشتر می‌کند",
      ],
    },
    {
      name: "اینستاگرام (پیج فروش)", url: "https://help.instagram.com", region: "IRAN",
      bestFor: "فروش مستقیم از طریق پیج اینستاگرام و دایرکت — کانال سنتی فروش ایران",
      signup: [
        "ساخت پیج کسب‌وکاری با نام و هویت روشن",
        "هایلایت قیمت‌ها و کاتالوگ محصولات",
        "مسیر سفارش‌گیری مشخص (فرم یا دایرکت)",
      ],
      customers: [
        "ریلز و نمونهٔ کار، مشتری جدید می‌آورد",
        "بازنشر نظر مشتریان قبلی در استوری، فروش می‌سازد",
        "پاسخ سریع در دایرکت، سفارش را نجات می‌دهد",
      ],
    },
    {
      name: "Etsy", url: "https://www.etsy.com", region: "GLOBAL",
      bestFor: "صادرات محصولات دست‌ساز و هنری به خریداران جهانی",
      signup: [
        "ساخت حساب و فروشگاه Etsy و تکمیل پروفایل",
        "تعریف لیستینگ محصول با عکس و قیمت دلاری",
        "راه‌اندازی روش دریافت پرداخت و سیاست ارسال",
      ],
      customers: [
        "کلمات کلیدی در عنوان و تگ‌ها، دیده‌شدن جهانی می‌آورد",
        "عکس حرفه‌ای و ویدیوی کوتاه نرخ کلیک را بالا می‌برد",
        "نظرات اول با ارسال سریع و شرح دقیق ساخته می‌شود",
      ],
    },
    {
      name: "Amazon Marketplace", url: "https://sell.amazon.com", region: "GLOBAL",
      bestFor: "فروش کالای عمومی در بزرگ‌ترین مارکت‌پلیس جهانی",
      signup: [
        "ساخت حساب فروشندهٔ Amazon با مدارک کسب‌وکار",
        "تعریف لیستینگ با تصاویر استاندارد پلتفرم",
        "انتخاب مدل ارسال (ارسال خودی یا انبار پلتفرم)",
      ],
      customers: [
        "عنوان و توضیح بهینه‌شده بر پایهٔ جست‌وجوی خریداران",
        "تبلیغات درون‌سایتی برای کلمات کلیدی پرتقاضا",
        "سطح خدمات و نظرات مثبت را حفظ کنید",
      ],
    },
  ],
  services: [
    {
      name: "پونیشا", url: "https://ponisha.ir", region: "IRAN",
      bestFor: "فروش خدمات فریلنسری و پروژه‌محور",
      signup: [
        "ثبت‌نام فریلنسر در پونیشا",
        "تکمیل مهارت‌ها و نمونه‌کارها در پروفایل",
        "ارسال پیشنهاد روی پروژه‌های مرتبط",
      ],
      customers: [
        "پیشنهاد شخصی‌شده و سریع، شانس برد پروژه را بالا می‌برد",
        "نمونه‌کار مرتبط، اعتماد کارفرما می‌سازد",
        "رتبهٔ حساب از پروژه‌های اول با قیمت منصفانه ساخته می‌شود",
      ],
    },
    {
      name: "کارلنسر", url: "https://karlancer.com", region: "IRAN",
      bestFor: "پیشنهاد خدمت و دریافت سفارش پروژه",
      signup: [
        "ثبت‌نام و ساخت پروفایل خدمت",
        "تعریف خدمت با شرح دقیق و قیمت",
        "ارسال پیشنهاد برای پروژه‌های باز",
      ],
      customers: [
        "شرح دقیق خدمت، سفارش مستقیم می‌آورد",
        "واکنش سریع به پیشنهادها اهمیت دارد",
      ],
    },
    {
      name: "جاب‌ویژن", url: "https://www.jobvision.ir", region: "IRAN",
      bestFor: "فروش خدمت به‌صورت استخدام جزئی/پروژه‌ای",
      signup: [
        "ساخت رزومهٔ آنلاین در جاب‌ویژن",
        "درخواست برای موقعیت‌های پروژه‌ای و پاره‌وقت",
      ],
      customers: [
        "رزومهٔ منطبق با شرح آگهی، دیده‌شدن را بالا می‌برد",
        "پیگیری منظم درخواست‌ها اثر دارد",
      ],
    },
    {
      name: "Fiverr", url: "https://www.fiverr.com", region: "GLOBAL",
      bestFor: "بسته‌بندی خدمت به‌صورت گیگ و فروش جهانی",
      signup: [
        "ثبت‌نام فروشنده و تأیید ایمیل",
        "ساخت پروفایل تخصصی با نمونه‌کار",
        "تعریف گیگ با شرح، قیمت و مدت تحویل",
      ],
      customers: [
        "گیگ اول با قیمت رقابتی و تحویل سریع شروع می‌شود",
        "کلمات کلیدی در عنوان و تگ گیگ، جست‌وجو را می‌آورد",
        "پاسخ سریع به پیام‌ها، امتیاز فروشنده را حفظ می‌کند",
      ],
    },
    {
      name: "Upwork", url: "https://www.upwork.com", region: "GLOBAL",
      bestFor: "قراردادهای خدمت بزرگ‌تر با مشتری خارجی",
      signup: [
        "ساخت حساب فریلنسر با پروفایل انگلیسی کامل",
        "تأیید هویت و مهارت‌ها",
        "ارسال پیشنهاد روی پروژه‌های مرتبط",
      ],
      customers: [
        "پروپوزال شخصی‌شده که مسئلهٔ مشتری را نام ببرد",
        "نمونه‌کار از همان صنعت مشتری",
        "شروع با پروژه‌های کوچک برای ساخت رتبهٔ حساب",
      ],
    },
    {
      name: "Freelancer.com", url: "https://www.freelancer.com", region: "GLOBAL",
      bestFor: "مزایدهٔ پروژه‌های جهانی در حوزه‌های متنوع",
      signup: [
        "ثبت‌نام و تکمیل مهارت‌ها",
        "شرکت در مزایدهٔ پروژه‌های مرتبط",
      ],
      customers: [
        "پیشنهاد دقیق و معقول در مزایده برنده می‌شود",
        "نمونه‌کار پیوست، شانس را بالا می‌برد",
      ],
    },
  ],
  digital: [
    {
      name: "فرادرس", url: "https://faradars.org", region: "IRAN",
      bestFor: "فروش محتوای آموزشی ویدیویی (پیشنهاد همکاری تدریس)",
      signup: [
        "ارتباط با مسیر همکاری تدریس فرادرس",
        "پیشنهاد سرفصل با شرح تجربهٔ آموزشی",
      ],
      customers: [
        "سرفصل پرتقاضا انتخاب کنید",
        "نمونهٔ ویدیوی آموزشی اعتماد می‌سازد",
      ],
    },
    {
      name: "مکتب‌خونه", url: "https://maktabkhooneh.org", region: "IRAN",
      bestFor: "انتشار و فروش دورهٔ آموزشی ساختارمند",
      signup: [
        "پیشنهاد همکاری/دوره از مسیر رسمی سایت",
        "ساختار درس و ویدیوی نمونه",
      ],
      customers: [
        "موضوع پرتقاضا و نتیجهٔ روشن دوره",
        "نظرات دانشجویان اول را جدی بگیرید",
      ],
    },
    {
      name: "کافه‌بازار (اپلیکیشن)", url: "https://cafebazaar.ir", region: "IRAN",
      bestFor: "انتشار و درآمدزایی اپلیکیشن اندروید در بازار ایران",
      signup: [
        "ساخت حساب توسعه‌دهنده در کافه‌بازار",
        "ارسال اپ با صفحهٔ معرفی کامل",
        "فعال‌سازی مدل درآمد (پرداخت درون‌برنامه‌ای یا تبلیغ)",
      ],
      customers: [
        "عنوان، توضیح و تصاویر صفحهٔ معرفی را بهینه کنید",
        "نظرات کاربران را پاسخ دهید",
      ],
    },
    {
      name: "Gumroad", url: "https://gumroad.com", region: "GLOBAL",
      bestFor: "فروش محصولات دیجیتال (فایل، دوره، ابزار) با پرداخت بین‌المللی",
      signup: [
        "ساخت حساب Gumroad و تنظیم حساب پرداخت",
        "بارگذاری محصول دیجیتال با صفحهٔ فروش",
        "تعیین قیمت و انتشار لینک",
      ],
      customers: [
        "صفحهٔ فروش با پیش‌نمایش رایگان",
        "انتشار لینک در شبکه‌های اجتماعی و خبرنامه",
        "بسته‌های چندمحصولی و کد تخفیف معرفی",
      ],
    },
    {
      name: "Udemy", url: "https://www.udemy.com", region: "GLOBAL",
      bestFor: "فروش دورهٔ آموزشی ساختارمند به بازار جهانی",
      signup: [
        "ساخت حساب مدرس در Udemy",
        "بارگذاری دوره با ویدیوی معرفی",
        "ارسال برای بررسی و انتشار",
      ],
      customers: [
        "سرفصل پرتقاضا را از جست‌وجوی خود پلتفرم بیابید",
        "ویدیوی معرفی کوتاه و قوی",
        "کوپن معرفی برای نظرات اول",
      ],
    },
  ],
  food: [
    {
      name: "باسلام (خوراکی)", url: "https://basalam.com", region: "IRAN",
      bestFor: "فروش غذایی خانگی و ارگانیک با بسته‌بندی مستقل",
      signup: [
        "ساخت فروشگاه در باسلام",
        "تعریف محصولات با عکس و شرح مواد و ماندگاری",
      ],
      customers: [
        "شرح صادقانهٔ مواد و بسته‌بندی اعتماد می‌سازد",
        "نظرات خریداران اول را پیگیری کنید",
      ],
    },
    {
      name: "اسنپ‌فود", url: "https://snappfood.ir", region: "IRAN",
      bestFor: "عرضهٔ غذای آماده در کانال تحویل سریع",
      signup: [
        "ثبت‌نام رستوران/آشپزخانه در اسنپ‌فود",
        "منو با قیمت و تصویر هر آیتم",
        "تأیید مدارک صنفی و بهداشتی",
      ],
      customers: [
        "عکس غذا و منوی خوانا سفارش می‌آورد",
        "شروع با کد تخفیف معرفی",
      ],
    },
    {
      name: "دیجی‌کالا (خوراکی)", url: "https://www.digikala.com/seller/", region: "IRAN",
      bestFor: "فروش خوراکی بسته‌بندی‌شده با مجوز رسمی",
      signup: [
        "ثبت‌نام فروشنده و بارگذاری مجوز خوراکی",
        "تعریف محصول با برچسب و بسته‌بندی استاندارد",
      ],
      customers: [
        "بسته‌بندی باکیفیت نظر می‌سازد",
        "قیمت رقابتی و ارسال سریع",
      ],
    },
    {
      name: "Etsy (خوراکی بسته‌بندی‌شده)", url: "https://www.etsy.com", region: "GLOBAL",
      bestFor: "صادرات خوراکی خشک و بسته‌بندی‌شده به خریداران جهانی (طبق قوانین پلتفرم)",
      signup: [
        "ساخت فروشگاه Etsy و بررسی سیاست دستهٔ خوراکی",
        "لیستینگ با ماندگاری، مواد و هزینهٔ ارسال بین‌المللی",
      ],
      customers: [
        "شرح دقیق مواد و بسته‌بندی سالم",
        "کلمات کلیدی دست‌ساز/ویژهٔ جهانی",
      ],
    },
    {
      name: "Amazon Marketplace (خوراکی)", url: "https://sell.amazon.com", region: "GLOBAL",
      bestFor: "فروش خوراکی بسته‌بندی‌شده در مارکت‌پلیس جهانی (با الزامات مجوز)",
      signup: [
        "حساب فروشندهٔ Amazon و بررسی الزامات دستهٔ خوراکی",
        "لیستینگ با اطلاعات تغذیه و بسته‌بندی استاندارد",
      ],
      customers: [
        "عنوان و توضیح بهینه بر پایهٔ جست‌وجوی خریداران",
        "سطح خدمات و نظرات مثبت را حفظ کنید",
      ],
    },
  ],
  tourism: [
    {
      name: "جاباما", url: "https://www.jabama.com", region: "IRAN",
      bestFor: "رزرو اقامتگاه بوم‌گردی و معرفی به مسافران",
      signup: [
        "ثبت‌نام میزبان در جاباما",
        "ثبت اقامتگاه با عکس و امکانات",
        "تأیید مدارک مالکیت/میزبانی",
      ],
      customers: [
        "عکس حرفه‌ای مهم‌ترین عامل رزرو است",
        "قیمت فصلی و پاسخ سریع، رتبه می‌سازد",
      ],
    },
    {
      name: "یواسپیس", url: "https://www.uspace.ir", region: "IRAN",
      bestFor: "سامانهٔ تخصصی رزرو اقامتگاه بوم‌گردی و تجربی",
      signup: [
        "ثبت‌نام میزبان در یواسپیس",
        "ثبت اقامتگاه یا تجربه با تقویم و قیمت",
      ],
      customers: [
        "شرح تجربهٔ متمایز (نه فقط اقامت)",
        "پاسخ سریع به درخواست‌ها",
      ],
    },
    {
      name: "علی‌بابا", url: "https://www.alibaba.ir", region: "IRAN",
      bestFor: "عرضهٔ اقامتگاه و تجربهٔ سفر به خریداران بلیت و تور",
      signup: [
        "ثبت‌نام عرضه‌کنندهٔ اقامتگاه/تجربه در علی‌بابا",
        "ثبت اقامتگاه با تقویم و قیمت",
      ],
      customers: [
        "تقویم به‌روز و پاسخ سریع",
        "بستهٔ تجربهٔ مشخص بسته می‌شود",
      ],
    },
    {
      name: "Airbnb", url: "https://www.airbnb.com/host/homes", region: "GLOBAL",
      bestFor: "میزبانی اقامتگاه و تجربهٔ سفر برای مسافران جهانی",
      signup: [
        "ثبت‌نام میزبان در Airbnb",
        "ثبت اقامتگاه با عکس حرفه‌ای و شرح امکانات",
        "تنظیم تقویم، قیمت و قوانین خانه",
      ],
      customers: [
        "عکس حرفه‌ای و شرح دقیق، رزرو می‌آورد",
        "پاسخ‌گویی سریع رتبهٔ میزبان را بالا می‌برد",
        "قیمت رقابتی فصل‌های اول برای نظرات اول",
      ],
    },
    {
      name: "Booking.com Host", url: "https://www.booking.com/homes.host.html", region: "GLOBAL",
      bestFor: "ثبت اقامتگاه برای مسافران بین‌المللی",
      signup: [
        "ثبت‌نام میزبان در Booking.com",
        "ثبت اقامتگاه با امکانات و تصاویر",
        "تنظیم قیمت و ظرفیت",
      ],
      customers: [
        "تأیید اقامتگاه و عکس واقعی",
        "پاسخ سریع به درخواست‌ها",
      ],
    },
  ],
  health: [
    {
      name: "باسلام (سلامت)", url: "https://basalam.com", region: "IRAN",
      bestFor: "فروش مکمل و محصولات خانگی سلامت‌محور (با مجوز لازم)",
      signup: [
        "ساخت فروشگاه در باسلام",
        "درج مجوزها و شرح صادقانهٔ محصول",
      ],
      customers: [
        "شفافیت دربارهٔ مواد و مجوز اعتماد می‌سازد",
        "پاسخ حرفه‌ای به پرسش‌های سلامت",
      ],
    },
    {
      name: "دیجی‌کالا (سلامت)", url: "https://www.digikala.com/seller/", region: "IRAN",
      bestFor: "عرضهٔ محصولات سلامت بسته‌بندی‌شده با مجوز رسمی",
      signup: [
        "ثبت‌نام فروشنده و بارگذاری مجوز سلامت",
        "تعریف محصول با بسته‌بندی استاندارد",
      ],
      customers: [
        "مجوز شفاف و بسته‌بندی باکیفیت",
        "قیمت رقابتی و ارسال سریع",
      ],
    },
    {
      name: "Amazon Marketplace (سلامت)", url: "https://sell.amazon.com", region: "GLOBAL",
      bestFor: "عرضهٔ محصولات سلامت در مارکت‌پلیس جهانی (با الزامات مجوز)",
      signup: [
        "حساب فروشندهٔ Amazon و بررسی الزامات دستهٔ سلامت",
        "لیستینگ با اطلاعات کامل و تصاویر استاندارد",
      ],
      customers: [
        "عنوان و توضیح بهینه بر پایهٔ جست‌وجوی خریداران",
        "سطح خدمات و نظرات مثبت را حفظ کنید",
      ],
    },
  ],
};

/**
 * The honest note shown INSTEAD of a list when no curated category matches.
 * The system deliberately refuses a generic fallback: an irrelevant platform
 * list is worse than no list (master-upgrade P0 — «If no suitable marketplace
 * exists, return no marketplace recommendation and explain why»).
 */
export const MARKETPLACE_NO_MATCH_NOTE =
  "برای دستهٔ این ایده هیچ مارکت‌پلیس مرتبطی در فهرست منتخب وجود ندارد — به‌جای پیشنهاد عمومی و بی‌ربط، عمداً فهرست خالی می‌ماند. اگر راه فروش پلتفرمی‌شده لازم است، ابتدا دستهٔ ایده را دقیق‌تر بنویسید یا مسیر فروش مستقیم (کانال جذب مشتری) را در تحلیل هوشمند دنبال کنید.";

/**
 * Match the idea's category text (and tags) to the directory.
 *
 * P0 rules:
 * - Digital/services/food/tourism/health signals are evaluated with priority.
 * - The physical block is guarded: the generic words (محصول/تولید/کالا) do
 *   NOT pull Digikala/Torob into a software/SaaS/service idea — explicit
 *   physical nouns (فیزیکی/پوشاک/کیف/دست‌ساز/…) are required when a digital
 *   or services signal is already present.
 * - No match → EMPTY array (never a default mix).
 */
export function suggestMarketplaces(
  category: string,
  tags: string[] = []
): MarketplaceEntry[] {
  const haystack = `${category} ${tags.join(" ")}`.toLowerCase();
  const picked: MarketplaceEntry[] = [];
  const push = (list: MarketplaceEntry[]) => {
    for (const entry of list) {
      if (!picked.some((p) => p.name === entry.name)) picked.push(entry);
    }
  };
  // Boundary guards: کف without «کیفیت», دستی without «دستیار»,
  // ساعت without «ساعته» — Persian substring traps that would misroute ideas.
  const physicalSignal = /فروشگاه|کالا|پوشاک|کیف(?!یت)|زیور|صنایع|دستی(?!ار)|تولید|محصول/.test(haystack);
  // Explicit physical nouns — strong enough to override a digital/services
  // signal (e.g. «فروشگاه آنلاین کیف» + «برنامه‌نویسی» → both lists fit).
  const explicitPhysical = /فیزیکی|سخت‌افزار|پوشاک|کیف(?!یت)|کفش|زیور|ساعت(?!ه)|صنایع دستی|دست‌ساز|قطعه|لوازم|خوراکی بسته‌بندی/.test(haystack);
  const servicesSignal = /خدمات|فریلنس|مشاوره|طراحی|برنامه|پروژه/.test(haystack);
  const digitalSignal = /آموزش|محتوا|رسانه|اپلیکیشن|فناوری|نرم|دوره|کتاب|پادکست/.test(haystack);
  const digitalOrServices = digitalSignal || servicesSignal;
  if (digitalSignal) push(DIRECTORY.digital);
  if (servicesSignal) push(DIRECTORY.services);
  if (/غذا|کشاورزی|خوراک|رستوران|قنادی/.test(haystack)) push(DIRECTORY.food);
  if (/گردشگری|بوم|اقامت|تور|سفر/.test(haystack)) push(DIRECTORY.tourism);
  if (/سلامت|تندرست|پزشک|مکمل|ورزش/.test(haystack)) push(DIRECTORY.health);
  // P0-2 — physical marketplaces only when genuinely physical:
  //  - always when the idea carries an explicit physical noun, or
  //  - when a physical signal exists AND nothing digital/services competes.
  const physicalAllowed = explicitPhysical || (physicalSignal && !digitalOrServices);
  if (physicalAllowed && physicalSignal) push(DIRECTORY.physical);
  // Wave 0.29.0 — an unmatched category honestly returns NOTHING: the old
  // DEFAULT_MIX recommended Digikala/Torob for SaaS, APIs and consulting.
  return picked.slice(0, 8);
}

/** The honest disclaimer shown next to the list — now covers the P0 rules. */
export const MARKETPLACE_DISCLAIMER =
  "این فهرست ثابت و مرتبط با دستهٔ ایده، پلتفرم‌های فروش واقعی و شناخته‌شده است — نه نتیجهٔ جست‌وجوی زنده و نه آمار بازار؛ و از «مدل درآمدی» و «کانال جذب مشتری» متمایز است (اینجا فقط محلِ لیست‌شدن محصول/خدمت است). راهنمای ثبت‌نام و مشتری‌گیریِ هر پلتفرم، راهنمای عمومی است؛ شرایط، هزینه‌ها و قوانین روزِ هر پلتفرم (به‌ویژه پرداخت‌های فرامرزی) را خودتان بررسی کنید.";
