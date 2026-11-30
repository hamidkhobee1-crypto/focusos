# FocusOS — سیستم عامل اجرای شخصی

**از ایده تا نتیجه‌ی واقعی**

FocusOS یک نرم‌افزار تحت وب فارسی و RTL برای مدیریت اجرای شخصی است: ثبت ایده، امتیازدهی، انتخاب پروژه (دروازه‌بان ضدپراکندگی)، برنامه‌ریزی و اجرای روزانه، تمرکز با ثبت زمان واقعی، شواهد تکمیل، گزارش مستقل سه‌شاخصه و پشتیبان‌گیری.

> این مخزن نسخه **V1 — Core Focus Engine** است: هر دکمه‌ای که می‌بینید واقعی است؛ هیچ ماژول نمایشی یا غیرفعالی وجود ندارد.

---

## معماری

| لایه | فناوری |
| --- | --- |
| فرانت‌اند و API | Next.js 16 (App Router) + React 19 + TypeScript strict |
| استایل | Tailwind CSS 4 + shadcn/ui + فونت Vazirmatn (خودمیزبان) |
| داده | Prisma 6 + درایور LibSQL → فایل محلی در توسعه، Turso در تولید |
| هویت | نشست کوکی امضاشده HMAC-SHA256 + PBKDF2 (WebCrypto، سازگار با Workers) |
| استقرار | Cloudflare Workers از طریق @opennextjs/cloudflare |
| CI | GitHub Actions (typecheck + lint + test + build + بیلد worker) |

ساختار پوشه‌ها مطابق مشخصات پروژه است: `src/app/api/**` (API)، `src/modules/**` (منطق کسب‌وکار: scoring، gatekeeper، planner، focus، finance، reports، backups، ideas)، `src/lib/**` (زیرساخت: db، auth، api، validation)، `tests/**` (unit + integration) و `scripts/e2e-api-flow.mjs` (پذیرش سطح API روی سرور production).

## ویژگی‌های V1

