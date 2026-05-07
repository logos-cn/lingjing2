# 灵境 2.0 开发文档

版本：2026-05-07
状态：活跃开发中
说明：本文档以当前代码库为准，供开发会话即刻上手。
- **生产环境**：`112.124.59.54:/home/devuser/Lingjing2.0`（阿里云 ECS, Ubuntu 24.04）
- **本地开发**：`/root/.openclaw/workspace/Lingjing2.0`

### 变更记录

| 时间 | 变更 |
|------|------|
| 2026-05-07 09:15 | **安全与性能审查修复 (15项)**：🔴P0 — ai-provider 消除 ~160 行重复上下文构建 / usage 锁收拢到 try/finally / rate-limit 迁移 Redis / chapter reorder 显式 rollback。🟡P1 — extraction 提取 executeExtractionPipeline / system-config 5s TTL 缓存 / platform-key 原子 SQL 递增 / ai-task taskMap 持久化 Redis / chapter-model word_count 改用 countChineseWords / novel 批量 CASE UPDATE。🟢P2 — auth 路由严格 5/min 限流 / nginx SSE keepalive / export 统一 htmlToPlainText / 消除 as any / housekeeping 清理快照+旧消息 |
| 2026-05-07 07:30 | **P1 收官**：ECharts 替换 CSS 柱状图（仪表盘+用量报表）/ 编辑器增加表格支持+深层嵌套列表 Markdown / E2E 测试扩展至 8 个（4 文件）/ 新增 useECharts composable + EChart 组件 |
| 2026-05-06 22:30 | **代码审查优化**：速率限制增加内存上限+窗口抖动 / SSE 增加心跳保活+错误处理 / AI Task Map 200 条上限 / 认证路由跳过速率限制 / Redis 错误日志改进 |
| 2026-05-06 20:10 | 项目从服务器同步到本地，搭建开发环境（PG16 + Redis7），72 后端测试 + 9 前端测试通过 |
| 2026-05-06 20:58 | 部署短板补齐：Nginx 配置入仓 + 数据库备份脚本 + Let's Encrypt HTTPS 脚本 + PM2 内存 512M→1G + DEPLOY.md 部署指南 |
| 2026-05-06 20:50 | 更新 DEVELOPMENT.md v2026-05-06 版本记录 |
| 2026-05-06 20:30 | **P0** AI 抽取匹配升级：新增实体指纹（SimHash）+ 层次消歧 + 上下文评分 + 细粒度语义冲突检测 |
| 2026-05-06 20:30 | **P1** 编辑器增强：代码块/下划线/高亮 + 7 条新快捷键 + Markdown 粘贴转换 + 富文本保真 |
| 2026-05-06 20:30 | **P1** 管理后台报表：用量报表 API（hour/day/week/month）+ CSV 导出 + 统计摘要 + 前端柱状图 |
| 2026-05-06 20:30 | **P1** 测试增强：新增 admin-routes.test.ts（9 测试）+ extraction-service.test.ts（8 测试） |
| 2026-05-01 14:40 | 解压项目到 `/home/devuser/Lingjing2.0`，PM2 启动后端（端口 3000），健康检查通过 |
| 2026-05-01 14:45 | 修复日志路径权限（`/var/log/lingjing` → `/home/devuser/.pm2/logs/`） |
| 2026-05-01 14:50 | DEVELOPMENT.md 全面重写，新增快速上手/完整文件清单/数据库 Schema/全量路由表/环境变量参考/Store 速查/引擎管线/AI 凭证链/抽取流程/测试清单/开发路径 |
| 2026-05-01 14:55 | 补遗：前端页面列表加入 `/novels/:id/ai-config`；引擎列表从 5 个扩展到 9 个；新增 `user_preset_settings` 表说明 |
| 2026-05-01 14:57 | 安全审计 + 逻辑审计完成：发现 4 CRITICAL / 4 HIGH / 12 MEDIUM / 8 LOW，开始逐一修复 |
| 2026-05-01 15:00 | 修复完成：JWT 生产环境强制检查 / `new Function()` XSS 移除 / 章节重排两阶段修复 / 抽取跨小说校验 / 500 错误不泄露 / TOCTOU advisory lock / AI 生成期间保存禁用+回滚 / 最后章节保护 / 批量操作错误收集 / 预设删除确认 / 密码最小长度 6→8 / JWT 算法显式 HS256 |
| 2026-05-01 15:12 | 补充修复：previewOnly 跳过快照 / event-service 返回值一致 / 离开未保存提示 / 预设导入后重置表单 / 世界书+事件库+角色卡+抽取审核 空状态+错误处理 / 登录+注册客户端校验 / 前后端构建+110 测试通过 |
| 2026-05-01 15:25 | 中低危修复：抽取重复 job 防护（active job 检查）/ 登录注册响应不再返回 token body / NovelListView 空状态+错误 / NovelSettings wordCountTarget min=1000 / AdminDashboard+AuditLog+UsageStats+ApiKeyManage 加载态+错误处理 / PresetListView 错误处理 |

---

## 0. 快速上手（当前机器）

### 基础设施

#### 本地开发环境

PostgreSQL 16 + Redis 7 通过 apt 安装：
```bash
pg_isready && redis-cli ping   # 确认可用
```

#### 生产环境

```bash
# 启动 PostgreSQL + Redis（如果没跑）
docker compose -f /home/devuser/Lingjing2.0/docker-compose.yml up -d
pg_isready -h 127.0.0.1 -p 5432 -U postgres
redis-cli ping
```

### 后端

#### 本地开发

```bash
cd /root/.openclaw/workspace/Lingjing2.0/backend
npm run build          # 先构建（dist/ 产出 JS 迁移文件）
npm run dev            # tsx watch，端口 3000
npm test               # 72 个测试
```

> **注意**：Knex 迁移需要编译后的 `.js` 文件（在 `dist/database/migrations/`）。开发模式下 `knex.ts` 已配置从 `dist/` 加载迁移。如遇迁移错误，先执行 `npm run build`。

#### 生产环境

后端已通过 PM2 运行在生产模式（`dist/server.js`），端口 3000。

```bash
pm2 list                          # 查看进程状态
pm2 logs lingjing-backend         # 查看日志
pm2 restart lingjing-backend      # 重启
pm2 stop lingjing-backend         # 停止

# 开发模式（手动启停）：
cd /home/devuser/Lingjing2.0/backend && npm run dev   # tsx watch，端口 3000
```

PM2 配置文件：`/home/devuser/Lingjing2.0/ecosystem.config.cjs`
日志文件：`/home/devuser/.pm2/logs/lingjing-backend-*.log`

### 前端

#### 本地开发

```bash
cd /root/.openclaw/workspace/Lingjing2.0/frontend
npm run dev            # Vite，端口 5173，自动代理 /api → 3000
npm run test:unit      # 9 个测试
npm run build          # 生产构建 → dist/
```

#### 生产环境

```bash
cd /home/devuser/Lingjing2.0/frontend
npm run dev            # Vite，端口 5173
npm run build          # 生产构建
```

### 根目录快捷命令

```bash
cd Lingjing2.0
npm run dev:frontend        # 启动前端开发服务器
npm run dev:backend         # 启动后端开发服务器
npm run build:frontend      # 构建前端
npm run build:backend       # 构建后端
npm run test:backend        # 后端单元测试（72 个）
npm run test:frontend       # 前端单元测试（9 个）
npm run test:e2e            # Playwright E2E
npm run ci                  # 全量：测试 + 构建
```

### 默认管理员

