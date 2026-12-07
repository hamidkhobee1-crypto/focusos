#!/usr/bin/env python3
"""حسابرسی پوشش راهنمای صوتی — قرارداد بنیادین FocusOS.

بررسی‌ها:
  1. هر صفحهٔ داشبورد یا voiceClip به PageHeader می‌دهد یا VoiceGuide مستقیم دارد.
  2. هر فایل حاوی <Dialog (یا Sheet/AlertDialog) که فرم است باید VoiceGuide در همان فایل داشته باشد.
  3. هر کلیپ ثبت‌شده باید MP3 روی دیسک و ترنسکریپت داشته باشد (هم‌پوشانی با تست قفل‌شده).
"""
import re, glob, os, sys

ROOT = "/home/z/my-project"
fail = []

# --- 1: page-level guides ---
pages = sorted(glob.glob(f"{ROOT}/src/app/**/*.tsx", recursive=True))
for f in pages:
    src = open(f, encoding="utf-8").read()
    if "/page.tsx" not in f:
        # راهنمای صوتی متعلق به صفحه‌ها است؛ layout فقط میزبان CaptionBar سراسری است
        continue
    is_auth = "/(auth)/" in f
    has_header_clip = "voiceClip=" in src
    has_direct = "VoiceGuide" in src
    is_dashboard = "/(dashboard)/" in f
    if is_dashboard and not (has_header_clip or has_direct):
        fail.append(f"PAGE-NO-GUIDE: {os.path.relpath(f, ROOT)}")
    if is_auth and not has_direct:
        fail.append(f"AUTH-NO-GUIDE: {os.path.relpath(f, ROOT)}")

# --- 2: dialogs with forms must carry a guide in the same file ---
dialog_files = []
for f in glob.glob(f"{ROOT}/src/**/*.tsx", recursive=True):
    if f"{ROOT}/src/components/ui/" in f + "/":
        # کیت shadcn/ui فقط primitives است — دیالوگ فرم واقعی اینجا ساخته نمی‌شود
        # (Sheet در sidebar.tsx فقط کشوی ناوبری است، نه فرم)
        continue
    src = open(f, encoding="utf-8").read()
    if re.search(r"<(Dialog|Sheet|AlertDialog)\b", src):
        dialog_files.append((f, src))
print(f"فایل‌های دارای دیالوگ: {len(dialog_files)}")
for f, src in dialog_files:
    rel = os.path.relpath(f, ROOT)
    # layout/no-form dialogs (e.g. confirm dialogs?) — only flag files that ALSO have form inputs
    has_form_input = re.search(r"<(Input|Textarea|Select\b|Checkbox\b|CalendarPicker|DateField)", src)
    has_guide = "VoiceGuide" in src
    if has_form_input and not has_guide:
        fail.append(f"DIALOG-FORM-NO-GUIDE: {rel}")

# --- 3: clips registry vs disk vs transcripts ---
clips_src = open(f"{ROOT}/src/lib/voice-guide-clips.ts", encoding="utf-8").read()
clips = re.findall(r'"([a-z-]+)"', clips_src.split("VOICE_GUIDE_CLIPS")[1])
tr_src = open(f"{ROOT}/src/lib/voice-guide-transcripts.ts", encoding="utf-8").read()
for c in clips:
    mp3 = f"{ROOT}/public/audio/guides/{c}.mp3"
    if not os.path.exists(mp3) or os.path.getsize(mp3) < 5000:
        fail.append(f"CLIP-MP3-MISSING: {c}")
    if f'"{c}"' not in tr_src:
        fail.append(f"CLIP-TRANSCRIPT-MISSING: {c}")

print(f"کلیپ‌های ثبت‌شده: {len(clips)}")
if fail:
    print("FAILURES:")
    for x in fail:
        print(" -", x)
    sys.exit(1)
print("همهٔ بررسی‌ها سبز — پوشش راهنمای صوتی کامل است.")
