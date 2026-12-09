#!/usr/bin/env python3
"""Insert decision #41 into README.md right before '## Troubleshooting' (line-based, safe)."""
from pathlib import Path

README = Path("/home/z/my-project/README.md")
lines = README.read_text(encoding="utf-8").splitlines(keepends=True)

idx = next(i for i, l in enumerate(lines) if l.startswith("## Troubleshooting"))

decision = (
    "\n"
    "41. موج #۴۱ «حرفه‌ای عمل کن» — ریشه‌یابی و رفع قطعی سرریز دیالوگ‌ها، منوی کشویی آکاردئونی، "
    "پالت فرمان Ctrl+K و PWA قابل‌نصب (2026-12-09، UTC): چهار تحویلِ درخواستی کاربر. "
    "**(۱) رفع قطعی سرریز دوگانه‌یاب و همهٔ دیالوگ‌ها** — ریشهٔ واقعی باگ با بازتولید در مرورگر واقعی پیدا شد "
    "(viewport 390px): عنصر `white-space:nowrap` (عنوان جفت با `truncate`) در دیالوگِ `grid` عرض «کمینهٔ محتوا» "
    "را به ~۵۹۷px می‌رساند و چون ردیف خودکار گرید نمی‌تواند از آن کوچک‌تر شود، اسکرول افقی زیرِ محتوا می‌افتاد؛ "
    "رفع ریشه‌ای در `ui/dialog.tsx` و `ui/alert-dialog.tsx`: قید `[grid-template-columns:minmax(0,1fr)] [&>*]:min-w-0` "
    "(ردیف دیگر هرگز از قاب پهن‌تر نمی‌شود و فرزندان قابل‌انقباض‌اند) + قید `overflow-x-hidden` روی هر ۲۰ دیالوگ "
    "اسکرول‌شوی اپ + کوتاه‌سازی برچسب دکمهٔ «ادغام و آرشیو»؛ اثبات قبل‌از‌انتشار: تزریق همان CSS روی DOM زندهٔ دیپلوی، "
    "scrollWidth دیالوگ ۵۹۷→۳۵۶ = clientWidth (بدون اسکرول). "
    "**(۲) منوی کشویی حرفه‌ای** — شش گروه رنگی حالا آکاردئونی‌اند: هر سرگروه دکمهٔ دسترس‌پذیر "
    "(`aria-expanded`/`aria-controls`) با chevron چرخان RTL و شمارندهٔ آیتم‌ها است؛ وضعیت باز/بستهٔ هر گروه در "
    "localStorage (`focusos.nav-groups`) ماندگار است، بار اول فقط گروهِ صفحهٔ فعال باز است و ناوبری به صفحهٔ یک گروه "
    "بسته (از منوی پایین موبایل یا پالت) گروه را خودکار باز می‌کند — هرگز به‌صورت خودکار چیزی بسته نمی‌شود؛ در حالت "
    "فشردهٔ دسکتاپ آیکون‌محور، گروه‌ها مثل قبل کامل دیده می‌شوند. "
    "**(۳) پالت فرمان سراسری (⌘K / Ctrl+K)** — کامپوننت جدید `command-palette.tsx` + ماژول مشترک `nav-groups.ts` "
    "(بدون import چرخشی): پرش سریع به هر ۱۸ صفحه در شش گروه رنگی، جستجوی زندهٔ ایده‌ها از سرور (`/api/ideas?q=` با "
    "debounce ۲۵۰ms و صف‌بندی درخواست‌ها) و فهرست پروژه‌ها، اقدام سریع تغییر تم، و دکمهٔ سرچ در هدر؛ انتخاب ایده "
    "عمق‌لینک می‌زند به `/ideas?q=<عنوان>` و صفحهٔ ایده‌ها این پارامتر را در جعبهٔ جستجو پیش‌فرض می‌گذارد (خواندن "
    "client-only تا صفحه استاتیک بماند). "
    "**(۴) PWA فارسی قابل‌نصب** — `public/manifest.webmanifest` با `dir:rtl`/`lang:fa`/`display:standalone`، آیکون‌های "
    "PNG تولیدشده از SVG اصلی با sharp (192/512 + maskable + 64 برای favicon)، `themeColor` سبز برند، "
    "`viewportFit:cover` و متادیتای appleWebApp؛ CSP با `default-src 'self'` مانیفست هم‌مبدأ را می‌پوشاند. "
    "بدون تغییر اسکیما/بک‌اند — همهٔ چهار تحویل فرانت‌اند خالص‌اند؛ تایپ‌چک و لینت پاک، ۵۲۵/۵۲۵ تست سبز، "
    "بیلد محلی موفق، و دود مرورگری ویژهٔ #۴۱ (اثبات سرریز، منو، پالت، مانیفست) روی دیپلوی زنده اجرا می‌شود.\n"
)

lines.insert(idx, decision)
README.write_text("".join(lines), encoding="utf-8")
print(f"inserted decision #41 at line {idx + 1} (before Troubleshooting)")
