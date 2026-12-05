#!/usr/bin/env bash
# Build the web app and copy it to a server with rsync over SSH.
# The server only needs to serve static files: see deploy/web/ and docs/web.md.
set -euo pipefail

usage() {
  cat <<'HELP'
用法：scripts/deploy-web.sh --host <user@server> [选项]

运行 pnpm build:web 构建网站（/ 为首页，/app/ 为应用），并将 dist/ 复制到服务器。

选项
  --host <user@server>   SSH 目标，也可通过 MINDROOT_WEB_HOST 设置。
  --path <folder>        服务器上的目录，默认 /var/www/mindroot.app。
                         也可通过 MINDROOT_WEB_PATH 设置。
  --port <number>        SSH 端口，默认 22。
  --url <url>            复制后检查的网址，默认 https://mindroot.app。
  --skip-build           跳过构建，直接复制现有的 dist/ 目录。
  --dry-run              预览即将发生的变更。
  --no-check             复制后跳过网址检查。
  -h, --help             显示此帮助。

服务器上已不在本次构建中的文件会被删除，例如带旧哈希值的资源文件。
HELP
}

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then B=$'\033[1m'; G=$'\033[32m'; R=$'\033[31m'; Z=$'\033[0m'; else B=''; G=''; R=''; Z=''; fi
say() { printf '%s==>%s %s\n' "$B" "$Z" "$*"; }
die() { printf '%s错误：%s%s\n' "$R" "$Z" "$*" >&2; exit 1; }

HOST="${MINDROOT_WEB_HOST:-}"
DEST="${MINDROOT_WEB_PATH:-/var/www/mindroot.app}"
PORT=22
URL="https://mindroot.app"
BUILD=1; DRY=0; CHECK=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host) HOST="${2:?--host 需要一个值}"; shift 2 ;;
    --path) DEST="${2:?--path 需要一个值}"; shift 2 ;;
    --port) PORT="${2:?--port 需要一个值}"; shift 2 ;;
    --url) URL="${2:?--url 需要一个值}"; shift 2 ;;
    --skip-build) BUILD=0; shift ;;
    --dry-run) DRY=1; shift ;;
    --no-check) CHECK=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "未知选项 $1" ;;
  esac
done

[[ -n "$HOST" ]] || { usage >&2; die "请用 --host <user@server> 指定服务器"; }
[[ "$DEST" == /* && "$DEST" != "/" ]] || die "--path 必须是根目录 / 以外的绝对目录路径"
command -v rsync >/dev/null || die "未安装 rsync"

cd "$(dirname "$0")/.."

if [[ $BUILD -eq 1 ]]; then
  say "正在构建网站"
  pnpm build:web
fi
[[ -f dist/index.html && -f dist/app/index.html ]] || die "dist/ 中缺少网站构建文件，请去掉 --skip-build 后重试"

FLAGS=(-az --delete --delay-updates --human-readable --itemize-changes -e "ssh -p $PORT")
[[ $DRY -eq 1 ]] && FLAGS+=(--dry-run)

say "正在将 dist/ 复制到 $HOST:$DEST$([[ $DRY -eq 1 ]] && echo '（预演）')"
rsync "${FLAGS[@]}" dist/ "$HOST:$DEST/"

if [[ $DRY -eq 1 ]]; then
  say "预演结束，服务器上的文件未发生变化"
  exit 0
fi

if [[ $CHECK -eq 1 ]]; then
  say "正在检查 $URL"
  # A new site needs some seconds for its first certificate, so try for up to one minute.
  code=000
  for _ in 1 2 3 4 5 6; do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$URL/" || true)
    [[ "$code" == "200" ]] && break
    sleep 10
  done
  [[ "$code" == "200" ]] || die "$URL 返回 HTTP $code"
  # Both pages must be this build: compare the name of the main script of each.
  for page in "" "app/"; do
    want=$(grep -o 'assets/[A-Za-z0-9_-]*\.js' "dist/${page}index.html" | head -1)
    [[ -n "$want" ]] || die "dist/${page}index.html 中没有脚本引用"
    # A proxy in front of the server can answer with the old page for a few seconds, so try for up to 30 seconds.
    seen=0
    for _ in 1 2 3 4 5 6; do
      if curl -s --max-time 20 "$URL/$page" | grep -q "$want"; then seen=1; break; fi
      sleep 5
    done
    [[ $seen -eq 1 ]] || die "$URL/$page 未提供本次构建的文件（$want）。请检查缓存和服务器目录设置。"
    printf '%s检查通过%s，%s/%s 已提供本次构建的文件\n' "$G" "$Z" "$URL" "$page"
  done
fi
