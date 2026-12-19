#!/bin/sh
# Tidewatch statusLine wrapper for Claude Code.
#
# Claude Code pipes a JSON document (including rate_limits.five_hour / seven_day)
# to the statusLine command on stdin, roughly 3 times per second while active.
# We save it where Tidewatch can read it (at most once per MIN_INTERVAL seconds),
# then forward the same input to whatever statusLine command was configured
# before, so existing integrations keep working.
#
# No external dependencies (no jq): the previous command lives in a plain text file.
umask 077
MIN_INTERVAL=15
dir="${XDG_CONFIG_HOME:-$HOME/.config}/tidewatch"
mkdir -p "$dir"

input=$(cat)

out="$dir/statusline-input.json"
write=1
if [ -f "$out" ]; then
  mtime=$(stat -c %Y "$out" 2>/dev/null) && {
    age=$(( $(date +%s) - mtime ))
    [ "$age" -ge 0 ] && [ "$age" -lt "$MIN_INTERVAL" ] && write=0
  }
fi
if [ "$write" = 1 ]; then
  tmp="$dir/.statusline-input.$$"
  if printf '%s' "$input" > "$tmp"; then
    mv "$tmp" "$out"
  else
    rm -f "$tmp"
  fi
fi

orig="$dir/original-statusline.cmd"
if [ -s "$orig" ]; then
  printf '%s' "$input" | sh -c "$(cat "$orig")"
fi
exit 0
