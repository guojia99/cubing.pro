# 静态导出说明

## 构建

```bash
npm run build:static
```

输出目录：`dist/`（勿提交 git）。也可执行 `make build`。

### 小内存服务器

`make build` 和 `npm run build:static` 在启动时检查可用内存和 Node 能识别的容器内存上限。任一值不超过 4 GiB 时，日志会显示 `Low-memory mode`。也可以在命令行手动选择模式。

```bash
CUBE_BUILD_LOW_MEMORY=1 make build  # 强制低内存模式
CUBE_BUILD_LOW_MEMORY=0 make build  # 使用常规模式
```

低内存模式先单独运行 `eslint src`，通过后才启动 Next.js，避免 ESLint 和 TypeScript 同时占用内存。看到 `ESLint passed` 后的 `Linting is disabled` 仅表示 Next.js 不再重复执行 ESLint。任一检查失败都会中止构建。

Next.js 使用 `tsconfig.low-memory.json` 检查应用源码、配置和 `.next/types/` 生成的路由类型。它继承项目的严格类型检查，关闭增量缓存，不把测试、独立脚本和历史构建目录作为检查入口。`npm run dev`、`npm run build` 和常规静态导出仍使用 `tsconfig.json`。

低内存模式还会降低编译和预渲染并发，关闭 Webpack 缓存及仅用于预渲染的服务端代码压缩。客户端压缩和导出校验仍会执行。重复构建可能更慢。

脚本为 ESLint 和 Next.js 子进程设置默认值 `UV_THREADPOOL_SIZE=1`、`--max-old-space-size=1408` 和 `--max-semi-space-size=8`。已有的同名设置优先。堆上限只针对单个 Node 进程，构建还需要原生内存和其他进程的空间。

若看到 `JavaScript heap out of memory` 和 `SIGABRT`，说明 Node 进程耗尽了可用堆。先确认日志里有 `ESLint passed` 和 `Using tsconfig file: tsconfig.low-memory.json`，再检查 `NODE_OPTIONS` 是否覆盖了默认堆上限。

若看到 `Next.js build worker exited with code: null and signal: SIGKILL`，可在 Ubuntu 上核对失败时段的内核日志和当前内存情况。

```bash
journalctl -k -b --since '30 minutes ago' | grep -Ei 'out of memory|oom-kill|killed process'
free -h
swapon --show
```

`SIGKILL` 本身不能确认内存不足。若日志显示内核因内存不足杀掉了构建进程，且低内存模式仍失败，可在内存更充足的机器上按相同环境配置构建，再完整发布 `dist/`。

## API

| 部署方式 | 浏览器请求 API |
|----------|----------------|
| `cubing.pro` 同源 | `/v3/cube-api` |
| 其他静态托管 / 本地 `serve dist` | `NEXT_PUBLIC_API_BASE`（默认 `https://cubing.pro/v3/cube-api`） |

构建前可在 `.env.production` 修改 `NEXT_PUBLIC_API_BASE`。

## 路由

### 动态 ID 路由（不可枚举）

`/competition/:id`、`/player/:id`、`/wca/player/:wcaId`、`/admin/organizers/:orgId/comp/:compId/result` 等路由的 ID 数量不可在构建时枚举（WCA 选手 30 万+），采用 **占位页 + 部署回退 + 客户端 URL 解析** 三件套：

1. **构建**：`[...path]` catch-all 仅为每种动态路由生成一份 `__dynamic__` 占位 HTML（见 `getDynamicRoutePlaceholderParams`）。
2. **部署**：未命中静态文件时，gateway 的 `dynamicRouteFallbacks` 回退到对应占位页（见 `cubing-pro/local/prod.yaml`）；无需 nginx。
3. **运行时**：页面组件通过 `useRouteParam` 从 `window.location` 读取真实 ID；`StaticExportRouteSync` 将 Next 路由与浏览器 URL 对齐。

`npm run dev` 不受静态导出限制，任意动态 URL 均可直接访问。

### 固定与可枚举路由

