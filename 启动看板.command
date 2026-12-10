#!/bin/bash
set -euo pipefail

cd -- "$(dirname -- "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! command -v codex >/dev/null; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    set +u
    source "$HOME/.nvm/nvm.sh"
    set -u
  fi
fi

node_bin="$(command -v node)" || { echo "找不到 Node.js"; exit 1; }
codex_bin="$(command -v codex)" || { echo "找不到 Codex CLI"; exit 1; }
label="local.codex-usage-display"
auto_service_label="$label-auto"
auto_watch_label="$label-adb-auto"
domain="gui/$(id -u)"
port=8765
url="http://127.0.0.1:$port/"
log_dir="$(getconf DARWIN_USER_TEMP_DIR)"
service=(/usr/bin/env "PATH=$PATH" "CODEX_DISPLAY_CLI=$codex_bin" "CODEX_DISPLAY_PORT=$port"
  "CODEX_HOME=${CODEX_HOME:-$HOME/.codex}" "CODEX_DISPLAY_WORKBUDDY=${CODEX_DISPLAY_WORKBUDDY:-auto}"
  "WORKBUDDY_CONFIG_DIR=${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}" "$node_bin" "$PWD/server.mjs")

write_agent() {
  local agent="$1" file="$2"
  shift 2
  "$node_bin" --input-type=module - "$agent" "$log_dir" "$@" <<'NODE' |
const [Label, logs, ...ProgramArguments] = process.argv.slice(2);
console.log(JSON.stringify({
  Label,
  ProgramArguments,
  KeepAlive: true,
  StandardOutPath: `${logs}${Label}.log`,
  StandardErrorPath: `${logs}${Label}.err`,
}));
NODE
    /usr/bin/plutil -convert xml1 -o "$file" -
  /usr/bin/plutil -lint "$file" >/dev/null
}

if [[ "${1:-}" == "--auto" ]]; then
  adb_bin="$(command -v adb)" || { echo "找不到 Android 调试桥（adb）"; exit 1; }
  agents="$HOME/Library/LaunchAgents"
  log_dir="$HOME/Library/Logs/"
  mkdir -p "$agents" "$log_dir"
  write_agent "$auto_service_label" "$agents/$auto_service_label.plist" "${service[@]}"
  write_agent "$auto_watch_label" "$agents/$auto_watch_label.plist" \
    "$node_bin" "$PWD/adb-reverse.mjs" "$adb_bin" --all "$port"

  if launchctl list "$label" >/dev/null 2>&1; then
    launchctl remove "$label"
  fi
  for agent in "$auto_service_label" "$auto_watch_label"; do
    if launchctl print "$domain/$agent" >/dev/null 2>&1; then
      launchctl bootout "$domain/$agent"
    fi
    launchctl enable "$domain/$agent"
    launchctl bootstrap "$domain" "$agents/$agent.plist"
  done
elif ! curl --fail --silent --max-time 1 "${url}api/usage" >/dev/null &&
  ! launchctl print "$domain/$auto_service_label" >/dev/null 2>&1; then
  if launchctl list "$label" >/dev/null 2>&1; then
    launchctl remove "$label"
  fi
  launchctl submit -l "$label" -o "${log_dir}codex-usage-display.log" \
    -e "${log_dir}codex-usage-display.err" -- \
    "${service[@]}"
fi

for attempt in {1..20}; do
  if curl --fail --silent --max-time 1 "${url}api/usage" >/dev/null; then
    break
  fi
  if [[ "$attempt" == 20 ]]; then
    echo "Mac 用量服务未启动，请查看 $log_dir 中的用量服务日志。"
    exit 1
  fi
  sleep 0.25
done

if [[ "${1:-}" == "--auto" ]]; then
  if launchctl list "$label-adb" >/dev/null 2>&1; then
    launchctl remove "$label-adb"
  fi
  echo "用量服务和手机自动连接将在登录 Mac 后启动。"
  exit 0
fi

if [[ "${1:-}" == "--mac-only" ]]; then
  echo "Mac 看板：$url"
  exit 0
fi

use_web=false
if [[ "${1:-}" == "--web" ]]; then
  use_web=true
  shift
fi

serial="${1:-}"
if [[ -n "$serial" && "$serial" == *:* ]]; then
  adb connect "$serial"
fi
if [[ -z "$serial" ]]; then
  devices="$(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }')"
  if [[ -z "$devices" ]] || [[ "$devices" == *$'\n'* ]]; then
    echo "请连接一台红米，或把无线调试主界面的 IP:端口作为启动参数。"
    echo "Mac 看板：$url"
    exit 2
  fi
  serial="$devices"
fi

adb -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null
adb_bin="$(command -v adb)"
device_serial="$(adb -s "$serial" shell getprop ro.serialno | tr -d '\r' || true)"
has_dashboard=false
if adb -s "$serial" shell pm path local.codex.display | grep -q '^package:'; then
  has_dashboard=true
fi
if [[ -n "$device_serial" ]] && { [[ "$has_dashboard" == false ]] ||
  ! launchctl print "$domain/$auto_watch_label" >/dev/null 2>&1; }; then
  watch_label="local.codex-usage-display-adb"
  if launchctl list "$watch_label" >/dev/null 2>&1; then
    launchctl remove "$watch_label"
  fi
  launchctl submit -l "$watch_label" -e "${log_dir}codex-usage-display-adb.err" -- \
    "$node_bin" "$PWD/adb-reverse.mjs" "$adb_bin" "$serial" "$device_serial" "$port"
fi
if [[ "$use_web" == false && "$has_dashboard" == true ]]; then
  adb -s "$serial" shell am start -n local.codex.display/.MainActivity
  echo "已打开红米上的橘猫看板。"
else
  adb -s "$serial" shell am start -a android.intent.action.VIEW -d "$url"
  echo "红米网页看板：$url"
fi
