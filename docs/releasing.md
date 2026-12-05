# 发布 Mindroot

`.github/workflows/` 下有两个 GitHub Actions 工作流。

| 工作流 | 触发条件 | 工作内容 |
|---|---|---|
| `ci.yml` | 每次推送到 `main`，以及每个拉取请求 | 类型检查、前端和 Rust 测试、网页版构建、浏览器端到端测试 |
| `release.yml` | 向 `main` 推送新的应用版本，推送版本标签，或选择已有标签手动运行 | 构建适用于 Apple 芯片和 Intel 芯片的 macOS DMG，待两项构建成功后验证并自动发布 |

## 工作流安全

- 第三方 Action 均固定到完整提交 SHA，旁边的注释记录对应版本。即使标签被移动，也不会改变使用令牌或签名密钥运行的代码。
- Dependabot（`.github/dependabot.yml`）每周检查固定的 Action 是否有新发行版，并在有更新时创建拉取请求。合并前会运行 CI。
- CI、版本检查和构建任务只读仓库。两个构建任务分别上传工作流产物。只有串行运行的发布任务拥有仓库写权限。签名密钥只传递给使用它们的步骤，代码检出后不会保留令牌。
- 新添 Action 时也应固定提交 SHA。可用 `gh api repos/OWNER/REPO/git/ref/tags/TAG` 获取 SHA。如果是附注标签，再查询 `git/tags/<sha>`。

## 创建发行版

修复提升补丁版本，新增功能提升次版本。以下以修复版 `0.5.1` 为例。更新版本并检查锁文件后，将版本文件和本次已验证的改动一起提交，再推送到 `main`。

```bash
node scripts/version.mjs set 0.5.1                       # 更新三个文件中的版本号
cargo check --manifest-path src-tauri/Cargo.toml          # 刷新 Cargo.lock
node scripts/version.mjs check v0.5.1                     # 核对版本一致
pnpm install --frozen-lockfile                           # 核对前端锁文件
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
# 将本次已验证的其他改动一并暂存，再提交。
git commit -m "发布 0.5.1"
git push origin HEAD:main
```

1. 工作流检查 `package.json`、`src-tauri/tauri.conf.json` 和 `src-tauri/Cargo.toml` 的版本是否一致，并确认提交属于 `main` 的历史。由标签触发时，标签须匹配该版本。
2. Apple 芯片和 Intel 芯片的 macOS 构建分别上传工作流产物。

   - Apple 芯片：`Mindroot_<version>_aarch64.dmg`
   - Intel 芯片：`Mindroot_<version>_x64.dmg`

3. 两个构建均成功后，工作流创建或复用草稿，校验并上传两个安装包。确认草稿中恰好有这两个已上传的 DMG 后，工作流自动发布。若版本标签尚未创建，工作流会为已验证的提交创建标签。
4. 在 GitHub 的「Releases」页确认对应版本已公开，两个安装包均可下载。

构建失败时，工作流在创建草稿前停止。若发布阶段中断，草稿会保留，并可在重试时复用。已公开的版本会跳过发布。

如果推送没有触发工作流，先确认对应版本标签是否已指向刚推送的提交。若标签尚不存在，创建并推送该版本标签。标签推送也没有触发时，打开「Actions → Release → Run workflow」，在 `tag` 字段输入已存在的标签，例如 `v0.5.1`。因临时故障失败的工作流可以重试失败的任务。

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
