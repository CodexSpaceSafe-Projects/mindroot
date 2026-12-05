# Mindroot 协作中继

中继服务器在共享 Mindroot 导图的用户之间传递实时编辑。每张共享导图有一个房间，中继只转发和保存不透明的 Yjs 更新。

- **身份验证**：每组用户共用一个 `SECRET`。房间名取 `HMAC(secret, "room:" + mapId + ":" + random)` 的前 40 位十六进制字符，客户端须发送 `HMAC(secret, "token:" + room)`。令牌无效时，中继以代码 `4401` 关闭连接。
- **限制**：最多 50 个房间，每个房间最多 20 个客户端，每条消息不超过 10 MB。超出限制时使用关闭代码 `4429` 或 `1009`。
- **存储**：每个房间的状态通过原子写入保存到 `DATA_DIR/<room>.bin`。
- **健康检查**：`GET /healthz` 返回 `ok`。

## 运行

```bash
cd server/relay && npm install
SECRET="$(openssl rand -hex 32)" PORT=8787 DATA_DIR=./data node src/index.js
```

也可使用 Docker，见 `Dockerfile` 开头的说明。应用通过 `wss://` 连接，请在中继前部署 TLS 反向代理。以下是 Caddy 配置示例。

```
relay.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

在 Mindroot 中进入「设置 → 实时协作」，输入服务器地址 `wss://relay.example.com`，再粘贴同一密钥。

请使用足够长的随机密钥并妥善保管。持有密钥的人可以为任何已知的房间名生成令牌。