- 用户名：`admin`
- 密码：`LingjingAdmin@2026!`（生产环境 .env DEFAULT_ADMIN_PASSWORD）
- 后端 `/api/auth/login` 登录后获得 JWT Cookie

---

## 1. 项目概述

灵境 2.0 是一个面向长篇小说创作的 Web 应用。核心工作流：

创建小说项目 → 管理章节 → 在写作台编辑正文和剧情指导 → 调用 AI 生成/续写/改写 → 保存章节 → 进入资料库与抽取审核流程。

### 架构概览

```
浏览器 (Vue 3 SPA)
  │
  ├─ /api/* ──► Fastify 后端 (端口 3000)
  │               ├─ PostgreSQL 16 张表（数据持久化）
  │               ├─ Redis（会话缓存 + BullMQ 任务队列）
  │               └─ OpenAI 兼容 LLM API（AI 生成与抽取）
  │
  └─ / ────────► Vite 开发服务器 (端口 5173) 或 Nginx 静态文件
```

### 关键设计决策

- **JWT 双 Cookie**：access token（15 分钟）+ refresh token（7 天），同时兼容 `Authorization: Bearer` header
- **AI 凭证优先级**：用户自有 Key > 平台 Key 池（加权随机）> 环境变量 `LLM_API_KEY` > Mock 回退
- **抽取双模**：有 Redis 时走 BullMQ 异步队列，Redis 不可用时同步内联执行
- **自动迁移**：`AUTO_MIGRATE=true`（默认）时，启动自动跑 Knex migration
- **快照机制**：每次 AI 编辑前 + 手动保存时自动创建章节快照（`snapshots` 表）

---

## 2. 技术栈

### 前端

| 技术 | 版本 | 用途 |
|------|------|------|
| Vue 3 | Composition API + `<script setup>` | 框架 |
| TypeScript | 5.x | 类型系统 |
| Vite | 5.x | 构建与开发服务器 |
| Pinia | 2.x | 状态管理（12 个 store） |
| Vue Router | 4.x | 路由（20 条路由，3 套布局） |
| Tiptap | 2.x | 富文本编辑器 |
| Axios | 1.x | HTTP 客户端 |
| Vitest | 3.x | 单元测试 (jsdom) |
| Playwright | 1.x | E2E 测试 |

### 后端

| 技术 | 版本 | 用途 |
|------|------|------|
| Node.js | 18.19.1 | 运行时 |
| Fastify | 4.x | HTTP 框架 |
| TypeScript | 5.6 | 类型系统 |
| Knex | 3.x | SQL 查询构建器 + 迁移 |
| PostgreSQL | 15 | 主数据库 |
| Redis | 7 | 缓存 + BullMQ 队列 |
| BullMQ | 5.x | 任务队列（抽取任务） |
| Zod | 4.x | 输入校验 |
| jsonwebtoken | 9.x | JWT 签发与验证 |
| bcryptjs | 3.x | 密码哈希 |
| dotenv | 16.x | 环境变量加载 |
| Vitest | 3.x | 单元测试 |

### AI 相关

- OpenAI 兼容流式接口（`/chat/completions` SSE）
- 用户自有 Key 优先，平台 Key 池加权随机次之，环境变量兜底
- 无可用凭据且 `ALLOW_MOCK_AI=true` 时回退到内置 mock 生成
- 支持 DeepSeek 思考模式兼容（自动 disable thinking 重试）

---

## 3. 项目结构（完整文件清单）

