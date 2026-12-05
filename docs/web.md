# 网页版

Mindroot 可以在浏览器中运行。网页版与桌面版使用同一套应用代码，构建后是静态文件。应用本身无需服务器程序或账号，导图由用户浏览器的 IndexedDB 保存。启用可选的云同步后才需要账号和同步服务器，详见[云同步指南](sync-cloud.md)。

公开网站位于 <https://mindroot.app>。

## 网页版与桌面版对照

| 功能 | 桌面版 | 网页版 |
|---|---|---|
| 导图存储 | 资料库文件夹内的文件 | 浏览器的 IndexedDB。每台设备上的各浏览器单独存储。 |
| Git 同步和版本历史 | 支持 | 不支持，需要使用安装了 Git 的电脑。 |
| 云同步（账号、多设备） | 支持，需将邮件里的登录链接粘贴到应用。 | 支持，也可使用通行密钥。 |
| 快速记录快捷键 | 支持 | 不支持 |
| 密钥（AI API 密钥） | 私有文件或系统钥匙串 | 仅保存在当前标签页。关闭后需重新输入。 |
| 自动更新 | 通过签名更新程序 | 重新加载页面即可取得新版。 |
| 导入、导出、布局、笔记、主题、演示 | 支持 | 支持 |
| 实时协作 | 支持 | 支持，需自行运行中继服务器。 |
| AI 助手 | 支持 | 需要允许浏览器跨域请求（CORS）的 AI 服务。 |

磁盘空间不足时，浏览器可能清理网站数据。手动清除网站数据也会删除所有导图。应用会向浏览器申请持久化存储，但浏览器可以拒绝。可定期将重要导图导出为 JSON 备份。导图库会显示简短说明，用户可以关闭提示。

## 构建

```bash
pnpm install
pnpm build:web    # 静态文件位于 dist/（约 5 MB），首页为 /，应用为 /app/
pnpm preview      # 在本机提供 dist/ 以供预览
```

所有导航都使用 URL 片段，普通静态文件服务器即可托管，无需设置服务器路由或重写规则。

## 部署到自己的服务器

1. 将域名的 DNS 记录（`A` 和 `AAAA`）指向服务器。
2. 在服务器上创建目录，例如 `/var/www/mindroot.app`，并赋予 SSH 用户写入权限。
3. 将站点添加到 Web 服务器。可使用 Caddy（自动获取证书）或 nginx 的配置示例，见 [Caddyfile](../deploy/web/Caddyfile) 和 [nginx.conf](../deploy/web/nginx.conf)。
4. 使用以下命令复制构建产物。

```bash
scripts/deploy-web.sh --host you@server --dry-run   # 预览改动
scripts/deploy-web.sh --host you@server             # 构建、复制并检查访问地址
```

### 在 Docker 中运行 Caddy

如果 Caddy 容器已监听 80 和 443 端口，并从 `sites` 目录读取各站点的配置，可以用以下命令完成上述第 2、3 步。

```bash
scripts/setup-web-docker.sh --host you@server --dry-run   # 预览步骤
scripts/setup-web-docker.sh --host you@server             # 配置站点
```

脚本会启动一个小型容器（`mindroot-web`），在共享 Docker 网络上提供静态文件，无需公开端口，配置位于 [`deploy/web/docker`](../deploy/web/docker)。之后脚本会向对外提供服务的 Caddy 添加站点配置并重新加载。如果 Caddy 拒绝配置，脚本会回滚本次变更。其他容器不会重启。可用 `--remove` 撤销配置。如果站点位于 Cloudflare 代理后方且启用了 Cloudflare Web Analytics，请添加 `--cloudflare-analytics`，让安全策略允许加载统计脚本。若要允许其他来源，使用 `--script-src <origin>`。用 `--help` 查看目录、容器和网络名称等选项。

运行 `scripts/deploy-web.sh --help` 可查看 `--path`、`--port`、`--url`、`--skip-build` 和 `--no-check` 等选项。复制完成后，脚本会检查站点是否返回 HTTP 200，以及响应是否来自刚才部署的构建。

使用非 `mindroot.app` 域名时，请修改 Web 服务器配置中的域名，以及 `index.html` 中的 `og:url`、`og:image` 和 `canonical`。

## 服务器响应头

上面两种配置都已设置所需响应头。使用其他服务器或 CDN 时也应保留这些设置。

- **Content-Security-Policy** 仅允许加载站点自身的脚本，`blob:` 用于已安装插件。`connect-src` 允许 `https:` 和 `wss:`，以便用户选择 AI 服务和协作中继。
- **Cache-Control** 将带内容哈希的 `/assets/*` 设为 `immutable`，其他文件设为 `no-cache`，使下次访问可以取得新版。
- 另需设置 **Strict-Transport-Security**、`X-Content-Type-Options: nosniff` 和 `Referrer-Policy`。在内容安全策略中设置 `frame-ancestors 'none'`，防止其他站点将应用嵌入框架。

## 安装到设备并离线启动

