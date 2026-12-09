"use client";

/**
 * Print-to-PDF helper (decision #40) — every assistant surface (floating
 * widget + per-section insight dialog) can hand the user a clean Persian
 * PDF of its content. Implemented with the browser's own print pipeline:
 * a styled RTL window is opened, the content is written, and the print
 * dialog is invoked — «Save as PDF» is the browser's native destination.
 * Honest and dependency-free: no server-side PDF fabrication, and the
 * header explicitly marks the document as a FocusOS advisory export.
 */

export interface PrintSection {
  heading: string;
  /** Pre-escaped HTML for this section (caller escapes user text). */
  html: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Convert plain text (possibly with newlines) into paragraphs. */
export function textToParagraphs(text: string): string {
  return text
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${escapeHtml(p.trim())}</p>`)
    .join("");
}

/** Render one section's plain-text list (lines starting with anything) as bullets. */
export function textToBullets(items: readonly string[]): string {
  return `<ul>${items
    .map((x) => `<li>${escapeHtml(x)}</li>`)
    .join("")}</ul>`;
}

export function printFocusOsPdf(title: string, sections: PrintSection[]): void {
  const now = new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());

  const body = sections
    .map(
      (s) => `
      <section>
        <h2>${escapeHtml(s.heading)}</h2>
        ${s.html}
      </section>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Vazirmatn", "Segoe UI", Tahoma, "Iranian Sans", sans-serif;
    color: #1e2430; line-height: 1.9; margin: 0; padding: 24px;
  }
  header { border-bottom: 3px solid #4f46e5; padding-bottom: 12px; margin-bottom: 20px; }
  header h1 { margin: 0 0 6px; font-size: 20px; color: #312e81; }
  header p { margin: 0; font-size: 12px; color: #6b7280; }
  section { margin-bottom: 22px; page-break-inside: avoid; }
  h2 {
    font-size: 15px; color: #4f46e5; margin: 0 0 10px;
    padding-inline-start: 10px; border-inline-start: 4px solid #4f46e5;
  }
  p { margin: 0 0 10px; font-size: 13px; text-align: justify; }
  ul, ol { margin: 0 0 10px; padding-inline-start: 22px; }
  li { font-size: 13px; margin-bottom: 6px; }
  .note {
    background: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 8px;
    padding: 10px 14px; font-size: 11.5px; color: #4c1d95; margin-top: 26px;
  }
  footer { margin-top: 24px; font-size: 10.5px; color: #9ca3af; text-align: center; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}</h1>
    <p>FocusOS — خروجی مشورتی دستیار هوشمند · ${escapeHtml(now)}</p>
  </header>
  ${body}
  <p class="note">
    این خروجی مشورتی است و مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شود؛ تصمیم نهایی همیشه با تأیید خودِ کاربر است.
  </p>
  <footer>FocusOS · از ایده تا نتیجه واقعی</footer>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) {
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
