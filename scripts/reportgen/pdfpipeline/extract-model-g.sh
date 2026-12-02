#!/usr/bin/env bash
# Extract the Phase G report content model by running the REAL generator
# (gen_phase_g_report.js) against the docx stub module.
# - buildCoverR1 is patched in a COPY to dump its config as JSON (cover texts).
# - The docx output path is redirected so nothing overwrites the real docx.
# Output: pdfpipeline/.tmp/g-model.json + cover-config-g.json
set -euo pipefail
RG="$(cd "$(dirname "$0")/.." && pwd)"   # scripts/reportgen
PP="$RG/pdfpipeline"
TMP="$PP/.tmp"
mkdir -p "$TMP"

# 1) patched copy of the generator
python3 - "$RG" "$TMP" <<'EOF'
import sys
rg, tmp = sys.argv[1], sys.argv[2]
src = open(f"{rg}/gen_phase_g_report.js").read()
src = src.replace(
    "function buildCoverR1(config) {",
    "function buildCoverR1(config) {\n  require('fs').writeFileSync(process.env.COVER_CFG, JSON.stringify(config, null, 1));",
    1)
src = src.replace(
    'const out = "/home/z/my-project/download/FocusOS-Phase-G-Delivery-Report.docx";',
    'const out = process.env.STUB_OUT;', 1)
open(f"{tmp}/gen-g-stub.js", "w").write(src)
print("patched copy written")
EOF

# 2) shadow the real docx: stub must sit closer in the walk-up chain than
#    scripts/reportgen/node_modules, i.e. at pdfpipeline/node_modules/docx
mkdir -p "$PP/node_modules"
rm -rf "$PP/node_modules/docx"
cp -r "$PP/docx-stub" "$PP/node_modules/docx"

# 3) run it (stub resolved via parent-dir walk-up before reportgen/node_modules)
export COVER_CFG="$TMP/cover-config-g.json"
export STUB_OUT="$TMP/g-ignored.docx"
export MODEL_OUT="$TMP/g-model.json"
node "$TMP/gen-g-stub.js"

# 4) sanity checks
node - "$TMP" <<'EOF'
const fs = require("fs");
const tmp = process.argv[2] || "/home/z/my-project/scripts/reportgen/pdfpipeline/.tmp";
const model = JSON.parse(fs.readFileSync(`${tmp}/g-model.json`, "utf8"));
const cover = JSON.parse(fs.readFileSync(`${tmp}/cover-config-g.json`, "utf8"));
const body = model.sections[model.sections.length - 1].children;
const kinds = body.map(el => el.o && el.o.heading ? `h${el.o.heading.slice(-1)}` : el.o && el.o.rows ? "table" : (el.o && el.o.bullet ? "bullet" : "para"));
const tables = body.filter(el => el.o && el.o.rows).length;
const textLen = JSON.stringify(body).length;
console.log("body elements:", body.length, "| tables:", tables);
console.log("first kinds:", kinds.slice(0, 8).join(","));
console.log("cover title:", cover.title);
console.log("model bytes:", textLen);
if (body.length < 20 || tables < 5) { console.error("MODEL LOOKS WRONG"); process.exit(1); }
console.log("MODEL OK");
EOF