```
Lingjing2.0/
│
├─ backend/
│  ├─ package.json                     # 后端依赖与脚本
│  ├─ tsconfig.json                    # TypeScript 配置
│  └─ src/
│     ├─ server.ts                     # 入口：app.listen()
│     ├─ app.ts                        # Fastify 实例创建，注册插件/中间件/路由
│     ├─ config/
│     │  └─ env.ts                     # 环境变量解析（Zod schema + 默认值）
│     ├─ controllers/                   # 10 个控制器（请求校验 → 调用 service → 返回响应）
│     │  ├─ admin-controller.ts        # 管理后台（14 个 handler）
│     │  ├─ ai-controller.ts           # AI 生成/续写/改写/扩写/润色/助手（6 个 SSE handler）
│     │  ├─ auth-controller.ts         # 注册/登录/登出/刷新/会话/模型/设置（7 个 handler）
│     │  ├─ chapter-controller.ts      # 章节 CRUD + 重排 + 历史 + 恢复（8 个 handler）
│     │  ├─ character-controller.ts    # 角色卡 CRUD + 确认 + 关系（6 个 handler）
│     │  ├─ event-controller.ts        # 事件 CRUD + 确认（5 个 handler）
│     │  ├─ extraction-controller.ts   # 抽取任务/变更/接受/拒绝/批量（9 个 handler）
│     │  ├─ novel-controller.ts        # 小说 CRUD + 归档 + 风格提取 + 导入（8 个 handler）
│     │  ├─ preset-controller.ts       # 预设导入/列表/详情/编辑/删除/复制/导出/设置（9 个 handler）
│     │  └─ worldbook-controller.ts    # 世界书 CRUD + 确认 + AI 辅助（6 个 handler）
│     ├─ routes/                       # 5 个路由文件（注册 handler 到 Fastify）
│     │  ├─ index.ts                   # 聚合注册入口
│     │  ├─ health.ts                  # GET /health
│     │  ├─ auth.ts                    # /api/auth/* (7 routes)
│     │  ├─ presets.ts                 # /api/presets/* (9 routes)
│     │  ├─ novels.ts                  # /api/novels/* (48 routes, 含 AI/章节/角色/世界书/事件/抽取)
│     │  └─ admin.ts                   # /api/admin/* (14 routes)
│     ├─ services/                     # 22 个服务文件（业务逻辑层）
│     │  ├─ admin-service.ts           # 用户管理/Key管理/用量/审计/报表/系统配置
│     │  ├─ entity-fingerprint.ts      # 🆕 SimHash 64-bit 实体指纹 + 去重（汉明距离 < 8）
│     │  ├─ ai-provider-service.ts     # 核心：streamAction → 组装 prompt → 调 LLM → SSE 推送 → 落库（739 行）
│     │  ├─ ai-task-service.ts         # 后台抽取任务进度追踪（内存 TTL store）
│     │  ├─ auth-service.ts            # 注册/登录/登出/刷新/JWT 签发
│     │  ├─ chapter-service.ts         # 章节 CRUD + 快照 + 消息历史
│     │  ├─ character-service.ts       # 角色卡业务逻辑
│     │  ├─ event-service.ts           # 事件库业务逻辑
│     │  ├─ extraction-helpers.ts      # 抽取辅助：JSON 解析/相似度/冲突检测/关系合并/字段锁（1687 行）
│     │  ├─ extraction-service.ts      # 抽取主流程：触发→调 LLM→解析→去重→生成变更（1561 行）
│     │  ├─ housekeeping-service.ts    # 定时清理过期数据
│     │  ├─ novel-service.ts           # 小说 CRUD + 风格提取 + 项目导入
│     │  ├─ platform-key-service.ts    # Key 池管理：加权选择/加密/连通性测试
│     │  ├─ preset-service.ts          # 预设 CRUD + 导入导出
│     │  ├─ profile-service.ts         # 用户资料/模型配置
│     │  ├─ queue-service.ts           # BullMQ 队列（Redis 不可用时同步回退）
│     │  ├─ rate-limit-service.ts      # 内存滑动窗口限流（60s 窗口）
│     │  ├─ redis-service.ts           # Redis 连接管理
│     │  ├─ session-cache-service.ts   # 会话状态缓存
│     │  ├─ style-guide-service.ts     # AI 风格指南提取
│     │  ├─ system-config-service.ts   # 系统配置读取（带缓存）
│     │  ├─ usage-service.ts           # 用量日志 + 每日配额校验
│     │  └─ worldbook-service.ts       # 世界书业务逻辑
│     ├─ models/                       # 10 个数据模型文件（Knex 查询封装）
│     │  ├─ admin-model.ts             # users/platform_apikeys/usage_logs/audit_logs/system_config
│     │  ├─ auth-model.ts              # users/refresh_sessions
│     │  ├─ chapter-model.ts           # chapters/snapshots/chapter_messages
│     │  ├─ extraction-model.ts        # extraction_jobs/extraction_changes
│     │  ├─ library-model.ts           # novel_world_entries/novel_characters/novel_events
│     │  ├─ mappers.ts                 # DTO 映射函数
│     │  ├─ novel-model.ts             # novels
│     │  ├─ preset-model.ts            # presets + LEFT JOIN user_preset_settings
│     │  ├─ usage-model.ts             # usage_logs 汇总查询
│     │  └─ user-preset-settings-model.ts  # user_preset_settings
│     ├─ engines/                      # 9 个引擎文件（预设处理管线）
│     │  ├─ preset-parser.ts           # SillyTavern 风格 JSON → ParsedPreset（407 行）
│     │  ├─ macro-engine.ts            # {{mustache}} 宏渲染（嵌套深度 12，含格式化辅助函数）
│     │  ├─ prompt-assembler.ts        # 核心管线入口：解析预设→构建消息→排序→正则→上下文源→裁剪
│     │  ├─ regex-engine.ts            # /pattern/flags 正则替换 + 输出清理（去思考标签/JSON fence）
│     │  ├─ chat-squash.ts             # 超上下文预算 80% 时压缩中间消息
│     │  ├─ word-target.ts             # 从 prompt 中检测目标字数
│     │  ├─ preset-settings-merge.ts   # 用户级预设覆盖合并
│     │  ├─ tavern-helper-native.ts    # SillyTavern tavern_helper 原生兼容（压缩/占位符/stop rules）
│     │  └─ tavern-helper-runtime.ts   # JS 沙箱（vm.createContext）运行 tavern_helper 脚本（500 行）
│     ├─ middlewares/
│     │  └─ auth.ts                    # extractToken / requireAuth / requireAdmin
│     ├─ database/
│     │  ├─ knex.ts                    # Knex 实例（pg 客户端，连接池 min=0 max=10）
│     │  ├─ runner.ts                  # 迁移/种子 CLI
│     │  └─ migrations/               # 6 个迁移文件，共 16 张表
│     │     ├─ 202604260001_initial.ts         # 15 张核心表
│     │     ├─ 202604260002_add_novel_events.ts # novel_events 表
│     │     ├─ 202604260003_add_character_templates.ts
│     │     ├─ 202604270001_add_novel_style_guides.ts
│     │     ├─ 202604270002_add_character_field_locks.ts
│     │     └─ 202604280001_add_user_preset_settings.ts
│     ├─ workers/
│     │  └─ extraction-worker.ts       # 引导文件（实际逻辑在 extraction-service.ts）
│     ├─ utils/
│     │  ├─ sse.ts                     # SSE 辅助：initSse / writeSseEvent / closeSse
│     │  └─ errors.ts                  # AppError 类 + invariant 断言
│     └─ types/
│        └─ domain.ts                  # AuthTokenPayload 等类型定义
│
├─ frontend/
│  ├─ package.json                     # 前端依赖与脚本
│  ├─ vite.config.ts                   # Vite + Vue 插件 + /api 代理 + Vitest 配置
│  ├─ playwright.config.ts             # Playwright（Chromium headless, baseURL 4173）
│  └─ src/
│     ├─ api/                          # 5 个 API 模块
│     │  ├─ http.ts                    # Axios 实例（baseURL 配置）
│     │  ├─ auth.ts                    # 认证 API
│     │  ├─ novels.ts                  # 小说/章节/AI/资料库 API
│     │  ├─ presets.ts                 # 预设 API
│     │  └─ admin.ts                   # 管理后台 API
│     ├─ stores/                       # 12 个 Pinia stores
│     │  ├─ auth.ts                    # 认证状态
│     │  ├─ novel.ts                   # 小说与章节
│     │  ├─ chapter.ts                 # 当前章节编辑
│     │  ├─ editor.ts                  # 编辑器状态
│     │  ├─ character.ts               # 角色卡
│     │  ├─ worldbook.ts               # 世界书
│     │  ├─ event-library.ts           # 事件库
│     │  ├─ extraction.ts              # 抽取审核
│     │  ├─ preset.ts                  # 预设
│     │  ├─ background-ai.ts           # 后台 AI 抽取状态
│     │  ├─ admin.ts                   # 管理后台
│     │  ├─ ui.ts                      # UI 状态（toast/sidebar 等）
│     │  └─ index.ts                   # 统一导出
│     ├─ composables/
│     │  ├─ useSsePost.ts             # SSE POST composable（前端消费流式响应）
│     │  └─ useMarkdownPaste.ts       # 🆕 Markdown 粘贴自动转换
│     ├─ router/
│     │  └─ index.ts                   # 20 条路由 + 3 套布局 + beforeEach 守卫
│     ├─ layouts/
│     │  ├─ AuthLayout.vue             # 登录/注册最小布局
│     │  ├─ AppShell.vue               # 主应用壳（侧边栏 + 导航）
│     │  └─ AdminShell.vue             # 管理后台壳
│     ├─ views/                        # 20 个页面组件（全部真实实现）
│     │  ├─ LoginView.vue              # 62 行
│     │  ├─ RegisterView.vue           # 73 行
│     │  ├─ NovelListView.vue          # 89 行
│     │  ├─ NovelCreateView.vue        # 67 行
│     │  ├─ NovelWriteView.vue         # 849 行（写作台，最复杂）
│     │  ├─ NovelSettingsView.vue      # 330 行
│     │  ├─ NovelAiConfigView.vue      # 517 行（AI 配置/预设绑定）
│     │  ├─ WorldBookView.vue          # 302 行
│     │  ├─ CharacterView.vue          # 566 行
│     │  ├─ EventLibraryView.vue       # 260 行
│     │  ├─ ExtractionReviewView.vue   # 340 行
│     │  ├─ PresetListView.vue         # 114 行
│     │  ├─ PresetEditView.vue         # 113 行
│     │  ├─ UserSettingsView.vue       # 204 行
│     │  ├─ AdminDashboardView.vue     # 34 行
│     │  ├─ UserManageView.vue         # 288 行
│     │  ├─ ApiKeyManageView.vue       # 326 行
│     │  ├─ UsageStatsView.vue         # 210 行
│     │  ├─ AuditLogView.vue           # 41 行
│     │  └─ SystemConfigView.vue       # 198 行
│     ├─ components/                   # 9 个通用组件
│     │  ├─ AppDialog.vue              # 模态对话框
│     │  ├─ BackgroundAiStatus.vue     # 后台 AI 状态指示器
│     │  ├─ ManualExtractionTrigger.vue # 手动抽取触发
│     │  ├─ NovelSectionNav.vue        # 小说子导航
│     │  ├─ RichTextEditor.vue         # Tiptap 富文本编辑器（365 行）
│     │  ├─ SectionCard.vue            # 分区卡片容器
│     │  ├─ StatusBadge.vue            # 状态标签
│     │  ├─ ToastStack.vue             # Toast 通知栈
│     │  └─ WorldbookAssistant.vue     # 世界书 AI 助手
│     └─ tests/
│        ├─ setup.ts                   # Vitest 全局 mock
│        ├─ rich-text-editor.test.ts   # 编辑器单元测试
│        ├─ novel-section-nav.test.ts  # 导航单元测试
│        └─ generated-output.test.ts   # 输出清理单元测试
│     └─ e2e/
│        └─ auth-smoke.spec.ts         # E2E 登录/注册入口
│
├─ docker-compose.yml                  # PostgreSQL 15 + Redis 7
├─ ecosystem.config.cjs               # PM2 配置（max_memory_restart: 1G）
├─ deploy.sh                           # 部署脚本（PM2 + nginx）
├─ DEPLOY.md                           # 🆕 完整部署指南
├─ deploy/
│  ├─ nginx-lingjing2.conf             # 🆕 Nginx 配置（静态+代理+SSL模板）
│  ├─ backup-db.sh                     # 🆕 数据库备份脚本（保留 30 天）
│  ├─ setup-https.sh                   # 🆕 Let's Encrypt 一键签发
│  └─ setup-cron.sh                    # 🆕 定时任务安装
├─ package.json                        # 根 npm 工作区脚本
└─ DEVELOPMENT.md                      # 本文件
```

