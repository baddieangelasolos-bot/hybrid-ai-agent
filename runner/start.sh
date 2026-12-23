#!/bin/sh
# EDITH runner launcher (T28). The supervisor itself is src/supervisor.mjs (Node), so it works the same in Termux and PRoot Ubuntu.
HERE="$(cd "$(dirname "$0")" && pwd)"
command -v node >/dev/null 2>&1 || { echo "Node.js is not installed. In Termux run: pkg install nodejs" >&2; exit 2; }
exec node "$HERE/src/supervisor.mjs" "$@"
