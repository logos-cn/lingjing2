---
name: 灵境2.0 (Novel Forge) Design System
colors:
  surface: '#14121b'
  surface-dim: '#14121b'
  surface-bright: '#3a3842'
  surface-container-lowest: '#0f0d16'
  surface-container-low: '#1c1a24'
  surface-container: '#201e28'
  surface-container-high: '#2b2932'
  surface-container-highest: '#36333e'
  on-surface: '#e6e0ee'
  on-surface-variant: '#c9c4d8'
  inverse-surface: '#e6e0ee'
  inverse-on-surface: '#312f39'
  outline: '#938ea1'
  outline-variant: '#484555'
  surface-tint: '#cabeff'
  primary: '#cabeff'
  on-primary: '#32009a'
  primary-container: '#947dff'
  on-primary-container: '#2b0088'
  inverse-primary: '#613de0'
  secondary: '#87d3d3'
  on-secondary: '#003737'
  secondary-container: '#006262'
  on-secondary-container: '#8edada'
  tertiary: '#ffb77d'
  on-tertiary: '#4d2600'
  tertiary-container: '#d57a20'
  on-tertiary-container: '#432100'
  error: '#F87171'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e6deff'
  primary-fixed-dim: '#cabeff'
  on-primary-fixed: '#1c0062'
  on-primary-fixed-variant: '#4918c8'
  secondary-fixed: '#a3f0ef'
  secondary-fixed-dim: '#87d3d3'
  on-secondary-fixed: '#002020'
  on-secondary-fixed-variant: '#004f50'
  tertiary-fixed: '#ffdcc3'
  tertiary-fixed-dim: '#ffb77d'
  on-tertiary-fixed: '#2f1500'
  on-tertiary-fixed-variant: '#6e3900'
  background: '#14121b'
  on-background: '#e6e0ee'
  surface-variant: '#36333e'
  accent: '#F0A030'
  bg-base: '#0D0F14'
  bg-surface: '#151820'
  bg-elevated: '#1C2030'
  editor-bg: '#FDFCFA'
  editor-text: '#1A1A2E'
  text-primary: '#E8E6F0'
  text-secondary: '#9B97A8'
  success: '#34D399'
  warning: '#FBBF24'
  info: '#60A5FA'
typography:
  heading-xl:
    fontFamily: Noto Serif SC
    fontSize: 28px
    fontWeight: '700'
    lineHeight: '1.3'
    letterSpacing: 0.02em
  heading-lg:
    fontFamily: Noto Serif SC
    fontSize: 22px
    fontWeight: '700'
    lineHeight: '1.35'
  heading-md:
    fontFamily: Noto Serif SC
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.65'
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.6'
  novel-body:
    fontFamily: Noto Serif SC
    fontSize: 17px
    fontWeight: '400'
    lineHeight: '1.9'
    letterSpacing: 0.03em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: '1.3'
    letterSpacing: 0.06em
  mono:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.5'
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
  4xl: 64px
---

# 灵境2.0 设计系统

## Overview

灵境2.0 是一款 AI 辅助小说创作工具。设计理念是"墨夜书房"——在深沉宁静的暗色环境中，中央的编辑器如同一张铺开的宣纸，明亮、温暖、专注。整体风格追求文学气质与现代工具感的平衡：衬线字体承载小说正文的文学质感，无衬线字体确保界面操作的清晰高效。

核心设计原则：编辑器是舞台中央，一切 UI 元素都在为写作让路。

## Design Language

### 灵性紫蓝 Primary (#7C5CFC)

这是灵境的品牌色，代表创作灵感与想象空间。仅用于最重要的交互元素：主按钮、选中状态、焦点环、当前激活项。不滥用——页面上同时出现的紫蓝色块不应超过 2-3 处，保持视觉呼吸感。

### 琥珀暖光 Accent (#F0A030)

专门标记 AI 相关的一切：AI 生成中的状态指示、AI 浮动工具栏的图标、AI 自动抽取的"待确认"徽章、流式打字光标。让用户一眼区分"这是 AI 做的"和"这是我写的"。

### 墨夜与纸面的对比

