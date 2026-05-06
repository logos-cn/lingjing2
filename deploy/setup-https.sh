#!/usr/bin/env bash
# ==========================================
# 灵境 2.0 HTTPS 部署脚本（Let's Encrypt）
#
# 前置条件: 已有域名解析到服务器 IP
# 用法: sudo bash setup-https.sh your-domain.com
# ==========================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

if [ $# -lt 1 ]; then
    echo -e "${RED}用法: sudo bash setup-https.sh your-domain.com${NC}"
    exit 1
fi

DOMAIN="$1"
NGINX_CONF_DIR="/etc/nginx/sites-available"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "${SCRIPT_DIR}")"

echo -e "${GREEN}[1/4] 安装依赖...${NC}"
apt-get update -qq
apt-get install -y -qq nginx certbot python3-certbot-nginx 2>/dev/null

echo -e "${GREEN}[2/4] 配置 Nginx（仅 HTTP）...${NC}"
sed "s/YOUR_DOMAIN/${DOMAIN}/g" "${SCRIPT_DIR}/nginx-lingjing2.conf" \
    > "${NGINX_CONF_DIR}/lingjing2"

# 确保只保留 HTTP 部分（SSL 部分仍为注释）
ln -sf "${NGINX_CONF_DIR}/lingjing2" /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default

nginx -t && nginx -s reload

echo -e "${GREEN}[3/4] 签发 Let's Encrypt 证书...${NC}"
certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --email "admin@${DOMAIN}" --redirect

echo -e "${GREEN}[4/4] 验证自动续签...${NC}"
certbot renew --dry-run

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  HTTPS 部署完成！${NC}"
echo -e "${GREEN}  访问地址: https://${DOMAIN}${NC}"
echo -e "${GREEN}  证书自动续签: systemctl status certbot.timer${NC}"
echo -e "${GREEN}========================================${NC}"
