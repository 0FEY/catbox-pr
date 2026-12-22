#!/bin/zsh
# 把 CatBox 打成安卓 App（android/），并装到 USB 连着的手机上带入配对地址和证书指纹：
#   scripts/build-android.sh                      打包并装到 USB 真手机（自动配对正式版 4502）
#   scripts/build-android.sh --apk-only <路径>     只打 APK 不装
#   scripts/build-android.sh --staging <设备号>    打包装到指定设备/模拟器，经 adb reverse 连试用版 4510
# 不用 Gradle：aapt2 + javac + d8 + zipalign + apksigner，几秒打完。
set -euo pipefail
here="${0:A:h}"; repo="${here:h}"; src="$repo/android"
sdk="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
bt="$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)"
jar="$(ls -d "$sdk"/platforms/android-* | sort -V | tail -1)/android.jar"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"; export PATH="$JAVA_HOME/bin:$PATH"

default_home="$HOME/.catbox"
[[ "${repo:t}" == platform && -d "${repo:h}/runtime" ]] && default_home="${repo:h}/runtime"
[[ -d "$HOME/CatBox/runtime" ]] && default_home="$HOME/CatBox/runtime"
run="${CATBOX_HOME:-$default_home}"; mkdir -p "$run"

tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cp -R "$src/res" "$tmp/res"; mkdir -p "$tmp/res/drawable-nodpi"
swift "$here/icon.swift" "$repo/web/logo.svg" "$tmp/res/drawable-nodpi/icon_front.png" 432 inset=0.63
"$bt/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
"$bt/aapt2" link -o "$tmp/base.apk" -I "$jar" --manifest "$src/AndroidManifest.xml" --java "$tmp/gen" "$tmp/res.zip" \
  --min-sdk-version 29 --target-sdk-version 34 --version-code "$(date +%y%m%d%H)" --version-name "$(date +%Y.%m.%d)"
mkdir -p "$tmp/classes" "$tmp/dex"
# 编译出错要停下：只滤掉警告再显示，退出码照 javac 的（以前被 || true 吞了，编译失败也打出一个空壳 APK 说「打好了」）
javac_ok=0
java_files=("$tmp/gen"/**/*.java(N) "$src/src"/**/*.java(N))
javac -nowarn -source 11 -target 11 -cp "$jar" -d "$tmp/classes" "${java_files[@]}" >"$tmp/javac.log" 2>&1 || javac_ok=$?
grep -v '^警告\|^warning\|^注\|^Note' "$tmp/javac.log" || true
(( javac_ok == 0 )) || { echo "安卓编译出错，没打包" >&2; exit 1; }
class_files=("$tmp/classes"/**/*.class(N))
"$bt/d8" --lib "$jar" --min-api 29 --output "$tmp/dex" "${class_files[@]}"
(cd "$tmp/dex" && zip -q -j "$tmp/base.apk" classes.dex)
"$bt/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"

mode="${1:-}"
# 签名钥匙：总仓库根目录 signing/ 里有发布钥匙就用它（发 Release、自己手机升级都是同一把）；没有（开源用户）用这台机器运行目录里的，没有就生成一把
ks="$run/android.keystore"
[[ "${repo:t}" == platform && -f "${repo:h}/signing/android.keystore" ]] && ks="${repo:h}/signing/android.keystore"
[[ "$mode" != "--apk-only" || -f "$ks" ]] || ks="$tmp/android.keystore"
# 签名口令不写死在脚本里：优先环境变量 CATBOX_ANDROID_KEYSTORE_PASS，其次运行目录 android-keystore.pass（权限 600）；
# 首次自动生成本地钥匙时随机生成并写入 android-keystore.pass；已有钥匙但缺少口令则报错退出。
ks_pass_file="$run/android-keystore.pass"
ks_pass="${CATBOX_ANDROID_KEYSTORE_PASS:-}"
if [[ -z "$ks_pass" && -f "$ks_pass_file" ]]; then
  ks_pass="$(head -n 1 "$ks_pass_file" | tr -d '\r\n')"
fi
if [[ ! -f "$ks" ]]; then
  if [[ -z "$ks_pass" ]]; then
    ks_pass="$(openssl rand -hex 24 2>/dev/null || node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
    if [[ "$ks" != "$tmp/"* ]]; then
      (umask 077 && print -r -- "$ks_pass" > "$ks_pass_file")
      chmod 600 "$ks_pass_file"
    fi
  fi
  CATBOX_KS_PASS="$ks_pass" keytool -genkeypair -keystore "$ks" -storepass:env CATBOX_KS_PASS -keypass:env CATBOX_KS_PASS -alias catbox -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=CatBox" >/dev/null 2>&1
elif [[ -z "$ks_pass" ]]; then
  print -r -- "缺少安卓签名钥匙口令（$ks）：请设置环境变量 CATBOX_ANDROID_KEYSTORE_PASS，或将口令写入 $ks_pass_file（chmod 600）" >&2
  exit 1
fi
out="$run/CatBox.apk"
[[ "$mode" == "--apk-only" ]] && out="${2:?--apk-only 后面写 apk 放哪}"
rm -f "$out" "${out}.idsig"
CATBOX_KS_PASS="$ks_pass" "$bt/apksigner" sign --ks "$ks" --ks-pass env:CATBOX_KS_PASS --key-pass env:CATBOX_KS_PASS --out "$out" "$tmp/aligned.apk"
echo "打好了：$out"

[[ "$mode" != "--apk-only" ]] || exit 0
command -v adb >/dev/null || exit 0
# 装机时占住这台手机：别的对话也在用它就排队
with_phone() { local dev="$1"; shift; node "$repo/bin/lock.mjs" "adb:$dev" --what "装安卓 App" -- "$@"; }

if [[ "$mode" == "--staging" ]]; then
  dev="${2:?--staging 后面写 adb 设备号}"
  adb -s "$dev" reverse tcp:4510 tcp:4510 >/dev/null
  with_phone "$dev" adb -s "$dev" install -r "$out" >/dev/null
  echo "装到 $dev 上了（试用版 4510）"
  adb -s "$dev" shell am start -n local.catbox.workbench/.MainActivity --es direct "http://127.0.0.1:4510/" >/dev/null
  exit 0
fi

phones=(${(f)"$(adb devices 2>/dev/null | awk -F'\t' '$2=="device" && $1 !~ /^emulator-/ {print $1}')"})
(( ${#phones} )) || { echo "没检测到 USB 真手机，APK 在 $out"; exit 0; }
for phone in $phones; do
  with_phone "$phone" adb -s "$phone" install -r "$out" >/dev/null
  echo "装到手机 $phone 上了"
  api="${CATBOX_API:-http://127.0.0.1:${CATBOX_PORT:-4500}}"
  info="$(curl -s --max-time 3 -X POST -H 'X-Catbox: 1' "$api/api/devices/pair" || true)"
  links="$(print -r -- "$info" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log((d.links||[]).join(','));" 2>/dev/null || true)"
  pin="$(print -r -- "$info" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.pin||'');" 2>/dev/null || true)"
  if [[ -n "$links" && -n "$pin" ]]; then
    adb -s "$phone" shell am start -n local.catbox.workbench/.MainActivity --es links "$links" --es pin "$pin" >/dev/null
    echo "配对地址和证书指纹已带入 $phone"
  else
    echo "正式版服务没开或没配证书，未自动带入地址" >&2
  fi
done
