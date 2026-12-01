<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# CEP (CEP Endfield Planner)

## 禁止使用emoji

## 设计系统

**DESIGN.md 是本项目的设计系统宪章**，所有 UI 组件、颜色、排版、间距、阴影、圆角等视觉决策必须遵守 DESIGN.md 中定义的设计令牌和模式。DESIGN.md 与本文档同级，每次会话自动加载。

核心设计原则速览（详见 DESIGN.md）：
- 字体：Geist Sans + Geist Mono，启用 `"liga"` OpenType 特性
- 阴影替代边框：`box-shadow: 0px 0px 0px 1px rgba(0,0,0,0.08)` 替代传统 CSS border
- 色彩：近乎纯白画布 + `#171717` 文字，三 workflow 强调色（Ship Red / Preview Pink / Develop Blue）
- 字间距：大号标题使用负 letter-spacing（-2.4px 到 -2.88px），随字号缩小逐步放宽
- 三种字重：400（正文）、500（UI/交互）、600（标题/强调）
- 圆角层级：2px → 4px → 6px → 8px → 12px → 64px → 100px → 9999px

### 稀有度星级颜色

| 稀有度 | 色值 | 说明 |
|--------|------|------|
| 6★ | `#ff7100` | 暖橙色，最高稀有度 |
| 5★ | `#ffcc00` | 金色，次高稀有度 |
| 4★ | `#b380ff` | 紫色 |
| 3★ | `#33c2ff` | 蓝色 |
| 2★ | `#b4d945` | 绿色 |
| 1★ | `#b2b2b2` | 灰色，缺失或无效稀有度的回退 |

所有星级显示（RarityStars 组件、装备稀有度标签等）统一使用上述色值。在 `globals.css` 中通过 `@theme` 定义 `--color-rarity-{1..6}-star` 令牌，组件中使用对应的 `text-rarity-{1..6}-star` 类名（Tailwind v4 CSS-first 配置自动生成），根据稀有度条件动态切换 className，禁止使用内联 `style={{ color }}`。缺失或无效稀有度统一规范化为 1★，并选择 `/images/item-band-1.png`；有效稀有度选择对应 `/images/item-band-N.png`。

## 技术栈（不可变）

| 层级 | 方案 | 备注 |
|------|------|------|
| 框架 | Next.js 16 (App Router) | 不使用 Pages Router |
| 部署 | **纯静态 SSG**（`output: "export"`） | Cloudflare Workers 托管，无 Node 运行时，无 API 路由 |
| 语言 | TypeScript (strict mode) | 禁止 `any`，特殊情况需 `// @ts-expect-error reason` |
| UI | **Shadcn/UI + Tailwind CSS v4** | 唯一的 UI 来源 |
| 状态管理 | Zustand | 仅限客户端状态 |
| 表单 | react-hook-form + zod | Shadcn/UI Form 组件绑定 |
| 国际化 | next-intl | 基于路由的多语言 `/[locale]/...` |
| 包管理 | pnpm 11 | 要求 Node.js ≥22.13；禁止 `npm install`，必须使用 `pnpm install` |

### 纯静态站点约束

- **没有服务端运行时**：所有页面在 `next build` 时预渲染为静态 HTML/CSS/JS，部署到 Cloudflare Pages。不存在 SSR、ISR、Edge Functions、API Routes。
- **禁止使用服务端特性**：`cookies()`, `headers()`, `fs`, `process.env`（运行时）, `fetch`（服务端补丁）等在运行时不可用。构建时（Server Components 在 SSG 编译阶段）可用的有 `fs.readFileSync`, `import` 等。
- **版本/构建信息**：通过 `scripts/generate-version.mjs` 在 prebuild 时写入 `public/version.json` 和 `src/generated/version-data.ts`，后者被 layout import 内联到静态 bundle，客户端通过 React Context 共享 + 轮询 `/version.json` 检测更新。

## 核心设计约束（防止屎山）

### UI 层 —— 零容忍规则

