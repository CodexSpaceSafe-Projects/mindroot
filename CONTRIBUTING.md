# 参与 Mindroot 开发

欢迎报告缺陷、提出建议，以及贡献文档、插件和代码。

## 参与方式

- **报告缺陷。** 使用缺陷报告模板新建议题，说明复现步骤、预期结果和实际结果。
- **建议功能。** 先使用功能建议模板新建议题。改动较大时，先讨论并确定设计，再编写代码。
- **编写插件。** 插件可以独立开发。若要在插件库中展示它，请在拉取请求中向 [`plugins/index.json`](plugins/index.json) 添加条目。参阅[插件开发指南](docs/plugins.md)和[词数统计插件示例](examples/plugins/word-count)。
- **认领议题。** 带有 `good first issue` 标签的议题工作量较小，范围明确。[路线图](README.md#roadmap)列出了规模较大的任务。

## 配置开发环境

需要 Node 20+、pnpm、Rust 1.80+、Git 以及 [Tauri 系统依赖](https://tauri.app/start/prerequisites/)。

```bash
git clone https://github.com/falhad/mindroot.git
cd mindroot
pnpm install
pnpm dev          # 仅运行网页版，导图保存在 IndexedDB，适合快速迭代界面
pnpm tauri dev    # 运行桌面应用
```

大多数界面改动只需运行 `pnpm dev`。修改 Rust 代码、Git 同步、文件存储、快速记录或更新程序时，使用 `pnpm tauri dev`。

## 代码目录

| 目录 | 职责 |
|---|---|
| `src/core` | 纯 TypeScript，独立于 React、浏览器 API 和 I/O。每个函数都有单元测试。 |
| `src/state` | Zustand 状态，调用 `core` 和 `io`。 |
| `src/io` | 存储、文件和导出器，均有 Tauri 和浏览器两种实现。 |
| `src/sync` | Git 同步引擎和三方合并，使用真实 Git 仓库测试。 |
| `src/plugins` | 插件 API 和内置插件。内置插件只调用公开 API。 |
| `src/ui` | React 组件。 |
| `src-tauri` | Rust 命令。每个命令都有 IPC 测试。 |

设计说明见 README 的[架构一节](README.md#architecture)。

## 提交拉取请求前

运行与持续集成相同的检查。

```bash
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
pnpm e2e          # 修改界面时运行
```

- **修复缺陷需要相应的测试。** 测试应在应用修复前失败。
- **为新增逻辑编写测试。** 将逻辑放在 `src/core`，便于测试。
- **修改界面时**，检查浅色和深色模式、桌面和手机宽度，以及一张从右到左的导图。在拉取请求中附上截图。
- **同步更新文档。** 行为发生变化时，更新 `README.md` 或 `docs/` 中对应的页面。
- **维持导图文件格式的兼容性。** 旧文件应能正常打开，应用读写文件时应保留未知字段。修改格式前请阅读 [Git 同步指南](docs/sync.md)。
- **Git 命令受允许列表约束。** 如果同步测试更新了 `src-tauri/tests/fixtures/git-calls.json`，请提交新文件，并核对 Rust 中的允许列表。
- **每个拉取请求只处理一个主题。** 范围较小的拉取请求更容易审查。
- **新增的 GitHub Actions** 必须固定到完整的提交 SHA。见[发布指南](docs/releasing.md)。

## 提交消息

第一行简要说明改动的内容和位置，例如 `同步：双方重命名同一节点时保留本地修改`。如果原因需要说明，请在正文中补充。

## 行为规范

友善交流，提供具体信息。请阅读[社区行为准则](CODE_OF_CONDUCT.md)。

## 许可证

贡献内容和项目一样，均采用 [MIT 许可证](LICENSE)。
