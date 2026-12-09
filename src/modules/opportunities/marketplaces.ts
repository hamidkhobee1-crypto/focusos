/**
 * Real-marketplace directory (decision #40) — «چندین سایت یا بازار برای فروش
 * واقعی پیشنهاد بده». A curated, STATIC directory of well-known real sales
 * channels, matched to the idea's category.
 *
 * Honesty contract: these are real, long-established public platforms (their
 * existence and role are common knowledge, not fabricated data). The module
 * invents NO statistics, NO fees, NO rankings — every entry describes only
 * what kind of product fits there. The UI labels the list «فهرست ثابتِ
 * پلتفرم‌های شناخته‌شده» so the user knows it is advisory orientation, not
 * live market evidence.
 */

export interface MarketplaceEntry {
  name: string;
  url: string;
  /** What fits this channel — honest, one line. */
  bestFor: string;
  /** true = Iran-focused, false = global. */
  iran: boolean;
}

/** Category keywords → marketplace list. Matched on the idea's category text. */
const DIRECTORY: Record<string, MarketplaceEntry[]> = {
  physical: [
    { name: "دیجی‌کالا", url: "https://www.digikala.com/seller/", bestFor: "فروش کالای فیزیکی به‌صورت آنلاین در بزرگ‌ترین مارکت‌پلیس ایران", iran: true },
    { name: "باسلام", url: "https://basalam.com", bestFor: "فروش محصولات خانگی، دست‌ساز و غذایی با فروشگاه مستقل", iran: true },
    { name: "ترب", url: "https://torob.com", bestFor: "قرار گرفتن در مقایسه‌گر قیمت برای دیده‌شدن خریداران", iran: true },
    { name: "ایمالز", url: "https://emalls.ir", bestFor: "درج فروشگاه و کالا در فهرست خرید و قیمت‌ها", iran: true },
    { name: "Instagram Shopping", url: "https://help.instagram.com", bestFor: "فروش مستقیم از طریق پیج اینستاگرام و دایرکت — کانال سنتی فروش ایران", iran: true },
    { name: "Etsy", url: "https://www.etsy.com", bestFor: "صادرات محصولات دست‌ساز و هنری به خریداران جهانی", iran: false },
    { name: "Amazon Marketplace", url: "https://sell.amazon.com", bestFor: "فروش کالای عمومی در بزرگ‌ترین مارکت‌پلیس جهانی", iran: false },
  ],
  services: [
    { name: "پونیشا", url: "https://ponisha.ir", bestFor: "فروش خدمات فریلنسری و پروژه‌محور", iran: true },
    { name: "کارلنسر", url: "https://karlancer.com", bestFor: "پیشنهاد خدمت و دریافت سفارش پروژه", iran: true },
    { name: "جاب‌ویژن", url: "https://www.jobvision.ir", bestFor: "فروش خدمت به‌صورت استخدام جزئی/پروژه‌ای", iran: true },
    { name: "Fiverr", url: "https://www.fiverr.com", bestFor: "بسته‌بندی خدمت به‌صورت گیگ و فروش جهانی", iran: false },
    { name: "Upwork", url: "https://www.upwork.com", bestFor: "قراردادهای خدمت بزرگ‌تر با مشتری خارجی", iran: false },
  ],
  digital: [
    { name: "فرادرس", url: "https://faradars.org", bestFor: "فروش محتوای آموزشی ویدیویی (پیشنهاد همکاری تدریس)", iran: true },
    { name: "مکتب‌خونه", url: "https://maktabkhooneh.org", bestFor: "انتشار و فروش دورهٔ آموزشی ساختارمند", iran: true },
    { name: "شبکهٔ کانال‌های فروش اپلیکیشن (کافه‌بازار)", url: "https://cafebazaar.ir", bestFor: "انتشار و درآمدزایی اپلیکیشن اندروید در بازار ایران", iran: true },
    { name: "Gumroad", url: "https://gumroad.com", bestFor: "فروش محصولات دیجیتال (فایل، دوره، ابزار) با پرداخت بین‌المللی", iran: false },
  ],
  food: [
    { name: "باسلام (خوراکی)", url: "https://basalam.com", bestFor: "فروش غذایی خانگی و ارگانیک با بسته‌بندی مستقل", iran: true },
    { name: "اسنپ‌فود", url: "https://snappfood.ir", bestFor: "عرضهٔ غذای آماده در کانال تحویل سریع", iran: true },
    { name: "دیجی‌کالا (خوراکی)", url: "https://www.digikala.com/seller/", bestFor: "فروش خوراکی بسته‌بندی‌شده با مجوز رسمی", iran: true },
  ],
  tourism: [
    { name: "جاباما", url: "https://www.jabama.com", bestFor: "رزرو اقامتگاه بوم‌گردی و معرفی به مسافران", iran: true },
    { name: "یواسپیس", url: "https://www.uspace.ir", bestFor: "سامانهٔ تخصصی رزرو اقامتگاه بوم‌گردی و تجربی", iran: true },
    { name: "علی‌بابا", url: "https://www.alibaba.ir", bestFor: "عرضهٔ اقامتگاه و تجربهٔ سفر به خریداران بلیت و تور", iran: true },
  ],
  health: [
    { name: "باسلام (سلامت)", url: "https://basalam.com", bestFor: "فروش مکمل و محصولات خانگی سلامت‌محور (با مجوز لازم)", iran: true },
    { name: "دیجی‌کالا (سلامت)", url: "https://www.digikala.com/seller/", bestFor: "عرضهٔ محصولات سلامت بسته‌بندی‌شده با مجوز رسمی", iran: true },
  ],
};

const DEFAULT_MIX: MarketplaceEntry[] = [
  ...DIRECTORY.physical.slice(0, 3),
  ...DIRECTORY.services.slice(0, 2),
  DIRECTORY.digital[3]!,
];

/** Match the idea's category text (and tags) to the directory. */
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
  let matched = false;
  if (/فروشگاه|کالا|محصول|پوشاک|کیف|زیور|صنایع|دستی|تولید/.test(haystack)) {
    push(DIRECTORY.physical);
    matched = true;
  }
  if (/خدمات|فریلنس|مشاوره|طراحی|برنامه|پروژه/.test(haystack)) {
    push(DIRECTORY.services);
    matched = true;
  }
  if (/آموزش|محتوا|رسانه|اپلیکیشن|فناوری|نرم|دوره|کتاب|پادکست/.test(haystack)) {
    push(DIRECTORY.digital);
    matched = true;
  }
  if (/غذا|کشاورزی|خوراک|رستوران|قنادی/.test(haystack)) {
    push(DIRECTORY.food);
    matched = true;
  }
  if (/گردشگری|بوم|اقامت|تور|سفر/.test(haystack)) {
    push(DIRECTORY.tourism);
    matched = true;
  }
  if (/سلامت|تندرست|پزشک|مکمل|ورزش/.test(haystack)) {
    push(DIRECTORY.health);
    matched = true;
  }
  return matched ? picked.slice(0, 7) : DEFAULT_MIX.slice(0, 5);
}

/** The honest disclaimer shown next to the list. */
export const MARKETPLACE_DISCLAIMER =
  "این فهرست ثابت، پلتفرم‌های فروش واقعی و شناخته‌شده است — نه نتیجهٔ جست‌وجوی زنده و نه آمار بازار. شرایط و قوانین هر پلتفرم را خودتان بررسی کنید.";
