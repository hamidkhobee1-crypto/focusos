import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  CircleHelp,
  FolderKanban,
  Gauge,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  Settings,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { CRITERIA } from "@/modules/scoring/engine";

const QUICK_START = [
  {
    title: "۱ — ایده را ثبت کنید",
    body: "در «صندوق ایده‌ها» هر ایده‌ای را بدون داوری ثبت کنید. اگر عنوان مشابهی قبلاً داشته باشید، خودکار هشدار داده می‌شود تا ایده تکراری نسازید.",
    href: "/ideas",
    link: "رفتن به صندوق ایده‌ها",
  },
  {
    title: "۲ — شفاف امتیاز بدهید",
    body: "در «تحلیل ایده‌ها» هر ایده را روی ۶ معیار از ۰ تا ۱۰۰ امتیاز دهید. فرمول نهایی و وزن هر معیار کاملاً قابل مشاهده است — هیچ امتیاز مخفی‌ای وجود ندارد.",
    href: "/scoring",
    link: "رفتن به تحلیل ایده‌ها",
  },
  {
    title: "۳ — یک پروژه انتخاب کنید",
    body: "قوی‌ترین ایده را به پروژه تبدیل کنید. حافظه‌ی پروژه‌ها اجازه نمی‌دهد بیش از یک پروژه‌ی اصلی فعال و یک پروژه‌ی تحقیقاتی داشته باشید — همین قانون جلوی پراکندگی را می‌گیرد.",
    href: "/projects",
    link: "رفتن به پروژه‌ها",
  },
  {
    title: "۴ — به وظایف کوچک بشکنید",
    body: "هر پروژه به وظایف قابل‌انجام تبدیل می‌شود؛ اولویت و وابستگی تعیین کنید و برای هر کارِ انجام‌شده زمان ثبت کنید.",
    href: "/tasks",
    link: "رفتن به وظایف",
  },
  {
    title: "۵ — روز را برنامه‌ریزی و اجرا کنید",
    body: "در «برنامه روزانه» با توجه به ظرفیت روزتان وظیفه انتخاب کنید، سپس در حالت «تمرکز» با یک تایمر اجرا کنید و در پایان نتیجه را یادداشت کنید.",
    href: "/planner",
    link: "رفتن به برنامه روزانه",
  },
  {
    title: "۶ — نتیجه را ببینید",
    body: "«گزارش‌ها» نشان می‌دهد زمان واقعی روی چه چیزی رفته است. تصمیم‌های بعدی را بر داده بگیرید، نه بر حافظه.",
    href: "/reports",
    link: "رفتن به گزارش‌ها",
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
    body: "ورودی همه‌ی ایده‌ها با توضیح مسئله، مشتری هدف و مدل درآمد؛ تشخیص خودکار ایده‌ی مشابه.",
    href: "/ideas",
  },
  {
    icon: Gauge,
    title: "تحلیل ایده‌ها",
    body: "امتیازدهی ۶ معیاره با وزن شفاف، جدول مقایسه و رتبه‌بندی نهایی برای انتخاب.",
    href: "/scoring",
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
    href: "/planner",
  },
  {
    icon: Timer,
    title: "تمرکز",
    body: "اجرای یک وظیفه با تایمر (۵ تا ۲۴۰ دقیقه، پیش‌فرض ۲۵) و ثبت نتیجه/یادداشت در پایان جلسه.",
    href: "/focus",
  },
  {
    icon: BarChart3,
    title: "گزارش‌ها",
    body: "زمان صرف‌شده به تفکیک پروژه و وظیفه، روند هفتگی و واقعیت اجرا در برابر برنامه.",
    href: "/reports",
  },
  {
    icon: Settings,
    title: "تنظیمات و پشتیبان",
    body: "پروفایل، تم رنگی، منطقه زمانی، ظرفیت روزانه، ارز، تغییر گذرواژه، خروجی CSV و بکاپ کامل.",
    href: "/settings",
  },
] as const;

