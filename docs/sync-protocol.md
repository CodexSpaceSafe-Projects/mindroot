# 同步协议

本页说明 Mindroot 应用与同步服务器之间的接口。客户端实现在 `src/sync/` 中，`cloudApi.ts` 为以下每个调用提供一个方法。服务器代码独立于本仓库。

所有调用均位于 `/api/v1`。导图以文件文本形式传输，服务器按原样保存。另见[功能指南](features.md)。

## 登录

请求可通过两种方式验证身份。

- **Cookie**（应用和 API 使用同一地址的网页端）。Cookie `mr_session` 的属性为 `HttpOnly; Secure; SameSite=Lax`。修改数据的请求还须发送标头 `X-Mindroot-Client: web`。
- **Bearer 令牌**（桌面和移动应用，以及与 API 使用不同地址的网页端）。请求须包含标头 `Authorization: Bearer <token>`。令牌保存在应用的密钥存储中。

| 调用 | 响应 |
|---|---|
| `POST /auth/link` `{email}` | 始终返回 `202`，避免泄露账号是否存在。发送链接 `<address of the web app>/app/#/auth/<token>`。令牌长度为 43 个字符。链接一次有效，15 分钟后过期。 |
| `POST /auth/link/peek` `{token}` | 返回链接对应的 `{email}`，不会消耗链接。如果当前设备并未申请该链接，应用会先询问是否登录。 |
| `POST /auth/link/verify` `{token, device}` | 返回 `{token, user:{id,email,plan}}`。请求携带 `X-Mindroot-Client: web` 且设置了 Cookie 时，`token` 为 `null`。 |
| `POST /auth/logout` | 结束会话。 |
| `GET /me` | 返回 `{id, email, plan, usage:{bytes, storageBytes, maps, maxMaps, unlimited}, billing:{enabled, customer}}`。 |
| `DELETE /me` | 返回 `{ok, purgeAfterDays}`。账号无法再次登录，数据在 30 天后移除。 |

通行密钥使用 WebAuthn，无需用户名。

| 调用 | 响应 |
|---|---|
| `POST /auth/passkey/register/start` | `{options}` |
| `…/register/finish` `{credential, name}` | `{id, name}` |
| `POST /auth/passkey/login/start` | `{challengeId, options}` |
| `…/login/finish` `{challengeId, credential, device}` | 与 `link/verify` 相同。 |
| `GET /me/passkeys` | `[{id, name, createdAt}]` |
| `DELETE /me/passkeys/{id}` | 删除通行密钥。 |

`options` 和 `credential` 使用 WebAuthn JSON，二进制值用 base64url 编码。

## 导图

| 调用 | 响应和行为 |
|---|---|
| `GET /changes?since=<seq>&limit=<n>` | 返回 `{changes:[{id, rev, deleted, size, updatedAt, seq}], cursor, more}`。`seq` 在每个账号内单调递增。每页最多 500 条，根据 `more` 判断是否继续请求。 |
| `GET /maps/{id}` | 返回导图文本（`text/plain; charset=utf-8`）和 `ETag: "<rev>"`。已删除的导图返回 `404`。 |
| `PUT /maps/{id}` | **必须**发送标头 `If-Match: <rev>`，其值是客户端编辑所依据的修订号，新建导图使用 `0`。请求体为导图文本。成功时返回 `200 {rev, seq}`。服务器端有较新内容时，不写入，并返回 `409 {error:"conflict", message, rev, text, deleted}` 及当前修订的文本。 |
| `DELETE /maps/{id}` | 可选标头 `If-Match: <rev>`。提供后，较新修订中的导图不会被删除，并以上述格式返回 `409`。删除标记（修订号加 1，不含文本）保留 90 天，用于通知其他设备。 |
| `GET /maps/{id}/revisions`、`GET /maps/{id}/revisions/{rev}` | 返回版本历史，包括当前修订和 90 天内最近的 30 个修订。 |

导图 ID 长度为 1 至 64 个字符，可用字符为 `A-Z a-z 0-9 _ -`。导图文本使用 UTF-8，不含 NUL 字符，大小不超过 **5 MB**。

## 图片

`HEAD`、`GET`、`PUT /assets/<sha256 in lower case hex>.<png|jpg|webp|gif>`。服务器会验证内容是否匹配哈希值，以及文件开头的字节是否匹配文件类型。单张图片最大 **10 MB**。先上传图片，再上传引用它的导图。

## 导出和计费

`GET /export` 返回 ZIP 文件，内含 `maps/<id>.jsonl` 和 `assets/<name>`。`POST /billing/checkout` 和 `POST /billing/portal` 返回 `{url}`，即应用将在系统浏览器中打开的付款页面地址。服务器不提供付费方案时返回 `404`。

## 错误

错误使用 JSON 格式 `{"error": <code>, "message": <words for a person>}`。超出额度的响应还包含 `what`（`storage`、`maps` 或 `assets`）、`used` 和 `limit`。

| 代码 | 状态 | 说明 |
|---|---|---|
| `bad_request` | 400 | |
| `unauthorized` | 401 | 无有效会话，或链接已使用、过期或未知。 |
| `quota_exceeded` | 402 | 方案额度已满，仍可读取、导出和删除。 |
| `not_found` | 404 | |
| `conflict` | 409 | 见 `PUT` 和 `DELETE`。 |
| `too_large` | 413 | |
| `rate_limited` | 429 | |
| `upstream` | 502 | 付款服务未响应。 |

## 客户端同步流程

1. **拉取。** 调用 `GET /changes?since=<cursor>`，直至 `more` 为 `false`。对每个变更，客户端跳过已拥有的修订。如果本地导图自上次同步的基准版本以来没有变化，就采用服务器版本。如果两边都修改过，则使用 Git 同步的三方合并算法对基准、本地和服务器版本进行合并。如果服务器删除了本地编辑过的导图，则保留本地导图。
2. **推送。** 对每张与基准版本不同的本地导图，先上传图片，再发送带 `If-Match` 的 `PUT` 请求。收到 `409` 时，合并响应中的文本并重试 `PUT`，最多 4 次。删除本地导图时，发送带 `If-Match` 的 `DELETE` 请求。收到 `409` 时会恢复导图，保留编辑。
3. **保存同步状态。** 只在服务器接受导图后更新该导图的基准。拉取中的所有导图都成功同步后，才保存游标。

基准版本和游标都保存在设备的浏览器数据库中，不参与同步。如果缺少它们，客户端会在没有基准的情况下合并，可能报告更多冲突，但不会丢失数据。
