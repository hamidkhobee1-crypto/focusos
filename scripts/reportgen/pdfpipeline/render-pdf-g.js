// FocusOS — Phase G PDF renderer (Chromium print, deterministic).
// Consumes the SAME generator source as the docx via the docx-stub model:
//   .tmp/g-model.json     — body elements (Paragraph/Table models)
//   .tmp/cover-config-g.json— buildCoverR1 config (title/subtitle/meta/palette)
// Output: download/FocusOS-Phase-G-Delivery-Report.pdf (cover + body merged)
const fs = require("fs");
const path = require("path");

const PP = __dirname;                                  // scripts/reportgen/pdfpipeline
const TMP = path.join(PP, ".tmp");
const FONTS = "/home/z/my-project/src/app/fonts";
const OUT = "/home/z/my-project/download/FocusOS-Phase-G-Delivery-Report.pdf";

const model = JSON.parse(fs.readFileSync(path.join(TMP, "g-model.json"), "utf8"));
const cover = JSON.parse(fs.readFileSync(path.join(TMP, "cover-config-g.json"), "utf8"));
const bodyEls = model.sections[model.sections.length - 1].children;
const C = cover.palette;

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function runsToHtml(children) {
  return (children || []).map(r => {
    const t = esc(r.text);
    return r.bold ? `<b>${t}</b>` : t;
  }).join("");
}

function elToHtml(el) {
  if (el.o && el.o.rows) {
    // Table model: rows[0] is the header row (tableHeader:true in generator)
    const rows = el.o.rows || [];
    const widths = rows[0]?.cells?.map(c => c.o?.width?.size) ?? [];
    const cellText = (c) => (c.o?.children || []).map(p => runsToHtml(p.o?.children)).join(" ");
    const head = rows[0].cells.map((c, i) =>
      `<th${widths[i] ? ` style="width:${widths[i]}%"` : ""}>${cellText(c)}</th>`).join("");
    const bodyRows = rows.slice(1).map(r =>
      `<tr>${r.cells.map(c => `<td>${cellText(c)}</td>`).join("")}</tr>`).join("\n");
    return `<table>\n<thead><tr>${head}</tr></thead>\n<tbody>${bodyRows}</tbody>\n</table>`;
  }
  const o = el.o || {};
  const text = runsToHtml(o.children);
  if (o.heading === "HEADING_1") return `<h1>${text}</h1>`;
  if (o.heading === "HEADING_2") return `<h2>${text}</h2>`;
  if (o.bullet) return `<li>${text}</li>`;
  if (o.keepNext) return `<p class="tblcap">${text}</p>`;
  return `<p>${text}</p>`;
}

// group consecutive <li> into <ul>
function bodyToHtml(els) {
  const out = [];
  let lis = [];
  const flush = () => { if (lis.length) { out.push(`<ul>${lis.join("\n")}</ul>`); lis = []; } };
  for (const el of els) {
    const h = elToHtml(el);
    if (h.startsWith("<li>")) lis.push(h);
    else { flush(); out.push(h); }
  }
  flush();
  return out.join("\n");
}

const fontFace = (w, file) =>
  `@font-face{font-family:'Vazirmatn';src:url('file://${FONTS}/${file}') format('woff2');font-weight:${w};font-style:normal;}`;

