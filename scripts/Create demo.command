#!/bin/bash
# Double-click to create the company that the demo shows. Close this window to stop it.
cd "$(dirname "$0")/.." || exit 1

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

fin() { echo; echo "$1"; read -r -p "Press Enter to close."; exit 1; }
command -v node >/dev/null || fin "Node is missing. Install it from https://nodejs.org and open this file again."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' || fin "Your Node is $(node -v) and it needs 22.18 or newer."
if [ ! -d node_modules/hono ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then npm install || fin "The dependencies could not be installed."; fi
if [ ! -f dist/index.html ]; then npm run build || fin "It could not be built."; fi

PORT=3000
while nc -z localhost "$PORT" 2>/dev/null; do PORT=$((PORT + 1)); done
export PORT DEMO=new DATA_DIR=data-new
(for _ in $(seq 60); do nc -z localhost "$PORT" 2>/dev/null && open "http://localhost:$PORT" && break; sleep 0.25; done) &
node --disable-warning=ExperimentalWarning server/index.ts
fin "Baseplate has stopped."