- احراز هویت کامل (ثبت‌نام/ورود/خروج/تغییر گذرواژه) با نشست امن
- داشبورد با داده‌ی واقعی: پروژه اصلی، سه اقدام مهم امروز، زمان تمرکز، هشدارها، پیشنهاد اقدام بعدی
- **دریافت هوشمند ایده**: فقط یک جمله‌ی طبیعی بنویسید؛ هوش مصنوعی پروفایل کامل را استخراج می‌کند، فقط سؤال‌های لازم را می‌پرسد، ایده‌های مشابه را قبل از ثبت نشان می‌دهد و **هیچ چیز بدون مرور و تأیید شما ذخیره نمی‌شود** — فیلدهای تأییدشده با برچسب «تأیید کاربر» و بقیه با برچسب «استخراج‌شده» ثبت می‌شوند
- صندوق ایده‌ها: CRUD کامل، جست‌وجو، دسته‌بندی، برچسب، آرشیو، تشخیص ایده مشابه (واژگانی با نرمال‌سازی فارسی)
- **موتور امتیازدهی ۸معیاره وزندار (۲۰/۱۵/۱۵/۱۵/۱۰/۱۰/۱۰/۵)** با محاسبه سمت سرور؛ معیارهای ارزیابی‌نشده صادقانه «نامشخص» علامت می‌خورند (در امتیاز نهایی با مقدار خنثی ۵۰ لحاظ و صریحاً اعلام می‌شوند)
- **سه شاخص مستقل که هرگز در یک عدد ادغام نمی‌شوند**: جاذبه‌ی ایده / تناسب با شرایط شما / اعتبار شواهد؛ «اعتبار شواهد» فقط از داده‌های واقعی ثبت‌شده‌ی خودتان محاسبه می‌شود (لینک تحقیق، آزمایش، اسناد، فیلدهای تأییدشده) — تحلیل هوش مصنوعی هرگز مدرک نیست
- **دسته‌بندی قطعی ایده‌ها**: اولویت اجرا / نیازمند تحقیق / کاندید ادغام / مناسب آینده / پرریسک / آرشیو — با دلیل فارسی قابل‌فهم کنار هر ایده
- **پروفایل عملیاتی شخصی**: مهارت‌ها، ساعات آزاد هفتگی، سقف سرمایه، دستگاه‌ها، سطح تجربه، ترجیح پروژه، سطح خودکارسازی، محدودیت‌ها و اهداف کوتاه/بلندمدت — خالی = نامشخص، هرگز جعلی پر نمی‌شود
- Project Gatekeeper: فقط یک پروژه اصلی فعال، حداکثر یک تحقیقاتی، تغییر با تأیید صریح + ثبت تصمیم
- معمار پروژه: اهداف، Milestone، فاز، تحویل‌دادنی، وظیفه، معیار پذیرش، شواهد، استراتژی خروج از روز اول
- وظایف: اولویت، تخمین/زمان واقعی، چک‌لیست، وابستگی (با تشخیص حلقه)، وضعیت‌ها؛ تکمیل فقط با معیار پذیرش ثبت‌شده
- برنامه روزانه: سه پیشنهاد موتور وزنی (مسدودکننده‌ها، Milestone نزدیک، اولویت، موعد)، ظرفیت روز، انتقال با ثبت علت، روز استراحت، مرور روز
- Focus Mode: جلسه ماندگار در سرور (پایدار در برابر Refresh)، پایان جلسه = ثبت TimeEntry واقعی و به‌روزرسانی زمان واقعی وظیفه
- گزارش‌ها: سه شاخص مستقل (اجرا / اعتبارسنجی / مالی) که هرگز به یک درصد واحد ادغام نمی‌شوند؛ کارت مالی فقط با تراکنش واقعی ظاهر می‌شود
- **حافظهٔ تصمیم‌ها در گزارش**: شمارش تصمیم‌های باز + آخرین تصمیم‌های ارزیابی‌شده با مقایسه پیش‌بینی ↔ واقعیت (بدون جعل درصد دقت — قضاوت با کاربر است)
- **مرور هفتگی**: یک رکورد صادقانه برای هر هفته (چه ساختم، جمع‌بندی شواهد، فرضیه‌های تأیید/ردشده، زمان واقعی، هزینه، بازدارنده‌ها، اقدام بعدی) با بازنویسی فقط همان هفته و نمایش مرورهای قبلی
- پشتیبان‌گیری: خروجی JSON با checksum (SHA-256)، خروجی CSV (وظایف/ورودی‌های زمان/ایده‌ها)، بازگردانی فقط-افزودنی با کنترل مالکیت، تاریخچه
- امنیت: Zod روی همه ورودی‌ها، کنترل مالکیت در همه کوئری‌ها، Rate limit ورود/ثبت‌نام، بررسی Origin روی عملیات تغییردهنده، CSP با nonce، هدرهای امنیتی، Audit Log عملیات حساس
- **منبع‌شناسی ۷تگهٔ هر میدان (Field Provenance)**: هر فیلد ایده یک برچسب منبع دارد — استخراج‌شده / تحقیق‌شده با منبع / استنباطی / برآوردی / تأیید کاربر / نامشخص / ردشده — به‌همراه متادیتا (سطح اطمینان، لینک منبع، تاریخ بازبینی) و **نسخهٔ تغییر** برای هر میدان؛ هر بار برچسب یا منبع عوض شود نسخه بالا می‌رود و ردیف‌های قدیمی v1 با همان خواننده عقب‌سازگار خوانده می‌شوند؛ در مرور intake می‌توانید هر میدان را تأیید، رد، «نامشخص» یا «تحقیق‌شده با لینک منبع» علامت بزنید
- هوش مصنوعی (اختیاری): دریافت هوشمند ایده از یک جمله، تکمیل خودکار ایده از فقط یک عنوان، پیشنهاد امتیاز ۸معیاره با توضیح فارسی، پیشنهاد وظیفه برای پروژه؛ همه خروجی‌ها فقط پیشنهاد قابل ویرایش هستند و در نبود AI، ماژول‌های غیرهوشمند مستقل کار می‌کنند
- **آداپتور ارائه‌دهندهٔ هوش مصنوعی**: عامل اول Workers AI است (بدون مدیریت کلید)؛ عامل دوم هر سرویس سازگار با OpenAI که فقط با Secretها پیکربندی می‌شود (`AI_API_BASE` / `AI_API_KEY` / `AI_API_MODEL`) — کلید هرگز در دیتابیس، پاسخ کلاینت یا لاگ نمی‌آید و نبود پیکربندی صادقانه گزارش می‌شود
- **محافظ تزریق پرامپت**: متن کاربر در همهٔ سطوح AI فقط «داده» است — پاک‌سازی حروف کنترلی/Bidi، خنثی‌سازی فنس‌های جعلی، ماسک عبارت‌های شناخته‌شدهٔ تزریق (فارسی و انگلیسی)، حذف جعل نقش و افزودن قاعدهٔ سخت‌گیرانه به همهٔ پرامپت‌های سیستمی؛ الگوهای پرچم‌شده در لاگ (بدون متن خام) ثبت می‌شوند
- مدیریت مالی: تراکنش‌های واقعی (ریال، عدد صحیح) با **جداسازی شش‌گانه** — بالقوه / برآوردی / دریافت‌شده / در انتظار دریافت / هزینه واقعی / سود خالص؛ سود فقط از دریافتی واقعی منهای هزینه‌ی واقعی، برآوردی و بالقوه هرگز داخل سود نمی‌روند؛ فیلتر نوع/وضعیت/نوع رقم و اتصال به پروژه
- **رادار فرصت‌های درآمدی**: ثبت فرصت با منبع (URL)، نوع منبع، سطح قابلیت اعتماد، امتیازها و محدودیت‌ها، اقدام پیشنهادی و اتصال به ایده؛ صادقانه: سرویس جست‌وجوی وب فعال نیست و سیستم هرگز فرصت یا منبع جعلی نمی‌سازد
- اعتبارسنجی بازار: آزمایش‌های فرضیه/روش/معیار/هزینه؛ نتیجه (تأییدشده/ردشده/نامشخص) فقط با تصمیم صریح کاربر ثبت می‌شود و پایان آزمایش بدون آن ۴۰۰ می‌خورد
- مدیریت ریسک: احتمال × اثر (۱–۵)، راهکار کاهش، برنامه اضطراری، وضعیت‌های باز/در پایش/کاهش‌یافته/بسته با ثبت زمان بازبینی
- تاریخچه تصمیم‌ها: گزینه‌های بررسی‌شده، دلیل، شواهد زمان تصمیم، پیش‌بینی نتیجه؛ ارزیابی بعدی با نتیجه واقعی (بدون آن ۴۰۰ می‌خورد) برای مقایسه پیش‌بینی ↔ واقعیت
- مرکز اسناد و شواهد: لینک/یادداشت/گزارش/نتیجه آزمایش/رسید، اتصال به پروژه، فیلتر نوع
- راهنمای صوتی فارسی (TTS عصبی) در صفحات کلیدی + دستیار هوشمند شناور با ۱۲ موضوع دانش‌پایه