- 构建时会为**无** `:param` 的路由生成 HTML（见 `src/lib/staticExportPaths.ts`）。
- 二阶做底预判器 `/tools/one-look/222/` 由独立页面导出。构建后会检查直接访问使用的 `index.html` 和站内跳转使用的 `index.txt`，发现占位页时构建失败。
- 以下路由在构建时**全量预生成**（数据来自构建时 API），**不需要** `__dynamic__` 占位：
  - `/algs/:cube/:class` — 每次构建使用 `cache: no-store` 请求最新 `/public/algorithm/`，不复用 Next 的持久请求缓存
- 路径段使用**原始中文/明文**生成目录名（勿 `encodeURIComponent`），与浏览器地址栏一致。
- 若尚未重新构建，gateway 会对未命中路径再尝试 `%XX` 编码目录名（兼容旧产物）。
- 上述内容若在部署后新增条目，需重新 `build:static` 后发布。

### 公式库新增分类与导出检查

构建时目录 API 优先使用 `CUBE_API_UPSTREAM`，其次 `NEXT_PUBLIC_API_BASE`，默认线上 API。接口不可达、返回非 2xx、目录格式异常或无详情路径时，静态构建会明确失败，不再静默跳过公式页。

成功请求后写入临时 `.static-export-algs.json`，导出后逐项检查 `dist/algs/<cube>/<class>/index.html` 与 `index.txt` 均存在且非空；日志应出现 `Verified ... algorithm routes from ...`。临时路由修改及 manifest 在构建结束时恢复/清理，恢复脚本不会覆盖失败退出码。

例如新增 LS1 后，应同时存在 `dist/algs/222/LS1/index.html` 和 `dist/algs/222/LS1/index.txt`。发布时完整同步 `dist/`，包括 `_next/` 和各分类的 HTML/TXT，不能只上传旧目录或只同步 HTML。服务器若仍返回 404，先检查其 staticRoot 是否指向本次产物，以及这两个文件是否已实际上传。

回归命令：`npm run test:static-export`。验证了新增分类目录更新、接口失败、特殊字符路径、缺失产物与构建失败码的恢复行为。

### Nginx 示例（部署在 cubing.pro）

```nginx
location / {
  try_files $uri $uri/ $uri/index.html =404;
}
```

**不要**使用 `try_files ... /index.html` 把所有路径都回退到根页面——否则直接打开 `/algs/222/EG` 等子路由会先拿到欢迎页 HTML。应用内已加入 `StaticExportRouteSync`：若检测到 `meta[name=x-export-path]` 与浏览器 URL 不一致，会尝试客户端导航到真实路由；**仍需**保证 `dist/algs/.../index.html` 与 `index.txt` 等静态文件可被访问。

若需动态 URL 回退到壳页面，可对未匹配路径回退到 `welcome` 或专用 SPA 入口（按运维策略配置）。

### cubing-pro gateway（`src/gateway`）

Next 多页静态导出部署到主站时，**勿**使用遗留 Umi 单页模式（`indexPath` + `staticPath`、所有路由回退同一 `index.html`）。

推荐 `gateway` 配置（见 `cubing-pro/local/prod.yaml`）：

```yaml
gateway:
  staticRoot: "/root/work/cubing.pro/dist"   # build:static 产物目录
  spa: false
  dynamicRouteFallbacks:
    - match: "^/competition/[^/]+/?$"
      placeholder: "/competition/__dynamic__/index.html"
    - match: "^/player/[^/]+/?$"
      placeholder: "/player/__dynamic__/index.html"
    - match: "^/wca/player/[^/]+/?$"
      placeholder: "/wca/player/__dynamic__/index.html"
    - match: "^/admin/organizers/[^/]+/comp/[^/]+/result/?$"
      placeholder: "/admin/organizers/__dynamic__/comp/__dynamic__/result/index.html"
```

`dynamicRouteFallbacks` 由 gateway 在 `serveStaticSite` 中实现，无需 nginx。构建后 `post-static-export.mjs` 仍会生成 `nginx-dynamic-fallback.conf.snippet` 供其他环境参考。

若使用 `staticSites` 按 Host 托管，`spa` 同样须为 `false`（子项目若为 Vue/React 单页可单独设 `spa: true`）。

## 开发

`npm run dev` 仍使用 Next 开发服务器与 `rewrites`，不受 `output: export` 影响开发体验。
