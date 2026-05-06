#!/usr/bin/env bash
# ==========================================
# 灵境 2.0 数据库备份脚本
#
# 用法:
#   手动执行: ./backup-db.sh
#   定时任务: crontab -e 添加:
#     0 3 * * * /home/devuser/Lingjing2.0/deploy/backup-db.sh >> /var/log/lingjing-backup.log 2>&1
# ==========================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/home/devuser/backups/lingjing2}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP=$(date '+%Y%m%d_%H%M%S')
BACKUP_FILE="${BACKUP_DIR}/lingjing2_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[$(date)] 开始备份数据库..."

# 从 docker-compose 或本地 PostgreSQL 备份
if docker ps --format '{{.Names}}' 2>/dev/null | grep -q postgres; then
    # Docker 方式
    docker exec -i "$(docker ps --format '{{.Names}}' | grep postgres | head -1)" \
        pg_dump -U postgres lingjing2 | gzip > "${BACKUP_FILE}"
else
    # 本地 PostgreSQL
    PGPASSWORD=postgres pg_dump -h 127.0.0.1 -U postgres lingjing2 | gzip > "${BACKUP_FILE}"
fi

echo "[$(date)] 备份完成: ${BACKUP_FILE} ($(du -h "${BACKUP_FILE}" | cut -f1))"

# 清理过期备份
DELETED=$(find "${BACKUP_DIR}" -name "lingjing2_*.sql.gz" -mtime +${RETENTION_DAYS} -delete -print | wc -l)
if [ "${DELETED}" -gt 0 ]; then
    echo "[$(date)] 清理了 ${DELETED} 个过期备份（保留最近 ${RETENTION_DAYS} 天）"
fi

# 保留最近备份数量（兜底，至少保留 10 份）
BACKUP_COUNT=$(find "${BACKUP_DIR}" -name "lingjing2_*.sql.gz" | wc -l)
if [ "${BACKUP_COUNT}" -gt 50 ]; then
    find "${BACKUP_DIR}" -name "lingjing2_*.sql.gz" -printf '%T+ %p\n' | sort | head -n -10 | awk '{print $2}' | xargs rm -f
    echo "[$(date)] 已裁剪备份，保留最近 10 份"
fi

echo "[$(date)] 备份任务完成。当前备份数: ${BACKUP_COUNT}"