---

## 4. 数据库完整 Schema

共 16 张表，6 个 migration 文件，通过 Knex 自动迁移。

### 4.1 users

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| username | varchar, unique | |
| password_hash | varchar | bcryptjs |
| role | enum(`user`,`admin`) | |
| own_api_key_encrypted | text, nullable | 用户自有 Key（AES 加密） |
| own_api_base | varchar, nullable | 用户自有 API base URL |
| own_api_model | varchar, nullable | 用户自有模型名 |
| daily_token_limit | integer | 每日 Token 上限 |
| daily_token_used | integer | 当日已用 Token |
| status | enum(`active`,`banned`) | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.2 refresh_sessions

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK → users | |
| token_hash | varchar, unique | |
| expires_at | timestamptz | |
| created_at | timestamptz | |

### 4.3 novels

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK → users | |
| title | varchar | |
| description | text | |
| style_guide | text | AI 提取的风格指南 |
| preset_id | uuid FK → presets, nullable | 绑定的预设 |
| word_count_target | integer | |
| status | enum(`drafting`,`completed`,`archived`) | |
| character_template | jsonb | 角色模板 |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.4 chapters

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| novel_id | uuid FK → novels | |
| order_index | integer | 排序序号 |
| title | varchar | |
| content | text | 正文 |
| plot_directive | text | 剧情指导 |
| word_count | integer | |
| status | enum(`outline`,`generating`,`draft`,`polished`,`final`) | |
| generation_log | jsonb | AI 生成日志 |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.5 snapshots

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| chapter_id | uuid FK → chapters | |
| content | text | 快照时的正文 |
| trigger_type | enum(`before_ai_edit`,`manual_save`,`auto_save`) | |
| created_at | timestamptz | |

### 4.6 chapter_messages

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| chapter_id | uuid FK → chapters | |
| role | enum(`user`,`assistant`,`system`) | |
| content | text | |
| created_at | timestamptz | |

### 4.7 presets

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK → users | |
| name | varchar | |
| description | text | |
| raw_json | jsonb | 原始 SillyTavern JSON |
| parsed_config | jsonb | 解析后的结构化配置 |
| model_params | jsonb | 模型参数（temperature 等） |
| is_default | boolean | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.8 user_preset_settings

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK → users | |
| preset_id | uuid FK → presets | |
| prompt_overrides | jsonb | prompt 模块开关 |
| model_params | jsonb | 覆盖的模型参数 |
| lingjing_sources | jsonb | 灵境上下文源开关 |
| created_at | timestamptz | |
| updated_at | timestamptz | |

唯一约束：`(user_id, preset_id)`

### 4.9 novel_world_entries（世界书）

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| novel_id | uuid FK → novels | |
| category | varchar | 分类 |
| name | varchar | |
| keywords | text[] | 关键词数组 |
| content | text | |
| source_chapter | uuid FK → chapters | 来源章节 |
| auto_extracted | boolean | |
| confidence | float | |
| is_confirmed | boolean | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.10 novel_characters

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| novel_id | uuid FK → novels | |
| name | varchar | |
| aliases | text[] | 别名 |
| description | text | |
| personality | text | |
| relationships | jsonb | 关系数组 |
| arc_summary | text | |
| first_appear | varchar | |
| last_appear | varchar | |
| status | enum(`active`,`deceased`,`departed`,`unknown`) | |
| extra_profile | jsonb | 扩展属性 |
| field_locks | jsonb | 字段锁（用户锁定不被 AI 覆盖） |
| auto_extracted | boolean | |
| is_confirmed | boolean | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.11 novel_events

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| novel_id | uuid FK → novels | |
| title | varchar | |
| keywords | text[] | |
| summary | text | |
| source_chapter | uuid FK → chapters | |
| auto_extracted | boolean | |
| confidence | float | |
| is_confirmed | boolean | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.12 extraction_jobs

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| novel_id | uuid FK → novels | |
| chapter_id | uuid FK → chapters | |
| status | enum(`queued`,`processing`,`completed`,`failed`) | |
| trigger_type | enum(`auto_save`,`manual`,`generation_accept`) | |
| result | jsonb, nullable | 抽取结果 |
| error_message | text, nullable | |
| tokens_used | integer | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.13 extraction_changes

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| job_id | uuid FK → extraction_jobs | |
| entity_type | enum(`character`,`world_entry`,`event`) | |
| change_type | enum(`create`,`update`,`conflict`) | |
| entity_id | uuid, nullable | 已有实体 ID（create 时为空） |
| proposed_data | jsonb | |
| status | enum(`pending`,`accepted`,`rejected`,`modified`) | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.14 platform_apikeys

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| name | varchar | |
| api_key_encrypted | text | AES 加密 |
| api_base | varchar | |
| model_name | varchar | |
| weight | integer | 权重（加权随机选择） |
| status | enum(`active`,`disabled`,`error`) | |
| daily_calls | integer | |
| daily_tokens | integer | |
| total_tokens | integer | |
| last_error | text, nullable | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### 4.15 usage_logs

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK → users | |
| novel_id | uuid FK → novels, nullable | |
| chapter_id | uuid FK → chapters, nullable | |
| action_type | enum(7 种) | generate/continue/rewrite/expand/polish/chat/extraction |
| model | varchar | 使用的模型 |
| input_tokens | integer | |
| output_tokens | integer | |
| total_tokens | integer | |
| api_key_source | enum(`platform`,`user_own`,`mock`) | |
| platform_key_id | uuid FK → platform_apikeys, nullable | |
| duration_ms | integer | |
| created_at | timestamptz | |

### 4.16 audit_logs

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| operator_id | uuid FK → users, nullable | |
| action | varchar | |
| detail | jsonb | |
| target_type | varchar | |
| target_id | varchar, nullable | |
| ip_address | varchar | |
| created_at | timestamptz | |

### 4.17 system_config

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| key | varchar, unique | |
| value | jsonb | |
| description | text | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

默认种子键：`registration_open`、`registration_mode`、`invite_code`、`default_daily_token_limit`、`default_rate_limit`、`available_models`、`default_model`、`maintenance_mode`、`system_announcement`

---

## 5. 后端接口全量清单（79 routes）

### 5.1 Health

| Method | Path | Auth |
|--------|------|------|
| GET | `/health` | Public |

