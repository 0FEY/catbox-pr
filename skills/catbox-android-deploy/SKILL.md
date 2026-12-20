---
name: catbox-android-deploy
description: 打包 CatBox 安卓 APK、安装到 USB 真手机或无头模拟器、自动配对，并通过真机 WebView DevTools 跑完首屏 DOM 验收。用于装到新手机、更新安卓 App、或改完移动端界面后做真机回归验证。
---

# CatBox 安卓打包、装机与真机验收

把安卓装机与移动端防回归检查固化为一条命令，不靠人肉翻看、不把细节塞进常驻 `AGENTS.md`。

## 一键执行

正式包默认关闭 WebView 调试（避免插 USB 暴露配对凭据）；跑 DevTools DOM 验收前，先在手机端「系统 › 设置 › 通用」打开「WebView 调试」开关，验完再关掉。

```bash
# 1. 打包 CatBox.apk → 安装到 USB 真手机 → 自动配对 4502 → 真机 WebView DOM 验收
zsh skills/catbox-android-deploy/scripts/deploy-and-verify.sh

# 2. 仅对已装好的手机跑真机 WebView 验收（不重打 APK）
zsh skills/catbox-android-deploy/scripts/deploy-and-verify.sh --verify-only

# 3. 装到指定设备/无头模拟器并连试用版 4510 验收
zsh skills/catbox-android-deploy/scripts/deploy-and-verify.sh --staging <adb设备号>
```

## 模拟器：谁开谁关

模拟器一个就占 4–5 GB，只在验收时开，验完当场关：

```bash
# 开：经平台起，记在这段对话名下；对话闲 3 分钟平台自动关
node ~/CatBox/platform/bin/catbox-run.mjs --name 模拟器 --idle 3 -- "emulator -avd <名字> -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect"
adb wait-for-device && until [ "$(adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do sleep 2; done
# ……跑第 3 条验收……
# 关
node ~/CatBox/platform/bin/catbox-run.mjs --stop 模拟器
```

不要用 `nohup` 或 `&` 自己起模拟器：没登记的无头模拟器，只要没有对话在忙满 3 分钟，平台就会收掉。USB 真手机不归这里管，不会被关。

## 固化的验收防线（脚本自动校验）

1. **配对在线校验**：检查 `GET http://127.0.0.1:4500/api/devices` 存在在线设备（正式版模式）。
2. **手机顶栏校验**：`#mtop` 可见、三主 Tab 依次为 `列表 / 对话 / 页面`、右上角 `#mtop-refresh` 存在。
3. **冷启响应式防回归**：即使 WebView 首屏 URL 没带 `?phone=1`，对话 `iframe` 仍必须自动识别手机形态（`data-phone` 生效、底部仅显示单个 `#mmodel` 胶囊按钮、桌面 3 个 `.pick` 下拉全部隐藏）。
4. **静默不抢焦点**：全程纯命令行 + `adb forward` DevTools 协议完成，绝不拉起 GUI 窗口或抢占前台焦点。
