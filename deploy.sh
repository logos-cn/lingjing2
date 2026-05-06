#!/usr/bin/env bash
set -euo pipefail

# ==========================================
# 灵境 2.0 部署脚本
# ==========================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WWW_ROOT="/var/www/lingjing2"
LOG_DIR="/var/log/lingjing"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[${TIMESTAMP}]${NC} $*"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()  { echo -e "${RED}[ERROR]${NC} $*"; }

# Ensure required directories
mkdir -p "${LOG_DIR}" "${WWW_ROOT}"

# ── Backend ──────────────────────────────
log "Building backend..."
cd "${SCRIPT_DIR}/backend"
npm run build

# Run backend tests (fail loudly)
log "Running backend tests..."
npm run test || { err "Backend tests failed, aborting deploy."; exit 1; }

# ── Frontend ─────────────────────────────
log "Building frontend..."
cd "${SCRIPT_DIR}/frontend"
npm run build

# ── Stop existing services ───────────────
if pm2 list | grep -q lingjing-backend; then
  log "Stopping existing backend via PM2..."
  pm2 stop lingjing-backend
fi

# Kill any leftover manual node processes on port 3000
if fuser 3000/tcp &>/dev/null; then
  warn "Killing leftover process on port 3000..."
  fuser -k 3000/tcp || true
  sleep 1
fi

# ── Deploy frontend ──────────────────────
log "Deploying frontend to ${WWW_ROOT}..."
rm -rf "${WWW_ROOT:?}"/*
cp -r "${SCRIPT_DIR}/frontend/dist/"* "${WWW_ROOT}/"

# ── Start backend via PM2 ────────────────
log "Starting backend via PM2..."
cd "${SCRIPT_DIR}" && pm2 start ecosystem.config.cjs --only lingjing-backend
pm2 save

# ── Reload nginx ─────────────────────────
log "Reloading nginx..."
nginx -t && nginx -s reload

# ── Health check ─────────────────────────
sleep 2
if curl -sf http://127.0.0.1:3000/health > /dev/null 2>&1; then
  log "Backend health check: OK"
else
  err "Backend health check FAILED"
  exit 1
fi

if curl -sf http://127.0.0.1/ > /dev/null 2>&1; then
  log "Frontend health check: OK"
else
  err "Frontend health check FAILED"
  exit 1
fi

log "Deploy complete!"
