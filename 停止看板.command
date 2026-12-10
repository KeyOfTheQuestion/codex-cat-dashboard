#!/bin/bash
set -euo pipefail

label="local.codex-usage-display"
domain="gui/$(id -u)"
for agent in "$label-adb-auto" "$label-auto"; do
  if [[ -f "$HOME/Library/LaunchAgents/$agent.plist" ]]; then
    launchctl disable "$domain/$agent"
    if launchctl print "$domain/$agent" >/dev/null 2>&1; then
      launchctl bootout "$domain/$agent"
    fi
  fi
done
for agent in "$label-adb" "$label"; do
  if launchctl list "$agent" >/dev/null 2>&1; then
    launchctl remove "$agent"
  fi
done
echo "Mac 用量服务已停止。"