- **禁止手写任何 CSS 文件**（`.css`, `.scss`, `.less` 等）。全局样式和 Tailwind 配置统一在 `src/app/globals.css` 中通过 `@import "tailwindcss"`, `@theme`, `@utility`, `@layer` 等 Tailwind v4 CSS-first 机制管理，不得新增其他 `.css` 文件。
- **禁止内联 `style={{}}`**，除非是动态计算的数值（如 `style={{ width: `${percent}%` }}`）。动态颜色应通过 `@theme` 定义 CSS 变量并切换 className（参见上文稀有度星级颜色表）。
- **禁止裸 HTML 元素**：所有可交互元素必须来自 Shadcn/UI。`<div>`, `<span>`, `<p>` 等无语义结构元素允许，但 `<button>`, `<input>`, `<select>`, `<textarea>`, `<dialog>`, `<table>` 等必须用 Shadcn/UI 对应组件。
- **禁止 `<style>` 标签**（包括 `<style jsx>`）。
- 自定义组件必须用 Shadcn/UI 组件组装，不得自己从头实现。
- Tailwind class 长字符串用 `cn()` 工具函数合并（来自 `@/lib/utils`），不要用字符串拼接。

### 状态管理 —— 单一入口

- **全局状态**：只能用 Zustand store，放在 `src/stores/`。
- **服务端数据**：Server Components 直接 fetch，通过 props 向下传；需要客户端缓存时用 TanStack Query（待引入）。
- **禁止**：Redux, MobX, Jotai, useContext 做全局状态（它们的存在本身就是屎山信号）。
- Zustand store 命名：`use<Name>Store.ts`，如 `usePlannerStore.ts`。

### 文件结构

```
src/
├── app/[locale]/        # 路由页面（next-intl）
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── ui/              # Shadcn/UI 组件（自动生成，不手动改）
│   ├── shared/          # 跨页面复用的业务组件
│   └── <feature>/       # 按功能分组的组件
├── stores/              # Zustand stores
├── lib/                 # 工具函数、API 客户端
│   ├── utils.ts         # cn() 等
│   └── i18n.ts          # next-intl 配置
├── messages/            # 翻译文件（JSON）
├── hooks/               # 自定义 hooks
└── types/               # 共享 TypeScript 类型
```

### 组件规范

- 一个文件一个组件（导出 + 默认导出为组件本身）。
- 组件名与文件名一致：`user-avatar.tsx` → `export function UserAvatar()`。
- Props 类型定义在同一文件内，命名为 `ComponentNameProps`。
- 超过 2 层的 prop drilling 必须改用 Zustand store 或组合模式。
- **`<SelectValue>` 必须传入 `children` render function**：本项目 Select 底层为 Base UI（非 Radix）。`<SelectValue />` 无 children 时 Base UI 无法从子 `SelectItem` 自动解析显示文本，会退回到显示原始 `value` 字符串。必须传 render function 将 value 映射为翻译后的显示文本：`<SelectValue>{(v: string) => labelMap[v] ?? v}</SelectValue>`。禁止在 `<SelectTrigger>` 内手写 `<span>` 替代 `SelectValue`。
- **侧边栏内所有可交互元素必须使用 `SidebarMenuButton`**：禁止在 `<SidebarMenu>` 内手写 `<button>` 或手动区分 `collapsed`/`expanded` 状态分支。`SidebarMenuButton` 原生处理收起/展开过渡动画（`transition-[width,height,padding]`），手写按钮会导致动画不一致。

### 通知系统 —— 单一出口（强制）

全站**只能有一个通知出口**：`src/components/shared/sync-notifier.tsx` 的通知堆（多条垂直堆叠）。同步事件、数据导入结果、缺失翻译全部走它。

- **禁止任何组件自己渲染 `fixed bottom-* right-*` 形式的提示浮层**。两个浮层用同一坐标（如 `fixed bottom-6 right-6`）必然重叠；历史上数据导入就是这样和同步冲突通知叠在一起的。
- 应用级消息（导入结果、操作反馈）统一调用 `src/lib/app-toast.ts` 的 `showAppToast({ tone, text })`（text 由调用方用 `useTranslations` 译好）。
- **禁止排队阻塞通知**：堆里每条通知有自己的定时器，任何一条都不得让另一条延迟或消失。历史上导入结果曾被「持久通知在场就排队」吞掉——持久通知（同步冲突/会话过期/版本更新）`duration` 为 `null`，永远不会自己消失，队列只有用户手动关闭才放行，等于没有反馈。新增通知类型时在 SyncNotifier 的 `ToastKind` 里加，不要在别处另开一套。
- 去重规则：持久通知按 `kind` 去重（同类型只留一条）；`missing_translation` 复用自身位置（新 key 顶掉旧 key，否则上一条的「已复制」状态会跟过来）；其余瞬时通知按 `kind` + 正文合并（相同内容重置满额倒计时并重放脉冲，不叠第二条），正文不同才追加。

