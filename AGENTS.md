# CatBox 工作台

本机的 Agent 工作台：对话是一棵树，每段对话一个目录，随时换 Agent（Claude Code / Codex / Antigravity）。三个核心概念：**模板（Template）**、**对话（Chat）**、**页面（Tab）**。

| 目录 | 职责 |
|---|---|
| `platform/` | 平台本体：主服务、对话服务、外壳页面、Mac / Windows / Android 外壳（细则见 `platform/AGENTS.md`） |
| `templates/` | 模板：固定的几页 + 技能 + 服务（`template.json` + `SKILL.md`），脱离平台也能当技能用 |
| `skills/` | 全局共享 Agent 技能（`SKILL.md`） |
| `chats/` | 你自己的对话与数据（`.catbox/chat.json` 声明来自哪个模板），不进仓库 |
| `tools/` | 本机共用的模型与工具，不进仓库 |
| `runtime/` | 本机运行态、日志、证书、配对设备、临时附件，不进仓库 |

## 安装

装、设置、升级、卸载猫窝，或者用户问「怎么设置」「去哪看日志」时，照 [INSTALL.md](INSTALL.md) 做：步骤、能直接调的设置接口和目录速查都在里面，不用读代码。

## 模板

- 现成的模板：旅游 TravelCat（`github.com/guigulaoshi/travelcat`，装到 `templates/trip-planner`）、自媒体 CupCat（`github.com/guigulaoshi/cupcat`）。装法见 [INSTALL.md](INSTALL.md) 第 4 步。
- 用户要做的事有现成模板、而 `templates/` 里还没装时，先说一句要装哪个、能做什么，装上后用这个模板新建对话去做，不要建一段空白对话写 Markdown 顶替模板的页。

## 规矩

- **设计理念：自主可见，心里有数**：做功能、改界面前先对着 `docs/design.zh.md`「设计理念」两条（自主、可见）检查。
- 密钥、Cookie、私钥、数据库、大模型绝不进 Git；账号授权统一放平台「设置 › 连接」。
- 每段对话的规矩和长期上下文写在它的 `AGENTS.md`（`chats/` 下的放对话目录根上；在外面或自己是 Git 仓库的放 `.catbox/AGENTS.md`），逐级继承，每次对话自动读；固定三段：规范、现状、资料。
- Mac 和 Windows 都要能用：系统差别只写在兼容层（平台用 `platform/lib/os.mjs`，模板和技能用同步进自己目录的 `portable.mjs`，源头 `platform/lib/portable.mjs`，改了跑 `node platform/bin/portable-sync.mjs`），别处不直接判断 `win32`、不直接起 `npm` 和 Python（`platform/test/portable.test.mjs` 拦）；细则见 `platform/AGENTS.md`「跨系统」。
- 自动化测试不弹窗、不抢焦点：无头浏览器用 `chrome-headless-shell`，Electron 测试传 `CATBOX_HEADLESS=1`。
- 界面中英双语：外壳给每个页签 iframe 带 `?lang=zh|en` 并 `postMessage({ catbox: 'lang', lang })`；按钮与页签 `white-space: nowrap`，用户数据标 `translate="no"`。