### 5.2 Auth `/api/auth/*`（7 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/auth/register` | Public | 注册 |
| POST | `/api/auth/login` | Public | 登录 |
| POST | `/api/auth/refresh` | Public | 刷新 Token |
| POST | `/api/auth/logout` | Public | 登出 |
| GET | `/api/auth/session` | requireAuth | 当前会话 |
| POST | `/api/auth/models` | requireAuth | 列出可用模型 |
| PUT | `/api/auth/settings` | requireAuth | 更新个人设置 |

### 5.3 Presets `/api/presets/*`（9 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/presets/import` | requireAuth | 导入预设 |
| GET | `/api/presets` | requireAuth | 预设列表 |
| GET | `/api/presets/:id` | requireAuth | 预设详情 |
| PUT | `/api/presets/:id` | requireAuth | 编辑预设 |
| DELETE | `/api/presets/:id` | requireAuth | 删除预设 |
| POST | `/api/presets/:id/duplicate` | requireAuth | 复制预设 |
| GET | `/api/presets/:id/export` | requireAuth | 导出预设 |
| GET | `/api/presets/:id/settings` | requireAuth | 读取用户预设覆盖 |
| PUT | `/api/presets/:id/settings` | requireAuth | 保存用户预设覆盖 |

### 5.4 Novels CRUD `/api/novels/*`（8 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/novels` | requireAuth | 创建小说 |
| GET | `/api/novels` | requireAuth | 小说列表 |
| GET | `/api/novels/:id` | requireAuth | 小说详情 |
| PUT | `/api/novels/:id` | requireAuth | 更新小说 |
| DELETE | `/api/novels/:id` | requireAuth | 删除小说 |
| PUT | `/api/novels/:id/archive` | requireAuth | 归档 |
| POST | `/api/novels/:id/style-guide/extract` | requireAuth | AI 提取风格指南 |
| POST | `/api/novels/:id/import` | requireAuth | 导入项目数据 |

### 5.5 Chapters `/api/novels/:novelId/chapters/*`（8 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/novels/:novelId/chapters` | requireAuth | 创建章节 |
| GET | `/api/novels/:novelId/chapters` | requireAuth | 章节列表 |
| GET | `/api/novels/:novelId/chapters/:chapterId` | requireAuth | 章节详情 |
| PUT | `/api/novels/:novelId/chapters/:chapterId` | requireAuth | 更新章节 |
| DELETE | `/api/novels/:novelId/chapters/:chapterId` | requireAuth | 删除章节 |
| PUT | `/api/novels/:novelId/chapters/reorder` | requireAuth | 重排章节 |
| GET | `/api/novels/:novelId/chapters/:chapterId/history` | requireAuth | 版本历史 |
| POST | `/api/novels/:novelId/chapters/:chapterId/restore` | requireAuth | 恢复快照 |

### 5.6 AI Generation `/api/novels/:novelId/chapters/:chapterId/*`（6 routes，全部 SSE）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `.../generate-chapter` | requireAuth | 生成完整章节 |
| POST | `.../continue-writing` | requireAuth | 续写 |
| POST | `.../rewrite-selection` | requireAuth | 改写选区 |
| POST | `.../expand-selection` | requireAuth | 扩写选区 |
| POST | `.../polish-selection` | requireAuth | 润色选区 |
| POST | `.../chat-assist` | requireAuth | 助手对话 |

### 5.7 Worldbook `/api/novels/:novelId/worldbook/*`（6 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/novels/:novelId/worldbook` | requireAuth | 创建条目 |
| GET | `/api/novels/:novelId/worldbook` | requireAuth | 世界书列表（支持 `?confirmed=&category=` 筛选） |
| POST | `/api/novels/:novelId/worldbook/assist` | requireAuth | AI 辅助建议 |
| PUT | `/api/novels/:novelId/worldbook/:entryId` | requireAuth | 编辑条目 |
| DELETE | `/api/novels/:novelId/worldbook/:entryId` | requireAuth | 删除条目 |
| PUT | `/api/novels/:novelId/worldbook/:entryId/confirm` | requireAuth | 确认条目 |

### 5.8 Characters `/api/novels/:novelId/characters/*`（6 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/novels/:novelId/characters` | requireAuth | 创建角色 |
| GET | `/api/novels/:novelId/characters` | requireAuth | 角色列表 |
| PUT | `/api/novels/:novelId/characters/:characterId` | requireAuth | 编辑角色 |
| DELETE | `/api/novels/:novelId/characters/:characterId` | requireAuth | 删除角色 |
| PUT | `/api/novels/:novelId/characters/:characterId/confirm` | requireAuth | 确认角色 |
| GET | `/api/novels/:novelId/characters/relationships` | requireAuth | 角色关系图 |

### 5.9 Events `/api/novels/:novelId/events/*`（5 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| POST | `/api/novels/:novelId/events` | requireAuth | 创建事件 |
| GET | `/api/novels/:novelId/events` | requireAuth | 事件列表 |
| PUT | `/api/novels/:novelId/events/:eventId` | requireAuth | 编辑事件 |
| DELETE | `/api/novels/:novelId/events/:eventId` | requireAuth | 删除事件 |
| PUT | `/api/novels/:novelId/events/:eventId/confirm` | requireAuth | 确认事件 |

### 5.10 Extraction `/api/novels/:novelId/extraction/*`（9 routes）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| GET | `/api/extraction/active` | requireAuth | 活跃抽取任务（跨小说） |
| POST | `/api/novels/:novelId/extraction/trigger` | requireAuth | 触发单章抽取 |
| POST | `/api/novels/:novelId/extraction/manual-run` | requireAuth | 全量重新抽取 |
| GET | `/api/novels/:novelId/extraction/jobs` | requireAuth | 抽取任务列表 |
| GET | `/api/novels/:novelId/extraction/changes` | requireAuth | 变更列表 |
| PUT | `.../changes/:changeId/accept` | requireAuth | 单条接受 |
| PUT | `.../changes/:changeId/reject` | requireAuth | 单条拒绝 |
| PUT | `.../batch-accept` | requireAuth | 批量接受 |
| PUT | `.../batch-reject` | requireAuth | 批量拒绝 |

### 5.11 Admin `/api/admin/*`（17 routes，requireAdmin）

| Method | Path | Auth | 说明 |
|--------|------|------|------|
| GET | `/api/admin/dashboard` | requireAdmin | 仪表盘统计 |
| GET | `/api/admin/users` | requireAdmin | 用户列表 |
| POST | `/api/admin/users` | requireAdmin | 创建用户 |
| PUT | `/api/admin/users/:userId` | requireAdmin | 编辑用户（角色/额度/状态/密码） |
| DELETE | `/api/admin/users/:userId` | requireAdmin | 删除用户 |
| GET | `/api/admin/apikeys` | requireAdmin | Key 列表 |
| POST | `/api/admin/apikeys` | requireAdmin | 创建 Key |
| POST | `/api/admin/apikeys/test` | requireAdmin | 连通性测试 |
| PUT | `/api/admin/apikeys/:id` | requireAdmin | 编辑 Key |
| DELETE | `/api/admin/apikeys/:id` | requireAdmin | 删除 Key |
| GET | `/api/admin/usage` | requireAdmin | 用量统计 |
| GET | `/api/admin/audit` | requireAdmin | 审计日志 |
| GET | `/api/admin/config` | requireAdmin | 系统配置 |
| PUT | `/api/admin/config` | requireAdmin | 更新系统配置 |
| GET | `/api/admin/usage/report` | requireAdmin | 🆕 用量报表（JSON, 支持 hour/day/week/month 粒度） |
| GET | `/api/admin/usage/report/export` | requireAdmin | 🆕 导出 CSV 用量报表 |
| GET | `/api/admin/report/summary` | requireAdmin | 🆕 跨小说统计摘要 |

