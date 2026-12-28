import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bot,
  Calculator,
  CalendarCheck2,
  CalendarDays,
  CircleHelp,
  FolderKanban,
  Gauge,
  GraduationCap,
  HeartHandshake,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  Map,
  RefreshCcw,
  Rocket,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Timer,
  UserRound,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { HelpSections } from "@/components/shared/help-sections";
import { UpgradeLogCard } from "@/components/shared/upgrade-log-card";
import { VoiceGuide, type VoiceGuideClip } from "@/components/shared/voice-guide";
import { CRITERIA, scoreTier } from "@/modules/scoring/engine";

/**
 * Worked example used across this page — «فروشگاه آنلاین کیف دست‌دوز».
 * Scores were verified against the real scoring engine v2 (8 criteria):
 * total = 71 exactly, every contribution an integer.
 */
const EXAMPLE_SCORES: Record<string, number> = {
  revenue: 75,
  problemIntensity: 80,
  technicalFeasibility: 80,
  lowCapital: 40,
  automation: 60,
  customerReach: 80,
  testSpeed: 80,
  competitiveEdge: 80,
};

const EXAMPLE_WEAK_IDEA = {
  title: "شبکه‌ی اجتماعی عمومی",
  scores: { revenue: 45, problemIntensity: 20, technicalFeasibility: 20, lowCapital: 40, automation: 30, customerReach: 20, testSpeed: 20, competitiveEdge: 20 },
  total: 29,
};

const QUICK_START = [
  {
    title: "۱ — ایده را ثبت کنید",
    body: "در «صندوق ایده‌ها» هر ایده‌ای را بدون داوری ثبت کنید. اگر عنوان مشابهی قبلاً داشته باشید، خودکار هشدار داده می‌شود تا ایده تکراری نسازید.",
    example:
      "مثال: «فروشگاه آنلاین کیف دست‌دوز» — مسئله: کیف دست‌دوز خاص سخت پیدا می‌شود؛ مشتری هدف: خانم‌های ۲۵ تا ۴۵ سال؛ مدل درآمد: فروش آنلاین با سفارش‌سازی.",
    href: "/ideas",
    link: "رفتن به صندوق ایده‌ها",
  },
  {
    title: "۲ — شفاف امتیاز بدهید",
    body: "در «هوشمندی ایده‌ها» هر ایده را روی هشت معیار از ۰ تا ۱۰۰ امتیاز دهید. فرمول نهایی و وزن هر معیار کاملاً قابل مشاهده است — هیچ امتیاز مخفی‌ای وجود ندارد.",
    example:
      "مثال: همین ایده با امتیازهای ۷۵/۸۰/۸۰/۴۰/۶۰/۸۰/۸۰/۸۰ امتیاز نهایی ۷۱ گرفت → «کاندید تبدیل به پروژه». جدول کامل محاسبه پایین‌تر آمده است.",
    href: "/ideas?tab=scoring",
    link: "رفتن به هوشمندی ایده‌ها",
  },
  {
    title: "۳ — یک پروژه انتخاب کنید",
    body: "قوی‌ترین ایده را به پروژه تبدیل کنید. حافظه‌ی پروژه‌ها اجازه نمی‌دهد بیش از یک پروژه‌ی اصلی فعال و یک پروژه‌ی تحقیقاتی داشته باشید — همین قانون جلوی پراکندگی را می‌گیرد.",
    example:
      "مثال: پروژه‌ی «فروشگاه کیف دست‌دوز» با هدف «فروش ۵۰ کیف در سه ماه اول» و تحویل‌دادنی اول: «صفحه‌ی فروش با ۱۰ محصول».",
    href: "/projects",
    link: "رفتن به پروژه‌ها",
  },
  {
    title: "۴ — به وظایف کوچک بشکنید",
    body: "هر پروژه به وظایف قابل‌انجام تبدیل می‌شود؛ اولویت و وابستگی تعیین کنید و برای هر کارِ انجام‌شده زمان ثبت کنید.",
    example:
      "مثال: به‌جای «راه انداختن فروشگاه»، سه وظیفه‌ی کوچک: «تماس با ۳ صنعتگر»، «عکاسی از ۱۰ محصول»، «ساخت صفحه‌ی فروش ساده» — هر کدام در یک جلسه تمام می‌شود.",
    href: "/tasks",
    link: "رفتن به وظایف",
  },
  {
    title: "۵ — روز را برنامه‌ریزی و اجرا کنید",
    body: "در «برنامه روزانه» با توجه به ظرفیت روزتان وظیفه انتخاب کنید، سپس در حالت «تمرکز» با یک تایمر اجرا کنید و در پایان نتیجه را یادداشت کنید.",
    example:
      "مثال: امروز دو وظیفه = ۱۵۰ دقیقه از ظرفیت ۱۸۰ دقیقه؛ یک جلسه‌ی تمرکز ۵۰ دقیقه‌ای برای «تماس با ۳ صنعتگر» — نتیجه: دو تأمین‌گر تأیید شدند.",
    href: "/tasks?tab=plan",
    link: "رفتن به برنامه روزانه",
  },
  {
    title: "۶ — نتیجه را ببینید",
    body: "«گزارش‌ها» نشان می‌دهد زمان واقعی روی چه چیزی رفته است. تصمیم‌های بعدی را بر داده بگیرید، نه بر حافظه.",
    example:
      "مثال: گزارش هفته: ۶ ساعت کار واقعی روی پروژه و فقط ۱ ساعت پراکندگی → تصمیم هفته‌ی بعد: ادامه با همین مسیر و افزایش عکاسی محصول.",
    href: "/reports",
    link: "رفتن به گزارش‌ها",
  },
] as const;

/**
 * Wave #84 — «در بخش راهنما یک گرافیک زیبا از کل مراحلی که کاربر باید از صفر
 * تا صد برود حرفه‌ای نشان بده». The full journey in ONE visual: every stage
 * is a REAL route of this product (same order the worked quick-start below
 * walks), including the closed execution-learning loop the last waves built.
 * Pure server-rendered markup — no client JS, RTL-native spine, responsive
 * by construction (the spine hugs the inline-start on every width).
 */
