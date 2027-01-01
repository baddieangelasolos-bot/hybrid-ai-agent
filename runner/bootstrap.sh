#!/bin/sh
# One-time setup on the phone (T33). Creates private settings and the `edith` command. Prints no secrets.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
command -v node >/dev/null 2>&1 || { echo "Install Node first: pkg install nodejs" >&2; exit 2; }
DIR="$HOME/.edith-runner"; ENVF="$DIR/env"
umask 077
mkdir -p "$DIR" "$HOME/edith-workspace"
chmod 700 "$DIR"
if [ ! -f "$ENVF" ]; then
  {
    for n in CLI_BRIDGE_SECRET EDITH_RUNNER_CALLBACK_SECRET EDITH_CLI_TOKEN; do
      printf '%s=%s\n' "$n" "$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))')"
    done
    echo "EDITH_APP_URL=https://hybrid-ai-agent.vercel.app"
    echo "EDITH_CALLBACK_URL=https://hybrid-ai-agent.vercel.app/api/runner/callback"
  } > "$ENVF"
  echo "Settings created."
else
  echo "Settings already exist, kept as they are."
fi
chmod 600 "$ENVF"
BIN="${PREFIX:-$HOME/.local}/bin"
mkdir -p "$BIN"
cat > "$BIN/edith" <<EOF
#!$(command -v sh)
case "\${1:-}" in
  cli) exec node "$HERE/cli/phone.mjs" ;;
  pair) exec node "$HERE/cli/pair.mjs" ;;
  status|tasks) exec node "$HERE/cli/local.mjs" "\$1" ;;
  code) shift; exec node "$HERE/cli/edith.mjs" "\$@" ;;
  *) echo "edith pair | edith cli | edith code | edith status | edith tasks" ;;
esac
EOF
chmod 700 "$BIN/edith"
echo "Done. Command installed: $BIN/edith"
