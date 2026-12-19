#!/bin/sh
# Tidewatch statusLine wrapper for Claude Code. Installed and updated by the app.
#
# Claude Code pipes a JSON document (including rate_limits.five_hour / seven_day)
# to the statusLine command on stdin, several times per second while active.
# We save it next to this script, where Tidewatch reads it (at most once per
# MIN_INTERVAL seconds), then forward the same input to whatever statusLine
# command was configured before, so existing integrations keep working.
umask 077
MIN_INTERVAL=15
dir=${0%/*}

input=$(cat)

save() {
  out="$dir/statusline-input.json"
  if [ -f "$out" ] && mtime=$(stat -c %Y "$out" 2>/dev/null); then
    age=$(( $(date +%s) - mtime ))
    [ "$age" -ge 0 ] && [ "$age" -lt "$MIN_INTERVAL" ] && return
  fi
  tmp="$dir/.statusline-input.$$"
  if printf '%s' "$input" > "$tmp"; then mv "$tmp" "$out"; else rm -f "$tmp"; fi
}

# Payloads lack rate_limits until the first API response: keep the last good reading.
case "$input" in
  *'"rate_limits"'*) save ;;
esac

orig="$dir/original-statusline.cmd"
if [ -s "$orig" ]; then
  printf '%s' "$input" | sh -c "$(cat "$orig")"
fi
exit 0
