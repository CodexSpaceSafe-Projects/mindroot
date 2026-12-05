#!/usr/bin/env bash
# One-time server setup for the web app on a server where a Caddy container owns ports 80 and 443
# and reads one file per site from a "sites" folder. It adds a small container that serves the
# static files, and one site file for the edge Caddy. Nothing that exists is restarted.
# After this, scripts/deploy-web.sh copies each new build.
set -euo pipefail

usage() {
  cat <<'HELP'
用法：scripts/setup-web-docker.sh --host <user@server> [选项]

选项
  --host <user@server>   SSH 目标，也可通过 MINDROOT_WEB_HOST 设置。
  --port <number>        SSH 端口，默认 22。
  --domain <name>        站点的公开域名，默认 mindroot.app。
  --path <folder>        静态文件目录，默认 /var/www/<domain>。
  --stack <folder>       Docker Compose 配置目录，默认 /opt/infra/mindroot。
  --sites <folder>       边缘 Caddy 的站点配置目录，默认 /opt/infra/caddy/sites。
  --edge <container>     边缘 Caddy 的容器名，默认 caddy。
  --network <name>       与边缘 Caddy 共享的 Docker 网络，默认 edge。
  --script-src <origin>  在安全策略中为脚本额外允许一个来源，如 https://example.com。
                         默认无额外来源。
  --cloudflare-analytics 等同于 --script-src https://static.cloudflareinsights.com，
                         供通过 Cloudflare 代理的站点使用 Cloudflare Web Analytics。
                         每次运行时都要传入此选项，省略时会移除该来源。
  --remove               移除站点配置文件、容器和 Compose 配置目录，保留静态文件。
  --dry-run              预览操作步骤。
  -h, --help             显示此帮助。

可重复运行。边缘 Caddy 配置校验失败时会回滚。
HELP
}

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then B=$'\033[1m'; R=$'\033[31m'; Z=$'\033[0m'; else B=''; R=''; Z=''; fi
say() { printf '%s==>%s %s\n' "$B" "$Z" "$*"; }
die() { printf '%s错误：%s%s\n' "$R" "$Z" "$*" >&2; exit 1; }

HOST="${MINDROOT_WEB_HOST:-}"; PORT=22; DOMAIN="mindroot.app"; DEST=""
STACK="/opt/infra/mindroot"; SITES="/opt/infra/caddy/sites"; EDGE="caddy"; NET="edge"; SCRIPT_SRC=""; DRY=0; REMOVE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host) HOST="${2:?--host 需要一个值}"; shift 2 ;;
    --port) PORT="${2:?--port 需要一个值}"; shift 2 ;;
    --domain) DOMAIN="${2:?--domain 需要一个值}"; shift 2 ;;
    --path) DEST="${2:?--path 需要一个值}"; shift 2 ;;
    --stack) STACK="${2:?--stack 需要一个值}"; shift 2 ;;
    --sites) SITES="${2:?--sites 需要一个值}"; shift 2 ;;
    --edge) EDGE="${2:?--edge 需要一个值}"; shift 2 ;;
    --network) NET="${2:?--network 需要一个值}"; shift 2 ;;
    --script-src) SCRIPT_SRC="${2:?--script-src 需要一个值}"; shift 2 ;;
    --cloudflare-analytics) SCRIPT_SRC="https://static.cloudflareinsights.com"; shift ;;
    --remove) REMOVE=1; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "未知选项 $1" ;;
  esac
done

[[ -n "$HOST" ]] || { usage >&2; die "请用 --host <user@server> 指定服务器"; }
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die "--domain 必须是有效的主机名"
DEST="${DEST:-/var/www/$DOMAIN}"
for p in "$DEST" "$STACK" "$SITES"; do [[ "$p" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "无效的绝对目录路径 $p"; done
[[ -z "$SCRIPT_SRC" || "$SCRIPT_SRC" =~ ^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die "--script-src 必须是类似 https://example.com 的来源"
[[ "$EDGE" =~ ^[A-Za-z0-9_.-]+$ && "$NET" =~ ^[A-Za-z0-9_.-]+$ ]] || die "容器名或网络名无效"

cd "$(dirname "$0")/.."
SITE_FILE="$SITES/mindroot.caddy"
SSH=(ssh -p "$PORT" -o BatchMode=yes "$HOST")
RELOAD="docker exec $EDGE caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 && docker exec $EDGE caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile"

if [[ $DRY -eq 1 ]]; then
  say "预演在 $HOST 上执行的步骤，服务器不会发生变化"
  if [[ $REMOVE -eq 1 ]]; then
    echo "  删除 $SITE_FILE 并重新加载容器 $EDGE 的配置"
    echo "  在 $STACK 中运行 docker compose down，然后删除 $STACK"
  else
    echo "  创建 $DEST 和 $STACK"
    echo "  将 deploy/web/docker/{compose.yml,Caddyfile} 复制到 $STACK，并写入 $STACK/.env"
    echo "  安全策略额外允许的脚本来源：${SCRIPT_SRC:-无}"
    echo "  运行 docker compose up -d（容器 mindroot-web，网络 $NET，无公开端口）"
    echo "  为 $DOMAIN 写入 $SITE_FILE，校验后重新加载容器 $EDGE 的配置"
  fi
  exit 0
fi

if [[ $REMOVE -eq 1 ]]; then
  say "正在从 $HOST 移除站点"
  "${SSH[@]}" "set -eu; rm -f '$SITE_FILE'; $RELOAD; [ -f '$STACK/compose.yml' ] && (cd '$STACK' && docker compose down); rm -rf '$STACK'"
  say "已移除站点，静态文件保留在 $DEST"
  exit 0
fi

say "正在检查服务器"
"${SSH[@]}" "set -eu; docker inspect '$EDGE' >/dev/null; docker network inspect '$NET' >/dev/null; [ -d '$SITES' ]" \
  || die "$HOST 缺少边缘容器 $EDGE、网络 $NET 或目录 $SITES"

say "正在将 Compose 配置复制到 $HOST:$STACK"
"${SSH[@]}" "set -eu; mkdir -p '$DEST' '$STACK'; printf 'MINDROOT_WEB_ROOT=%s\nMINDROOT_EDGE_NETWORK=%s\nMINDROOT_SCRIPT_SRC=%s\n' '$DEST' '$NET' '$SCRIPT_SRC' > '$STACK/.env'"
scp -q -P "$PORT" -o BatchMode=yes deploy/web/docker/compose.yml deploy/web/docker/Caddyfile "$HOST:$STACK/"

say "正在启动容器 mindroot-web"
"${SSH[@]}" "set -eu; cd '$STACK'; docker compose up -d --force-recreate"

say "正在将 $DOMAIN 添加到边缘 Caddy"
"${SSH[@]}" "set -eu
old=''; [ -f '$SITE_FILE' ] && old=\$(cat '$SITE_FILE')
umask 077
printf '%s {\n\treverse_proxy mindroot-web:80\n}\n' '$DOMAIN' > '$SITE_FILE'
if ! ($RELOAD); then
  if [ -n \"\$old\" ]; then printf '%s\n' \"\$old\" > '$SITE_FILE'; else rm -f '$SITE_FILE'; fi
  echo '边缘 Caddy 未能加载新配置，已回滚。' >&2; exit 1
fi"

say "设置完成。运行 scripts/deploy-web.sh --host $HOST --path $DEST --url https://$DOMAIN 部署构建文件"