---

## 6. 环境变量完整参考

所有变量都有默认值（见 `backend/src/config/env.ts`），不设也能跑。

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `NODE_ENV` | `development` | `production` 时 cookie_secure 默认 true |
| `HOST` | `0.0.0.0` | 后端监听地址 |
| `PORT` | `3000` | 后端监听端口 |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | CORS 允许的前端源 |
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:5432/lingjing2` | PostgreSQL 连接 |
| `REDIS_URL` | `redis://127.0.0.1:6379` | Redis 连接 |
| `JWT_SECRET` | `lingjing-access-secret-dev` | Access Token 签名密钥 |
| `JWT_REFRESH_SECRET` | `lingjing-refresh-secret-dev` | Refresh Token 签名密钥 |
| `JWT_ACCESS_TTL` | `15m` | Access Token 有效期 |
| `JWT_REFRESH_TTL` | `7d` | Refresh Token 有效期 |
| `ACCESS_TOKEN_COOKIE` | `lingjing_access_token` | Access Token Cookie 名 |
| `REFRESH_TOKEN_COOKIE` | `lingjing_refresh_token` | Refresh Token Cookie 名 |
| `DEFAULT_ADMIN_USERNAME` | `admin` | 种子管理员用户名 |
| `DEFAULT_ADMIN_PASSWORD` | `Admin123456` | 种子管理员密码 |
| `API_KEY_ENCRYPTION_SECRET` | `lingjing-aes-secret-dev` | 平台 Key AES 加密密钥（生产需 32 字节） |
| `COOKIE_SECURE` | `true` (仅 production) | Cookie Secure 标志 |
| `AUTO_MIGRATE` | `true` | 启动时自动跑 Knex migration |
| `ENABLE_WORKERS` | `true` | 启用 BullMQ 抽取 worker |
| `REGISTRATION_OPEN` | `true` | 开放注册 |
| `DEFAULT_DAILY_TOKEN_LIMIT` | `100000` | 新用户默认每日 Token 额度 |
| `DEFAULT_RATE_LIMIT` | `60` | 每分钟请求限制 |
| `DEFAULT_MODEL` | `deepseek-chat` | 默认模型 |
| `AVAILABLE_MODELS` | `[DeepSeek Chat, GPT-4.1 Mini]` | 可用模型列表（JSON 数组或逗号分隔） |
| `LLM_BASE_URL` | `https://api.deepseek.com/v1` | LLM API 地址 |
| `LLM_API_KEY` | 空 | 平台级 API Key（用户 Key 和平台 Key 池之后的兜底） |
| `LLM_MODEL` | `deepseek-chat` | LLM 模型名 |
| `LLM_DEFAULT_TARGET_WORDS` | `5000` | 默认生成目标字数 |
| `ALLOW_MOCK_AI` | `true` (仅 NODE_ENV=test) | 无凭据时允许 mock 生成 |

---

## 7. 前端路由与组件树

### 路由表（20 routes）

| 路径 | 视图 | 布局 | 权限 |
|------|------|------|------|
| `/` | redirect → `/novels` | — | — |
| `/login` | LoginView | AuthLayout | guestOnly |
| `/register` | RegisterView | AuthLayout | guestOnly |
| `/novels` | NovelListView | AppShell | requiresAuth |
| `/novels/new` | NovelCreateView | AppShell | requiresAuth |
| `/novels/:id/write` | NovelWriteView | AppShell | requiresAuth |
| `/novels/:id/settings` | NovelSettingsView | AppShell | requiresAuth |
| `/novels/:id/ai-config` | NovelAiConfigView | AppShell | requiresAuth |
| `/novels/:id/worldbook` | WorldBookView | AppShell | requiresAuth |
| `/novels/:id/characters` | CharacterView | AppShell | requiresAuth |
| `/novels/:id/events` | EventLibraryView | AppShell | requiresAuth |
| `/novels/:id/review` | ExtractionReviewView | AppShell | requiresAuth |
| `/presets` | PresetListView | AppShell | requiresAuth |
| `/presets/:id/edit` | PresetEditView | AppShell | requiresAuth |
| `/settings` | UserSettingsView | AppShell | requiresAuth |
| `/admin` | AdminDashboardView | AdminShell | requiresAdmin |
| `/admin/users` | UserManageView | AdminShell | requiresAdmin |
| `/admin/apikeys` | ApiKeyManageView | AdminShell | requiresAdmin |
| `/admin/usage` | UsageStatsView | AdminShell | requiresAdmin |
| `/admin/audit` | AuditLogView | AdminShell | requiresAdmin |
| `/admin/config` | SystemConfigView | AdminShell | requiresAdmin |

### Pinia Store 职责速查

| Store | 关键状态 | 用途 |
|-------|---------|------|
| `auth` | user, isLoggedIn, isAdmin | 认证态 |
| `novel` | novels[], currentNovel | 小说列表与当前小说 |
| `chapter` | chapters[], activeChapter, content, plotDirective | 章节编辑 |
| `editor` | selection, aiToolbarVisible | 编辑器交互 |
| `character` | characters[], filters | 角色卡管理 |
| `worldbook` | entries[], filters | 世界书管理 |
| `event-library` | events[], filters | 事件库管理 |
| `extraction` | changes[], jobs[], filters | 抽取审核 |
| `preset` | presets[], currentPreset | 预设管理 |
| `background-ai` | activeTasks[] | 后台抽取进度 |
| `admin` | dashboard, users[], keys[], usage, audit[], config | 管理后台 |
| `ui` | sidebarCollapsed, toasts[] | UI 交互 |

---

## 8. 预设引擎管线（数据处理全链路）

当 AI 生成请求到达时，`ai-provider-service.ts` 的 `streamAction()` 执行以下管线：

```
1. 加载小说 + 章节 + 预设 + 用户预设覆盖
2. preset-parser.ts        → 解析 SillyTavern JSON → ParsedPreset
3. preset-settings-merge.ts → 合并用户预设覆盖
4. prompt-assembler.ts     → 按 action type 构建消息数组
5. macro-engine.ts         → 渲染 {{mustache}} 宏（世界书/角色/事件/场景/前文）
6. regex-engine.ts         → 运行正则脚本替换 prompt 内容
7. chat-squash.ts          → 超上下文预算 80% 时压缩中间消息
8. word-target.ts          → 检测/注入目标字数
9. tavern-helper-runtime.ts → 执行酒馆 helper 脚本事件钩子
10. streamOpenAiCompatible() → POST /chat/completions，流式解析 SSE
11. regex-engine.ts         → sanitizeGeneratedOutput（去思考标签/JSON fence/隐藏块）
12. tavern-helper-native.ts → 应用原生 stop rules
13. 创建章节快照 → 写入正文 → 记录 usage_log → 触发抽取
```

---

## 9. AI 凭证选择链

`platform-key-service.ts` 的 `resolveCredentials()` 按优先级选择：

```
1. 用户自有 Key（own_api_key_encrypted + own_api_base + own_api_model）
   → source: 'user_own'
2. 平台 Key 池（platform_apikeys WHERE status='active'）
   → 加权随机选择（weight 列）
   → source: 'platform'
3. 环境变量 LLM_API_KEY
   → source: 'platform'（env fallback）
4. ALLOW_MOCK_AI=true
   → source: 'mock'（返回占位文本）
5. 以上全无 → 抛出 AI_CREDENTIAL_NOT_CONFIGURED
```

---

