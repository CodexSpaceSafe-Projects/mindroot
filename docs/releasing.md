# 发布 Mindroot

`.github/workflows/` 下有两个 GitHub Actions 工作流。

| 工作流 | 触发条件 | 工作内容 |
|---|---|---|
| `ci.yml` | 每次推送到 `main`，以及每个拉取请求 | 类型检查、前端和 Rust 测试、网页版构建、浏览器端到端测试 |
| `release.yml` | 向 `main` 推送新的应用版本，推送 `v0.4.0` 等版本标签，或选择已有标签手动运行 | 仅构建 macOS 安装包（Apple 芯片和 Intel 芯片），并将两个 DMG 附到 GitHub 发行版草稿 |

## 工作流安全

- 第三方 Action 均固定到完整提交 SHA，旁边的注释记录对应版本。即使标签被移动，也不会改变使用令牌或签名密钥运行的代码。
- Dependabot（`.github/dependabot.yml`）每周检查固定的 Action 是否有新发行版，并在有更新时创建拉取请求。合并前会运行 CI。
- 各任务只获得必要权限。CI 和版本检查只读。准备草稿和构建上传任务可以写入发行版。签名密钥只传递给实际使用它们的步骤，代码检出后不会保留令牌。
- 新添 Action 时也应固定提交 SHA。可用 `gh api repos/OWNER/REPO/git/ref/tags/TAG` 获取 SHA。如果是附注标签，再查询 `git/tags/<sha>`。

## 创建发行版

更新版本号后，将提交推送到 `main`。

```bash
node scripts/version.mjs set 0.4.0                       # 更新三个文件中的版本号
cargo check --manifest-path src-tauri/Cargo.toml          # 刷新 Cargo.lock
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "发布 0.4.0"
git push origin main
```

1. 工作流检查 `package.json`、`src-tauri/tauri.conf.json` 和 `src-tauri/Cargo.toml` 的版本是否一致。由标签触发时，标签也须匹配该版本。运行 `node scripts/version.mjs` 可查看三个文件中的版本。
2. Apple 芯片和 Intel 芯片的 macOS 目标并行构建。
3. 在仓库的「Releases」中找到对应版本的草稿，检查两个安装包后单击「Publish release」。

   - Apple 芯片：`Mindroot_<version>_aarch64.dmg`
   - Intel 芯片：`Mindroot_<version>_x64.dmg`

也可以为版本号已经更新一致的提交手动推送标签。推送前请确认远端尚无该标签。

```bash
git tag v0.4.0
git push origin v0.4.0
```

要为已有标签重新构建未发布的草稿，打开「Actions → Release → Run workflow」，并在 `tag` 字段输入标签，例如 `v0.4.0`。已公开发布的版本会跳过构建。

仓库可以保持私有。此时只有具备仓库访问权限的人可以看到安装包。日后将仓库公开也无需更改工作流。

## 安装未签名的构建

没有配置 Apple 签名证书时，macOS 可能提示应用已损坏或来自身份不明的开发者。将应用移至「应用程序」，再运行 `xattr -dr com.apple.quarantine /Applications/Mindroot.app`。也可以右键单击应用，选择「打开」并确认。

## 启用代码签名（可选）

要为 macOS 安装包签名并公证，请在仓库的「Settings → Secrets and variables → Actions」中配置以下机密变量。省略 `APPLE_CERTIFICATE` 时，工作流生成未签名的安装包。

| 机密变量 | 值 |
|---|---|
| `APPLE_CERTIFICATE` | 以 Base64 编码的「Developer ID Application」证书（`.p12`） |
| `APPLE_CERTIFICATE_PASSWORD` | 该 `.p12` 文件的密码 |
| `APPLE_SIGNING_IDENTITY` | 例如 `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID` | 公证所用的凭据，密码使用 App 专用密码 |

macOS 签名需要付费 Apple Developer 账户。详见 [Tauri 签名指南](https://tauri.app/distribute/sign/macos/)。

## 排查 CI 故障

- **锁文件错误。** 在本地运行 `pnpm install` 并提交 `pnpm-lock.yaml`。
- **依赖安装失败或超时。** 如果失败的是「安装 Tauri 的 Linux 依赖」或「安装测试浏览器」等步骤，可能是运行器的系统软件包镜像未响应。步骤有重试机制，各任务均有超时限制。可运行 `gh run rerun <id> --failed` 重新执行失败的任务。

## 安装新版本

在[发行页](https://github.com/CodexSpaceSafe-Projects/mindroot/releases)手动下载适用于你的 Mac 的 DMG 并安装。新版本继续使用同一应用数据目录读取已有的导图和自定义模板。
