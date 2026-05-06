# 灵境 2.0 部署指南

适用于 Ubuntu 24.04 服务器，小范围使用场景。

## 架构

```
浏览器 ──► Nginx (:80/443) ──► 前端静态文件 (/var/www/lingjing2)
                  │
                  └──► /api/* ──► PM2 (Node :3000) ──► PostgreSQL :5432
                                                         Redis :6379
```

## 初次部署

### 1. 安装系统依赖

```bash
# Node.js 18+ (推荐 18 LTS)
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
apt-get install -y nodejs nginx

# PM2
npm install -g pm2
```

### 2. 启动基础设施

```bash
cd /home/devuser/Lingjing2.0

# 安装 Docker（如果没有）
apt-get install -y docker.io docker-compose-v2

# 启动 PostgreSQL + Redis
docker compose up -d

# 确认
pg_isready -h 127.0.0.1 -p 5432 -U postgres
redis-cli ping
```

### 3. 配置环境变量

```bash
cp backend/.env.example backend/.env
# 编辑 backend/.env：
#   - JWT_SECRET, JWT_REFRESH_SECRET 改为随机字符串
#   - API_KEY_ENCRYPTION_SECRET 改为 32 位随机字符串
#   - REGISTRATION_OPEN=false（可选，关闭公开注册）
#   - COOKIE_SECURE=true（HTTPS 时启用）
#   - LLM_API_KEY=你的 API Key
```

### 4. 执行部署

```bash
bash deploy.sh
```

`deploy.sh` 会自动：构建前后端 → 跑测试 → 停止旧服务 → 部署前端到 Nginx → PM2 启动后端 → 健康检查。

### 5. 配置 Nginx

```bash
cp deploy/nginx-lingjing2.conf /etc/nginx/sites-available/lingjing2
# 编辑，替换 YOUR_DOMAIN 为实际域名（暂无域名则改为 _）
ln -sf /etc/nginx/sites-available/lingjing2 /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && nginx -s reload
```

### 6. 配置 HTTPS（需要域名）

```bash
sudo bash deploy/setup-https.sh your-domain.com
```

证书到期前 Certbot 会自动续签（`systemctl status certbot.timer` 确认）。

### 7. 安装定时任务

```bash
bash deploy/setup-cron.sh
```

安装：数据库每日备份（凌晨 3:00，保留 30 天）。

## 日常运维

### 重启后端

```bash
pm2 restart lingjing-backend
pm2 logs lingjing-backend     # 查看日志
```

### 重新部署

```bash
cd /home/devuser/Lingjing2.0
git pull                      # 拉取最新代码
bash deploy.sh                # 重新构建 + 部署
```

### 数据库备份和恢复

```bash
# 手动备份
bash deploy/backup-db.sh

# 恢复
gunzip -c 备份文件.sql.gz | psql -h 127.0.0.1 -U postgres lingjing2
```

### 查看状态

```bash
pm2 status                          # 后端进程状态
docker compose ps                   # 数据库/缓存状态
systemctl status nginx              # Nginx 状态
df -h                               # 磁盘使用
```

## 目录结构

| 路径 | 说明 |
|------|------|
| `/home/devuser/Lingjing2.0` | 项目根目录 |
| `/var/www/lingjing2` | 前端静态文件（Nginx 根目录） |
| `/home/devuser/.pm2/logs` | PM2 日志 |
| `/home/devuser/backups/lingjing2` | 数据库备份 |
| `/var/log/lingjing-backup.log` | 备份任务日志 |

## 注意事项

- PM2 内存限制 1G，AI 生成大量内容时会波动
- SSE 代理超时设为 3600s，支持长时 AI 流式生成
- 数据库备份保留 30 天，至少保留 10 份
- 默认管理员 `admin` / `Admin123456`，首次使用请修改密码
