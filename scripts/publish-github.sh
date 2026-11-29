#!/usr/bin/env bash
# FocusOS → GitHub 一键发布脚本
# 用法: GITHUB_TOKEN=<PAT> bash scripts/publish-github.sh [owner/repo]
#   PAT 需要权限: Contents Read & Write + (可选) Administration 读写以自动建仓
#   Token 只从环境变量读取 — 绝不写入任何文件
set -euo pipefail

OWNER_REPO="${1:-hamidkhobee1-crypto/focusos}"
: "${GITHUB_TOKEN:?GITHUB_TOKEN 环境变量必须设置 (PAT with repo scope) — never hardcode it}"

cd "$(dirname "$0")/.."

# 1. 若仓库不存在则自动创建 (private)
HTTP_CODE=$(curl -s -o /tmp/gh-repo-check.json -w '%{http_code}' \
  -H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/${OWNER_REPO}")
if [ "$HTTP_CODE" = "404" ]; then
  echo "repo ${OWNER_REPO} 不存在 → 创建 (private)…"
  OWNER="${OWNER_REPO%%/*}"; NAME="${OWNER_REPO##*/}"
  CREATE_CODE=$(curl -s -o /tmp/gh-create.json -w '%{http_code}' \
    -X POST -H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/user/repos" \
    -d "{\"name\":\"${NAME}\",\"private\":true,\"description\":\"FocusOS — سیستم عامل اجرای شخصی (V1)\"}")
  [ "$CREATE_CODE" = "201" ] || { echo "创建失败 HTTP ${CREATE_CODE}:"; cat /tmp/gh-create.json; exit 1; }
  echo "仓库已创建 ✓"
elif [ "$HTTP_CODE" != "200" ]; then
  echo "无法访问 repo (HTTP ${HTTP_CODE}) — 检查 token 权限"; exit 1
fi

# 2. 推送完整历史 — token 走 credential helper, 绝不出现在 remote URL / 输出里
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/${OWNER_REPO}.git"
git -c credential.helper='!f() { echo "username=x-access-token"; echo "password=$GITHUB_TOKEN"; }; f' \
  push -u origin HEAD:main --force
echo "✓ 已推送 ${OWNER_REPO} (token 从未写入 git config)"
