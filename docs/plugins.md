# 编写 Mindroot 插件

插件可以添加命令（显示在 `⌘K` 命令面板中）、顶栏状态标签、设置面板中的标签页，也可以监听应用事件。内置的 Git 同步插件只使用这套 API，代码位于 `src/plugins/builtin/sync`。

## 安装插件

1. 打开「设置 → 插件」。页面底部会显示插件文件夹的位置。
2. 把插件文件夹放进去，目录结构如下。

   ```
   plugins/word-count/
     manifest.json
     index.js
   ```

3. 重启 Mindroot。插件会出现在列表中，初始状态为关闭。在「设置 → 插件」中将其启用。

一个可运行的示例是[词数统计插件](../examples/plugins/word-count)。

> 已启用的插件拥有与应用相同的权限，可以读取你的导图。授予 `native` 权限后，它还可以调用应用的文件和 Git 命令。请只启用你信任的代码。若插件加载失败，应用会显示错误并保持插件关闭。

## manifest.json

```json
{
  "id": "acme.word-count",
  "name": "词数统计",
  "version": "1.0.0",
  "description": "显示当前导图的词数。",
  "main": "index.js",
  "api": 1,
  "permissions": []
}
```

| 字段 | 规则 |
|---|---|
| `id` | 由小写字母、数字、`.`、`-` 和 `_` 组成，必须唯一，用于标识已存储的设置。 |
| `main` | 插件目录内的文件名，不能包含路径。默认为 `index.js`。 |
| `api` | 插件使用的 API 版本，可省略。应用拒绝加载使用不兼容版本的插件。 |
| `permissions` | `["native"]` 允许调用 `ctx.native.invoke(...)`，仅用于桌面端。应用会向用户显示所需权限。 |

## index.js

文件使用 ES 模块。默认导出包含 `activate(ctx)`，也可包含 `deactivate()`。

```js
export default {
  activate(ctx) {
    ctx.commands.register({ id: 'hello', title: '打招呼', run: () => ctx.ui.toast('你好！', 'success') })
  },
}
```

JavaScript 插件无需构建。使用 JSX 或 TypeScript 时，请将代码打包成单个 ES 模块，并通过 `ctx.react` 使用应用提供的 React。插件关闭后，所有注册项都会自动移除。

## `ctx` 对象

| API | 用途 |
|---|---|
| `ctx.react` | 应用使用的 React，包括 `createElement` 和 Hook。 |
| `ctx.isDesktop` | 在桌面应用中为 `true`。 |
| `ctx.commands.register({ id, title, group?, hint?, run })` | 添加命令面板命令。 |
| `ctx.status.register({ id, order?, render })` | 添加顶栏状态标签。`render()` 返回 React 元素，可以在其中使用 Hook 实时更新。 |
| `ctx.settingsPanel.register({ title, render })` | 在设置中添加标签页。 |
| `ctx.settings.get(defaults)` 或 `.set(value)` | 读取或保存插件设置。每个插件在每台设备上各有一份 JSON 对象。 |
| `ctx.events.on(event, handler)` | 监听 `app:ready`、`app:before-quit`、`doc:opened`、`doc:saved` 和 `doc:closed`。异步的 `app:before-quit` 处理函数最多等待 10 秒。 |
| `ctx.docs.current()` 或 `.subscribe(fn)` | 以只读方式访问当前导图。`subscribe` 在每次变更时触发。 |
| `ctx.docs.flush()`、`.pauseSaves()` 或 `.reloadOpen()` | 立即保存、修改文件时暂停自动保存，或从磁盘重新加载当前导图。 |
| `ctx.library.refresh()` | 重新读取导图列表。 |
| `ctx.ui.toast(text, kind?)`、`.confirm({...})` 或 `.openSettings(tab?)` | 显示消息、显示确认对话框，或打开设置。 |
| `ctx.native.invoke(cmd, args)` | 调用 Rust 命令，仅限桌面端，需 `native` 权限。 |

每个 `register` 或 `on` 调用都返回 `{ dispose() }`，可用于提前移除注册项。

## 示例：顶栏状态标签