## پیش‌نیازها

- Node.js 20+ یا Bun 1.2+
- حساب رایگان Turso (برای تولید) — اختیاری برای توسعه‌ی محلی

## نصب و اجرای محلی

```bash
bun install                # یا: npm ci
cp .env.example .env       # DATABASE_URL=file:./db/custom.db را نگه دارید
bunx prisma generate
bunx prisma migrate dev    # ساخت جدول‌ها از migrationهای موجود
bun run dev                # http://localhost:3000
```

سه خط اصلی:

```bash
bun install && bunx prisma migrate dev && bun run dev
```

## تست

```bash
bun run typecheck   # tsc --noEmit — صفر خطا
bun run lint        # eslint — صفر خطا
bun run test        # vitest — هر worker دیتابیس فایل مستقل خودش را می‌سازد
BASE_URL=http://127.0.0.1:3100 node scripts/e2e-api-flow.mjs   # جریان پذیرش کامل روی سرور production
```

## بیلد و استقرار

### بیلد محلی (Node standalone)

```bash
bunx next build
NODE_ENV=production DATABASE_URL=file:./db/custom.db AUTH_SECRET=$(openssl rand -base64 48) PORT=3100 bun .next/standalone/server.js
```

### استقرار Cloudflare Workers + Turso

1. Turso: `turso db create focusos` سپس `turso db tokens create focusos` (توکن را فقط در Secrets نگه دارید).
2. Migration روی Turso: `DATABASE_URL="libsql://<db>-<org>.turso.io" DATABASE_AUTH_TOKEN=<token> bunx prisma migrate deploy` (در صورت پشتیبانی‌نشدن CLI در نسخه‌ی آینده، فایل‌های `prisma/migrations/*.sql` را با `turso db shell <db> < file.sql` اعمال کنید).
3. Worker:

