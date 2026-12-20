#!/bin/zsh
# 导出干净的开源版目录（只含 Git 跟踪的文件，不含私库历史、.catbox/、.local/、node_modules/ 和本机文件）：
#   scripts/export-oss.sh <目标根目录>                  按全部 oss.json 清单各导一个仓库到 <目标根目录>/<repo>/
#   scripts/export-oss.sh <repo 名> <导出目录>           只导一个清单（scripts/export-oss.sh --list 看全部）
#   scripts/export-oss.sh --skill <技能名> <导出目录>   导出单个技能（skills/<技能名>/）
set -euo pipefail
here="${0:A:h:h}"
root="${here:h}"

if [[ "${1:-}" == "--skill" ]]; then
  name="${2:-}"
  dest="${3:-}"
  [[ -n "$name" && -n "$dest" ]] || { echo "用法：scripts/export-oss.sh --skill <技能名> <导出目录>" >&2; exit 1; }
  src="${CATBOX_SKILLS:-$root/skills}/$name"
  [[ -d "$src" ]] || { echo "找不到技能目录：$src" >&2; exit 1; }
  mkdir -p "$dest"
  rsync -a --delete \
    --exclude='.git' \
    --exclude='.catbox' \
    --exclude='.local' \
    --exclude='node_modules' \
    --exclude='.DS_Store' \
    --exclude='*.log' \
    --exclude='signing' \
    --exclude='*.keystore' \
    --exclude='*.jks' \
    --exclude='*.p12' \
    --exclude='android-keystore.pass' \
    "$src/" "$dest/"
  echo "已导出纯净版技能（$name）：$dest"
  exit 0
fi

exec node "$here/bin/export-oss.mjs" "$@"