网页版是渐进式网页应用（PWA）。在手机、平板或电脑上安装后，可在独立窗口中使用，也可离线启动。

- **Service Worker**（`public/sw.js`）。`scripts/web-layout.mjs` 会填入需缓存的文件列表，包括应用页面、图标和 `/assets/` 下的全部文件。文件变化时会生成新的 `BUILD` ID，使部署后创建新缓存并清理旧缓存。`/assets/*` 优先走缓存，文件名已包含哈希。应用页面优先请求网络，超时 4 秒后改用缓存。Service Worker 不会处理其他站点和 `/api/*`。首次访问会下载约 4.5 MB 的完整资源，离线时也可以使用此前未打开过的功能。
- **仅网页版发行构建注册 Service Worker**（`src/io/pwa.ts`）。桌面应用和 `pnpm dev` 不注册。
- **安装按钮。** Chrome、Edge 和 Samsung Internet 会发送安装事件，此时导图库的提示中会出现「安装」按钮。iPhone 和 iPad 上的 Safari 不发送此事件，提示会说明如何使用「共享 → 添加到主屏幕」。安装后不再显示提示。iOS 可能清理 7 天未访问的网站数据，已安装应用的数据不会因此被清理。
- **安全区域。** `#root` 使用 `env(safe-area-inset-*)` 设置内边距，避开刘海和主屏幕指示条。这些值在电脑上为 0。

可以在真实浏览器中验证构建或线上站点的 Service Worker、缓存文件和离线启动。

```bash
pnpm build:web && pnpm preview          # 在一个终端运行
node scripts/check-pwa.mjs              # 在另一个终端运行，也可加参数 https://mindroot.app
```

新的 Service Worker 会立即替换旧版本，页面会在下次访问时使用它。若标签页在部署过程中一直打开，而旧文件已被移除，可能出现加载失败。重新加载页面即可恢复。

## 尚未实现的功能

- 基于 Tauri Mobile 的原生 iOS 和 Android 应用。桌面端 Rust 代码需要先限制 `global-shortcut`、`updater`、`process` 和 `keyring` 只在桌面端使用。移动端所需的同步功能已实现，见[云同步指南](sync-cloud.md)。

## 网页版云同步

打开「设置 → 云同步」可将此浏览器的导图同步到服务器，让手机、平板和其他电脑访问同一批导图。云同步默认关闭，开启时需使用邮件链接或通行密钥登录。详见[云同步指南](sync-cloud.md)。

公开网站的应用和 API 使用同一地址（`mindroot.app/api/*`），会话保存在有效期为 90 天的 HttpOnly Cookie 中。如果服务器使用另一地址，网页版只在当前标签页内保留令牌。Service Worker 不缓存 `/api/*`。

## 网站首页

网站由以下两个页面组成。

| 地址 | 页面 | 源码 |
|---|---|---|
| `/` | 静态 HTML 首页，搜索引擎可以读取 | `site/index.html`、`site/landing.css`、`site/landing.ts` |
| `/app/` | 应用 | `index.html`、`src/` |

- `pnpm build:web` 构建两个页面，再运行 `scripts/web-layout.mjs` 将它们放到对应路径。`pnpm build` 只构建位于 `/` 的应用，供桌面应用使用。
- 开发时（`pnpm dev`），应用位于 `/`，首页位于 `/site/`。访问 `/app/` 也会进入应用。
- 浏览器按站点保存导图，因此这两种路径布局都会访问同一份数据。
- 首页不使用框架，下载链接与应用对话框共用 `src/core/download.ts` 的代码。若用户在系统中启用了减少动态效果，首页会停用所有动画。
- `site/img/` 的截图是 `docs/screenshots/` 内原图的缩小副本。可以运行 `cwebp -q 80 -resize 1800 0 docs/screenshots/<name>.png -o site/img/<name>.webp` 重新生成。

## 搜索引擎和 AI 助手

应用本身需要 JavaScript，大部分爬虫不会运行脚本。以下文件供爬虫读取 Mindroot 的信息。

| 文件 | 用途 |
|---|---|
| `public/llms.txt` | 使用 [llms.txt](https://llmstxt.org) 格式提供简要介绍及链接 |
| `public/llms-full.txt` | 提供功能、安装步骤、限制和常见问题等完整信息 |
| `public/robots.txt` 和 `public/sitemap.xml` | 允许爬虫访问并列出页面 |
| `site/index.html` | 网页首页、描述和预览元标记，以及 `SoftwareApplication` 和 `FAQPage` 结构化数据 |
| `index.html` | 应用页面，在 `<noscript>` 中提供概要。网站将其标为 `noindex`，搜索结果会显示网站首页。 |

功能、支持的平台或限制发生变化时，请在同一拉取请求中更新 `llms.txt`、`llms-full.txt` 及网站首页。错误信息可能长期被 AI 助手引用。

如果网站使用 Cloudflare 代理，请在控制面板的「Security → Bots」中核对「Block AI bots」和「AI Labyrinth」。要让 AI 助手读取网站，需要关闭这两项功能。