const JOURNEY = [
  {
    n: "۱",
    icon: Lightbulb,
    title: "ثبت ایده",
    body: "هر ایده‌ای، بدون داوری — در صندوق ایده‌ها؛ تکراری‌ها خودکار هشدار می‌گیرند.",
    href: "/ideas",
    link: "صندوق ایده‌ها",
  },
  {
    n: "۲",
    icon: Gauge,
    title: "امتیاز شفاف",
    body: "هشت معیار از ۰ تا ۱۰۰ با فرمول پیدایش — تصمیم بر داده، نه بر حس.",
    href: "/ideas?tab=scoring",
    link: "هوشمندی ایده‌ها",
  },
  {
    n: "۳",
    icon: FolderKanban,
    title: "پروژهٔ متمرکز",
    body: "قوی‌ترین ایده تبدیل به پروژه می‌شود — دروازه‌بان اجازهٔ پراکندگی نمی‌دهد.",
    href: "/projects",
    link: "پروژه‌ها",
  },
  {
    n: "۴",
    icon: ListChecks,
    title: "شکستن به وظایف",
    body: "هر پروژه به وظایف کوچکِ یک‌جلسه‌ای با اولویت و وابستگی می‌شکند.",
    href: "/tasks",
    link: "وظایف",
  },
  {
    n: "۵",
    icon: CalendarDays,
    title: "برنامه و تمرکز",
    body: "برنامهٔ روز بر پایهٔ ظرفیت واقعی، اجرا با تایمر تمرکز و ثبت نتیجه.",
    href: "/tasks?tab=plan",
    link: "برنامه روزانه",
    extra: { href: "/tasks?tab=focus", label: "تمرکز" },
  },
  {
    n: "۶",
    icon: RefreshCcw,
    title: "اجرا و یادگیری",
    body: "هر شروع واقعی در دفتر تلاش‌ها می‌نشیند؛ حافظهٔ راهبرد مشوره می‌دهد، سقف‌ها از حلقهٔ تکرار می‌ایستند.",
    href: "/adaptive",
    link: "اجرا و یادگیری",
  },
  {
    n: "۷",
    icon: CalendarCheck2,
    title: "بازنگری هفتگی",
    body: "چه ساخته شد، کدام فرض تأیید یا رد شد، تصمیم هفتهٔ بعد چیست — همراه بخش «یادگیری».",
    href: "/reports?tab=weekly",
    link: "بازنگری هفتگی",
  },
  {
    n: "۸",
    icon: BarChart3,
    title: "نتیجه بر پایهٔ داده",
    body: "زمان واقعی رفت روی چه چیزی؟ گزارش‌ها با عدد واقعی جواب می‌دهند، نه حافظه.",
    href: "/reports",
    link: "گزارش‌ها",
  },
] as const;

const MODULES = [
  {
    icon: LayoutDashboard,
    title: "داشبورد",
    body: "نمای کلی: پروژه‌ی فعال، وضعیت امروز و پیشرفت — همه چیز در یک نگاه.",
    href: "/dashboard",
  },
  {
    icon: Lightbulb,
    title: "صندوق ایده‌ها",
    body: "دو راه ثبت: جمله‌ی طبیعی با «دریافت هوشمند ایده» یا فرم کامل با پروفایل عمیق؛ تشخیص خودکار ایده‌ی مشابه.",
    href: "/ideas",
  },
  {
    icon: Gauge,
    title: "هوشمندی ایده‌ها",
    body: "امتیازدهی هشت‌معیاره با وزن شفاف، تحلیل تناسب با شرایط شما و جدول مقایسه‌ی کنار هم برای انتخاب.",
    href: "/ideas?tab=scoring",
  },
  {
    icon: FolderKanban,
    title: "پروژه‌ها",
    body: "نگهبان پروژه: فقط یک پروژه‌ی اصلی فعال + یک تحقیقاتی. تعویض نیازمند تأیید صریح و ثبت در ژورنال تصمیم‌هاست.",
    href: "/projects",
  },
  {
    icon: ListChecks,
    title: "وظایف",
    body: "شکستن پروژه به کارهای کوچک، اولویت‌بندی، وابستگی‌ها و ثبت زمان واقعی هر وظیفه.",
    href: "/tasks",
  },
  {
    icon: CalendarDays,
    title: "برنامه روزانه",
    body: "انتخاب وظایف امروز با احترام به ظرفیت روزانه (پیش‌فرض ۱۸۰ دقیقه؛ از تنظیمات قابل تغییر است) و بازتاب انتهای روز.",
    href: "/tasks?tab=plan",
  },
  {
    icon: Timer,
    title: "تمرکز",
    body: "اجرای یک وظیفه با تایمر (۵ تا ۲۴۰ دقیقه، پیش‌فرض ۲۵) و ثبت نتیجه/یادداشت در پایان جلسه.",
    href: "/tasks?tab=focus",
  },
  {
    icon: BarChart3,
    title: "گزارش‌ها",
    body: "زمان صرف‌شده به تفکیک پروژه و وظیفه، روند هفتگی و واقعیت اجرا در برابر برنامه.",
    href: "/reports",
  },
  {
    icon: UserRound,
    title: "پروفایل عملیاتی",
    body: "نمای صادقانهٔ مهارت‌ها، ساعات آزاد، سقف سرمایه و اهداف شما — خالی یعنی نامشخص؛ مبنای تحلیل تناسب ایده‌ها.",
    href: "/settings?tab=operational",
  },
  {
    icon: Settings,
    title: "تنظیمات و پشتیبان",
    body: "پروفایل، تم رنگی، منطقه زمانی، ظرفیت روزانه، ارز، تغییر گذرواژه، خروجی CSV و بکاپ کامل.",
    href: "/settings",
  },
] as const;

/** Sample question chips shown in the assistant section. */
const ASSISTANT_EXAMPLES = [
  "چطور اولین ایده‌ام را ثبت کنم؟",
  "چرا فقط یک پروژه‌ی فعال؟",
  "ظرفیت روزانه چیست؟",
  "یک مثال امتیازدهی بزن",
  "تم را چطور عوض کنم؟",
] as const;

/**
 * Full index of the shipped Persian voice guides — one row per clip with an
 * in-place play button, so every section's guide is audible right from this
 * page. Summaries describe what each narration covers (verified against the
 * real app behaviour, same facts as the MP3 texts).
 */