const FAQ = [
  {
    q: "چرا فقط یک پروژه‌ی اصلی فعال می‌توانم داشته باشم؟",
    a: "چون پراکندگی اصلی‌ترین دلیل نرسیدن به نتیجه است. FocusOS برای حفظ تمرکز طراحی شده: یک پروژه‌ی اصلی + یک پروژه‌ی تحقیقاتی. برای تعویض، باید درباره‌ی پروژه‌ی فعلی تصمیم صریح بگیرید (مکث با دلیل، یا پایان) — این تصمیم در ژورنال ثبت می‌شود تا بعداً قابل مرور باشد.",
  },
  {
    q: "امتیاز ایده‌ها چگونه محاسبه می‌شود؟",
    a: "هر معیار از ۰ تا ۱۰۰ امتیاز می‌گیرد و با وزن خود ضرب می‌شود: قابلیت درآمدزایی ۲۵٪، امکان اجرای فنی ۲۰٪، نیاز کم به سرمایه ۱۵٪، قابلیت خودکارسازی ۱۵٪، سهولت جذب مشتری ۱۰٪ و سرعت رسیدن به نتیجه ۱۵٪. جمع وزن‌ها دقیقاً ۱۰۰ است و فرمول در صفحه‌ی تحلیل برای هر ایده قابل مشاهده است.",
  },
  {
    q: "داده‌های من کجا ذخیره می‌شوند و چقدر امن هستند؟",
    a: "داده‌ها در پایگاه‌داده‌ی Turso (سازگار با LibSQL) ذخیره می‌شوند و اپ روی Cloudflare Workers اجرا می‌شود. گذرواژه‌ها هرگز به‌صورت خام ذخیره نمی‌شوند (هش PBKDF2 با نمک)، نشست‌ها با کوکی امضاشده‌ی HttpOnly نگه‌داری می‌شوند و همه‌ی تغییرات مهم در گزارش حسابرسی ثبت می‌شود.",
  },
  {
    q: "تم رنگی را از کجا عوض کنم؟",
    a: "دو راه دارید: دکمه‌ی خورشید/ماه در نوار بالای صفحه بین روشن و تاریک جابه‌جا می‌شود؛ و برای تم‌های کامل (اقیانوس، جنگل، غروب، کاغذی، نیمه‌شب، شفق) به تنظیمات → ظاهر بروید. تم انتخابی بلافاصله اعمال و در حساب شما ذخیره می‌شود.",
  },
  {
    q: "ظرفیت روزانه چیست و چه ارتباطی با برنامه روز دارد؟",
    a: "ظرفیت روزانه (پیش‌فرض ۱۸۰ دقیقه) مبلغ زمان واقع‌بینانه‌ای است که در روز می‌توانید کار کنید. برنامه‌ریز روزانه با این عدد نشان می‌دهد امروز چند وظیفه جا می‌شود؛ همین محدودیت است که مانع از برنامه‌های خیالی می‌شود.",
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

export default function HelpPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        title="راهنمای FocusOS"
        description="هر آنچه برای رفتن از ایده تا نتیجه‌ی واقعی لازم است — کوتاه، شفاف و بدون اصطلاح پیچیده."
        actions={
          <Badge variant="secondary" className="gap-1">
            <CircleHelp className="size-3.5" aria-hidden="true" />
            نسخه ۱.۰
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

      {/* Quick start */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">شروع سریع — مسیر ۶ مرحله‌ای</CardTitle>
          <CardDescription>
            اولین بار است؟ همین ترتیب را طی کنید؛ کل مسیر کمتر از ۱۵ دقیقه است.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {QUICK_START.map((step) => (
            <div
              key={step.title}
              className="rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
            >
              <p className="font-medium">{step.title}</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.body}</p>
              <Button asChild variant="link" className="mt-1 h-auto p-0 text-sm">
                <Link href={step.href}>{step.link} ←</Link>
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Modules */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">بخش‌های برنامه</CardTitle>
          <CardDescription>
            توضیح کوتاه هر بخش؛ برای باز کردن، از نوار کناری یا لینک هر کارت استفاده کنید.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
        </CardContent>
      </Card>

      {/* Scoring transparency */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4 text-primary" aria-hidden="true" />
            فرمول امتیازدهی — کاملاً شفاف
          </CardTitle>
          <CardDescription>
            امتیاز نهایی = مجموع (امتیاز هر معیار × وزن آن) — وزن‌ها همیشه ثابت و قابل مشاهده‌اند.
          </CardDescription>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      {/* FAQ */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">پرسش‌های پرتکرار</CardTitle>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      {/* Data & security */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            امنیت و مالکیت داده
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-7 text-muted-foreground">
          <p>
            گذرواژه‌ی شما به‌صورت هش PBKDF2 با نمک ذخیره می‌شود و هرگز خام جایی ثبت نمی‌شود. نشست‌ها با
            کوکی HttpOnly امضاشده محافظت می‌شوند و هر تغییر حساس در گزارش حسابرسی ثبت می‌گردد.
          </p>
          <p>
            داده‌ها فقط مالک شماست: از تنظیمات می‌توانید هر لحظه بکاپ کامل بگیرید، CSV دانلود کنید یا
            همه‌چیز را به مقصد دیگری منتقل کنید.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
