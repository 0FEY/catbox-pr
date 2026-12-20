#!/bin/zsh
# 试用版：在工作树里改 CatBox 时起一份试，不碰正在用的那份（prod：仓库主目录，4500/4501，数据 ~/.catbox）。
# 试用版：主服务 4510、对话服务 4511，数据目录 ~/.catbox-staging（每次从 ~/.catbox 抄树、Agent 设置、皮肤语言、存储清单；对话另开，不接 prod 的会话，不开外面的口）。
# 用法：在工作树里跑
#   scripts/staging.sh          起或重启这份工作树的试用版，打开 http://127.0.0.1:4510/ 看
#   scripts/staging.sh shell    再起一个连试用版的 Mac 外壳（默认无头，自动化 E2E 用；要看得见窗口加 CATBOX_HEADLESS=0）
#   scripts/staging.sh stop     停掉试用版，连同外壳
# 在 CatBox 对话里跑时，起来的进程都认领给这段对话（bin/catbox-run.mjs）：对话闲 15 分钟或没了，平台自动收。
set -u
here="${0:A:h:h}"
prod="$HOME/.catbox"
[[ "${here:t}" == platform && -d "${here:h}/runtime" ]] && prod="${here:h}/runtime"
[[ -d "$HOME/CatBox/runtime" ]] && prod="$HOME/CatBox/runtime"
st="$HOME/.catbox-staging"
run="$here/bin/catbox-run.mjs"
shellpid="$st/shell.pid"
# 外壳不占 4510/4511，按端口找不到：按记下的进程号收（还得是 Electron，免得进程号被别人复用）
stop_shell() {
  [[ -f "$shellpid" ]] || return 0
  local pid=$(<"$shellpid")
  node "$run" --stop "试用版外壳" >/dev/null 2>&1
  [[ -n "$pid" ]] && ps -o command= -p "$pid" 2>/dev/null | grep -qi electron && kill "$pid" 2>/dev/null
  rm -f "$shellpid"
}
free() { for p in 4510 4511; do for pid in $(/usr/sbin/lsof -ti tcp:$p -sTCP:LISTEN 2>/dev/null); do kill "$pid" 2>/dev/null; done; done; for i in {1..30}; do /usr/sbin/lsof -ti tcp:4510 -sTCP:LISTEN >/dev/null 2>&1 || /usr/sbin/lsof -ti tcp:4511 -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 0.2; done; }
case "${1:-}" in
  stop) stop_shell; node "$run" --stop "试用版" >/dev/null 2>&1; free; echo "试用版停了"; exit 0 ;;
  shell)
    /usr/sbin/lsof -ti tcp:4510 -sTCP:LISTEN >/dev/null 2>&1 || { echo "试用版没在跑，先跑 scripts/staging.sh" >&2; exit 1; }
    stop_shell
    app="$here/app"
    [[ -e "$app/node_modules" ]] || ln -s "$HOME/CatBox/platform/app/node_modules" "$app/node_modules"
    mkdir -p "$st"
    data="${CATBOX_APP_DATA:-$HOME/Library/Application Support/CatBox-staging}"
    out=$(node "$run" --name "试用版外壳" --cwd "$app" -- "CATBOX_PORT=4510 CATBOX_APP_DATA='$data' CATBOX_DEV=1 CATBOX_HEADLESS=${CATBOX_HEADLESS:-1} exec ./node_modules/.bin/electron ." 2>&1) || { echo "$out" >&2; exit 1; }
    echo "$out" | sed -n 's/.*进程 \([0-9]*\).*/\1/p' | head -1 > "$shellpid"
    echo "试用版外壳：$out"
    exit 0 ;;
esac
stop_shell
free
mkdir -p "$st"
for f in roots.json agents.json theme.json inventory.json; do [[ -f "$prod/$f" ]] && cp "$prod/$f" "$st/$f"; done
# 对话清单在正式版的个人数据目录（对话目录的 .catbox/）里
prod_roots="$(cd "$prod/.." && pwd)/chats/.catbox/roots.json"
[[ -f "$prod_roots" ]] && cp "$prod_roots" "$st/roots.json"
CATBOX_HOME="$st" CATBOX_PORT=4510 CATBOX_CHAT_PORT=4511 CATBOX_STAGING=1 "$here/scripts/start.sh" | sed 's/^CatBox：/试用版：/'
# 认领给起它的对话（不在 CatBox 对话里跑、或正式版没开时跳过）
if [[ -n "${CATBOX_EDIT_ID:-}" ]]; then
  for p in 4510 4511; do for pid in $(/usr/sbin/lsof -ti tcp:$p -sTCP:LISTEN 2>/dev/null); do node "$run" --adopt "$pid" --name "试用版" >/dev/null 2>&1; done; done
fi
exit 0
