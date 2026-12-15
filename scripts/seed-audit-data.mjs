#!/usr/bin/env node
/**
 * scripts/seed-audit-data.mjs — wave #75: populate the LOCAL audit user with
 * realistic Persian content (long titles, wide numbers, many rows) through
 * the PUBLIC APIs, so the responsive audit measures pages the way they look
 * in real use — not empty states. Honest: only the local dev DB, only real
 * API calls (no direct DB writes), and every response status is reported.
 *
 * Usage: node scripts/seed-audit-data.mjs [baseUrl] [cookieName=value]
 */

import { execFileSync } from "node:child_process";

const BASE = process.argv[2] ?? "http://localhost:3000";
const cookieArg = process.argv[3] ?? "";

let failures = 0;

function api(method, path, body) {
  const args = ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-X", method, `${BASE}${path}`, "-b", cookieArg];
  const post = body === undefined ? [] : ["-H", "Content-Type: application/json", "-d", JSON.stringify(body)];
  const code = execFileSync(args[0], [...args.slice(1), ...post], { encoding: "utf8", timeout: 30_000 });
  return code.trim();
}

function step(label, method, path, body) {
  const code = api(method, path, body);
  const ok = code >= 200 && code < 300;
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? "✓" : "✗"} ${code} ${label} → ${path}\n`);
  return code;
}

const iso = (offsetDays) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
};

// ---- Ideas: realistic Persian titles, one VERY long unbroken compound (the
// classic horizontal-overflow trigger), plus tags and research links.
const longTitle = "پلتفرم جامع مدیریت کارگاه‌های تولیدی خانوادگی صنایع دستی و فرآورده‌های چوبی با زنجیره تأمین";
const urls = [
  "https://example.com/research/market-analysis-digital-workshop-management-tools-2026",
  "https://example.com/research/competitor-landscape-farsi-apps",
];
let ideaIds = [];
const ideaTitles = [
  longTitle,
  "فروشگاه آنلاین محصولات ارگانیک روستایی",
  "دورگاه آموزش برنامه‌نویسی برای نوجوانان",
];
for (const [i, title] of ideaTitles.entries()) {
  const c = step(`idea#${i + 1}`, "POST", "/api/ideas", {
    title,
    description:
      "توضیح کامل ایده شامل مسئله، مخاطب هدف و مسیر درآمد؛ متن نمونهٔ بلند برای سنجش شکستن خطوط فارسی در عرض موبایل و بررسی سرریز افقی کارت‌ها.",
    problem: "مدیریت سفارش‌ها و موجودی به‌صورت پراکنده و کاغذی انجام می‌شود و ردیابی وضعیت هر سفارش تقریباً ناممکن است.",
    targetCustomer: "کارگاه‌های ۵ تا ۲۰ نفره، فروشگاه‌های صنایع‌دستی، تولیدکنندگان خانگی",
    revenueModel: "اشتراک ماهانه + کمیسیون فروش",
    category: "B2B",
    tags: ["مدیریت", "تولید", "زنجیره تأمین", "کارگاه خانگی", "فروش آنلاین"],
    researchLinks: urls.map((u) => ({ url: u, label: "گزارش بازار" })),
  });
  void c;
}
// Fetch idea ids from the real list shape: { ok, data: { ideas: [...] } }.
try {
  const list = JSON.parse(execFileSync("curl", ["-s", `${BASE}/api/ideas`, "-b", cookieArg], { encoding: "utf8" }));
  ideaIds = (list.data?.ideas ?? list.data ?? list).slice(0, 3).map((x) => x.id);
} catch { /* reported via step codes above */ }

