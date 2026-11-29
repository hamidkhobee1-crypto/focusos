#!/usr/bin/env bash
# FocusOS release packager (build-studio contract):
# staging -> secret scan -> manifest.json + checksums.txt -> zip -> testzip verify
set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGING=/tmp/focusos-pkg
VERSION=v1.0.0
DATE=2026-11-28
OUT="$PROJECT/download/focusos-$VERSION-$DATE.zip"

rm -rf "$STAGING" && mkdir -p "$STAGING"

rsync -a \
  --exclude 'node_modules' --exclude '.next' --exclude '.next-prod' \
  --exclude '.open-next' --exclude '.wrangler' --exclude '.git' \
  --exclude '.zscripts' --exclude 'agent-ctx' --exclude '.agent-ctx' \
  --exclude 'download' --exclude 'upload' \
  --exclude 'db' --exclude '*.db' --exclude '*.db-*' \
  --exclude '.env' --exclude 'dev.log' --exclude 'server.log' \
  --exclude 'skills' --exclude 'examples' --exclude 'mini-services' \
  --exclude '.turso' --exclude 'test-results' --exclude 'Caddyfile' \
  --exclude '.npm' --exclude '.bun' --exclude '.cache' --exclude '.config' \
  "$PROJECT/" "$STAGING/"

# Hard secret scan — the package must never contain credentials.
# (package-release.sh excluded: it only contains the detection regex itself.)
if grep -rInE 'ghp_[A-Za-z0-9]{20,}|cfut_[A-Za-z0-9]{20,}|eyJhbGciOi|libsql://[a-z0-9-]+\.[a-z-]+\.turso\.io' \
    --exclude-dir=node_modules --exclude=package-release.sh "$STAGING" >/tmp/secret-hits.txt 2>&1; then
  echo "SECRET SCAN FAILED:"; cat /tmp/secret-hits.txt; exit 1
fi
echo "secret scan: clean"

# AUTH_SECRET must only appear as a placeholder/example
if grep -rIn 'AUTH_SECRET=' --include='*.ts' --include='*.mjs' --include='*.jsonc' --include='*.json' "$STAGING" \
  | grep -v 'ci-only\|vitest\|build-secret\|example\|<'; then
  echo "AUTH_SECRET literal check failed"; exit 1
fi

cd "$STAGING"
find . -type f | sed 's|^\./||' | LC_ALL=C sort > /tmp/zip-files.txt

# manifest.json
node -e '
const fs = require("fs");
const files = fs.readFileSync("/tmp/zip-files.txt", "utf8").split("\n").filter(Boolean);
const manifest = {
  name: "focusos",
  version: "1.0.0",
  date: "2026-11-28",
  description: "FocusOS V1 - Core Focus Engine (Next.js 16 + Cloudflare Workers + Turso/LibSQL)",
  fileCount: files.length,
  files,
  excludes: ["node_modules", ".next", ".next-prod", ".open-next", ".wrangler", ".git", ".zscripts",
             "agent-ctx", "download", "upload", "db (*.db)", ".env", "dev.log", "server.log",
             "skills", "examples", "mini-services", "*.db-*"],
  install: "bun install && bunx prisma migrate dev && bun run dev  (see README.md)"
};
fs.writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("manifest files:", files.length);
'

# checksums.txt
find . -type f ! -name checksums.txt | sed 's|^\./||' | LC_ALL=C sort | while read -r f; do
  sha256sum "$f"
done | sed 's|  \./|  |' > checksums.txt

mkdir -p "$PROJECT/download"
rm -f "$OUT"
cd "$STAGING" && zip -rq "$OUT" . -x 'checksums.txt.bak'

# verification: testzip + count match
node -e '
const { execSync } = require("child_process");
const fs = require("fs");
const zip = process.argv[1];
const out = execSync(`unzip -t ${zip} 2>&1 || true`).toString();
if (!/No errors detected/.test(out) && !/OK \(/.test(out)) { console.error("TESTZIP FAILED"); console.error(out.slice(-500)); process.exit(1); }
const listing = execSync(`unzip -l ${zip}`).toString();
if (!/No errors detected/.test(out) && !/OK \(/.test(out)) { console.error("TESTZIP FAILED"); console.error(out.slice(-500)); process.exit(1); }
// count regular-file entries only (exclude directory rows and the summary)
const count = listing
  .split("\n")
  .filter((l) => /^\s+\d+\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+/.test(l))
  .filter((l) => !/\/\s*$/.test(l))
  .length;
const expected = fs.readFileSync("/tmp/zip-files.txt", "utf8").split("\n").filter(Boolean).length + 2; // + manifest + checksums
console.log("testzip: OK — files in zip:", count, "expected:", expected);
if (count !== expected) { console.error("COUNT MISMATCH"); process.exit(1); }
' "$OUT"

echo "SIZE: $(du -h "$OUT" | cut -f1)"
sha256sum "$OUT"
echo "PACKAGE OK: $OUT"
