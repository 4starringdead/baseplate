#!/bin/bash
# Doble clic para abrir la demo de Baseplate. Cierra esta ventana para pararla.
cd "$(dirname "$0")" || exit 1

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

fin() { echo; echo "$1"; read -r -p "Pulsa Intro para cerrar."; exit 1; }
command -v node >/dev/null || fin "No encuentro Node. Instálalo desde https://nodejs.org y vuelve a abrir este archivo."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' || fin "Tu Node es $(node -v) y hace falta el 22.18 o posterior."
if [ ! -d node_modules/hono ]; then npm install || fin "No se han podido instalar las dependencias."; fi
if [ ! -f dist/index.html ]; then npm run build || fin "No se ha podido compilar."; fi

PORT=3000
while nc -z localhost "$PORT" 2>/dev/null; do PORT=$((PORT + 1)); done
export PORT DEMO=1 DEMO_LANG=es DATA_DIR=data-demo
(for _ in $(seq 60); do nc -z localhost "$PORT" 2>/dev/null && open "http://localhost:$PORT" && break; sleep 0.25; done) &
node --disable-warning=ExperimentalWarning server/index.ts
fin "Baseplate se ha parado."