const VOICE_GUIDE_SECTIONS = [
  {
    clip: "dashboard",
    label: "داشبورد",
    summary: "معرفی کل مسیر: داشبورد چه چیزی نشان می‌دهد و اگر تازه‌اید از کجا شروع کنید.",
  },
  {
    clip: "ideas",
    label: "صندوق ایده‌ها",
    summary: "دو راه ثبت — جمله‌ی طبیعی با «دریافت هوشمند ایده» یا فرم دستی — بدون قضاوت، با هشدار ایده‌ی مشابه و تکمیل خودکار.",
  },
  {
    clip: "ideas-form",
    label: "فرم ثبت ایده",
    summary: "عنوان و تکمیل خودکار + پروفایل عمیق: راه‌های درآمدی با قیمت‌گذاری، امکانات ایده و تحلیل رقبا با مزایا و معایب.",
  },
  {
    clip: "scoring",
    label: "هوشمندی ایده‌ها",
    summary: "هشت معیار با وزن‌های ثابت و مثال عددی؛ امتیاز ۷۰ و بالاتر کاندید تبدیل به پروژه است.",
  },
  {
    clip: "projects",
    label: "پروژه‌ها",
    summary: "قانون طلایی: یک پروژه‌ی اصلی + یک تحقیقاتی؛ تعویض با تصمیم صریح و ثبت در ژورنال.",
  },
  {
    clip: "objectives",
    label: "اهداف و نتایج",
    summary: "پل قابل‌اندازه‌گیری بین چشم‌انداز و اجرا؛ پیشرفت از عددهای واقعی شما حساب می‌شود، نه از احساس.",
  },
  {
    clip: "objectives-form",
    label: "نتیجهٔ کلیدی جدید",
    summary: "شروع، هدف و جهت بهبود؛ درصد پیشرفت از همین فاصله حساب می‌شود و با دادهٔ تازه به‌روز می‌کنید.",
  },
  {
    clip: "projects-form",
    label: "فرم ساخت پروژه",
    summary: "نقش اصلی/تحقیقاتی، ایده‌ی مرتبط و استراتژی خروج با سه شرط ادامه، بازنگری و توقف.",
  },
  {
    clip: "project-detail",
    label: "صفحه‌ی پروژه",
    summary: "اهداف، نقاط عطف با تاریخ، فازها، تحویل‌دادنی‌ها، وظایف و شواهد — همه‌ی یک پروژه در یک نگاه.",
  },
  {
    clip: "project-detail-form",
    label: "پنجره‌های صفحه‌ی پروژه",
    summary: "نقطهٔ عطف با موعد مشخص، تحویل‌دادنی متصل به وظیفه و افزودن شواهد پیشرفت واقعی.",
  },
  {
    clip: "post-launch",
    label: "بعد از ساخت",
    summary: "پایان ساخت با دلیل ثبت‌شده، جلسه‌ی دفاع با اعداد واقعی، درآمد و فروش، معرفی و تبلیغات، نقد و پاسخ‌ها، ادامه یا توقف و استراتژی رقبا.",
  },
  {
    clip: "tasks",
    label: "وظایف",
    summary: "شکستن پروژه به کارهای کوچکِ یک‌جلسه‌ای، پیشنهاد هوشمند و ثبت زمان واقعی.",
  },
  {
    clip: "tasks-form",
    label: "پنجره‌های بخش وظایف",
    summary: "وظیفه‌ی جدید با معیار پذیرش، ثبت زمان دستی، تکمیل با شواهد خودکار و پیشنهاد هوش مصنوعی.",
  },
  {
    clip: "planner",
    label: "برنامه‌ی روزانه",
    summary: "چیدن روز با ظرفیت واقعی (پیش‌فرض ۱۸۰ دقیقه) و بازتاب کوتاه انتهای روز.",
  },
  {
    clip: "planner-form",
    label: "پنجره‌های برنامه‌ی روزانه",
    summary: "افزودن مورد دستی (۵ تا ۷۲۰ دقیقه) و انتقال به فردا با ثبت دلیل الزامی.",
  },
  {
    clip: "focus",
    label: "حالت تمرکز",
    summary: "یک وظیفه، یک تایمر (۵ تا ۲۴۰ دقیقه) و ثبت نتیجه در پایان جلسه.",
  },
  {
    clip: "pauses",
    label: "دفتر توقف‌ها",
    summary: "هر توقف با دلیل، دسته‌بندی و اقدام بعدی؛ توقف فرسوده یادآور تعیین تکلیف می‌گیرد.",
  },
  {
    clip: "adaptive",
    label: "اجرا و یادگیری",
    summary: "سقف هوشمند تلاش‌ها (سقف راهبرد است نه هدف) + حافظهٔ مشورتی موفقیت‌ها و شکست‌ها.",
  },
  {
    clip: "agent",
    label: "ایجنت هوشمند",
    summary: "پنج سطح فعال اختیار (مشاهده‌گر تا سرپرست) به‌اضافهٔ خاموش، سقف اقدامات روزانه، ساعات سکوت و کلید قطع اضطراری.",
  },
  {
    clip: "reports",
    label: "گزارش‌ها",
    summary: "دیدن زمان واقعی و روند هفتگی؛ تصمیم با داده، نه با حافظه.",
  },
  {
    clip: "weekly-review",
    label: "بازنگری هفتگی",
    summary: "رکورد صادقانه‌ی هر هفته: چه ساختی، شواهد، فرضیه‌های تأیید و رد، موانع و اقدام بعدی.",
  },
  {
    clip: "experiments",
    label: "اعتبارسنجی بازار",
    summary: "فرضیه، روش، معیار موفقیت و هزینه؛ نتیجه فقط با تصمیم خود شما ثبت می‌شود.",
  },
  {
    clip: "experiments-form",
    label: "فرم تعریف آزمایش",
    summary: "چهار فیلد اصلی آزمایش و قاعده‌ی نتیجه: فقط تأییدشده، ردشده یا نامشخص — با تصمیم خودتان.",
  },
  {
    clip: "decisions",
    label: "تاریخچه تصمیم‌ها",
    summary: "هر تصمیم با گزینه‌ها، دلیل، شواهد و پیش‌بینی؛ نتیجه‌ی واقعی کنار پیش‌بینی می‌نشیند.",
  },
  {
    clip: "decisions-form",
    label: "فرم ثبت تصمیم",
    summary: "شش نوع تصمیم، چهار فیلد ماجرا و ارزیابی نتیجه‌ی واقعی کنار پیش‌بینی ثبت‌شده.",
  },
  {
    clip: "evidence",
    label: "مرکز اسناد و شواهد",
    summary: "هر ادعای بیرونی باید مدرک داشته باشد: لینک، یادداشت، گزارش یا نتیجه‌ی آزمایش.",
  },
  {
    clip: "evidence-form",
    label: "فرم ثبت مدرک",
    summary: "هفت نوع مدرک، لینک منبع و خلاصه‌ای که دقیقاً می‌گوید مدرک چه چیزی را نشان می‌دهد.",
  },
  {
    clip: "finance",
    label: "مدیریت مالی",
    summary: "بالقوه، دریافت‌شده، در انتظار دریافت و هزینه‌ی واقعی جدا می‌مانند؛ سود فقط از دریافت‌شده.",
  },
  {
    clip: "finance-form",
    label: "فرم تراکنش مالی",
    summary: "درآمد/هزینه، تسویه‌شده/در انتظار و نوع رقم واقعی/برآوردی/بالقوه؛ سود فقط از واقعیِ تسویه‌شده.",
  },
  {
    clip: "opportunities",
    label: "فرصت‌های درآمدی",
    summary: "ثبت دستی فرصت با منبع و سطح اعتماد + تحلیل هوشمند بازار با پژوهش واقعی وب، برچسب تازگی و تاریخچه‌ی پژوهش؛ هیچ نتیجه‌ای خودکار ثبت نمی‌شود.",
  },
  {
    clip: "opportunities-form",
    label: "فرم ثبت فرصت",
    summary: "عنوان و توضیح کامل، هشت نوع منبع، سطح اعتماد صادقانه و اتصال به ایده‌ی ثبت‌شده.",
  },
  {
    clip: "customers",
    label: "دفتر مشتریان",
    summary: "ثبت مشتری واقعی، تماس اول، بازخورد پس از فروش؛ تبدیل هرگز ذخیره نمی‌شود — از تراکنش‌های منتسب مشتق می‌شود.",
  },
  {
    clip: "profile",
    label: "پروفایل عملیاتی",
    summary: "مهارت‌ها، ساعات آزاد، سقف سرمایه و تحلیل تناسب با وزن‌های شفاف؛ خالی یعنی نامشخص.",
  },
  {
    clip: "risks",
    label: "مدیریت ریسک",
    summary: "احتمال و اثر ۱ تا ۵ با راهکار کاهش و برنامه‌ی اضطراری برای هر ریسک.",
  },
  {
    clip: "risks-form",
    label: "فرم ثبت ریسک",
    summary: "احتمال و اثر ۱ تا ۵، راهکار کاهش، برنامه‌ی اضطراری و چهار وضعیت ریسک در ویرایش.",
  },
  {
    clip: "search",
    label: "نتایج جست‌وجو",
    summary: "صفحهٔ اختصاصی نتایج از پالت ⌘K: چیپ «در متن»، گزیدهٔ واقعی با هایلایت و لینک عمیق به هر یافته.",
  },
  {
    clip: "assistant",
    label: "دستیار هوشمند",
    summary: "پرسش‌وپاسخ فارسی در همه‌ی صفحات، برچسب صادقانه‌ی منبع پاسخ و حریم خصوصی.",
  },
  {
    clip: "settings",
    label: "تنظیمات",
    summary: "۲۲ تم در دو بسته (FocusOS و OfficeFlow)، ظرفیت روزانه، گذرواژه و بکاپ کامل داده‌ها.",
  },
  {
    clip: "ai-status",
    label: "وضعیت هوش مصنوعی",
    summary: "آخرین درخواست موفق و خطا، مصرف ۲۴ ساعت اخیر و ارائه‌دهنده‌های فعال — بدون نمایش کلیدها.",
  },
  {
    clip: "help",
    label: "راهنما",
    summary: "تور صفحه‌ی راهنما: شروع سریع ۶ گامی، فرمول شفاف امتیازدهی و پرسش‌های پرتکرار.",
  },
  {
    clip: "login",
    label: "ورود",
    summary: "ورود با ایمیل و گذرواژه؛ ساخت حساب از پایین فرم، و رفع خطاهای رایج ورود.",
  },
  {
    clip: "register",
    label: "ساخت حساب",
    summary: "ثبت‌نام سه‌فیلدی: نام، ایمیل، گذرواژه — بعد از ثبت‌نام مستقیم به داشبورد می‌روید.",
  },
  {
    clip: "forgot",
    label: "فراموشی گذرواژه",
    summary: "دو راه واقعی بازگشت: لینک ایمیلی یک‌بارمصرف با ۳۰ دقیقه اعتبار، یا کد بازیابی هشت‌نویسه‌ای از تنظیمات — با پاسخ یکسان برای همهٔ ایمیل‌ها تا حدس حساب ممکن نشود.",
  },
  {
    clip: "reset",
    label: "بازنشانی گذرواژه",
    summary: "قواعد گذرواژهٔ تازه، باطل‌شدن نشست‌های دیگر دستگاه‌ها بلافاصله بعد از بازنشانی، و ورود خودکار همین دستگاه؛ بدون توکن، صفحه صادقانه بن‌بست است.",
  },
  {
    clip: "recovery-codes",
    label: "کدهای بازیابی",
    summary: "هشت کد یک‌بارمصرف که فقط هنگام ساختن نشان داده می‌شوند؛ کپی و دانلود TXT همان لحظه، وضعیت واقعی استفاده‌شده/باقی‌مانده، و باطل‌سازی دو مرحله‌ای.",
  },
] as const satisfies readonly { clip: VoiceGuideClip; label: string; summary: string }[];

