---
name: mac-computer-use
description: 在 Mac 上操控桌面应用和平台发布/后台网页、录屏。Agent 自带 computer use 工具时优先用它，没有才用本技能。分两种模式：后台模式（scripts/mac-ax，AX 读写 + 窗口截屏 + 本地 OCR，不抢焦点、不动鼠标）给桌面应用用；前台模式（scripts/human，真鼠标真键盘，轨迹、速度、落点、按键节奏都像人）用于平台发布页、创作者后台以及 AX 摸不到的界面。普通网页优先用 Agent 自带的、能操作主 Chrome 的浏览器工具，没有或用不了再用 browser-chrome。Prefer the agent's built-in computer use tool when available; otherwise use this skill to control macOS apps in the background via AX (mac-ax) and drive publishing/creator-studio web pages in the foreground with human-like input (human). For ordinary web pages prefer the agent's own tool that drives the user's main Chrome; fall back to browser-chrome.
---

# 操控 Mac：后台模式和前台模式

- **优先用自带工具**：当前 Agent 自带 computer use 工具（截屏、点击、打字等）时，优先直接用它；没有自带 computer use 时，再用本技能的 `mac-ax` / `human` 脚本。两种方式都遵守下面的边界与安全规矩。

**浏览器与操控分工（先按对象选）**：

| 对象 | 用哪个方式 | 为什么 |
|---|---|---|
| 普通网页（查资料、看邮件、学校门户、图书馆预约等） | **Agent 自带的、能操作主 Chrome 的浏览器工具**，没有或用不了再用 `browser-chrome` | 直接操作主 Chrome 标签页，不占键鼠、速度快，用完关掉标签页 |
| 平台发布页与创作者后台（防检测 / 防限流） | **前台模式** `human` | 平台会检测浏览器自动化或无轨迹点击；真鼠标真键盘在主 Chrome 前台操作，轨迹和按键节奏像人 |
| 桌面应用（备忘录、访达、系统设置……） | **后台模式** `mac-ax` | 不抢焦点、不动鼠标，用户照常用电脑 |
| 系统文件选择框、自绘画布、AX 摸不到的地方 | **前台模式** `human` | 后台够不着 |

- **普通网页优先用 Agent 自带的、能操作主 Chrome 的浏览器工具（应用内置的浏览器面板没有登录态，不算），没有或用不了再用 `browser-chrome`；只有平台发布和后台页面走前台真鼠标（`human`）**。
- 走前台模式操作平台发布与后台页面时，只用主 Chrome（用户平常用的那个、已登录的），不用 CatBox 应用里内置的网页、不用独立隔离的浏览器、不另开浏览器或配置，也不用 Chrome 扩展类工具（自带的或 `browser-chrome`）去碰平台发布和后台页面（防留下被接管的痕迹）。
- 在网页上**读**可以走后台：`mac-ax tree Chrome` 读控件和坐标、`mac-ax ocr Chrome` 认字、`mac-ax shot` 截图，网页察觉不到；**动**（点、打字、滚、拖）只走前台 `human`。
- 不可撤回的操作（付款、发送、公开、删除）无论哪个模式，执行前都先问用户。

---

## 一、后台模式（桌面应用）

```bash
AX="$HOME/CatBox/skills/mac-computer-use/scripts/mac-ax"
```

### 1. 检查权限与找应用

```bash
"$AX" doctor                             # 只读检查辅助功能与录屏权限，并显示真正的宿主 App（不弹窗）
"$AX" doctor --prompt                    # 缺权限时用：自动调用系统申请接口把宿主 App 登记进列表并打开设置页
"$AX" doctor --prompt --only screen      # 仅补录屏权限时，自动登记并直达「录屏与系统录音」设置页
"$AX" apps                               # 列出运行中的桌面应用、PID 和 Bundle ID
"$AX" windows 备忘录                        # 列出窗口编号、标题与位置（支持应用名/子串/Bundle ID/PID）
```

**缺权限引导规矩**：
- 先跑 `"$AX" doctor`（不弹窗）确认缺少哪项权限；
- 确实需要用户授权时，**先跑 `"$AX" doctor --prompt`**（若只缺录屏则加 `--only screen`），它会自动调用系统主动申请接口（`AXIsProcessTrustedWithOptions(prompt: true)`、`CGRequestScreenCaptureAccess()`）把 `CatBox.app`（或当前宿主 App）登记进系统设置列表并打开对应设置页；
- 然后告诉用户直接在已打开的「系统设置」页面里拨开开关即可，**不要让用户手动点 `+` 找应用文件**（若在 CatBox 桌面版里，用户也可从顶部菜单「显示 › 系统权限」里一键触发）。
- 无人值守测试或仅排查状态时，只跑不带 `--prompt` 的 `"$AX" doctor`，不要弹窗抢焦点。

