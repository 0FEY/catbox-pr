#!/bin/zsh
# macOS 命令行起停 CatBox 服务的入口：补好 PATH（从别处调起时没有 Homebrew 的 node）后交给跨平台的 bin/start.mjs，做法只在那一份里。
# 用法同 bin/start.mjs（main、all [--wait|--force]、fresh、stop、down、boot）；这里的 restart 是先收工再全新起，等于 start.mjs boot。
here="${0:A:h:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[[ "${1:-}" == restart ]] && { shift; set -- boot "$@"; }
exec node "$here/bin/start.mjs" "$@"