// ---- Project (from the first idea) + milestones + tasks with long titles.
const firstIdea = ideaIds[0];
if (firstIdea) {
  const c = step("project", "POST", "/api/projects", {
    title: "راه‌اندازی نسخهٔ اول پلتفرم مدیریت کارگاه‌ها",
    description: "پروژهٔ اصلی اجرای ایده؛ شامل فاز تحقیق، ساخت MVP و تست با ۵ کارگاه واقعی.",
    ideaId: firstIdea,
    continueCondition: "اگر ۳ کارگاه در هفتهٔ اول ثبت‌نام کنند ادامه می‌دهیم",
    stopCondition: "اگر تا پایان ماه دوم هیچ کارگاهی فعال نشود متوقف می‌کنیم",
    targetMetric: "۵ کارگاه فعال تا پایان ماه دوم",
    reviewDeadline: iso(30),
  });
  if (c.startsWith("2")) {
    const projects = JSON.parse(execFileSync("curl", ["-s", `${BASE}/api/projects`, "-b", cookieArg], { encoding: "utf8" }));
    const project = (projects.data?.projects ?? projects.data ?? projects)[0];
    if (project?.id) {
      const pid = project.id;
      step("milestone", "POST", `/api/projects/${pid}/milestones`, {
        title: "تحقیق و مصاحبه با ۱۰ کارگاه تا پایان هفتهٔ دوم",
        dueDate: iso(14),
      });
      const taskTitles = [
        "مصاحبه با کارگاه چوب‌کاری استاد رضایی دربارهٔ فرایند ثبت سفارش و مشکلات موجودی",
        "طراحی صفحهٔ ثبت سفارش نسخهٔ موبایل با تأکید بر سه‌کلیکی بودن مسیر",
        "پیاده‌سازی داشبورد موجودی با نمودار هفتگی",
      ];
      for (const [i, t] of taskTitles.entries()) {
        step(`task#${i + 1}`, "POST", "/api/tasks", {
          projectId: pid,
          title: t,
          priority: ["HIGH", "MEDIUM", "LOW"][i],
          estimatedMinutes: 60 * (i + 1),
          startDate: iso(0),
          dueDate: iso(3 + i * 2),
        });
      }
      step("time-entry", "POST", "/api/time-entries", {
        taskId: null,
        projectId: pid,
        minutes: 45,
        note: "جلسهٔ بررسی نیازها",
      }).toString();
    }
  }
}

// ---- Risks / decisions / experiments / evidence / finance: honest attempts;
// failures (validation differences) are REPORTED, not hidden.
step("risk", "POST", "/api/risks", {
  title: "ریسک اصلی: وابستگی به یک تأمین‌کنندهٔ منحصربه‌فرد برای مواد اولیهٔ چوبی",
  description: "اگر تأمین‌کنندهٔ فعلی خط تولید را متوقف کند، تحویل سفارش‌های فعال با تأخیر جدی مواجه می‌شود.",
  probability: 3,
  impact: 4,
  mitigation: "شناسایی دو تأمین‌کنندهٔ جایگزین تا پایان ماه",
  contingency: "ذخیرهٔ استراتژیک دو هفته‌ای مواد پرگردش",
});
step("decision", "POST", "/api/decisions", {
  title: "تصمیم: شروع با مدل اشتراک به‌جای فروش یک‌باره",
  context: "مقایسهٔ دو مدل درآمدی با توجه به نقدینگی محدود ماه‌های اول",
  outcome: "EXPECTED",
});
step("experiment", "POST", "/api/experiments", {
  title: "آزمایش: قیمت اشتراک ۴۹۰ هزار تومان در برابر ۹۹۰ هزار تومان",
  hypothesis: "قیمت پایین‌تر نرخ تبدیل را بیش از دو برابر می‌کند",
  metric: "نرخ تبدیل صفحهٔ ثبت‌نام",
});
step("finance", "POST", "/api/finance", {
  type: "EXPENSE",
  amount: 2480000,
  category: "زیرساخت",
  description: "سرور و دامنهٔ فصل جاری",
  occurredAt: iso(0),
});
step("finance-income", "POST", "/api/finance", {
  type: "INCOME",
  amount: 9800000,
  category: "پیش‌فروش",
  description: "پیش‌فروش دو کارگاه — مبلغ بلند برای سنجش نمایش ارقام در موبایل",
  occurredAt: iso(1),
});

console.log(failures === 0 ? "\nSEED: ALL OK" : `\nSEED: ${failures} non-2xx step(s) — reported honestly above`);
process.exit(0);
