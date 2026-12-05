<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="96" alt="Mindroot 图标" />

# Mindroot

**一款轻快的思维导图应用，支持桌面端和浏览器，专为键盘操作设计。**<br />
采用本地优先设计。导图以普通文件保存在磁盘上，也可以通过你自己的 Git 仓库同步。

[![持续集成](https://github.com/CodexSpaceSafe-Projects/mindroot/actions/workflows/ci.yml/badge.svg)](https://github.com/CodexSpaceSafe-Projects/mindroot/actions/workflows/ci.yml)
[![下载](https://img.shields.io/github/v/release/CodexSpaceSafe-Projects/mindroot?label=%E4%B8%8B%E8%BD%BD)](https://github.com/CodexSpaceSafe-Projects/mindroot/releases)
[![MIT 许可证](https://img.shields.io/badge/license-MIT-14b8a6.svg)](LICENSE)
[![欢迎提交拉取请求](https://img.shields.io/badge/PRs-welcome-14b8a6.svg)](CONTRIBUTING.md)

[官网](https://mindroot.app) · [在浏览器中试用](https://mindroot.app/app/) · [下载](#download) · [功能](#features) · [从源码构建](#build-from-source) · [编写插件](docs/plugins.md) · [参与贡献](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/map-dark.png" />
  <img src="docs/screenshots/map-light.png" alt="Mindroot 中的思维导图" />
</picture>

</div>

<a name="why-mindroot"></a>

## 为什么选择 Mindroot

- **数据由你掌控。** 无需注册，应用可完全离线运行。每张导图都是一个可读的 JSON Lines 文件。启用同步后才会上传导图。你可以使用自己的 Git 仓库，也可以选择需要账号的云同步服务，其服务器可读取导图。
- **专为键盘设计。** 按 `Tab` 添加子节点，按 `Enter` 添加同级节点，用方向键移动。你可以只用键盘完成整张导图。
- **用 Git 同步。** 将应用连接到私有 Git 仓库后，可以在两台电脑上编辑同一张导图。Mindroot 以节点为单位合并修改。
- **支持从右到左的导图。** 波斯语、阿拉伯语和希伯来语导图可镜像整个布局。应用内置 Vazirmatn 字体，并将它嵌入导出文件。
- **支持插件扩展。** Git 同步、AI 助手和实时协作都是插件，开发者可以使用同一套公开 API。

基于 Tauri 2（Rust）、React 19、TypeScript、Vite、Tailwind 4 和 Zustand 构建。Tauri 使用系统 WebView，安装包体积小，应用启动快。

<a name="download"></a>

## 下载

在[中文版发行页](https://github.com/CodexSpaceSafe-Projects/mindroot/releases)下载适合你的 macOS 安装包。Windows 和 Linux 安装包可在[上游发行页](https://github.com/falhad/mindroot/releases)查看。

| 系统 | 文件 |
|---|---|
| macOS（Apple Silicon） | `Mindroot_<version>_aarch64.dmg` |
| macOS（Intel） | `Mindroot_<version>_x64.dmg` |

如果系统在首次运行时提示安装包未签名，请参阅[安装未签名的构建](docs/releasing.md#安装未签名的构建)。

<a name="web-version"></a>

### 网页版

访问 **[mindroot.app/app](https://mindroot.app/app/)**，无需安装即可使用。导图保存在浏览器中，启用云同步后才会上传至服务器。网站通过不设置 Cookie 的 Cloudflare Web Analytics 统计访问量。Git 同步和快速记录需要桌面版。网页版的「下载」按钮提供当前系统的安装包和安装步骤。自行托管的方法见[网页版指南](docs/web.md)。供 AI 助手读取的纯文本介绍见 [mindroot.app/llms.txt](https://mindroot.app/llms.txt)。

<a name="features"></a>

## 功能

<a name="think-on-an-infinite-canvas"></a>

### 在无限画布上梳理思路

提供六种布局（思维导图、向右树状图、向左树状图、向下组织结构图、向上组织结构图、放射布局）、三种连线样式、六种配色主题，以及浅色和深色模式。每个节点都可设置颜色、形状、图标、标签、截止日期、清单、附件及指向其他导图的链接。还可以使用交叉连线、分组、概要括号、浮动节点和便签组织内容。

<a name="notes-in-markdown-with-code-and-latex"></a>

### 支持代码和 LaTeX 的 Markdown 笔记

![节点上的 Markdown 笔记](docs/screenshots/notes-light.png)

<a name="outline-focus-and-presentation"></a>

### 大纲、专注和演示

在画布旁以列表形式编辑导图（`⌘⇧O`）。进入专注模式后，可以单独处理一个分支（`⌘.`）。演示时可逐节点或逐分支播放（`F5` 或 `⇧F5`）。

![画布旁的大纲](docs/screenshots/outline-dark.png)

<a name="a-library-for-all-your-maps"></a>

### 在导图库中管理所有导图

可以搜索导图标题和节点文本，也可以收藏、添加标签、排序、移入回收站或恢复导图。可从六种内置模板创建导图，也能保存自己的模板。任务视图汇总所有导图中尚未完成的任务。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png" />
  <img src="docs/screenshots/dashboard-light.png" alt="显示全部导图的导图库" />
</picture>

<a name="six-layouts"></a>

### 六种布局

![组织图布局](docs/screenshots/layout-dark.png)

<a name="right-to-left-maps"></a>

### 从右到左的导图

波斯语、阿拉伯语和希伯来语导图可镜像整个布局。

![采用镜像布局的波斯语导图](docs/screenshots/rtl-dark.png)

![采用镜像树形布局的阿拉伯语导图](docs/screenshots/arabic-light.png)

<a name="sync-teamwork-and-ai"></a>

### 同步、协作和 AI

| 功能 | 说明 |
|---|---|
| **Git 同步** | 将导图保存在私有 Git 仓库中，在电脑之间同步，并以节点为单位合并修改。可以恢复导图的旧版本，也能只恢复其中一个节点。见 [Git 同步指南](docs/sync.md)。 |
| **实时协作** | 通过自行运行的小型中继服务器，多人可实时编辑同一张导图。可以查看在线成员，撤销时只撤销自己的编辑。见[实时协作指南](docs/collab.md)。 |
| **AI 助手** | 根据主题或粘贴的文本生成整张导图，也可以扩展节点、补充遗漏内容、总结或改写。使用自己的密钥接入兼容 OpenAI 或 Anthropic 的服务。见 [AI 助手指南](docs/ai.md)。 |
| **插件** | 添加命令、顶栏状态标签、设置面板或事件监听器，也可从插件库安装插件。见[插件开发指南](docs/plugins.md)。 |
| **比较** | 查看两张导图或两个版本之间的差异。 |
| **快速记录** | 按全局快捷键（默认为 `Alt+Shift+Space`），将想法存入「收件箱」导图。 |

<a name="import-and-export"></a>

### 导入和导出

- **导入**：Markdown 和缩进大纲、FreeMind（`.mm`）、OPML、XMind、Obsidian Canvas、Mindroot JSON，以及包含 `{text|title, children}` 的 JSON。
- **导出**：JSON、Markdown、OPML、PNG、SVG、PDF（可选中文本的矢量版或图像版），以及可直接打开的单文件网页。

详见[功能指南](docs/features.md)。

<a name="keyboard"></a>

## 快捷键

| 操作 | 快捷键 |
|---|---|
| 添加子节点、同级节点或上方同级节点 | `Tab` / `Enter` / `Shift Enter` |
| 编辑文本 | `F2` 或双击 |
| 编辑时添加同级节点、子节点、换行或结束编辑 | `Enter` / `Tab` / `Shift Enter` / `Esc` |
| 删除或复制节点 | `Del` / `⌘D` |
| 折叠或展开 | `Space` |
| 专注于分支或退出专注 | `⌘.` / `Esc` |
| 大纲面板 | `⌘⇧O` |
| 按节点或分支演示 | `F5` / `⇧F5` |
| 添加浮动节点或便签 | 在空白画布上双击，或按住 `⇧` 双击 |
| 移动选区 | 方向键（按住 `Shift` 扩展选区） |
| 调整顺序、增加缩进或减少缩进 | `⌥↑↓` / `⌥→` / `⌥←` |
| 撤销或重做 | `⌘Z` / `⌘⇧Z` |
| 全选 | `⌘A` |
| 复制、剪切或粘贴 | `⌘C` / `⌘X` / `⌘V` |
| 适应画布、100% 或缩放 | `⌘0` / `⌘1` / `⌘+` `⌘-` |
| 命令面板、查找、导出或侧边栏 | `⌘K` / `⌘F` / `⌘E` / `⌘I` |

Windows 和 Linux 使用 `Ctrl` 代替 `⌘`。在应用中按 `?` 查看完整快捷键，或按 `⌘K` 后输入「帮助」。首次打开导图时会显示简短的操作引导。

<a name="build-from-source"></a>

## 从源码构建

需要 Node 20+、pnpm、Rust 1.80+、Git（用于同步）以及 [Tauri 系统依赖](https://tauri.app/start/prerequisites/)。

```bash
pnpm install
pnpm tauri dev        # 桌面应用，支持热重载
pnpm dev              # 网页版：http://localhost:1420，导图保存在 IndexedDB
pnpm tauri build      # 构建适用于当前平台的安装程序（.app/.dmg、.msi、.deb 等）
                      # 构建所有平台的安装程序需推送标签，见 docs/releasing.md
```

测试命令如下。

```bash
pnpm typecheck
pnpm test             # Vitest 单元测试和同步测试，同步测试使用真实的 Git 仓库
pnpm e2e              # Playwright 浏览器端到端测试
cargo test --manifest-path src-tauri/Cargo.toml   # 测试存储、Git 执行器以及各命令的 IPC
```

`node scripts/readme-shots.mjs` 可重新生成本页截图。`scripts/deploy-web.sh` 可将网页版部署到服务器，详见[网页版指南](docs/web.md)。

<a name="architecture"></a>

## 架构

```
src/core     纯 TypeScript，独立于 React，均有单元测试（还包含 focus、present、diff、links、tasks、tags、import/ 和 export/）
  tree.ts      文档模型与所有编辑操作，基于 Immer 草稿
  layout.ts    6 种布局算法、空间导航和命中检测
  measure.ts   画布文本测量与换行，DOM 和 SVG 共用
  visual.ts    节点外观（颜色、形状），DOM 和 SVG 共用
  svg.ts       供导出和导图库缩略图使用的 SVG 渲染器
  outline.ts   导入 Markdown 或 JSON、导出 Markdown、清理文档
src/state    Zustand 状态，包括 doc（历史记录、选区、派生布局）、view、ui、library 和 search
src/io       存储（Tauri 命令或 IndexedDB）、图像资源、导出器和文件对话框
src/sync     Git 同步引擎与导图三方合并，使用真实 Git 仓库测试
src/plugins  插件 API、宿主和加载器，builtin/ 提供 Git 同步、AI 和协作
src/ui       React 组件
src-tauri    Rust 层，负责原子文件存储、Git 执行器、网络与密钥命令以及插件安装
server/relay 用于实时协作的小型中继服务器（Node、Docker）
```

设计细节如下。

- **每张导图一个文件，每行一条记录。** 导图路径为 `<app-data>/vault/maps/<id>.jsonl`（JSON Lines），先写临时文件再重命名，确保原子写入。首行包含 `meta` 块，导图库读取每个文件的首行即可列出导图。图片按内容寻址，存储于 `vault/assets/`。缩略图和搜索文本保存在本地缓存中。`sanitizeDoc` 在加载时修复悬空 ID、循环引用和无效枚举值。格式细节见 [Git 同步指南](docs/sync.md)。
- **按节点合并。** 每行一条记录能让 Git 识别小范围修改。发生冲突时，应用按节点做三方合并。两人分别修改同一张导图的不同节点时，两处修改都能保留。
- **撤销基于 Immer 快照数组。** 快照通过结构共享降低开销。短时间内对同一项的连续编辑（例如输入笔记）会归为一步。
- **共用同一布局。** 节点尺寸由同一个函数测量。画布、缩略导航图、缩略图及导出功能都使用同一套布局，让导出结果与画布一致。
- **网页版使用 IndexedDB 存储。** `pnpm dev` 可运行完整应用，方便开发界面。`pnpm build:web` 生成静态站点，首页（`site/`）位于 `/`，应用位于 `/app/`。
- **两种 PDF 导出方式。** 基础 PDF 字体 Helvetica 能渲染导图文字时，可导出包含形状和可选中文本的矢量 PDF。波斯语、阿拉伯语、中日韩文字和表情符号等使用图像 PDF，以导图大小为页面尺寸，按 2 至 3 倍分辨率栅格化。详见[功能指南](docs/features.md)。

<a name="roadmap"></a>

## 路线图

以下功能尚未实现，欢迎参与开发。

- 移动应用。
- 公开分享链接。目前可用单文件网页导出分享。
- 可按房间撤销的协作令牌。目前更改中继密钥会撤销所有令牌。
- 基础 PDF 字体无法正确排版的文字的矢量导出。目前波斯语和阿拉伯语使用图像 PDF。
- macOS 和 Windows 安装包的代码签名。

<a name="contributing"></a>

## 参与贡献

欢迎提交缺陷报告、建议、插件和拉取请求。请先阅读[贡献指南](CONTRIBUTING.md)。安全问题请参阅[安全政策](SECURITY.md)。

如果 Mindroot 对你有帮助，欢迎在 GitHub 上加星标，方便更多人找到它。

<a name="releases"></a>

## 发行版

GitHub Actions 在每次推送时运行测试（`ci.yml`），在推送版本标签时构建 macOS、Windows 和 Linux 安装包（`release.yml`）。详见[发布指南](docs/releasing.md)。

<a name="license"></a>

## 许可证

[MIT](LICENSE)