应用骨架（侧栏、顶栏、面板）使用深色调 bg-base/bg-surface/bg-elevated 三层递进。正文编辑器使用浅色 editor-bg (#FDFCFA) 暖白纸面。这个强烈对比将注意力锁定在创作内容上，同时深色外框在夜间长时间写作时减少视觉疲劳。

## Colors

### 应用背景三层体系

- **bg-base** (#0D0F14)：最底层，页面整体背景
- **bg-surface** (#151820)：卡片、面板、侧边栏的背景
- **bg-elevated** (#1C2030)：悬浮层、弹出菜单、Tooltip 的背景

三层之间的微妙明度差异建立视觉层级，不依赖投影。投影仅在模态框和浮动工具栏上使用。

### 语义色使用规则

- **success** (#34D399)：保存成功、确认状态、"已确认"徽章
- **warning** (#FBBF24)：接近额度、未保存提醒
- **error** (#F87171)：表单校验错误、删除确认、封禁状态
- **info** (#60A5FA)：信息提示、帮助说明

每种语义色都有对应的 muted 变体，用于背景填充（如 Toast 背景、Badge 背景），正色用于文字和图标。

### 编辑器专用色板

编辑器内部是一个独立的浅色世界，有自己的色板体系。editor-bg 使用略带暖调的白色 (#FDFCFA) 而非纯白，模拟纸张质感。editor-text (#1A1A2E) 使用偏紫的深色而非纯黑，降低对比度刺激。editor-ai-highlight 用半透明琥珀色标记 AI 生成或修改过的段落。

## Typography

### 双字体策略

界面中存在两套字体系统，根据场景严格区分：

**衬线字体**（Noto Serif SC / Source Han Serif CN）用于一切与"小说内容"相关的场景：编辑器正文、章节标题、小说卡片标题、世界书/角色卡中的内容描述文字。衬线字体传递文学性和沉浸感。

**无衬线字体**（Inter + Noto Sans SC）用于一切与"界面操作"相关的场景：导航、按钮、表单标签、表格、统计数字、Toast、管理后台全部内容。无衬线字体传递工具感和效率。

### 小说正文排版

编辑器内的小说正文使用 novel-body token：17px 字号、1.9 倍行高、0.03em 字间距。段落之间使用 1em 的段间距而非空行。每段首行缩进两个中文字符宽度（约 2em）。对话内容（引号包裹）不额外缩进。场景分隔使用居中的三个星号 *** 或自定义分隔符，上下各留 2em 空白。

### 章节标题

章节标题使用 novel-chapter-title token，居中显示，与正文之间留 3xl 间距。格式为"第X章 章节名"。

## Layout

### 写作主界面三栏布局

这是应用最核心的页面，布局规则：

- **左侧栏**：固定宽度 220px，可折叠至 0。背景 sidebar-bg。章节导航列表。
- **中央编辑区**：flex: 1 自适应，最小宽度 560px。上方正文编辑器（默认 70% 高度），下方剧情指导区（默认 30%），中间可拖拽分割条。
- **右侧栏**：固定宽度 280px，可折叠至 0。背景 bg-surface。Tab 切换面板。
- **顶部栏**：高度 48px，背景 bg-surface，底部 1px border-subtle 分割线。

中央编辑器区域背景使用 editor-bg 浅色，与两侧深色形成"纸面浮于墨夜"的视觉效果。编辑器内容区最大宽度 760px 居中，两侧留白，模拟书页。

### 折叠行为

两侧栏各有折叠按钮。折叠时带 transition-slow 动画，侧栏宽度平滑过渡至 0。折叠后在边缘显示一个小型展开按钮（16px 宽的竖条，hover 时显示箭头图标）。双侧栏全折叠时，编辑器获得全屏宽度——"沉浸写作模式"。

### 非写作页面布局

- **项目列表/预设列表等**：顶部导航栏（56px 高）+ 主内容区。主内容区最大宽度 1200px 居中。
- **设置/新建等表单页**：顶部导航 + 单栏居中，最大宽度 680px。
- **管理后台**：左侧固定侧边导航（240px）+ 右侧主内容区。侧边导航背景 bg-surface。

### 间距系统

组件之间间距使用 spacing tokens 的倍数关系。卡片内部 padding 使用 xl (24px)。卡片之间间距使用 lg (16px)。表单行之间使用 lg (16px)。区块之间使用 2xl-3xl (32-48px)。

## Components

### 按钮 Buttons

四种层级：

- **Primary**：bg primary，文字白色，rounded-md (8px)。hover 时 bg primary-hover + glow-primary 微发光。用于最重要的操作（生成本章、保存、确认）。
- **Secondary**：bg transparent，1px border primary，文字 primary。hover 时 bg primary-muted。用于次要操作（续写、导出）。
- **Ghost**：bg transparent，无边框，文字 text-secondary。hover 时 bg bg-elevated。用于工具栏图标按钮、侧栏操作。
- **Danger**：bg error，文字白色。hover 时加深。仅用于删除、封禁等不可逆操作。

所有按钮高度 36px (md) 或 32px (sm)，内边距水平 lg，transition-fast。禁用态 opacity 0.4，cursor not-allowed。

### 输入框 Inputs

背景 bg-elevated，1px border border-default，rounded-md。高度 36px。placeholder 颜色 text-muted。focus 时 border 变为 border-focus (primary)，外加 2px 半透明 primary ring。错误态 border 变为 error 色，底部显示 error 色提示文字（body-sm）。

多行文本框（如剧情指导区）同样规则，最小高度 120px，可拖拽调整高度。

### 卡片 Cards

背景 bg-surface，1px border border-subtle，rounded-lg (12px)。内边距 xl (24px)。不使用投影，依赖边框和背景层级区分。hover 时 border 变为 border-default（稍亮），transition-fast。可点击的卡片 hover 时同时向上偏移 1px（translateY(-1px)）。

### 模态框 Modal

居中弹出，bg-surface 背景，rounded-xl (16px)，shadow-lg。背后 bg-overlay 遮罩。标题区顶部带 1px bottom border-subtle 分割线。底部操作区带 1px top border-subtle 分割线，按钮右对齐。进入动画：opacity 0→1 + scale 0.95→1，transition-normal。Esc 键关闭。

### Toast 通知

屏幕右上角弹出，bg-elevated 背景，rounded-lg，shadow-md。左侧彩色竖条指示类型（success/warning/error/info 对应语义色）。3 秒后自动消失。进入/退出动画：从右侧滑入滑出。

### 徽章 Badge

两种风格：实心（bg 语义色，白色文字）和柔和（bg 语义色 muted，语义色文字）。高度 22px，rounded-full，padding 水平 sm。用于状态标注：角色状态、确认状态、预设模块类型。

### Tab 标签页

标签底部指示器风格（非包裹式）。非激活 tab 文字 text-secondary，hover 时 text-primary。激活 tab 文字 primary，底部 2px primary 指示线。Tab 内容切换无动画，即时显示。

### 侧边栏导航项

高度 36px，rounded-md，左侧 4px 留白放置激活指示器。非激活项文字 text-secondary，hover 时 bg sidebar-item-hover。激活项文字 primary，左侧 3px primary 竖线指示器，bg sidebar-item-active。

### 数据表格 Table

表头 bg-elevated，文字 text-secondary label-sm，不加粗。行 bg-surface，hover 时 bg-elevated。行之间 1px border-subtle 分割线。单元格 padding vertical md，horizontal lg。固定表头，内容区可滚动。

### 下拉菜单 Dropdown

bg-elevated，rounded-lg，shadow-md，1px border border-default。菜单项高度 36px，hover 时 bg sidebar-item-hover。带图标的菜单项，图标和文字间距 sm。分组之间用 divider 分割。

### 编辑器浮动工具栏 Floating Toolbar

这是写作页的核心交互组件。选中文本后在选区上方弹出。bg-elevated，rounded-lg，shadow-md，1px border border-default。内含按钮组："AI 重写"、"扩写"、"缩写"、"润色"、"续写"。按钮为 Ghost 风格但图标使用 accent 色（琥珀），暗示这些是 AI 操作。hover 时 bg accent-muted。弹出动画：opacity 0→1 + translateY(4px→0)，transition-fast。

### 抽取通知横幅 Extraction Banner

固定在右侧栏顶部。bg accent-muted，左侧 accent 色竖条，rounded-md。内容文字"AI 从第 N 章提取了 X 个新角色、Y 个新地点"。右侧"查看"链接按钮。可关闭。

## Specific Page Guidelines

### 登录/注册页

深色全屏背景 bg-base。中央卡片最大宽度 400px，bg-surface，rounded-xl，shadow-lg。顶部产品名"灵境2.0"使用 heading-lg 衬线字体。背景可选加入极淡的装饰性纹理或渐变光晕（primary-muted 到透明），增加品牌感。

### 小说项目列表

卡片网格，每张卡片内顶部可放一个抽象的装饰色块（基于小说标题 hash 生成的渐变，使用 primary 和 secondary 的组合），增加视觉辨识度。小说标题使用 heading-md 衬线字体。"+ 新建小说"卡片使用 dashed border，border-default，hover 时 border-focus。

### 写作主界面

编辑器区域是整个应用的视觉重心。编辑器区域内边距上下 3xl、左右自适应使内容宽度控制在 760px。正文使用 novel-body 字体配置。光标为标准文本光标。AI 流式输出时，当前输出位置使用 accent 色光标脉冲动画。AI 修改过的段落底部有一条极淡的 editor-ai-highlight 下划线，hover 时显示"AI 生成"小标签。

剧情指导区背景使用 bg-surface（相对编辑器的浅色有明确区分），placeholder 文字使用 text-muted 和 body-md。

### 预设编辑器

左侧 Prompt 模块列表使用拖拽排序，拖拽中的项带 shadow-md 和 slight scale(1.02)。模块名称中的 emoji 保持原样展示。启用/禁用开关使用 primary 色。右侧编辑区的 Prompt 内容输入框使用 mono 等宽字体（因为包含宏变量标记），背景 bg-base（最深色，和代码编辑器一致），宏变量 {{xxx}} 使用 accent 色高亮。

### 管理后台

管理后台整体使用更紧凑的间距（组件间 md 而非 lg）。统计卡片顶部有一条 4px 高的彩色装饰线（使用 primary/secondary/accent/success 区分不同指标）。图表使用 primary 作为主系列颜色，secondary 作为次系列。

## Do's and Don'ts

- Do 让编辑器始终是视觉焦点——两侧栏颜色永远比编辑器暗
- Do 用琥珀色 accent 统一标记所有 AI 相关元素，建立用户心智模型
- Do 在小说相关文字（正文、标题、描述）使用衬线字体，界面操作文字使用无衬线字体
- Do 保持编辑器内的排版舒适：17px 字号、1.9 行高、760px 最大宽度
- Do 为可折叠面板提供平滑动画，避免布局跳动
- Don't 在深色区域使用纯白色 #FFFFFF 文字，始终使用 text-primary (#E8E6F0) 偏紫暖白
- Don't 在编辑器浅色区域使用纯黑 #000000，使用 editor-text (#1A1A2E) 偏紫深色
- Don't 在同一视图中同时出现多个 primary 色实心按钮，每个视图只有一个最重要的 primary 按钮
- Don't 给卡片加投影作为主要层级手段，优先用背景色递进和边框区分层级
- Don't 在管理后台使用衬线字体，管理后台全部使用无衬线字体保持工具感
- Don't 混用圆角值——按钮和输入框统一 rounded-md (8px)，卡片统一 rounded-lg (12px)，模态框统一 rounded-xl (16px)

## Iconography

使用 Lucide Icons 图标库，线条风格，stroke-width 1.5px。图标尺寸：侧栏导航 20px，按钮内 16px，状态标注 14px。图标颜色跟随文字颜色规则。AI 相关图标（魔法棒、闪电、星星）使用 accent 色。

## Motion

所有动画遵循"快速不打断"原则。按钮和交互反馈使用 transition-fast (120ms)。面板展开/折叠使用 transition-slow (350ms)。模态框和 Toast 使用 transition-normal (200ms)。避免弹性（bounce）动画。AI 流式输出时使用逐字打字效果而非整段出现。

## Accessibility

所有文字与背景的对比度不低于 WCAG AA 标准 (4.5:1)。焦点环使用 2px primary 色外框，offset 2px。所有交互元素可通过键盘访问。编辑器支持标准快捷键（Ctrl+B 加粗、Ctrl+I 斜体、Ctrl+Z 撤销、Ctrl+S 保存）。色盲友好：不仅依赖颜色区分状态，同时使用图标和文字标注。