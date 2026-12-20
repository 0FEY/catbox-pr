#!/bin/zsh
# 重开 CatBox 的 Mac 应用（打包完换上新的）：退出再打开。服务不跟着停，对话不断，在对话里跑也行。
# 用法：scripts/reopen-app.sh [应用在哪，默认 ~/Applications/CatBox.app]
# 有项目在忙（直播中，见 catbox.json 的 busy）就不重开：重开会关掉项目在窗口里开的网页（直播间读评论的那些）。
set -u
app="${1:-$HOME/Applications/CatBox.app}"
api="${CATBOX_API:-http://127.0.0.1:${CATBOX_PORT:-4500}}"
busy="$(curl -s -m 8 "$api/api/busy" | /usr/bin/python3 -c 'import sys,json; print("、".join(json.load(sys.stdin).get("busy",[])))' 2>/dev/null)"
[[ -z "$busy" ]] || { echo "「$busy」正在忙（直播中），不重开" >&2; exit 1; }
osascript -e 'tell application id "local.catbox.workbench" to quit' >/dev/null 2>&1
for i in {1..50}; do pgrep -f "$app/Contents/MacOS/" >/dev/null || break; sleep 0.2; done
open "$app"
