#!/usr/bin/env bash
# FocusOS → Cloudflare Workers 直连部署脚本
# 用法: CLOUDFLARE_API_TOKEN=<token> bash scripts/deploy-cloudflare.sh
#   Token 需要: Workers Scripts:Edit + Account Settings:Read
#   首次部署后配置 Turso secrets:
#     CLOUDFLARE_API_TOKEN=<token> bunx wrangler secret put DATABASE_URL
#     CLOUDFLARE_API_TOKEN=<token> bunx wrangler secret put DATABASE_AUTH_TOKEN
#     CLOUDFLARE_API_TOKEN=<token> bunx wrangler secret put AUTH_SECRET
#     (值从 stdin 输入, 不落盘)
set -euo pipefail
: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN 环境变量必须设置 — never hardcode it}"

cd "$(dirname "$0")/.."
bun run build:cf
bunx wrangler deploy
echo "✓ 已部署 — 冒烟验证: curl https://focusos.<subdomain>.workers.dev/api/health"