## 10. 抽取与审核流程

```
章节保存 / AI 生成完成
  │
  ├─ chapter-service 判断是否触发抽取（auto_save / manual / generation_accept）
  │
  ├─ queue-service.enqueueExtraction()
  │   ├─ Redis 可用 → BullMQ.add() → extraction-worker 异步处理
  │   └─ Redis 不可用 → 同步内联调用 processExtractionJob()
  │
  ├─ extraction-service.processExtractionJob()
  │   ├─ 收集已有资料库状态（世界书/角色/事件）
  │   ├─ 构建待处理索引
  │   ├─ requestExtractionFromModel() → 调 LLM（支持 3 次回退重试）
  │   ├─ parseExtractionPayload() → 解析 JSON 响应
  │   ├─ 去重（shouldSkipPreparedChange）
  │   ├─ 冲突检测（prepareCharacterChange / prepareWorldEntryChange / prepareEventChange）
  │   └─ 写入 extraction_changes（status=pending）
  │
  └─ 前端 ExtractionReviewView
      ├─ 查看 pending changes（current vs proposed 对比）
      ├─ 字段 diff 展示
      ├─ JSON override 编辑
      ├─ 单条接受/拒绝 或 批量接受/拒绝
      └─ 接受后写入对应资料库表 + 更新 entity confirmed 状态
```

### 抽取实体匹配策略（extraction-helpers.ts）

- **相似度算法**：双向语法相似度、CJK 词组相似度、Jaccard 相似度、token 集相似度
- **匹配逻辑**：名字优先，关键词/别名次之，同章节内匹配权重更高
- **冲突检测**：字段级比较（`hasMeaningfulValueConflict`），排除细微规范差异（`isMinorCanonicalVariation`）
- **字段锁**：用户可在角色上锁定特定字段（`field_locks`），锁定的字段不被 AI 覆盖

---

## 11. 测试覆盖清单

### 后端测试（13 个文件，72 个测试）

| 文件 | 覆盖范围 |
|------|---------|
| `preset-engines.test.ts` | 预设解析、宏渲染、正则替换、输出清理、酒馆运行时、字数目标 |
| `extraction-helpers.test.ts` | JSON 解析、冲突检测、别名匹配、锁定字段、关系合并 |
| `http-routes.test.ts` | 世界书/事件筛选、AI SSE 流式、风格指南提取、活跃任务 |
| `admin-routes.test.ts` | 🆕 Dashboard、用量报表（多粒度）、CSV 导出、统计摘要（9 个测试） |
| `extraction-service.test.ts` | 🆕 单章抽取、全量抽取、变更接受/拒绝、活跃任务检测（8 个测试） |
| `chapter-service.test.ts` | 章节创建/快照/保存触发抽取 |
| `character-service.test.ts` | 锁定字段保护 |
| `ai-provider-service.test.ts` | 请求体构建/思考禁用/输出处理 |
| `novel-service.test.ts` | 项目导入/序列化 |
| `usage-service.test.ts` | 配额检查/拒绝/限预算 |
| `profile-service.test.ts` | 模型列表/API Key 校验 |
| `auth-routes.test.ts` | 模型发现端点 |
| `rate-limit-service.test.ts` | 窗口限流 |

**总计：72 个测试全部通过**

### 前端测试（3 个文件，9 个测试）

| 文件 | 覆盖范围 |
|------|---------|
| `rich-text-editor.test.ts` | setPlainText/Ctrl+S/中文排版/分隔线/标题格式 |
| `generated-output.test.ts` | 思考标签剥离/JSON 提取/markdown fence |
| `novel-section-nav.test.ts` | 事件库链接渲染 |
| `e2e/auth-smoke.spec.ts` | 登录页/注册页入口 |

**总计：9 个测试全部通过**

### 运行测试

```bash
cd /home/devuser/Lingjing2.0/backend && npm test          # 后端全部
cd /home/devuser/Lingjing2.0/frontend && npm run test:unit  # 前端单元
cd /home/devuser/Lingjing2.0/frontend && npm run test:e2e   # E2E（需先启动前端）
```

---

## 12. 常见开发任务路径

| 想做什么 | 从哪里开始 |
|---------|-----------|
| 加新 AI action | `ai-controller.ts` 加 handler → `ai-provider-service.ts` 加 action 分支 → `prompt-assembler.ts` 加消息头 |
| 修改抽取匹配逻辑 | `extraction-helpers.ts`（相似度/冲突检测） + `extraction-service.ts`（主流程） |
| 新预设引擎 | `engines/` 加文件 → `prompt-assembler.ts` 接入管线 |
| 加数据库表 | `database/migrations/` 新建 migration → `models/` 新建 model → 重启后端（自动迁移） |
| 新前端页面 | `views/` 加 `.vue` → `router/index.ts` 注册路由 → `stores/` 加 store（如需） |
| 修改环境变量 | `config/env.ts` 修改 Zod schema + 默认值 |
| 加后端路由 | `routes/` 注册 → `controllers/` 加 handler → `services/` 加逻辑 → `models/` 加查询 |

---

## 13. 版本演进记录

### v2026-05-06 更新（当前版本）

#### P0 — AI 抽取匹配升级

| 模块 | 文件 | 说明 |
|------|------|------|
| 实体指纹 | `entity-fingerprint.ts` | SimHash 64-bit 指纹，汉明距离 < 8 视为近重复 |
| 上下文评分 | `extraction-helpers.ts` | 共现奖励（关系指向已知实体，max +0.06）、风格一致性（描述长度比例 ≥ 0.5 → +0.02）、结构角色匹配（category 层级） |
| 语义冲突检测 | `detectSemanticConflict()` | CJK 词组(0.4) + token 集(0.35) + 字重叠(0.25) 加权融合，区分补充增量 vs 矛盾修改 |
| 冲突严重度分级 | `classifyConflictSeverity()` | critical（事实冲突：人名/时间线）、warning（描述差异：性格/外貌）、info（细节补充） |
| 层次消歧 | `disambiguateCloseMatches()` | 多名候选分数差 ≤ 0.06 时启用：叙事上下文、角色分类、时间线一致性 |
| 角色分类 | `classifyCharacterRole()` | 基于描述+人格长度和信息密度分类为主角/配角/龙套 |

> 所有 findMatching* 函数新增可选 `context` 参数，向后兼容。

#### P1 — 编辑器增强

| 模块 | 文件 | 说明 |
|------|------|------|
| 工具栏扩展 | `RichTextEditor.vue` | 大标题(h1)、代码块、下划线、高亮、清除格式 |
| 快捷键体系 | shortcutExtension | Ctrl+U, Ctrl+Shift+C/H, Ctrl+Space, Ctrl+Alt+1, 缩进 inc/dec 等 7 条 |
| Markdown 粘贴 | `useMarkdownPaste.ts` | 检测 #, **, *, -, >, `, --- 并转为 Tiptap HTML |
| 富文本保真 | `plainTextToHtml()` | HTML 直通 + Markdown 检测 + 段落结构保留 |
| 表格插件 | `@tiptap/extension-table` 系列 | 3x3 表格插入、表头行、可拖拽调整列宽、Ctrl+Shift+T 快捷键 |
| Markdown 增强 | `useMarkdownPaste.ts` | 🆕 表格解析（`| col1 | col2 |`）、深层嵌套列表（缩进检测）|
| 新增依赖 | `@tiptap/extension-underline`, `@tiptap/extension-highlight`, `@tiptap/extension-table` 系列 |

#### P1 — 管理后台报表

