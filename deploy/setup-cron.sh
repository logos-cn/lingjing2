#!/usr/bin/env bash
# ==========================================
# 灵境 2.0 定时任务安装脚本
#
# 安装数据库每日备份 + 证书续签提醒
# 用法: bash setup-cron.sh
# ==========================================

set -euo pipefail

GREEN='\033[0;32m'
NC='\033[0m'
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo -e "${GREEN}安装定时任务...${NC}"

# 数据库每日备份（凌晨 3:00）
BACKUP_CRON="0 3 * * * ${SCRIPT_DIR}/backup-db.sh >> /var/log/lingjing-backup.log 2>&1"

# 如果 crontab 中还没有这个任务就加入
if ! crontab -l 2>/dev/null | grep -q "backup-db.sh"; then
    (crontab -l 2>/dev/null || true; echo "${BACKUP_CRON}") | crontab -
    echo -e "${GREEN}  ✓ 数据库每日备份（每天 03:00）${NC}"
else
    echo -e "${GREEN}  ✓ 备份定时任务已存在${NC}"
fi

echo -e "${GREEN}定时任务安装完成！${NC}"
echo ""
echo "当前 crontab:"
crontab -l 2>/dev/null | grep -v '^#' | grep -v '^$' || echo "  (空)"
