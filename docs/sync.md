# 资料库与导图文件格式

Mindroot 桌面版将导图、图片、附件和自定义模板存放在应用数据目录中的 `vault/` 文件夹。网页版将导图和相关数据保存在浏览器的 IndexedDB。启用[云同步](sync-cloud.md)后，应用同步导图和导图引用的图片。

```text
<app-data>/
  vault/
    maps/<id>.jsonl        每张导图一个文件
    assets/<sha256>.<ext>   按内容保存的图片和附件
    templates/<id>.jsonl   自定义模板
  cache/<id>.json          可按需重建的缩略图和搜索文本
```

在 macOS 上，`<app-data>` 为 `~/Library/Application Support/app.mindroot.desktop`。应用通过临时文件写入并重命名来保存导图。升级后仍从原有目录读取本机已保存的导图。

## 导图文件（格式版本 3，JSON Lines）

每行是一条 JSON 记录。首行的 `map` 记录包含导图元数据和布局设置。后续记录按类型和 ID 排序，字段顺序固定。

```jsonl
{"t":"map","v":3,"meta":{"id":"map1","title":"示例导图","createdAt":1,"updatedAt":2,"nodeCount":2,"tags":[]},"root":"a1","layout":"mindmap","edge":"curve","themeId":"mint","bg":"dots"}
{"t":"node","id":"a1","parentId":null,"children":["b2"],"text":"中心节点"}
{"t":"node","id":"b2","parentId":"a1","children":[],"text":"子节点","image":{"asset":"<sha256>.png","w":200,"h":120}}
{"t":"rel","id":"r1","from":"a1","to":"b2"}
```

- 节点位置由布局从节点树计算。没有父节点的浮动节点会保留 `pos`。
- 节点还可包含 `tags`、`due`、`done`、`mapLink`（`{mapId, nodeId?}`）、`attachments`、`sticky` 和 `notesFmt`。连线可保存 `arrow` 和 `dash`。
- `group` 记录保存一组同级节点，`sum` 记录保存概要括号。文件头可保存 `font`、`dir` 和 `customTheme`。
- 图片和附件使用文件内容的 SHA-256 作为文件名。同一文件内容可以由多张导图引用。
- 缩略图和搜索文本可以根据导图重新生成，保存在资料库之外。

## 兼容性

版本 3 在版本 2 的基础上增加了可选字段以及 `group` 和 `sum` 记录。版本 2 的文件可以直接打开，下一次保存时会写为版本 3。早期的单个 JSON 文档（`<id>.json`）仍可打开，下次保存时会转换为 JSON Lines。

读取和保存时会保留无法识别的文件头字段、节点字段和记录类型。若需在多台设备上打开同一批导图，请使用兼容的 Mindroot 版本。
