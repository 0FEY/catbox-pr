---
name: catbox-connections
description: 用 CatBox 平台统一管理的账号连接：取 Google（Drive / Photos / YouTube / Health）临时令牌、带 B站 / 抖音 / 视频号 / 小红书 / YouTube 后台 / TikTok 的网页登录态发请求、查看哪些已连接、需要时请用户去「设置 › 连接」授权或登录。用于任何对话里要读写 Google Photos / Drive、查 YouTube 数据，或要以已登录身份访问这些平台接口时。
---

# CatBox 平台连接

账号连接归平台管，所有对话都能用。凭证不进对话文件夹、不进 Git；只在本机 `127.0.0.1:4500` 上取用。

## 看有哪些连接

```bash
curl -s http://127.0.0.1:4500/api/connections | jq '.list[] | {id, name, connected, client, scopes, missing}'
```

- `connected: false` 或 `missing` 非空：请用户到「设置 › 连接」点「授权」（Google）或「登录」（网页平台），不要自己去弄密钥。
- 网页登录项 `unknown: true` 表示桌面外壳（Mac 或 Windows）没开，暂时查不到也用不了。
- Google 各项 `client: false`（或授权时报「还没配 Google 客户端」）：先照下一节配客户端，再请用户点「授权」。

## 配 Google 客户端（第一次用 Google 时）

Google 授权要用户自己 Google Cloud 项目里的一个 OAuth 客户端。登录、点同意都由用户在主 Chrome 里做，Agent 只说下一步点哪里、最后把文件放好：

1. 打开 `https://console.cloud.google.com/`，新建一个项目（名字随意）。
2. 「API 和服务 › 库」里启用要用的接口：Drive 用 Google Drive API，Photos 用 Photos Library API，YouTube 用 YouTube Data API v3 和 YouTube Analytics API，健康数据用 Google Health API。
3. 「OAuth 同意屏幕」：用户类型选「外部」，填应用名和邮箱；「测试用户」里加上用户自己的 Google 账号。
4. 「凭据 › 创建凭据 › OAuth 客户端 ID」，应用类型选「桌面应用」，建好后下载 JSON。
5. 把下载的 JSON 存成 CatBox 根目录下的 `runtime/connections/google/client.json`（不进 Git、不进备份），再请用户到「设置 › 连接」点「授权」。

## Google：取临时令牌

```bash
curl -s -H 'X-Catbox: 1' 'http://127.0.0.1:4500/api/connections/token?id=google&scopes=photos'
# → { "access_token": "...", "expires_at": 1797... }
```

- `scopes` 用逗号分隔：`drive`、`photos`（appendonly + readonly.appcreateddata，只能往里传、只看得到本应用传的）、`youtube`（youtube.readonly + yt-analytics.readonly）、`health`（Google Health API 只读：活动与运动、健康指标、睡眠；Pixel Watch / Fitbit 的数据走它，不用 Fitbit Web API）。
- 然后自己带 `Authorization: Bearer <access_token>` 调 Google 官方接口；令牌约 1 小时过期，过期再取。
- 令牌不要写进文件、日志或回复里。

## 网页平台：带登录态发请求

```bash
curl -s -X POST -H 'X-Catbox: 1' -H 'Content-Type: application/json' http://127.0.0.1:4500/api/connections/fetch \
  -d '{"id":"bilibili","url":"https://api.bilibili.com/x/web-interface/nav"}'
# → { "status": 200, "headers": {...}, "body": "<响应原文>" }
```

- `id`：`bilibili`、`douyin`、`weixin`（视频号）、`xiaohongshu`、`youtube-studio`、`tiktok`。
- 只许发到该平台自己的域名（其他域名直接拒绝）；可带 `method`、`headers`、`body`。
- 请求由桌面外壳在共享登录空间里发出，Cookie 不会交给你；需要操作网页本身（点按钮、上传）仍用各自的浏览器工具。
- `youtube-studio` 不开登录窗（Google 不让内嵌浏览器登录），从主 Chrome 导入：用 browser-chrome 读出 `youtube.com`、`google.com` 的 Cookie（这一步固定用它，Agent 自带的浏览器工具读不到 Cookie），在同一段代码里直接 `POST /api/connections/import`（`{ id: "youtube-studio", cookies }`，带 `X-Catbox: 1`），不打印、不读出 Cookie。设置里点「登录」会把这段代码发给猫窝对话。

## 模板声明要用的连接

在模板的 `template.json` 里写，平台据此显示「谁在用」、提示缺的授权；卸掉后没人用的连接标「闲置」，用户确认后才删：

```json
"connections": ["google:photos", { "id": "google", "scopes": ["drive"] }, "bilibili"]
```
