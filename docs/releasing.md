# 发布 Mindroot

`.github/workflows/` 下有两个 GitHub Actions 工作流。

| 工作流 | 触发条件 | 工作内容 |
|---|---|---|
| `ci.yml` | 每次推送到 `main`，以及每个拉取请求 | 类型检查、使用真实 Git 的前端测试、Git 命令契约检查、Rust 测试和网页版构建 |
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

- **「检查 Git 命令契约」失败。** 同步引擎调用了之前未使用的 Git 命令。运行 `pnpm test`，检查 `src-tauri/tests/fixtures/git-calls.json` 的变更是否符合预期，确认 Rust 允许列表 `src-tauri/src/git.rs` 接受新调用后提交文件。
- **锁文件错误。** 在本地运行 `pnpm install` 并提交 `pnpm-lock.yaml`。
- **依赖安装失败或超时。** 如果失败的是「安装 Tauri 的 Linux 依赖」或「安装测试浏览器」等步骤，可能是运行器的系统软件包镜像未响应。步骤有重试机制，各任务均有超时限制。可运行 `gh run rerun <id> --failed` 重新执行失败的任务。

## 自动更新（带签名）

安装在 macOS 上的应用会检查新版本，并在验证更新签名后安装。发布工作流负责生成 macOS 更新文件，应用只信任由对应私钥签名的文件。

1. `src-tauri/tauri.conf.json` 包含**公钥**（`plugins.updater.pubkey`）以及 `latest.json` 的地址（`plugins.updater.endpoints`），例如 `https://github.com/<owner>/<repo>/releases/latest/download/latest.json`。
2. 配置 **Tauri 更新私钥**（`TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）后，发布工作流生成 macOS 更新文件和对应签名，并将 `latest.json` 附到发行版。
3. 发布草稿后，`releases/latest/download/latest.json` 会指向新发行版，旧版应用即可检测到更新。

中文版仓库需要自己的配对公钥和私钥。沿用上游的公钥无法验证用新私钥签名的更新。省略 `TAURI_SIGNING_PRIVATE_KEY` 时，工作流仍会生成两个 DMG。

| 项目 | 操作 |
|---|---|
| 私钥 | 将私钥文件的内容添加为仓库机密变量 `TAURI_SIGNING_PRIVATE_KEY`。 |
| 密码 | 将私钥密码添加为仓库机密变量 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。 |
| 备份 | 妥善保管密钥文件和密码。若丢失，已有应用无法自动更新，届时需要手动分发使用新公钥的构建。 |

运行 `pnpm tauri signer generate -w ~/.tauri/mindroot-updater.key` 可生成自己的密钥对。将新的**公钥**（`.key.pub` 文件）写入 `tauri.conf.json` 的 `plugins.updater.pubkey`。请在首次公开发布前完成，使用旧公钥的应用将无法安装用新密钥签名的更新。

### 公开更新文件

更新程序无需登录即可下载 `latest.json` 和安装包。GitHub 私有仓库不允许匿名下载，服务器会返回文件不存在，应用会提示「找不到更新信息。此版本可能尚未发布或公开。」可选择以下一种做法。

- 将仓库设为公开。
- 在另一个**公开**仓库（例如 `mindroot-releases`）发布发行版，并修改 `endpoints`。
- 在自己的服务器上托管 `latest.json` 及安装包，并在 `endpoints` 中填写其地址。

公开更新文件前，更新检查失败时会显示提示，用户仍可从发行版页面手动安装新版。
