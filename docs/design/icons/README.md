# CubingPro 像素图标库

[打开维护版](../../../public/icons/index.html) · [查看 v1 原稿](archive/v1/index.html) · [绘制与生成源码](../../../scripts/icons/) · [React 组件](../../../src/components/PixelIcon/)

## 打开和选图

- 在前端目录执行 `npm run dev` 后访问 [本地图标库](http://localhost:3000/icons/)。`/icons/` 是独立的静态页面，未加入业务导航。部署时让静态服务器优先返回 `icons/index.html`，再处理应用的通配路由。
- 只看图标可执行 `npm run icons:serve`，打开 [原预览地址](http://127.0.0.1:8958/index.html)。服务只监听本机，可用 `PORT=8960 npm run icons:serve` 指定其他端口。
- 也可以直接双击 `public/icons/index.html`。样式、脚本、矢量字标和数据都在文件内，无需 API、字体服务或互联网。点击左上角 Logo 可随机调整 Cubing 六个字母的颜色，刷新后恢复默认。
- 按 `/` 聚焦搜索框。可搜索 `333bf`、`LuSearch` 或 `/algs`。打开图标后用链接按钮复制定位地址，例如 [自由计时](http://localhost:3000/icons/#timer)。链接记录图标 ID，接收方的预览尺寸和主题保留本地设置。离线文件链接仅适用于同一路径。
- 「已选图标」可导出 JSON 清单或当前配色的自选 SVG 集合。清单能在另一台设备、不同端口或新版图库中重新导入，有效 ID 合并去重，不覆盖已有选择。浏览器存储或剪贴板受限时，请导出清单备份或手动复制选中的源码。
- 「应用示例」使用示例数据。「全站对照」按路由、菜单、比赛项目、组件名和源文件列出建议用图，可导出完整 JSON。页面上的选择不会替换业务页面中的图标。

## 开发时使用

在详情中复制 SVG，或用「复制 React」获取导入语句和当前尺寸、颜色模式的 JSX。组件位于 [src/components/PixelIcon](../../../src/components/PixelIcon/)。

```tsx
import { EventIcon, PixelIcon } from "@/components/PixelIcon";

export function Example() {
  return (
    <div>
      <button><PixelIcon name="timer" size={24} mode="mono" /> 自由计时</button>
      <EventIcon event="333bf" size={16} label="三阶盲拧" />
    </div>
  );
}
```

`PixelIconName` 提供名称补全。`PixelIcon` 默认是装饰图形，独立表达含义时传 `label`，纯图标按钮需给按钮添加可访问名称。`EventIcon` 会解析兼容编号，未知项目回退为 `cube`。`eventIcon()` 按项目编号取图标 ID，`routeIds` 按站内路由 ID 查建议图标。正式页面的可访问名称请使用本地化文案。

常规图形使用 24 × 24 网格。显示为 16 或 32 像素时会自动选用已有的 16 × 16 小图，可通过 `compact` 手动指定。`light` 和 `dark` 分别用于浅、深色背景，`mono` 用 `currentColor` 跟随文字颜色。网页导出的单枚 SVG 使用对应的原始网格尺寸。全库组件会引入整份路径数据，只用少量图标的页面可内联单枚 SVG 或按需导出集合。

## 修改和验证

从 `cubing.pro` 目录执行以下命令。图标库独立生成，业务应用的常规构建不会扫描或改写图标。

| 命令 | 用途 |
| --- | --- |
| `npm run icons:build` | 用已存档的 `usage.json` 和绘制源码生成离线网页与 `pixel-data.ts`。改图形、样式或交互后运行。 |
| `npm run icons:sync` | 重新扫描前端代码，验证对照关系，更新 `usage.json` 并生成网站和组件数据。改路由、菜单、项目编号或图标引用后运行。 |
| `npm run icons:check` | 只读校验源码扫描结果、产物同步、原稿校验值和 React 渲染。 |
| `npm run icons:archive` | 校验后在 `build/` 的新目录导出网页、源码、原稿、组件、目录、映射和分主题 SVG。系统有 `zip` 时同时生成 ZIP。 |

1. 在 [grid.mjs](../../../scripts/icons/grid.mjs) 维护绘图库、色板和分类。常用入口与练习图标在 `home.mjs`，比赛项目在 `events.mjs`，其他图形按功能放在 `business.mjs`、`ui.mjs` 和 `more.mjs`。新增图标应使用稳定、唯一的小写 ID，避免使已有链接和清单失效。
2. 在 `compact.mjs` 补小尺寸稿。新增主入口和 WCA 项目时，生成脚本会校验小图。新增分类时同步更新 `gallery.js` 的侧栏顺序、代表图标和颜色。
3. 在 [map.mjs](../../../scripts/icons/map.mjs) 维护路由、菜单、旧图标与特殊使用位置。`scan.mjs` 在同步时通过 `tsx` 加载 `APP_ROUTES`，递归读取 `MAIN_NAV` 中的实际链接和翻译键，覆盖按路由生成的练习及绘图菜单。脚本还会扫描 CubeIcon CSS、WCA 顺序，以及 `src/` 中 `react-icons` 和 `@ant-design/icons` 的具名导入。动态生成的图标、内联图形或新导入方式需人工复核。
4. 网页结构、样式和交互分别在 `template.html`、`style.css`、`gallery.js`。`brand/` 的两份 SVG 使用 `--cp-c`、`--cp-u`、`--cp-b`、`--cp-i`、`--cp-n`、`--cp-g` 控制独立字母。浏览器图标单独使用 `favicon.ico`。
5. 更新后保留源码和生成的 `public/icons/index.html`、`src/components/PixelIcon/pixel-data.ts`，按需更新 `scripts/icons/usage.json`。不要手动编辑生成文件。

## 存档和恢复

2026 年 12 月 24 日的 [v1 快照](archive/v1/index.html) 保存了最初的 340 枚图标、17 个分类和 29 枚独立小图。此文件不参与重新生成。原稿 SHA-256 为 `458266d3237d80c2ce275c1cb69528bdaac7fa420a89d5c6ce8d4d918e916f43`。

解压导出的 ZIP 后，可直接打开 `public/icons/index.html`。在解压目录使用 Node.js 22 执行下列命令，无需安装 npm 依赖即可独立重建和预览。重新扫描、React 测试和再次打包在完整前端项目中执行。

```sh
node scripts/icons/build.mjs --check
node scripts/icons/build.mjs
node scripts/icons/serve.mjs
```

存档中的 `assets/catalog.json` 是目录，`assets/mapping.json` 是全站对照。`assets/light/`、`dark/`、`mono/` 存放常规图形，`assets/compact/` 存放分主题小图。`assets/sprites/light.svg` 等完整集合使用 `#cp-home`、`#cp-home-16` 区分网格。网页中按已选清单导出的集合每枚只含当前版本，统一用 `#cp-home` 这样的 ID 引用。