### 2. 看界面（控件树 + 增量 Diff，省 Token）

```bash
"$AX" tree 备忘录                          # 输出交互与关键文本节点 @a1..@aN 及坐标
"$AX" tree 备忘录 --find "发送"            # 按关键字过滤
"$AX" tree 备忘录 --window "#1" --all      # 指定窗口、展开非交互节点
"$AX" tree 备忘录 --diff                   # 仅输出相对上次快照的 +/~/- 增量变化（无变化输出 unchanged）
"$AX" get 备忘录 @a12                      # 读取完整长文本（不截断，密码框自动脱敏为 ***）
```

### 3. 后台点、写、调菜单、批处理（0 鼠标移动、不碰剪贴板）

```bash
"$AX" click 备忘录 @a5                     # 按上次 tree 的 @aN 点（不移动物理鼠标）
"$AX" click 备忘录 "发送"                  # 或直接按标签 / Role:标签（如 Button:"保存"）
"$AX" set 备忘录 @a3 "今天要买牛奶"   # 后台直接写值并回读校验，绝不覆盖剪贴板
"$AX" menu 预览 --list                   # 先看顶层菜单名（避免猜中英文）
"$AX" menu 预览 "文件" --list            # 看子菜单项
"$AX" menu 预览 "文件 > 导出"            # 后台直接触发菜单项
```

连续多步用 `batch` 一次跑完，减少来回轮次并直接拿最终 `diff`：

```bash
"$AX" batch Calculator --steps '[
  {"op":"click","target":"7"},
  {"op":"click","target":"×"},
  {"op":"click","target":"6"},
  {"op":"click","target":"="},
  {"op":"sleep","ms":100},
  {"op":"diff"}
]'
```

### 4. 自绘界面 / 画布：本地 Vision OCR 与后台单窗截屏

当 AX 树读不到文字（如视频剪辑软件的时间线、Canvas 画面），**先跑本地 Vision OCR**，不把整张图塞进视觉模型：

```bash
"$AX" ocr 预览                           # 后台截该窗口并跑本地中英文 Vision OCR，输出 @oN 与屏幕逻辑坐标
"$AX" ocr-file /tmp/screen.png           # 对任意本地图片跑本地 OCR（不消耗视觉 Token）
"$AX" shot 预览 /tmp/win.png --max-dim 1600   # 真要看画面时再后台截单个窗口（哪怕被挡住也能截）
```

`ocr` 输出的坐标 `[x,y wxh]` 已换算为 macOS 屏幕逻辑点；如果该区域连 AX 点击也不支持，可直接拿中心点和宽高交给前台模式的 `human click`。

---

## 二、前台模式（平台发布与后台页面，以及后台够不着的地方）

Agent 自带 computer use 工具（截屏、点、打字）的，前台操作平台发布与后台页面先用它；没有才用下面的 `human`。下面的规矩（先告诉用户、切到前台、先看再动、步骤之间停一停、异常就停下问）两种都照做。

```bash
HU="$HOME/CatBox/skills/mac-computer-use/scripts/human"
```

`human` 发真的鼠标键盘事件，做得像人：鼠标走不规则的弯路（有时 S 形、有时略弯，不是完美弧线）、先快后慢、带手抖；不一下点准，而是先一大步甩到附近（多半差一点、有时冲过头，偏差跟距离成正比），再看着光标小步修正一到三下进到按钮里，按钮越小修得越多，到了偶尔再挪一两个点；落点在按钮框里随机偏，不总在正中；移到了停一下再按，按下抬起之间有长有短；打字每个键间隔不一，偶尔停顿。首次运行自动编译（和 `mac-ax` 共用缓存目录）。坐标是屏幕逻辑点，`mac-ax tree` / `ocr` 给的坐标直接能用。

```bash
"$HU" click 640 400 --box 120x36     # 点按钮：给按钮宽高，落点在框里随机；--double 双击、--right 右键
"$HU" move 640 400                    # 只移过去（悬停）
"$HU" type 'hello 123'                # 逐字敲英文、数字、标点
"$HU" paste '中文标题'                # 中文和长文字走粘贴：⌘V 也按人的节奏按，贴完把剪贴板原样还原
"$HU" key enter                       # 单键；组合键加 --cmd --shift --alt --ctrl，如 key a --cmd
"$HU" scroll 600 --at 800 500         # 先移到那一块，再一下一下往下滚 600 点（负数往上）
"$HU" drag 100 200 400 200            # 按住拖
"$HU" pause 800 2500                  # 两步之间随机停一会儿
"$HU" where                           # 现在鼠标在哪
"$HU" click 640 400 --dry             # 只打印计划的轨迹和时间，不真动（调试用）
```