```js
export default {
  activate(ctx) {
    const h = ctx.react.createElement
    const { useSyncExternalStore } = ctx.react
    function Chip() {
      const doc = useSyncExternalStore(
        (notify) => { const s = ctx.docs.subscribe(notify); return () => s.dispose() },
        () => ctx.docs.current(),
      )
      return doc ? h('span', { className: 'btn' }, `${Object.keys(doc.nodes).length} 个节点`) : null
    }
    ctx.status.register({ id: 'count', render: () => h(Chip) })
  },
}
```

## API 版本 2

版本 2 新增了内置 AI 和协作插件需要的接口，版本 1 的插件仍可加载。使用以下接口时，请在清单中设置 `"api": 2`。

| API | 用途 | 所需权限 |
|---|---|---|
| `ctx.docs.edit(label, recipe)` | 修改当前导图。一次调用对应一次撤销操作。没有打开导图或没有发生变化时，返回 `false`。 | |
| `ctx.docs.selection()` | 获取选中节点的 ID。 | |
| `ctx.docs.applyRemote(doc)` | 将其他位置生成的版本应用到当前导图，不计入撤销记录。实时协作用它应用远程变更。 | |
| `ctx.docs.setUndoHandlers({ undo, redo })` | 接管撤销和重做。传入 `null` 可交还控制权。 | |
| `ctx.formats.registerImporter({ id, title, extensions, parse(file) })` | 为「导入」添加文件类型。`parse` 返回一张导图。 | |
| `ctx.formats.registerExporter({ id, title, extension, mime, build(doc) })` | 为「导出」添加格式。`build` 返回文本或字节。 | |
| `ctx.net.request({ url, method, headers, body, timeoutMs })` | 发送 HTTP 请求。仅支持 `https`，本机地址可用 `http`。返回 `{ status, body }`。 | `net` |
| `ctx.secrets.get / set / remove` | 在应用的密钥存储中管理 API 密钥等信息。用户可在设置中选择私有文件或系统钥匙串。密钥不会写入资料库。网页版仅在当前标签页保留密钥。 | `secrets` |

清单的 `permissions` 字段现也可包含 `"net"` 和 `"secrets"`，应用会向用户显示所需权限。

## API 版本 3

版本 3 新增「用 AI 生成」所需的接口，可让用户输入文本、创建导图或在导图库中添加按钮。使用以下接口时，请在清单中设置 `"api": 3`。

| API | 用途 |
|---|---|
| `ctx.ui.prompt({ title, body, placeholder, multiline, confirmLabel, initial, submit })` | 向用户请求文本，以文本为结果，用户取消时返回 `null`。提供 `submit(value, state)` 后，处理期间对话框会保持打开并显示进度。返回消息会将它显示为错误，并保留对话框和输入内容。无返回值时关闭对话框。`state.cancelled()` 表示用户已关闭对话框。调用 `state.status(text)` 可更新当前步骤，界面会同时显示进度图标和已用秒数。 |
| `ctx.library.create(outline, { open })` | 以 `{ text, notes?, children? }` 形式的树创建导图，返回导图 ID。设置 `open: true` 会在编辑器中打开导图。最多支持 2,000 个节点。 |
| `ctx.newMap.register({ id, title, hint, icon, run })` | 在导图库的「从模板开始」旁添加按钮。 |

### 插件库

打开「设置 → 插件 → 浏览插件」可查看 JSON 索引中的插件。默认使用本仓库的 `plugins/index.json`，也可修改地址。每项记录包含 ID、版本、权限、ZIP 下载地址和 SHA-256 哈希。应用通过 HTTPS 下载 ZIP，校验 SHA-256 后再打开。如果包中 `manifest.json` 的 ID 与索引不一致，或请求了索引中未声明的权限，应用会拒绝安装。新安装的插件初始为关闭状态。新版插件若要求更多权限，也需用户重新启用。

要发布自己的插件，运行 `node scripts/pack-plugin.mjs path/to/plugin --author "You"`，生成 `plugins/dist/<id>-<version>.zip` 并更新 `plugins/index.json`。请提交这两个文件。

## 应用开发者参考

- 接口定义位于 `src/plugins/types.ts`，宿主及生命周期位于 `src/plugins/host.ts`，已安装插件的加载器位于 `src/plugins/external.ts`，测试位于 `tests/plugins.test.ts`。
- 内置插件在 `src/plugins/builtin/index.ts` 中注册。
- Rust 层只列举和读取插件文件，相关代码位于 `src-tauri/src/plugins.rs`。插件的代码由前端执行。