const PERSONAS = [
  {
    icon: GraduationCap,
    title: "سارا، ۱۷ ساله — دانش‌آموز",
    goal: "هدف: درس خوب + اولین درآمد",
    body: "ایده‌ی «فروش جزوه‌های خلاصه‌نویسی» را ثبت و امتیازدهی می‌کند؛ برنامه‌ی روزانه‌اش بعد از مدرسه با ظرفیت ۱۲۰ دقیقه است و هر درس را با جلسه‌های تمرکز ۲۵ دقیقه‌ای می‌خواند. برای هر سؤال، از دستیار هوشمند می‌پرسد.",
  },
  {
    icon: HeartHandshake,
    title: "امیر، ۳۵ ساله — کارمند",
    goal: "هدف: یک پروژه‌ی جانبی بدون پراکندگی",
    body: "فقط یک پروژه‌ی اصلی فعال دارد: «ساخت قالب فروشگاهی». هر شب ۴۵ دقیقه یک وظیفه‌ی کوچک انجام می‌دهد و آخر ماه در گزارش‌ها تصمیم می‌گیرد ادامه بدهد یا مسیر را عوض کند.",
  },
  {
    icon: Sparkles,
    title: "مریم، ۷۰ ساله — بازنشسته",
    goal: "هدف: نوشتن کتاب خاطرات",
    body: "تم «کاغذی» را برای چشم راحت انتخاب کرده؛ هر روز یک وظیفه‌ی ۳۰ دقیقه‌ای (نوشتن خاطرات یک دهه) در تمرکز اجرا می‌کند و هفته‌ای یک فصل کامل می‌شود. هر جا گیر می‌کند از دستیار می‌پرسد: «فایل بکاپ چیست؟»",
  },
] as const;