**规矩**：

1. 开始前跟用户说一句：「接下来要用前台操控屏幕，先别动鼠标键盘，做完告诉你。」用户在用电脑时不开始。在 CatBox 里运行时，先占 `screen` 锁亮起屏幕右上角「请勿操作键鼠」浮窗（`human` 每次执行前台操作会自动续占 `screen` 锁；使用 Agent 自带 computer use 工具时，开始前调 `POST http://127.0.0.1:4500/api/locks/take` 传 `{"name":"screen","chat":"<对话编号>","what":"正在做什么","hold":true}`，做完调 `POST /api/locks/give` 传 `{"name":"screen","chat":"<对话编号>","hold":true}` 收掉浮窗）。
2. 先把要操作的窗口切到前台（`osascript -e 'tell application "Google Chrome" to activate'`），网页要在前台、可见、有焦点时才动。
3. 每一步先看再动：`mac-ax tree "Google Chrome" --find …` 拿按钮坐标和大小，读不到用 `mac-ax ocr` 或截图；点的时候把宽高交给 `--box`。
4. 点、打字、滚动、拖动、按键全用 `human`；不用 `cliclick`、`osascript keystroke` 直接点或打字（瞬移、没有节奏），也不用 `mac-ax click/set` 动网页。
5. 中文用 `human paste`，英文短词用 `human type`。**地址栏一律粘贴、不逐字敲**：`human key l --cmd` 选中地址栏，`human paste '<完整网址>'`，再 `human key enter`；自带 computer use 工具的也一样，⌘L 后用工具的剪贴板或 `pbcopy` 放好网址、按 ⌘V，原来剪贴板里的内容用完放回去。
6. 步骤之间用 `human pause` 停一停（一般 0.5–3 秒，看完页面再动，长短不一），不连珠炮。
7. `human` 退出码 3 表示鼠标被人动过（离上一步停的位置变了）：立刻停手问用户，不加 `--force` 硬来。
8. 做完把鼠标移到不碍事的地方，释放 `screen` 锁（`POST /api/locks/give` 传 `{"name":"screen","chat":"<对话编号>","hold":true}`）收掉屏幕浮窗，告诉用户「做完了，可以用电脑了」。

### 截屏

```bash
"$HOME/CatBox/skills/mac-computer-use/scripts/mac-ax" shot "Google Chrome" /tmp/win.png --max-dim 1600   # 截单个窗口
screencapture -x /tmp/screen.png                  # 整屏，不出声
```

整屏截图是 Retina 像素，`human` 用逻辑点；比例 = 截图宽 ÷ 屏幕逻辑宽（一般是 2）。`mac-ax` 输出的坐标已经是逻辑点。

### 系统文件选择框填路径

网页点「上传」弹出系统选择框后，**不要**在 `⌘⇧G` 里直接贴完整文件路径后按回车（新版 macOS 的「前往文件夹」下拉框在贴完整文件路径直接回车时会直接关框、不跳转）。改成**先跳目录、再选文件**：

```bash
"$HU" key g --cmd --shift                 # 打开「前往文件夹」
"$HU" paste '/Users/me/Movies'            # 只贴目录路径（不要贴到文件名）
"$HU" pause 400 700
"$HU" key enter                           # 若下拉列表未自动选中，双击下拉首项跳转进目录
"$HU" pause 400 800
# 进入目标目录后，用 mac-ax ocr 定位目标文件名点击选中（或输入文件名前缀高亮），确认选中后再按回车上传
```

## 三、录屏

依赖 `ffmpeg`（没装就 `node ~/CatBox/platform/bin/tools.mjs ensure ffmpeg`）：

```bash
ffmpeg -f avfoundation -list_devices true -i "" 2>&1 | grep -i "capture screen"   # 找屏幕编号，如 [3] Capture screen 0
ffmpeg -y -f avfoundation -framerate 30 -capture_cursor 1 -i "3:none" -t 60 /tmp/rec.mp4
```

需要后台持续录、做完再停时，在 CatBox 里用 `catbox-run.mjs` 起（去掉 `-t`），录完发 `SIGINT`（`kill -INT <pid>`）让 `ffmpeg` 正常写完封装头。
