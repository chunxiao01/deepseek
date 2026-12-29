# DeepSeek Chat — Vue 3

原版：[chat-demo](https://github.com/deepseek-ai/chat-demo)

基于：[chat-plus](https://github.com/Artificialheaven/chat-plus/) 迁移为 Vue 3 项目

> **定位与安全提示**：这是用于学习、迁移参考与本地体验的纯前端演示架构，不承诺生产级安全。它没有应用后端、租户隔离、审计或访问控制；API Key 存在浏览器 `localStorage`，请求由浏览器直连 API 服务。请勿把公开部署等同于安全服务，多用户或共享 Key 场景应改用同源后端/BFF 并补充访问控制。

## 功能

- 多会话、自动标题、重命名与删除；编辑提问、重新生成与切换消息分支。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止与符合条件的继续生成。
- 附件上传、粘贴与拖拽、语音输入、回复朗读与移动端实时频谱。
- Markdown、代码高亮、KaTeX 公式、Mermaid 图表。
- 安全审核、上下文自动压缩与 `/compact` 命令。
- 多搭档：系统提示词、历史后指令与开场白。
- 简体中文 / 英文、浅色 / 深色主题、移动端布局、位置设置、历史 ZIP 导入导出。
- PWA 安装与静态资源预缓存（默认构建；需要 HTTPS 或 localhost）。
- 单文件离线构建（`pnpm build:singlefile`）：JS、CSS、KaTeX、Mermaid 等模块全部内联进一个 `index.html`，可直接从 `file://` 打开。
- 长对话消息列表采用窗口化渲染：消息数达到 40 条后仅挂载可视区域及少量 overscan 行；短对话保留原始 DOM 结构，流式消息数组的不可变替换语义不变。

## 技术栈

- Vue 3
- TypeScript、Vite 8
- `@tanstack/vue-virtual`（长对话消息窗口化渲染）
- Vitest（业务、状态与架构约束测试）、ESLint、Oxlint
- Markdown 使用 mdast/micromark、Prism、KaTeX、Mermaid；

## 快速开始

要求 Node.js `^22.18.0 || >=24.12.0` 与 pnpm。

```sh
pnpm install
pnpm dev              # http://localhost:8090
pnpm build            # 类型检查并生成默认静态站点 dist/
pnpm build:app        # 生成固定 base './'、不启用 PWA 的多文件版本 dist-app/
pnpm preview          # 本地预览默认构建
pnpm build:singlefile # 生成可直接 file:// 打开的单文件版本 dist-singlefile/
```

首次打开会弹出设置面板，填入自己的 DeepSeek API Key 后即可开始对话。

## 环境变量

复制 `.env.example` 为 `.env.local` 后按需覆盖；也可以直接使用进程环境变量。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_ORIGIN` | `https://api.deepseek.com` | DeepSeek API 服务地址（协议、域名与可选端口）；构建时写入前端 |
| `VITE_BASE_PATH` | `./` | 默认 `pnpm build` 的公共路径前缀，例如 `/deepseek/`；`build:app` 与单文件构建固定使用相对路径 `./` |

API 地址与路径前缀会进入浏览器包，不要在其中放置密钥。API Key 只由用户在设置页填写。


## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动 Vite 开发服务器（端口 8090） |
| `pnpm build` | `vue-tsc --build` 后执行 `vite build`，生成 `dist/`（含 PWA） |
| `pnpm build:app` | `vite build --mode app`，生成 `dist-app/`：多文件、`base: './'`、不启用 PWA |
| `pnpm build:singlefile` | `vite build --mode singlefile`，生成 `dist-singlefile/index.html`（无 PWA） |
| `pnpm preview` | 预览 `dist/` |
| `pnpm type-check` | 只运行 Vue/TS 类型检查 |
| `pnpm test` | 以线程池模式运行全部 Vitest 测试 |
| `pnpm lint` | 只检查不修改：Oxlint + ESLint |
| `pnpm lint:fix` | 自动修复可修复的 Lint 问题 |
| `pnpm format` | Prettier 格式化 `src/` |

## 部署说明

### 默认构建：HTTP(S) 静态站点

- `pnpm build` 输出到 `dist/`，包含 ES Module、按需加载的 Mermaid/KaTeX/Prism 模块以及 PWA Service Worker。
- 请通过 HTTP(S) 静态服务器访问。默认构建的 `dist/index.html` **不支持** `file://` 直接打开（ES Module 与 Service Worker 在 `file://` 下受浏览器限制）。
- PWA 的 Service Worker 需要 HTTPS 或 localhost；`autoUpdate` 会预缓存带哈希的静态资源，但不会缓存 API 响应。

### App 多文件构建：固定相对 base

```sh
pnpm build:app
# 输出目录：dist-app/
```

- 普通多文件产物（非单文件），不启用 PWA，也不会生成 `sw.js` 或 Web App Manifest。
- App 的图标与启动图由原生 Android 工程提供；Web 构建不复制 `public/` 中的 favicon、图标或 `LICENSE`，`index.html` 中也不保留浏览器标签页的 favicon 引用。
- 该 mode 固定使用 `base: './'`，不读取 `VITE_BASE_PATH`；可放在任意相对目录，也可由 WebView/桌面壳加载。
- 通过 HTTP(S) 或应用内本地协议加载；不是 `file://` 单文件方案，若需直接双击打开仍应使用 `pnpm build:singlefile`。

### 单文件构建：本地直接打开

```sh
pnpm build:singlefile
# 双击或直接用浏览器打开 dist-singlefile/index.html
```

- 单文件构建通过 `vite-plugin-singlefile` 关闭代码分割，将全部 JS/CSS（包括原本按需加载的 KaTeX、Prism、Mermaid）内联进 `index.html`；默认构建不受影响。
- 单文件模式关闭 PWA 与 Service Worker；`public/` 中的图标和 `LICENSE` 仍会复制到 `dist-singlefile/`。
- 已在 Chrome 中从 `file://` 验证：首屏、深色主题、模拟流式回复、代码高亮、KaTeX、Mermaid、`localStorage` 与 `IndexedDB` 会话恢复均正常。
- 单文件体积较大（约 4.9 MB，gzip 约 2 MB），首次解析成本高于默认构建；它面向离线备用分发，不建议替代常规 Web 部署。
- 不同浏览器对 `file://` 的 `localStorage` / `IndexedDB` 支持不同；同时浏览器直连 API 时可能需要服务端允许 `Origin: null` 的 CORS。若 API 不接收 `file://` 的跨源请求，仍需使用默认构建并通过 HTTP(S) 访问或自建同源代理。

### 数据与安全

- 本项目是纯前端静态演示，没有应用后端。API Key 保存在当前源站的 `localStorage`，会话与附件原件保存在 `IndexedDB`；发送消息、上传附件、语音/朗读会把相应内容直接发送到配置的 API 服务。
- 请勿在公共设备或不受信任的页面环境下使用真实 Key。公开部署建议在网关层配置 CSP 并评估 API Key 风险。

## 许可证

[MIT](LICENSE)
