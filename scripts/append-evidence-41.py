#!/usr/bin/env python3
"""Append post-ship evidence to README decision #41 (before '## Troubleshooting')."""
from pathlib import Path

README = Path("/home/z/my-project/README.md")
lines = README.read_text(encoding="utf-8").splitlines(keepends=True)
idx = next(i for i, l in enumerate(lines) if l.startswith("## Troubleshooting"))

evidence = (
    "**شواهد پسا-ارسال (همان روز، UTC)**: زنجیرهٔ کامل روی سه کامیت #۴۱ سبز شد — "
    "کامیت اصلی `098df23` (دیپلوی run 48271686472 + CI run 48271674996)، رفع toggle منو `befc433` "
    "(دیپلوی run 48272656642)، رفع شناسه‌های تکراری پنل‌ها `abe2470` (دیپلوی run 48273761779) و "
    "کامیت دود `69d7f72` (CI run 48274445518). دود مرورگری ویژهٔ #۴۱ روی دیپلوی زنده **۷/۷** سبز: "
    "M1 مانیفست 200 با `application/manifest+json` (rtl/fa/standalone/3 آیکون)؛ M2 سه مارکر "
    "(`minmax(0,1fr)`، `focusos.nav-groups`، `focusos:command-palette`) در chunkهای احراز‌شده‌شدهٔ "
    "صفحهٔ ایده‌ها؛ M3 در مرورگر واقعی viewport ۳۹۰px با دو ایدهٔ مشابه ۷۵٪: دیالوگ دوگانه‌یاب "
    "`scrollWidth 356 == clientWidth 356` (بدون اسکرول افقی — همان باگی که پیش از رفع ۵۹۷px بود)؛ "
    "M4 شش سرگروه دکمهٔ `aria-expanded` دارند، بار اول فقط گروه فعال باز است و کلیک روی گروه بسته "
    "بلافاصله آیتم‌هایش را آشکار می‌کند؛ M5 پالت با Ctrl+K باز می‌شود، جستجوی زندهٔ ایده‌ها نتیجهٔ "
    "«کیف» را می‌آورد و عمق‌لینک `/ideas?q=فروشگاه` جعبهٔ جستجو را پیش‌فرض می‌گذارد؛ M6 لینک مانیفست "
    "در HTML سربرگ هر صفحه. دو باگ واقعی حین راستی‌آزمایی لخت و رفع شدند: (۱) `toggleGroup` حالت "
    "اثرگذار گروه بسته را برعکس می‌خواند (کلید غایب در toggle باز در نظر گرفته می‌شد و در isOpen بسته — "
    "کلیک روی گروه بسته هرگز بازش نمی‌کرد)؛ (۲) دو نمونهٔ NavList (رِیل دسکتاپ + شیت موبایل) شناسهٔ "
    "پنل یکسان می‌ساختند و `aria-controls`/`getElementById` به نمونهٔ دیگر می‌افتاد — با `useId()` هر "
    "نمونه شناسهٔ یکتا گرفت. رگرسیون #۴۰ هم ۷/۷ سبز ماند و مانیتور رسمی پسا-دیپلوی روی `69d7f72` "
    "(run 48274805296) سبز شد؛ پروب مستقیم سلامت: `db:ok` و `rateLimitTable:ok`.\n"
)

lines.insert(idx, evidence)
README.write_text("".join(lines), encoding="utf-8")
print(f"appended evidence at line {idx + 1} (before Troubleshooting)")