| 模块 | 路由/文件 | 说明 |
|------|----------|------|
| 用量报表 JSON | `GET /api/admin/usage/report` | hour/day/week/month 粒度，日期范围筛选 |
| CSV 导出 | `GET /api/admin/usage/report/export` | Content-Type: text/csv，Content-Disposition: attachment |
| 统计摘要 | `GET /api/admin/report/summary` | 跨小说统计（小说数/章节数/平均字数/增长率） |
| 前端仪表盘 | `AdminDashboardView.vue` | 7 天趋势、热门小说排行、活跃用户排行 |
| 🆕 ECharts 组件 | `EChart.vue` + `useECharts.ts` | 可复用 ECharts 封装（按需引入 Bar/Line/Pie + 自动 resize）|
| 🆕 仪表盘图表 | `AdminDashboardView.vue` | ECharts 柱状图（Token 趋势）、折线面积图（调用趋势）、饼图（状态分布）、横向柱状图（热门 Top 5）|
| 🆕 用量图表 | `UsageStatsView.vue` | ECharts 柱状图（Token 用量）+ 折线面积图（API 调用），支持长标签旋转 |
| 用量视图 | `UsageStatsView.vue` | 日期范围选择器、粒度切换、CSV 导出（原 CSS 柱状图已替换为 ECharts）|

#### P1 — 测试增强

| 文件 | 测试数 | 说明 |
|------|--------|------|
| `admin-routes.test.ts` | 9 | Dashboard、用量报表多粒度、CSV 导出、统计摘要、参数校验 |
| `extraction-service.test.ts` | 8 | 单章抽取触发、全量抽取、变更接受/拒绝、活跃任务检测 |
| 🆕 `e2e/novel-crud.spec.ts` | 2 | 创建小说并回列表验证、空列表引导 |
| 🆕 `e2e/editor-basics.spec.ts` | 2 | 工具栏按钮渲染、打字字数统计 |
| 🆕 `e2e/admin-dashboard.spec.ts` | 3 | 仪表盘指标、子页导航、用量报表交互 |

#### 部署补齐

| 文件 | 说明 |
|------|------|
| `deploy/nginx-lingjing2.conf` | Nginx 完整配置：静态文件/API代理/SSE长连接(3600s)/gzip/安全头/SSL模板 |
| `deploy/backup-db.sh` | 数据库每日备份脚本（支持 Docker/本地 PG，保留 30 天，至少保留 10 份） |
| `deploy/setup-https.sh` | Let's Encrypt 一键签发（certbot + nginx 自动配置） |
| `deploy/setup-cron.sh` | 定时任务安装（备份 + 证书续签提醒） |
| `DEPLOY.md` | 完整部署指南（初次部署 → 日常运维 → 备份恢复） |
| `ecosystem.config.cjs` | PM2 内存限制 512M → 1G |
| `backend/src/database/knex.ts` | 修复开发模式迁移路径（指向 dist/database/migrations/） |

---

### 遗留未完成项

以下为仍需后续迭代的功能：

#### P1（部分完成）
- ~~**编辑器**：表格 + 深层嵌套列表 Markdown 已支持~~ ✅
- ~~**管理后台**：ECharts 已替换 CSS 柱状图~~ ✅
- ~~**测试覆盖**：E2E 已扩展至 8 个用例（4 文件）~~ ✅（需 CI 环境安装浏览器）
- **编辑器**：无拖拽排序

#### P2（待规划）
- 编辑器：拖拽排序章节/段落
- 协作功能：多用户同小说协同写作
- AI 模型：支持更多模型供应商的认证流
- 导出：小说全文导出（EPUB/PDF/HTML）

---

## 14. 备注

- 所有路由 handler 均通过 Zod 校验输入，无存根
- `AUTO_MIGRATE=true`（默认）时后端启动自动执行数据库迁移
- **开发模式注意**：Knex 迁移需要编译后的 `.js` 文件（在 `dist/database/migrations/`），开发模式下 `knex.ts` 已配置从 `dist/` 加载。如遇迁移错误，先执行 `npm run build`
- 启动前确保 PostgreSQL 和 Redis 可用
- 生产环境 PM2 进程 ID 为 `lingjing-backend`，日志在 `/home/devuser/.pm2/logs/`
- 本地 Node.js 版本 22.22.2（生产环境 18.19.1，保持兼容）
- 生产构建 `dist/` 产出后可直接 `node dist/server.js` 或 `pm2 start`
- 新增 `entity-fingerprint.ts`：SimHash 64-bit 实体指纹，汉明距离 < 8 为近重复
- 新增 `useMarkdownPaste.ts`：前端 Markdown 粘贴自动转换 composable

---

## 15. 代码审查与生产加固（2026-05-06）

### 优化概述

遍历全部源代码，针对 6 个核心模块进行了生产级加固，参考 Fastify/Node.js 社区最佳实践（参考源：Fastify 官方文档 v5、BullMQ 官方指南、OWASP Rate Limiting 最佳实践）。

### 模块优化详情

#### 1. 速率限制服务 (`rate-limit-service.ts`)
- **问题**：内存 Map 无上限，高并发下可能 OOM；所有客户端窗口同时对时重置造成突发流量
- **参考**：OWASP Rate Limiting 最佳实践 — jittered window
- **改动**：
  - 新增 `MAX_COUNTER_ENTRIES = 10_000` 硬上限，超限时驱逐最旧条目到 80%
  - 新增 `jitteredResetAt()` 最多 10% 窗口随机抖动，避免客户端同步重置
  - 新增 `evictIfNeeded()` 按 `resetAt` 时间排序逐出

#### 2. SSE 流式传输 (`sse.ts`)
- **问题**：无心跳保活，Nginx/ELB 代理可能在空闲时断开连接；write/end 无错误处理
- **参考**：Fastify 官方 SSE 最佳实践 — heartbeat + X-Accel-Buffering
- **改动**：
  - 新增 `writeSseHeartbeat()` 导出函数，发送 SSE 注释行 `: heartbeat`
  - `initSse` 增加 `X-Accel-Buffering: no` 头（禁用 Nginx 缓冲）和 `flushHeaders()`
  - `writeSseEvent` / `closeSse` 增加 try/catch，客户端断开时静默忽略

#### 3. AI 任务管理 (`ai-task-service.ts`)
- **问题**：Task Map 无上限，可无限增长导致内存泄漏
- **改动**：
  - 新增 `MAX_TASKS = 200` 上限
  - `registerExtractionTask` 超限时按 `updatedAt` 排序驱逐至 70%

#### 4. Fastify 请求钩子 (`app.ts`)
- **问题**：认证路由（登录/注册）也被速率限制，增加认证延迟
- **改动**：
  - `onRequest` 钩子对 `/api/auth/*` 路径跳过速率限制

#### 5. Redis 连接服务 (`redis-service.ts`)
- **问题**：Redis 错误静默吞没，调试困难
- **改动**：
  - `client.on('error')` 在非 test 环境输出 `console.warn` 紧凑日志

#### 6. 架构审计（无代码改动）
- **CSS 文件**：2143 行，经审计结构良好 — 重复选择器实为后代选择器和响应式覆盖，符合最佳实践
- **Pinia Store**：Options API 风格，状态/action 分离清晰
- **API 层**：标准 axios 封装，拦截器简洁
- **Prompt 引擎**：管线清晰（macro → regex → squash），模块化良好
- **提取服务**：Zod schema + 上下文感知匹配 + 消歧管线完整

### 测试结果
- 后端：13 测试文件 / 72 测试全部通过 ✅
- 前端：3 测试文件 / 9 测试全部通过 ✅
- 前后端构建无错误 ✅