const coverHtml = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<style>
${fontFace(400, "Vazirmatn-Regular.woff2")}${fontFace(600, "Vazirmatn-SemiBold.woff2")}${fontFace(700, "Vazirmatn-Bold.woff2")}
html,body{margin:0;padding:0}
body{font-family:'Vazirmatn',sans-serif}
.cover{width:210mm;height:297mm;background:#${C.bg};box-sizing:border-box;padding:30mm 22mm 22mm;display:flex;flex-direction:column}
.enlabel{direction:ltr;text-align:left;color:#${C.accent};font-size:9.5pt;letter-spacing:5px;border-bottom:1px solid #${C.accent};padding-bottom:10px}
.title{color:#${C.titleColor};font-size:30pt;font-weight:700;text-align:right;line-height:1.4;margin-top:16mm}
.subtitle{color:#${C.subtitleColor};font-size:12pt;text-align:right;line-height:1.5;margin-top:8mm}
.meta{margin-top:14mm}
.meta div{color:#${C.metaColor};font-size:10.5pt;line-height:1.45;border-right:2.5px solid #${C.accent};padding-right:10px;margin-bottom:3.2mm}
.coverfooter{margin-top:auto;border-top:1px solid #${C.accent};padding-top:9px;display:flex;justify-content:space-between;align-items:baseline}
.coverfooter .fa{color:#${C.footerColor};font-size:8.5pt}
.coverfooter .en{color:#${C.footerColor};font-size:8.5pt;direction:ltr}
</style></head><body>
<div class="cover">
  <div class="enlabel">${esc((cover.englishLabel || "").split("").join(" "))}</div>
  <div class="title">${esc(cover.title)}</div>
  <div class="subtitle">${esc(cover.subtitle || "")}</div>
  <div class="meta">${(cover.metaLines || []).map(l => `<div>${esc(l)}</div>`).join("\n")}</div>
  <div class="coverfooter"><span class="fa">${esc(cover.footerRight || "")}</span><span class="en">${esc(cover.footerLeft || "")}</span></div>
</div>
</body></html>`;

const bodyHtml = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<style>
${fontFace(400, "Vazirmatn-Regular.woff2")}${fontFace(600, "Vazirmatn-SemiBold.woff2")}${fontFace(700, "Vazirmatn-Bold.woff2")}
html,body{margin:0;padding:0}
body{font-family:'Vazirmatn',sans-serif;font-size:12pt;color:#${C.body};line-height:1.3}
h1{font-size:15pt;font-weight:700;color:#${C.primary};text-align:right;margin:17pt 0 8pt;line-height:1.35;page-break-after:avoid}
h2{font-size:13pt;font-weight:700;color:#${C.primary};text-align:right;margin:12pt 0 6pt;page-break-after:avoid}
p{margin:0 0 7.5pt;text-align:justify}
.tblcap{font-size:10.5pt;font-weight:700;color:#${C.secondary};text-align:right;margin:7pt 0 4pt;page-break-after:avoid}
ul{margin:0 0 8pt;padding-right:22px}
li{margin-bottom:4.5pt;text-align:right}
table{width:100%;border-collapse:collapse;direction:rtl;margin:2pt 0 12pt;page-break-inside:auto}
thead th{background:#${C.tableHeadFill};color:#${C.tableHeadText};font-weight:700;font-size:10.5pt;text-align:center;padding:6px 8px;border-top:1px solid #9AA6A2;border-bottom:1px solid #D0D8D4}
tbody td{font-size:10.5pt;text-align:right;padding:6px 8px;border-bottom:1px solid #D0D8D4;page-break-inside:avoid}
tbody tr:last-child td{border-bottom:none}
table{border-bottom:1px solid #9AA6A2}
</style></head><body>
<section class="content">
${bodyToHtml(bodyEls)}
</section>
</body></html>`;

fs.writeFileSync(path.join(TMP, "cover.html"), coverHtml);
fs.writeFileSync(path.join(TMP, "body.html"), bodyHtml);

// header/footer templates need a self-contained font (data URI) — the template
// context does not inherit the page's @font-face
const faFont64 = fs.readFileSync(path.join(FONTS, "Vazirmatn-Regular.woff2")).toString("base64");
const hfFont = `@font-face{font-family:'V';src:url(data:font/woff2;base64,${faFont64}) format('woff2')}`;

const headerTemplate = `<style>${hfFont}</style>
<div style="width:100%;box-sizing:border-box;padding:0 30mm 0 25mm;font-family:'V',sans-serif;font-size:9px;color:#808080;text-align:right;direction:rtl;border-bottom:0.5pt solid #C9D4CE;padding-bottom:3pt;">FocusOS — گزارش تحویل فاز G</div>`;
const footerTemplate = `<style>${hfFont}</style>
<div style="width:100%;font-family:'V',sans-serif;font-size:9px;color:#808080;text-align:center;">
<span class="pageNumber"></span> / <span class="totalPages"></span></div>`;

(async () => {
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  try {
    const coverPath = path.join(TMP, "cover.pdf");
    const bodyPath = path.join(TMP, "body.pdf");
    {
      const page = await browser.newPage();
      await page.goto("file://" + path.join(TMP, "cover.html"), { waitUntil: "networkidle" });
      await page.pdf({ path: coverPath, format: "A4", printBackground: true,
        margin: { top: "0", bottom: "0", left: "0", right: "0" } });
      await page.close();
    }
    {
      const page = await browser.newPage();
      await page.goto("file://" + path.join(TMP, "body.html"), { waitUntil: "networkidle" });
      await page.pdf({ path: bodyPath, format: "A4", printBackground: true,
        margin: { top: "25mm", bottom: "22mm", left: "25mm", right: "30mm" },
        displayHeaderFooter: true, headerTemplate, footerTemplate });
      await page.close();
    }
    await browser.close();
    console.log("cover.pdf + body.pdf written");
    // Phase G: merge cover + body into the final deliverable PDF (inside the
    // async flow so the chromium render is guaranteed complete first).
    const { execSync } = require("child_process");
    execSync(`python3 -c "
from pypdf import PdfWriter
w = PdfWriter()
w.append('${TMP}/cover.pdf')
w.append('${TMP}/body.pdf')
with open('${OUT}', 'wb') as f:
    w.write(f)
print('merged ->', '${OUT}')
"`, { stdio: "inherit" });
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
})();