```bash
bunx opennextjs-cloudflare build
bunx wrangler secret put DATABASE_URL        # libsql://...
bunx wrangler secret put DATABASE_AUTH_TOKEN
bunx wrangler secret put AUTH_SECRET
bunx wrangler deploy
```

4. متغیر عمومی: `APP_URL` (مثلاً https://focusos.<subdomain>.workers.dev) را در wrangler.jsonc با `"vars"` اضافه کنید یا از GitHub Actions استفاده کنید.

استقرار خودکار: در GitHub مخزن، workflow ‏`Deploy to Cloudflare Workers` را با Secrets زیر اجرا کنید: `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `AUTH_SECRET`, `CLOUDFLARE_API_TOKEN` و متغیر `APP_URL`.

## متغیرهای محیطی

| نام | الزام | توضیح |
| --- | --- | --- |
| `DATABASE_URL` | بله | `file:./db/custom.db` محلی یا `libsql://…` برای Turso |
| `DATABASE_AUTH_TOKEN` | فقط Turso | Secret — هرگز در کد/گیت |
| `AUTH_SECRET` | بله در تولید | کلید امضای نشست؛ `openssl rand -base64 48` |
| `APP_URL` | پیشنهادی | برای بررسی Origin و redirectها |
| `AI_PROVIDER`, `AI_API_KEY` | خیر (V5) | خالی = دستیار غیرفعال؛ هسته بدون AI کامل کار می‌کند |

## پشتیبان‌گیری

از مسیر تنظیمات برنامه: خروجی JSON (با checksum)، خروجی CSV، بازگردانی (فقط رکوردهای گم‌شده؛ بازنویسی نمی‌کند) و تاریخچه‌ی خروجی‌ها. فایل پشتیبان شامل گذرواژه یا لاگ حساس نیست.

## تصمیم‌های مستند فنی (منطبق با قاعده «جایگزین فنی مستند»)

1. SQLite/Turso از Decimal پشتیبانی نمی‌کند → مبالغ به‌صورت عدد صحیح (واحد خرد ارز) ذخیره می‌شوند؛ ماژول مالی در V4.
2. SQLite enum ندارد → وضعیت‌ها String و در مرز API با Zod اعتبارسنجی می‌شوند.
3. Rate limiter حافظه‌ای per-instance است — برای تک‌کاربر کافی؛ برای SaaS با Durable Object جایگزین شود.
4. امتیازدهی V1 کاملاً دستی و قطعی است؛ تحلیل معنایی AI فقط در V5 (هرگز به‌عنوان مدرک).
5. امتیازدهی v2 قطعی و قابل‌توضیح است؛ پیشنهاد امتیاز یا استخراج پروفایل توسط AI فقط «پیشنهاد قابل ویرایش» است و در دفتر منبع‌شناسی (fieldSources) ثبت می‌شود که چه چیزی تأیید کاربر را دارد.
6. مهاجرت امتیازدهی v1→v2 حفظ داده‌است: معیارهای قدیمی به ستون‌های جدید کپی شدند؛ «شدت مسئله» و «مزیت رقابتی» که در v1 ارزیابی نشده بودند neutral 50 + پرچم نامشخص گرفتند (هرگز به‌عنوان قضاوت واقعی نمایش داده نمی‌شوند).
7. E2E مرورگری در محیط ساخت با agent-browser راستی‌آزمایی شد و جریان پذیرش کامل (۴۰ چک: ریاضیات v2، کیسه‌بندی، رادار فرصت‌ها، جداسازی شش‌گانه مالی، شناسه‌محور بودن، نشست، هدرهای امنیتی) به‌صورت سطح API روی بیلد production اجرا و ۴۰/۴۰ پاس شد.
8. رادار فرصت‌ها عمداً فقط دستی است: سرویس جست‌وجوی وب در این نسخه وجود ندارد و افزودنش بدون سرویس واقعی یعنی جعل منبع — انجام نشد.
9. منبع‌شناسی ۷تگهٔ میدان‌ها با متادیتا و نسخهٔ تغییر + آداپتور ارائه‌دهندهٔ AI (Secret-محور) + محافظ تزریق پرامپت + مرور هفتگی و حافظهٔ تصمیم در گزارش‌ها اضافه شد؛ ۱۹۵ تست (واحد + یکپارچه) سبز است.

## Troubleshooting

- «DATABASE_AUTH_TOKEN is required…» → آدرس Turso داده‌اید ولی توکن تنظیم نشده؛ `wrangler secret put` را اجرا کنید.
- «AUTH_SECRET is required in production» → بدون `AUTH_SECRET` در NODE_ENV=production نشست امضا نمی‌شود؛ عمداً است.
- خطای «PRIMARY_ACTIVE_EXISTS» هنگام فعال‌سازی → دروازه‌بان است؛ تغییر پروژه اصلی نیازمند تأیید صریح است (دیالوگ تأیید در UI).
- ورودی‌های زمان؟ فقط از پایان جلسه تمرکز یا ثبت دستی در صفحه وظایف ساخته می‌شوند؛ هر دو در Audit ثبت می‌شوند.

---

# FocusOS (English summary)

FocusOS is a Persian/RTL personal execution system: idea capture → weighted 6-criteria scoring → project selection with an anti-scatter gatekeeper (one active project) → milestones/tasks with acceptance criteria → server-side focus sessions with real time tracking → independent execution/validation/finance indicators → audited backup/restore.

- **Stack:** Next.js 16, React 19, TypeScript strict, Tailwind 4 + shadcn/ui, Prisma 6 + LibSQL driver adapter (local file / Turso), HMAC cookie sessions + PBKDF2 (WebCrypto), Cloudflare Workers via OpenNext.
- **Local dev:** `bun install && bunx prisma migrate dev && bun run dev`
- **Tests:** `bun run typecheck && bun run lint && bun run test`
- **Deploy:** see the Cloudflare section above; secrets only via `wrangler secret put` or GitHub Actions secrets.
- **Data model:** 28 Prisma models (User, UserSettings+Profile, Idea+provenance, IdeaScore v2 (8 criteria + 3 independent scores), Project, Goals/Milestones/Phases/Deliverables, Task+Dependency+Checklist, TimeEntry, FocusSession, DailyPlan(+Items), Evidence, Experiment, Risk, FinancialTransaction(+kind), Decision, Opportunity, AIRequest/AIUsage, AuditLog, BackupRecord, Integration, WeeklyReview).
- **Money:** integers in minor currency units (SQLite has no Decimal) — finance UI is live (`/finance`), strict six-way separation (potential / estimated / received / pending / actual expenses / net profit).
- **Scoring v2:** 8 weighted criteria (20/15/15/15/10/10/10/5) + three independent scores (attractiveness / profile-fit / evidence) + deterministic buckets; legacy 6-key payloads still accepted and mapped.
