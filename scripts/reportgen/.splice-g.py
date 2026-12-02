#!/usr/bin/env python3
"""Splice gen_phase_g_report.js: machinery from gen_phase_f_report.js + phase-G body."""
src = open("scripts/reportgen/gen_phase_f_report.js", encoding="utf-8").read()
lines = src.split("\n")
head = "\n".join(lines[:271])      # before the BODY CONTENT marker: helpers + cover machinery
docpart = "\n".join(lines[404:])   # DOCUMENT section onward

body = open("scripts/reportgen/.phase-g-body.js", encoding="utf-8").read()

repl = [
    ('title: "گزارش تحویل فاز F — FocusOS"', 'title: "گزارش تحویل فاز G — FocusOS"'),
    ('subtitle: "صفحه\u200cبندی واقعی هر ۹ فهرست اصلی با سازگاری عقب\u200cسوی کامل — پیمایش صادقانه، ناوبر RTL و شواهد عملیاتی ریشه\u200cیابی\u200cشده"',
     'subtitle: "محدودکنندهٔ نرخ پایدار Turso با فرود امن، ناوبر و آمار صادقانه روی پنج فهرست باقی‌مانده، و کشف/اصلاح جعل‌پذیری X-Forwarded-For — با شواهد زندهٔ enforcement"'),
    ('englishLabel: "PHASE F - DELIVERY REPORT"', 'englishLabel: "PHASE G - DELIVERY REPORT"'),
    ('"مخزن: github.com/hamidkhobee1-crypto/focusos — استقرار d67e382 روی origin/main"',
     '"مخزن: github.com/hamidkhobee1-crypto/focusos — HEAD 54e01a2 روی origin/main (پنج کامیت فاز G)"'),
    ('"نسخهٔ عملیاتی: استقرار run 46892133451 روی Cloudflare Workers — بدون تغییر schema (migration بدون تغییر)"',
     '"نسخهٔ عملیاتی: استقرار run 46921337390 روی Cloudflare Workers — مهاجرت افزودنی 20261202120000_durable_rate_limit"'),
    ('"نتیجه: انجام‌شده — ۲۸۸/۲۸۸ تست، شواهد زندهٔ صفحه‌بندی سبز، E2E عملیاتی ۵۶/۵۸ با ریشه‌یابی کامل رویدادها"',
     '"نتیجه: انجام‌شده — ۳۰۴/۳۰۴ تست در ۳۰ فایل، اثبات زندهٔ enforcement با 429 دقیقاً در نهمین ثبت‌نام، واقعهٔ 1101 ریشه‌یابی‌شده"'),
    ('FocusOS — گزارش تحویل فاز F', 'FocusOS — گزارش تحویل فاز G'),
    ('FocusOS-Phase-F-Delivery-Report.docx', 'FocusOS-Phase-G-Delivery-Report.docx'),
    ('footerLeft: "Phase F Delivery Report"', 'footerLeft: "Phase G Delivery Report"'),
]
for a, b in repl:
    assert a in docpart, f"NOT FOUND in docpart: {a[:60]}"
    docpart = docpart.replace(a, b)

out = head + "\n" + body + "\n" + docpart
open("scripts/reportgen/gen_phase_g_report.js", "w", encoding="utf-8").write(out)
print("gen_phase_g_report.js written:", len(out), "chars")