const FAQ = [
  {
    q: "دکمه‌ی تکمیل خودکار چطور کار می‌کند و ذخیره هم خودکار است؟",
    a: "در فرم ثبت ایده فقط عنوان را بنویسید و «تکمیل خودکار با هوش مصنوعی» را بزنید؛ توضیح، مسئله، مشتری هدف، مدل درآمد، یادداشت‌ها، دسته‌بندی و برچسب‌ها پر می‌شوند. ذخیره خودکار نیست: همه‌ی فیلدها قابل ویرایش‌اند و فقط وقتی خودتان «ثبت ایده» را بزنید ذخیره می‌شود. اگر مدل موقتاً در دسترس نباشد، پیام صادقانه می‌بینید و می‌توانید بعداً دوباره امتحان کنید.",
  },
  {
    q: "راهنمای صوتی فارسی روی همه‌ی دستگاه‌ها کار می‌کند؟",
    a: "بله — چون صداها فایل‌های آماده‌ی باکیفیت‌اند (نه تبدیل متن به گفتگوی آنلاین)، روی همه‌ی مرورگرها و گوشی‌ها پخش می‌شوند. بالای هر صفحه دکمه‌ی «راهنمای صوتی» هست؛ در همه‌ی فرم‌ها و پنجره‌های ثبت و ویرایش هم دکمه‌ی کوچک صوتی کنار عنوان هست؛ و در همین صفحه بخش «راهنمای صوتی فارسی» همه‌ی راهنماها را با دکمه‌ی پخش درجا جمع کرده است. کلیک اول پخش، کلیک بعدی توقف.",
  },
  {
    q: "چرا وقتی راهنمای بخش دیگری را پخش می‌کنم، صدای قبلی قطع می‌شود؟",
    a: "این عمدی است — هر بار فقط یک راهنما پخش می‌شود تا دو صدا روی هم نیفتند و همیشه بدانید کدام بخش دارد توضیح می‌دهد. با زدن دکمه‌ی بخش جدید، پخش قبلی متوقف و صدای تازه شروع می‌شود؛ بستن صفحه یا پنجره هم پخش را بلافاصله قطع می‌کند.",
  },
  {
    q: "سرعت و بلندی صدای راهنما را می‌توانم تغییر بدهم؟",
    a: "صداها از قبل ضبط شده‌اند و کمی آهسته‌تر از گفت‌وگوی معمول‌اند تا برای همه‌ی سن‌ها واضح باشد؛ در این نسخه تنظیم سرعت داخل برنامه وجود ندارد. بلندی صدا هم با صدای خود دستگاه کنترل می‌شود.",
  },
  {
    q: "چرا فقط یک پروژه‌ی اصلی فعال می‌توانم داشته باشم؟",
    a: "چون پراکندگی اصلی‌ترین دلیل نرسیدن به نتیجه است. FocusOS برای حفظ تمرکز طراحی شده: یک پروژه‌ی اصلی + یک پروژه‌ی تحقیقاتی. برای تعویض، باید درباره‌ی پروژه‌ی فعلی تصمیم صریح بگیرید (مکث با دلیل، یا پایان) — این تصمیم در ژورنال ثبت می‌شود تا بعداً قابل مرور باشد.",
  },
  {
    q: "امتیاز ایده‌ها چگونه محاسبه می‌شود؟",
    a: "هر معیار از ۰ تا ۱۰۰ امتیاز می‌گیرد و با وزن خود ضرب می‌شود: قابلیت درآمدزایی ۲۵٪، امکان اجرای فنی ۲۰٪، نیاز کم به سرمایه ۱۵٪، قابلیت خودکارسازی ۱۵٪، سهولت جذب مشتری ۱۰٪ و سرعت رسیدن به نتیجه ۱۵٪. جمع وزن‌ها دقیقاً ۱۰۰ است و فرمول در صفحه‌ی تحلیل برای هر ایده قابل مشاهده است. نمونه‌ی کامل محاسبه را در بخش «مثال واقعی» همین صفحه ببینید.",
  },
  {
    q: "دستیار هوشمند چه کمکی می‌کند و داده‌های من چه می‌شود؟",
    a: "دستیار، راهنمای فارسی‌زبان داخل برنامه است: هر سؤالی درباره‌ی استفاده از بخش‌های مختلف بپرسید، به زبان ساده و گام‌به‌گام جواب می‌دهد. برای ساخت پاسخ فقط متن همین گفتگو دیده می‌شود؛ ایده‌ها، پروژه‌ها، وظایف و بقیه‌ی داده‌های حساب شما هرگز ارسال نمی‌شود. زیر هر پاسخ هم نوشته شده که از مدل هوش مصنوعی آمده یا از راهنمای داخلی — تا همیشه بدانید با چه صحبت می‌کنید.",
  },
  {
    q: "من با برنامه‌های کامپیوتری زیاد آشنا نیستم؛ می‌توانم استفاده کنم؟",
    a: "بله — FocusOS دقیقاً برای همین ساخته شده: زبان ساده، آموزش گام‌به‌گام با مثال‌های واقعی (همین صفحه)، دکمه‌های درشت و دستیار پرسش‌وپاسخ که هر سؤالی را بپرسید جواب می‌دهد. فقط از مسیر ۶ گامِ «شروع سریع» جلو بروید و هر جا گیر کردید، سؤالتان را از دستیار گوشه‌ی صفحه بپرسید.",
  },
  {
    q: "داده‌های من کجا ذخیره می‌شوند و چقدر امن هستند؟",
    a: "داده‌ها در پایگاه‌داده‌ی Turso (سازگار با LibSQL) ذخیره می‌شوند و اپ روی Cloudflare Workers اجرا می‌شود. گذرواژه‌ها هرگز به‌صورت خام ذخیره نمی‌شوند (هش PBKDF2 با نمک)، نشست‌ها با کوکی امضاشده‌ی HttpOnly نگه‌داری می‌شوند و همه‌ی تغییرات مهم در گزارش حسابرسی ثبت می‌شود.",
  },
  {
    q: "تم رنگی را از کجا عوض کنم؟",
    a: "دو راه دارید: دکمه‌ی خورشید/ماه در نوار بالای صفحه بین روشن و تاریک جابه‌جا می‌شود؛ و برای تم‌های کامل (اقیانوس، جنگل، غروب، کاغذی، نیمه‌شب، شفق) به تنظیمات → ظاهر بروید. تم انتخابی بلافاصله اعمال و در حساب شما ذخیره می‌شود. برای مطالعه‌ی طولانی، تم «کاغذی» خوش‌خوان‌ترین گزینه است.",
  },
  {
    q: "ظرفیت روزانه چیست و چه ارتباطی با برنامه روز دارد؟",
    a: "ظرفیت روزانه (پیش‌فرض ۱۸۰ دقیقه) مبلغ زمان واقع‌بینانه‌ای است که در روز می‌توانید کار کنید. برنامه‌ریز روزانه با این عدد نشان می‌دهد امروز چند وظیفه جا می‌شود؛ همین محدودیت است که مانع از برنامه‌های خیالی می‌شود. مثال: با ظرفیت ۱۸۰ دقیقه می‌توانید «تماس با ۳ صنعتگر» (۶۰ دقیقه) و «عکاسی از ۱۰ محصول» (۹۰ دقیقه) را بگنجانید.",
  },
  {
    q: "در حالت تمرکز چه اتفاقی می‌افتد؟",
    a: "یک وظیفه را انتخاب و مدت جلسه را مشخص می‌کنید (۵ تا ۲۴۰ دقیقه). تایمر اجرا می‌شود و در پایان، نتیجه و یادداشت جلسه ثبت می‌شود. زمان جلسه به‌عنوان زمان واقعی روی همان وظیفه ثبت می‌گردد و در گزارش‌ها دیده می‌شود.",
  },
  {
    q: "اگر یک روز چیزی انجام نشد چه؟",
    a: "هیچ‌چیز خودکار لغو یا حذف نمی‌شود. وظایف ناتمام می‌مانند و در برنامه‌ی روز بعد قابل انتخاب‌اند. مکث پروژه همیشه با یک دلیل انسانی همراه است — سیستم برای واقعیت طراحی شده، نه برای عذاب وجدان.",
  },
  {
    q: "از داده‌هایم پشتیبان می‌توانم بگیرم؟",
    a: "بله؛ در تنظیمات، بخش پشتیبان: گرفتن بکاپ کامل (JSON)، دانلود CSV هر موجودیت و بازیابی از فایل. هر زمان که بخواهید می‌توانید داده‌هایتان را کامل دانلود یا منتقل کنید.",
  },
] as const;