通知堆的增删会带动其余条目位移，必须用 FLIP（`getBoundingClientRect` + WAAPI `translateY`）补过渡，禁止让相邻通知瞬移。
- 右下角其它常驻浮层（如 `UpdateChangelogNotice`）必须订阅 `useToastUiStore.syncToastVisible` 动态避让，不得与通知抢占同一坐标。
- **层级：通知堆高于对话框**。通知堆 `z-[60]`、changelog 浮层 `z-[44]`，对话框/Sheet 保持默认 `z-50`。对话框的遮罩是 `fixed inset-0 z-50`（`src/components/ui/dialog.tsx` 的 `DialogOverlay`），低于它的一切都会被压住——通知曾放在 `z-[45]`，表现为「弹窗开着时收不到任何提示」。
  **仍然禁止给 `DialogContent` 加 z 覆盖值**（例如 `z-[70]`）：那会把对话框内的 Select/Dropdown 弹层（portal + `z-50`）盖在对话框自己下面，表现为「点下拉框没反应」。抬升通知堆不影响弹层。

### 页面布局高度链规范

所有使用侧边栏布局的页面必须遵循以下三层高度链，确保内部 flex 子元素能正确解析 `flex-1`，实现面板独立滚动：

**三层结构（不可变）：**

```text
SidebarProvider className="h-svh"              ← height: 100svh (确定值)
  └─ <main className="flex flex-col flex-1 w-full relative overflow-hidden">
       └─ <div className="flex flex-col flex-1 min-h-0 overflow-hidden">  ← 页面根元素
            ├─ top bar (shrink-0 / auto)
            └─ content area (flex-1 overflow-hidden)
                 ├─ left panel (overflow-y-scroll)
                 └─ right panel (overflow-y-auto)
```

**原理：**

1. `SidebarProvider` 的 wrapper 默认使用 `min-h-svh`，这仅设置了 `min-height`，`height` 仍为 `auto`（不定值）。CSS Flexbox 规范规定：当 flex 容器的 `height` 为 `auto` 时，所有 `flex-grow` 子元素的增长量解析为 0，整条链退化为内容高度，内部 `overflow` 面板无法产生滚动条。必须在 `SidebarProvider` 上显式传入 `className="h-svh"`，使 wrapper 获得确定高度 `100svh`。

2. `<main>` 必须为 `flex flex-col` + `overflow-hidden`（非 `overflow-auto`）。页面内部的滚动由具体面板（weapon grid、plan list 等）通过自身的 `overflow-y-auto` / `overflow-y-scroll` 独立管理，main 本身不产生滚动条。注意：globals.css 会覆写 `overflow-y-auto` 为 `overflow-y: overlay`（Chromium），`overflow-y-scroll` 保持原生行为（始终预留滚动条空间）。

3. 页面根元素必须同时包含 `flex-1`、`min-h-0`、`overflow-hidden`：
   - `flex-1`：填充 main 的剩余高度
   - `min-h-0`：允许页面作为 flex 子元素缩到内容高度以下
   - `overflow-hidden`：**关键**——页面同时是 flex 容器（对其子元素），`overflow: visible`（默认）会导致作为 flex 容器时无法小于内容的自动最小尺寸，容器会膨胀突破分配高度。`overflow: hidden` 解除此约束。

4. **禁止在页面根元素或 `<main>` 上使用硬编码高度**（如 `h-[calc(100vh-3rem)]`）。任何 vertical offset 都会在公告横幅等条件渲染元素出现/消失时失效，应依赖 flex 布局动态分配空间。

**违反此规范的已知症状：**
- 页面底部出现多余间距
- 左右面板合并为单一页面级滚动条
- `overflow: overlay` 失效，滚动条占用布局空间

### 规划器状态持久化（强制）

基质规划（Essence Planner）和精锻规划（Refinement Planner）的所有用户操作状态必须通过 `zustand/persist` 持久化到 localStorage，确保页面刷新、关闭后重开不丢失。

**必须持久化：**
- 已选武器/装备
- 筛选展开/收起状态
- 地区筛选选择
- 方案卡片展开/收起状态
- S1 选择器用户选择
- 套装收起状态

**不持久化：** 搜索关键词、属性筛选值（临时操作，下次打开默认重置）

**实现方式：** `persist` 中间件 + `partialize` 仅序列化用户选择状态，排除计算产物（如 plansMap、planOrder）。store 中 Set 类型字段转换为数组存储。

### 禁止事项清单

