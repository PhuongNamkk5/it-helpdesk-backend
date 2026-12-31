set -euo pipefail
npm ci --include=dev
export FRONTEND_DIR="$(mktemp -d)"
git clone --quiet https://github.com/PhuongNamkk5/it-helpdesk-frontend.git "$FRONTEND_DIR"
git -C "$FRONTEND_DIR" checkout --quiet --detach 3d1c666b18988ce3a61eaf88af3c7d6f25a5ffa0
npm --prefix "$FRONTEND_DIR" ci --include=dev
npm run build:demo
