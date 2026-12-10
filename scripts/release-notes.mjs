#!/usr/bin/env node
/**
 * release-notes.mjs — تولید یادداشت ریلیز از تاریخچهٔ واقعی گیت (بدون هیچ محتوای جعلی).
 *
 * استفاده:
 *   node scripts/release-notes.mjs <tag> [--prev <prev-tag>]
 *
 * خروجی: Markdown روی stdout (workflow آن را در RELEASE_NOTES.md می‌ریزد).
 *
 * قرارداد صداقت:
 *   - هر خط از پیام‌های کامیتِ واقعیِ رِنج تگ استخراج می‌شود؛ هیچ موردی دستی
 *     افزوده یا حذف نمی‌شود.
 *   - URL مخزن هرگز با توکن چاپ نمی‌شود (فقط owner/repo استخراج می‌شود).
 *   - بیش از ۴۰ کامیت → حالت فشرده: شمارش به تفکیک نوع + مهم‌ترین‌ها +
 *     لینک تاریخچهٔ کامل (تاریخچهٔ غول‌پیکر در یادداشت ریلیز جا نمی‌شود).
 */
import { execFileSync } from "node:child_process";

function die(msg, code = 2) {
  console.error(`release-notes: ${msg}`);
  process.exit(code);
}

const argv = process.argv.slice(2);
const tag = argv[0];
if (!tag || tag.startsWith("-")) {
  die("usage: node scripts/release-notes.mjs <tag> [--prev <prev-tag>]");
}
const prevIdx = argv.indexOf("--prev");
const prev = prevIdx !== -1 ? argv[prevIdx + 1] : null;

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

const range = prev ? `${prev}..${tag}` : tag;
const subjects = git(["log", range, "--format=%s"])
  .split("\n")
  .filter(Boolean);
if (subjects.length === 0) die(`no commits found in range: ${range}`);

const head = git(["log", "-1", tag, "--format=%h %cI"]);
const [shortSha, committedAt] = head.split(" ");
const date = committedAt ? committedAt.slice(0, 10) : "";

// گروه‌بندی بر پایهٔ پیشوند conventional commit
const LABELS = {
  feat: "افزوده‌ها",
  fix: "اصلاحات",
  perf: "کارایی",
  refactor: "بازآرایی",
  test: "تست",
  docs: "مستندسازی",
  build: "بیلد",
  ci: "CI و زیرساخت",
  chore: "نگه‌داشت",
  other: "سایر",
};
const ORDER = [
  "feat",
  "fix",
  "perf",
  "refactor",
  "test",
  "docs",
  "build",
  "ci",
  "chore",
  "other",
];

function typeOf(subject) {
  const m = subject.match(/^([a-zA-Z]+)(\([^)]*\))?!?:/);
  if (!m) return "other";
  const t = m[1].toLowerCase();
  return LABELS[t] ? t : "other";
}

const groups = new Map();
for (const s of subjects) {
  const t = typeOf(s);
  if (!groups.has(t)) groups.set(t, []);
  groups.get(t).push(s);
}

// owner/repo — توکن هرگز بیرون نمی‌رود؛ در Actions از GITHUB_REPOSITORY استفاده می‌شود
const repo =
  process.env.GITHUB_REPOSITORY ||
  (() => {
    const url = git(["remote", "get-url", "origin"]);
    const noAuth = url.includes("@") ? url.slice(url.lastIndexOf("@") + 1) : url;
    const m = noAuth.match(/github\.com[/:](.+?)(?:\.git)?\/?$/);
    return m ? m[1] : null;
  })();

const total = subjects.length;
const COMPACT = total > 40;

const lines = [];
lines.push(`# FocusOS ${tag}`);
lines.push("");
lines.push(
  `- **تگ:** \`${tag}\`  ·  **کامیت تأییدشده:** \`${shortSha}\`  ·  **تاریخ (UTC):** ${date}`,
);
if (!prev) {
  lines.push(
    "- **نخستین ریلیز تگ‌گذاری‌شدهٔ مخزن** — نسخه‌گذاری از این پس با تگ‌های `v*` و workflow ریلیز خودکار ادامه دارد.",
  );
}
lines.push("");
lines.push(
  "> هر خط زیر مستقیماً از پیام‌های کامیتِ همین تگ استخراج شده است؛ هیچ موردی دستی افزوده یا حذف نشده.",
);
lines.push("");

if (COMPACT) {
  lines.push(`## خلاصهٔ تغییرات (${total} کامیت از آغاز مخزن)`);
  lines.push("");
  for (const t of ORDER) {
    const items = groups.get(t);
    if (items?.length) lines.push(`- **${LABELS[t]}:** ${items.length}`);
  }
  lines.push("");
  lines.push("## مهم‌ترین افزوده‌ها و اصلاحات");
  lines.push("");
  for (const t of ["feat", "fix"]) {
    const items = (groups.get(t) || []).slice(-12); // ۱۲ مورد اخیر
    if (!items.length) continue;
    lines.push(`**${LABELS[t]} (۱۲ مورد اخیر):**`);
    lines.push("");
    for (const s of items) lines.push(`- ${s}`);
    lines.push("");
  }
  if (repo) {
    lines.push(`**تاریخچهٔ کامل:** https://github.com/${repo}/commits/${tag}`);
    lines.push("");
  }
} else {
  lines.push(`## تغییرات (${total} کامیت)`);
  lines.push("");
  for (const t of ORDER) {
    const items = groups.get(t);
    if (!items?.length) continue;
    lines.push(`### ${LABELS[t]}`);
    lines.push("");
    for (const s of items) lines.push(`- ${s}`);
    lines.push("");
  }
  if (repo && prev) {
    lines.push(
      `**مقایسهٔ کامل:** https://github.com/${repo}/compare/${prev}...${tag}`,
    );
    lines.push("");
  }
}

console.log(lines.join("\n").trimEnd() + "\n");