- ❌ 手写 CSS 文件
- ❌ `any` 类型（除非有明确的 `@ts-expect-error`）
- ❌ 第三方 UI 库（Ant Design, MUI, Chakra 等 —— Shadcn/UI 是唯一 UI 来源）
- ❌ `useContext` 做全局状态
- ❌ `dangerouslySetInnerHTML`
  - **唯一例外**：`src/components/shared/head-script.tsx` 中的 `<head>` 内联脚本（主题闪烁防护、文档语言设置等），均为构建时静态代码，无 XSS 风险。其他场景一律禁止，禁止在例外文件之外使用。
- ❌ 直接操作 DOM（`document.querySelector`, `getElementById` 等）
- ❌ `eval`, `new Function`
- ❌ `eslint` Error 或 Warning（必须 0 错误 0 警告）
- ❌ `tsc --noEmit` 类型错误（必须 0 错误）

## 国际化规则

- 所有面向用户的字符串必须通过 `useTranslations()` 或 `next-intl` 的 API 渲染。
- 翻译 key 使用路径式，例如 `t("nav.essencePlanner")`。
- 翻译文件放在 `src/messages/<locale>.json`。

### 错误码 → i18n 映射规范（强制）

所有 `ApiError` 的错误码必须通过 `getErrorI18nKey()` 映射到 i18n key，**禁止将原始错误码直接传给 `t()`**。

**新增错误码的 checklist（三步，缺一不可）：**

1. 在 `src/types/error-codes.ts` 的 `ApiErrorCode` 联合类型中添加新 code
2. 在 `src/lib/api.ts` 的 `getErrorI18nKey()` 映射表中添加 `code: 'namespace.i18nKey'` 条目
3. 在所有 locale JSON（zh-CN / en / ja / zh-TW）中添加对应的 i18n key 及其翻译文本

**编译期保障：** `getErrorI18nKey` 的映射表类型为 `Record<ApiErrorCode, string>`，TypeScript 强制补全所有 code 的映射，遗漏会导致 `tsc --noEmit` 报错。

**CI 保障：** `node scripts/check-i18n.mjs` 的 Phase 2c 会交叉比对所有 `throw new ApiError('xxx', ...)` 字面量与映射表，映射缺失 → P0 阻断构建。

## 代码质量

- 每个功能文件必须有对应的测试文件（`.test.ts` 或 `.test.tsx`）。
- PR 前必须通过 `tsc --noEmit` 类型检查。
- 使用 `eslint` + `prettier`，配置由项目统一提供，不自定义规则除非有充分理由。
- **`tsc --noEmit`、`eslint` 必须 0 错误 0 警告**，任何 warning 都视为必须修复的问题。
- **`node scripts/check-i18n.mjs` 必须 0 个 P0 错误**（运行时缺失 key）。P1（语言间漂移）和 P2（死键）作为 CI warning 展示但不阻塞构建，应在 PR 中逐步清理。

### 测试（vitest 5）

- 异步断言必须 `await`：`expect(p).resolves` / `.rejects` 未 await 会直接判失败（v4 只是警告）。
- `vi.mock` / `vi.hoisted` 只能写在模块顶层，写进 `describe` / `test` 回调会抛错；动态 mock 用 `vi.doMock`。
- 每个用例前会清空所有 mock 的调用记录（`vitest.config.ts` 显式 `clearMocks: true`），不要跨用例依赖调用历史。
- 报告产物写到 `.vitest/`（已 gitignore）。需要覆盖率时装 `@vitest/coverage-v8@5`；`vitest --ui` 的地址带 token。

## Output style

The reader has ADHD. Shape every response so it can be acted on:

1. Lead with the answer or next action: command, path, or snippet first.
2. Number multi-step work; one bounded action per step.
3. End with one next action doable in under two minutes.
4. Finish the current issue before raising a new one.
5. For multi-step work, state only the current step/progress (for example, "step 3 of 5 done"); this required status marker is not a recap.
6. Give time estimates in concrete units, never "a bit".
7. After a change, show what now works.
8. Errors: state location, cause, and fix. No drama.
9. Cap lists at 5 items.
10. No preamble, retrospective recap, or social closer.

Interpretation and precedence: During multi-step execution, rule 5 takes precedence over the recap prohibition only for one short current-status sentence; do not summarize earlier work. The rule 3 next action is an actionable instruction, not a closer. A prohibited closer is a farewell, generic offer to help, invitation for more requests, or other non-actionable sign-off.

Exceptions: explain fully when asked to explain. Confirm before destructive actions. After three failed fixes, stop and name the doubtful assumption. If the request is ambiguous, ask one short question.