/**
 * Wave 0.37.0 — «راهنمای خلوت»: the page used to be a wall of 13 stacked
 * cards. It is now a compact directory: the philosophy card stays visible
 * as the intro, and the twelve content sections live in ONE multiple-open
 * accordion — only «شروع سریع» is expanded on first paint — with
 * باز کردن همه / بستن همه controls. Every text, table and voice clip is
 * preserved verbatim; nothing was removed, only collapsed. The
 * VOICE_GUIDE_SECTIONS literal stays in THIS file (pinned by
 * tests/unit/voice-guides.test.ts) and the section values are pinned by
 * tests/unit/help-sections-structure.test.ts.
 */
const HELP_SECTION_VALUES = [
  "journey",
  "quick-start",
  "assistant",
  "ai-steps",
  "voice",
  "personas",
  "modules",
  "scoring",
  "example",
  "faq",
  "security",
  "upgrades",
] as const;

function SectionTrigger({
  icon: Icon,
  title,
}: {
  icon: LucideIcon;
  title: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>{title}</span>
    </span>
  );
}

export default function HelpPage() {
  const exampleRows = CRITERIA.map((c) => {
    const score = EXAMPLE_SCORES[c.key] ?? 0;
    const contribution = (score * c.weight) / 100;
    return { ...c, score, contribution };
  });
  const exampleTotal = exampleRows.reduce((sum, r) => sum + r.contribution, 0);
  const exampleTier = scoreTier(exampleTotal);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        title="راهنمای FocusOS"
        description="هر آنچه برای رفتن از ایده تا نتیجه‌ی واقعی لازم است — کوتاه، شفاف، با مثال‌های واقعی. بخش‌ها کشویی‌اند: فقط بخشی که می‌خواهید را باز کنید. هر جا گیر کردید، دستیار هوشمند گوشه‌ی صفحه پاسخ‌گوست."
        voiceClip="help"
        actions={
          <Badge variant="secondary" className="gap-1">
            <CircleHelp className="size-3.5" aria-hidden="true" />
            نسخه ۱.۳
          </Badge>
        }
      />

      {/* Philosophy */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            اصل راهنما
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-7 text-muted-foreground">
          <p>
            FocusOS یک دفترکار ساده نیست؛ یک <strong className="text-foreground">سیستم اجراست</strong>:
            ایده‌ها را به امتیاز شفاف، امتیاز را به یک پروژه‌ی واحد، پروژه را به وظایف کوچک و وظایف را
            به زمان واقعی تبدیل می‌کند.
          </p>
          <p>
            سه قانون در همه‌جای سیستم دیده می‌شود:{" "}
            <strong className="text-foreground">تک‌پروژه‌ای بمانید</strong> (نگهبان پروژه)،{" "}
            <strong className="text-foreground">بر داده تصمیم بگیرید</strong> (امتیازدهی و گزارش‌ها) و{" "}
            <strong className="text-foreground">هیچ‌چیز بی‌جواب نمی‌ماند</strong> (مکث‌ها همیشه با دلیل ثبت می‌شوند).
          </p>
        </CardContent>
      </Card>

      {/* Wave 0.37.0 — «راهنمای خلوت»: the twelve content sections live in
          ONE multiple-open accordion (wave #84's journey map is its first
          item, not a standalone hero card). Server-rendered bodies are
          passed as children; only the open/closed state is client-side. */}
      <HelpSections
        values={HELP_SECTION_VALUES}
        defaultOpen={["quick-start"]}
        label={`${HELP_SECTION_VALUES.length.toLocaleString("fa-IR")} بخش کشویی — روی عنوان هر بخش بزنید تا باز شود`}
      >
      <AccordionItem value="journey">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Map} title="نقشهٔ کل مسیر — از صفر تا صد" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            کل مسیر FocusOS در یک نگاه: از ثبت ایده تا نتیجهٔ واقعی و چرخهٔ یادگیری. هر گام روی نقشه به همان بخشِ واقعی محصول وصل است — کلیک کنید و مستقیم واردش شوید.
          </p>
          <ol className="relative" aria-label="نقشهٔ مسیر از ثبت ایده تا نتیجهٔ واقعی">
            {JOURNEY.map((step, index) => {
              const Icon = step.icon;
              const last = index === JOURNEY.length - 1;
              return (
                <li key={step.title} className="relative flex gap-4 pb-5 last:pb-0">
                  {!last ? (
                    <span
                      aria-hidden="true"
                      className="absolute right-[27px] top-14 -bottom-2 w-px bg-gradient-to-b from-primary/50 via-border to-border"
                    />
                  ) : null}
                  <div className="relative z-10 shrink-0" aria-hidden="true">
                    <span className="flex size-14 items-center justify-center rounded-full bg-gradient-to-b from-primary/80 to-emerald-600/80 p-[2px] shadow-sm">
                      <span className="flex size-full items-center justify-center rounded-full bg-background">
                        <Icon className="size-5 text-primary" />
                      </span>
                    </span>
                    <span className="absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {step.n}
                    </span>
                  </div>
                  <div className="flex-1 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
                    <p className="font-medium">{step.title}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button asChild variant="outline" size="sm" className="h-8">
                        <Link href={step.href}>
                          رفتن به {step.link} ←
                        </Link>
                      </Button>
                      {"extra" in step && step.extra ? (
                        <Button asChild variant="ghost" size="sm" className="h-8">
                          <Link href={step.extra.href}>{step.extra.label} ←</Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
            <li className="flex items-start gap-4 pt-1" aria-hidden="true">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full border border-dashed border-primary/50 bg-muted/40">
                <RotateCcw className="size-5 text-primary" />
              </span>
              <p className="flex-1 self-center rounded-xl border border-dashed bg-muted/30 p-3 text-sm leading-6 text-muted-foreground">
                چرخه همین‌جا تمام نمی‌شود: گزارش و یادگیریِ امروز، ایده و برنامهٔ فردا را می‌سازد — مسیر دوباره از گام ۱ با ایدهٔ بعدی آغاز می‌شود.
              </p>
            </li>
          </ol>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="quick-start">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={ListChecks} title="شروع سریع — مسیر ۶ مرحله‌ای با مثال واقعی" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            اولین بار است؟ همین ترتیب را طی کنید؛ کل مسیر کمتر از ۱۵ دقیقه است. هر گام یک نمونه‌ی
            واقعی دارد تا دقیقاً بدانید چه بنویسید.
          </p>
          {QUICK_START.map((step) => (
            <div
              key={step.title}
              className="rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
            >
              <p className="font-medium">{step.title}</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.body}</p>
              <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-sm leading-6">
                {step.example}
              </p>
              <Button asChild variant="link" className="mt-1 h-auto p-0 text-sm">
                <Link href={step.href}>{step.link} ←</Link>
              </Button>
            </div>
          ))}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="assistant">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Bot} title="دستیار هوشمند — همیشه یک سؤال فاصله دارید" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 text-sm leading-7 text-muted-foreground">
          <p>
            بعد از ورود، دکمه‌ی «دستیار هوشمند» گوشه‌ی صفحه روی همه‌ی بخش‌ها همراه شماست. به فارسی
            ساده بپرسید؛ لازم نیست سؤال را «رسمی» بنویسید.
          </p>
          <div className="flex flex-wrap gap-2">
            {ASSISTANT_EXAMPLES.map((q) => (
              <span
                key={q}
                className="rounded-full border bg-background px-3 py-1.5 text-xs text-foreground"
              >
                {q}
              </span>
            ))}
          </div>
          <p>
            پاسخ‌ها کوتاه و گام‌به‌گام‌اند و زیر هر پاسخ نوشته شده که از{" "}
            <strong className="text-foreground">مدل هوش مصنوعی</strong> آمده یا از{" "}
            <strong className="text-foreground">راهنمای داخلی FocusOS</strong> — تا همیشه بدانید با
            چه صحبت می‌کنید. حریم خصوصی: فقط متن همین گفتگو برای ساخت پاسخ استفاده می‌شود؛
            ایده‌ها، پروژه‌ها و وظایف شما هرگز ارسال نمی‌شوند.
          </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="ai-steps">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Sparkles} title="هوش مصنوعی در همه‌ی مراحل — و همه‌چیز قابل ویرایش" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 text-sm leading-7 text-muted-foreground">
          <p>
            سه دکمه‌ی هوشمند، خالی‌بودن فرم‌ها را تمام می‌کنند؛ خروجی همیشه پیشنهاد است و شما تصمیم نهایی را می‌گیرید.
          </p>
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-xl border bg-card p-4">
              <p className="font-medium text-foreground">۱ — تکمیل خودکار فرم ایده</p>
              <p className="mt-1">
                در «ثبت ایده جدید» فقط عنوان را بنویسید (مثلاً «فروشگاه آنلاین کیف دست‌دوز») و دکمه‌ی
                «تکمیل خودکار با هوش مصنوعی» را بزنید؛ توضیح، مسئله، مشتری هدف، مدل درآمد،
                یادداشت‌ها، دسته‌بندی و برچسب‌ها پر می‌شوند و همه قابل ویرایش‌اند.
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="font-medium text-foreground">۲ — پیشنهاد امتیاز</p>
              <p className="mt-1">
                در «هوشمندی ایده‌ها» دکمه‌ی «پیشنهاد هوش مصنوعی» هشت امتیاز را با دلیل هر معیار روی اسلایدرها
                می‌گذارد؛ هر عدد را تغییر دهید و ذخیره کنید.
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="font-medium text-foreground">۳ — پیشنهاد وظایف</p>
              <p className="mt-1">
                در «وظایف» دکمه‌ی «پیشنهاد با هوش مصنوعی» پروژه را به ۳ تا ۵ وظیفه‌ی کوچک با زمان تخمینی
                می‌شکند؛ هر کدام را خواستید «افزودن» می‌کنید.
              </p>
            </div>
          </div>
          <p>
            نکته‌ی مهم: خروجی هوش مصنوعی فقط <strong className="text-foreground">پیشنهاد شروع</strong> است —
            هیچ‌چیز خودکار ذخیره نمی‌شود؛ تا خودتان تأیید نکنید چیزی ثبت نمی‌شود و همه‌ی فیلدها پس از تکمیل هم قابل ویرایش‌اند.
          </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="voice">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Volume2} title="راهنمای صوتی فارسی — بشنوید، آسان انجام دهید" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            توضیح کامل هر بخش با صدای فارسی حرفه‌ای — برای کسانی که دوست دارند بشنوند، چشمشان کمتر
            خسته شود یا صفحه را برایشان «تا بزنند».
          </p>
          <p>
            بالای هر صفحه دکمه‌ی «راهنمای صوتی» هست؛ بزنید تا توضیح کامل همان بخش را با صدای فارسی
            حرفه‌ای بشنوید — کلیک اول پخش، کلیک دوباره توقف. در همه‌ی فرم‌ها و پنجره‌های ثبت و
            ویرایش — از فرم ایده تا ثبت ریسک — دکمه‌ی صوتی کوچک کنار عنوان هست که فیلدهای همان
            پنجره را توضیح می‌دهد، و در پنجره‌ی دستیار هوشمند هم دکمه‌ی صوتی کنار عنوان هست که
            خود دستیار را معرفی می‌کند. هر راهنما حدود یک دقیقه است و همه‌ی مراحل را با عددهای
            واقعی برنامه توضیح می‌دهد.
          </p>
          <p>
            دو نکته درباره‌ی پخش: هر بار فقط یک صدا پخش می‌شود — پخش راهنمای جدید، صدای قبلی را
            متوقف می‌کند تا دو صدا روی هم نیفتند؛ و اگر صفحه یا پنجره‌ای را ببندید، پخش بلافاصله
            قطع می‌شود تا صدای بی‌صاحب نماند. صداها از قبل با کیفیت بالا آماده شده‌اند (صدای نورال
            فارسی، کمی آهسته‌تر از گفت‌وگوی معمول برای وضوح بیشتر) و به‌صورت فایل صوتی داخل خود
            برنامه‌اند — روی همه‌ی دستگاه‌ها و مرورگرها پخش می‌شوند، نیازی به نصب هیچ‌چیز نیست و
            مثل بقیه‌ی برنامه فقط اتصال اینترنت می‌خواهد.
          </p>

          {/* In-place playback — every section's guide, playable from this page */}
          <div className="rounded-xl border">
            <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-4 py-2.5">
              <p className="font-medium text-foreground">
                فهرست کامل راهنماهای صوتی — {VOICE_GUIDE_SECTIONS.length.toLocaleString("fa-IR")} بخش
              </p>
              <Badge variant="secondary" className="shrink-0 tabular-nums">
                {VOICE_GUIDE_SECTIONS.length.toLocaleString("fa-IR")} صدا
              </Badge>
            </div>
            <ul className="divide-y">
              {VOICE_GUIDE_SECTIONS.map((g) => (
                <li
                  key={g.clip}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{g.label}</p>
                    <p className="mt-0.5 text-sm leading-6">{g.summary}</p>
                  </div>
                  <VoiceGuide clip={g.clip} compact className="shrink-0 self-start sm:self-center" />
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs">
            همین‌جا می‌توانید همه‌ی راهنماها را بشنوید — بدون رفتن به هر بخش؛ ولی وقتی بخش را از
            نزدیک می‌بینید، توضیح صوتی همان صفحه هم بالای آن در دسترس است.
          </p>

          {/* Troubleshooting */}
          <div className="rounded-xl border border-dashed bg-muted/30 p-4">
            <p className="font-medium text-foreground">اگر صدا پخش نشد، به این ترتیب بررسی کنید</p>
            <ul className="mt-2 list-disc space-y-1.5 pe-5">
              <li>بلندی صدای دستگاه را چک کنید و اگر هدست وصل است، مطمئن شوید روشن است.</li>
              <li>
                دکمه را یک بار بزنید و چند لحظه صبر کنید — بار اول فایل صدا از خود برنامه بارگیری
                می‌شود.
              </li>
              <li>
                یادتان باشد هر بار فقط یک صدا پخش می‌شود؛ اگر صدای دیگری در جریان است، دکمه‌ی همان
                را بزنید تا توقف شود و بعد راهنمای تازه را پخش کنید.
              </li>
              <li>
                اگر باز هم پخش نشد، اتصال اینترنت را بررسی و صفحه را یک بار تازه‌سازی کنید؛ اگر
                مشکل باقی ماند، از دستیار هوشمند گوشه‌ی صفحه بپرسید.
              </li>
            </ul>
          </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="personas">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={GraduationCap} title="FocusOS برای هر سن — از ۱۷ تا ۷۰ سال" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            سه کاربر واقعی با سه هدف متفاوت؛ ببینید کدام به زندگی شما نزدیک‌تر است.
          </p>
          <div className="grid gap-3 lg:grid-cols-3">
          {PERSONAS.map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="rounded-xl border bg-card p-4">
                <Icon className="size-5 text-primary" aria-hidden="true" />
                <p className="mt-2 font-medium">{p.title}</p>
                <p className="mt-0.5 text-xs text-primary">{p.goal}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{p.body}</p>
              </div>
            );
          })}
          </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="modules">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={LayoutDashboard} title="بخش‌های برنامه" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            توضیح کوتاه هر بخش؛ برای باز کردن، از نوار کناری یا لینک هر کارت استفاده کنید.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.title}
                href={m.href}
                className="group rounded-xl border p-4 transition-colors hover:border-primary/40 hover:bg-accent/5"
              >
                <Icon className="size-5 text-primary" aria-hidden="true" />
                <p className="mt-2 font-medium group-hover:text-primary">{m.title}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{m.body}</p>
              </Link>
            );
          })}
          </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="scoring">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Gauge} title="فرمول امتیازدهی — کاملاً شفاف" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            امتیاز نهایی = مجموع (امتیاز هر معیار × وزن آن) — وزن‌ها همیشه ثابت و قابل مشاهده‌اند.
          </p>
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-right font-medium">معیار</th>
                  <th className="px-4 py-2 text-right font-medium">وزن</th>
                  <th className="px-4 py-2 text-right font-medium">چه چیزی را می‌سنجد</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {CRITERIA.map((c) => (
                  <tr key={c.key}>
                    <td className="px-4 py-2.5 font-medium">{c.label}</td>
                    <td className="px-4 py-2.5 tabular-nums text-primary">٪{c.weight}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{c.hint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            در همه‌ی معیارها «عدد بالاتر = شرایط بهتر» است؛ مثلاً سرمایه‌ی کمتر امتیاز بالاتر می‌گیرد.
          </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="example">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Calculator} title="مثال واقعی — محاسبه‌ی کامل یک ایده" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3">
          <p className="text-sm leading-7 text-muted-foreground">
            ایده‌ی «فروشگاه آنلاین کیف دست‌دوز» را با همین اعداد در صفحه‌ی هوشمندی ایده‌ها امتیاز دادیم؛ نتیجه
            دقیقاً همین است. ستون «سهم» نشان می‌دهد هر معیار چند واحد به امتیاز نهایی اضافه کرده.
          </p>
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-right font-medium">معیار</th>
                  <th className="px-4 py-2 text-right font-medium">امتیاز نمونه</th>
                  <th className="px-4 py-2 text-right font-medium">وزن</th>
                  <th className="px-4 py-2 text-right font-medium">سهم</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {exampleRows.map((r) => (
                  <tr key={r.key}>
                    <td className="px-4 py-2.5 font-medium">{r.label}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.score}</td>
                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">٪{r.weight}</td>
                    <td className="px-4 py-2.5 tabular-nums text-primary">{r.contribution}</td>
                  </tr>
                ))}
                <tr className="bg-muted/40 font-bold">
                  <td className="px-4 py-2.5" colSpan={3}>
                    امتیاز نهایی — {exampleTier.label}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-primary">{exampleTotal}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            برای مقایسه: همین امتیازدهی را برای ایده‌ی «{EXAMPLE_WEAK_IDEA.title}» انجام دهید با
            اعداد {EXAMPLE_WEAK_IDEA.scores.revenue}/
            {EXAMPLE_WEAK_IDEA.scores.problemIntensity}/{EXAMPLE_WEAK_IDEA.scores.technicalFeasibility}/
            {EXAMPLE_WEAK_IDEA.scores.lowCapital}/{EXAMPLE_WEAK_IDEA.scores.automation}/
            {EXAMPLE_WEAK_IDEA.scores.customerReach}/{EXAMPLE_WEAK_IDEA.scores.testSpeed}/
            {EXAMPLE_WEAK_IDEA.scores.competitiveEdge} → امتیاز {EXAMPLE_WEAK_IDEA.total} → «در صف انتظار
            بماند». همین شفافیت است که تصمیم را از «حس» به «داده» منتقل می‌کند.
          </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="faq">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={CircleHelp} title="پرسش‌های پرتکرار" />
        </AccordionTrigger>
        <AccordionContent>
          <Accordion type="single" collapsible className="w-full">
            {FAQ.map((item, i) => (
              <AccordionItem key={item.q} value={`faq-${i}`}>
                <AccordionTrigger className="text-right text-sm font-medium">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-7 text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="security">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={ShieldCheck} title="امنیت و مالکیت داده" />
        </AccordionTrigger>
        <AccordionContent>
          <div className="space-y-2 text-sm leading-7 text-muted-foreground">
          <p>
            گذرواژه‌ی شما به‌صورت هش PBKDF2 با نمک ذخیره می‌شود و هرگز خام جایی ثبت نمی‌شود. نشست‌ها با
            کوکی HttpOnly امضاشده محافظت می‌شوند و هر تغییر حساس در گزارش حسابرسی ثبت می‌گردد.
          </p>
          <p>
            داده‌ها فقط مالک شماست: از تنظیمات می‌توانید هر لحظه بکاپ کامل بگیرید، CSV دانلود کنید یا
            همه‌چیز را به مقصد دیگری منتقل کنید. گفتگو با دستیار هم فقط برای ساخت پاسخ پردازش می‌شود و
            محتوای حساب شما به آن ارسال نمی‌گردد.
          </p>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Upgrade log (P2 wave 0.35.0) — the standing contract: every shipped
          wave adds its real entry here; the unit test pins the newest entry
          to the running package.json version. Since 0.37.0 it is the last
          collapsible section of the help accordion. */}
      <AccordionItem value="upgrades">
        <AccordionTrigger className="text-right text-sm font-medium">
          <SectionTrigger icon={Rocket} title="ارتقاها — چه چیزی واقعاً تغییر کرده" />
        </AccordionTrigger>
        <AccordionContent>
          <UpgradeLogCard />
        </AccordionContent>
      </AccordionItem>
      </HelpSections>
    </div>
  );
}
