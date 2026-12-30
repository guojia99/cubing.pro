import type { NextConfig } from "next";

/** 本地 dev 时 /v3/cube-api 代理到的上游（默认线上） */
const CUBE_API_UPSTREAM =
  process.env.CUBE_API_UPSTREAM ?? "https://cubing.pro/v3/cube-api";

/** 静态导出时浏览器直连的 API（可 .env.production 覆盖） */
const PUBLIC_API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "https://cubing.pro/v3/cube-api";

/** 仅静态导出构建启用 output: export；next dev 需支持任意 /wca/player/:id */
const staticExport =
  process.env.NEXT_OUTPUT_EXPORT === "1" ||
  process.env.NEXT_OUTPUT_EXPORT === "true";
const lowMemoryExport = staticExport && process.env.CUBE_BUILD_LOW_MEMORY === "1";

const nextConfig: NextConfig = {
  ...(staticExport
    ? { output: "export" as const, distDir: "dist" }
    : {
        async rewrites() {
          return [
            // Match the directory index served by a static host.
            { source: "/icons/", destination: "/icons/index.html" },
            {
              source: "/v3/cube-api/:path*",
              destination: `${CUBE_API_UPSTREAM}/:path*`,
            },
          ];
        },
      }),
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_API_BASE: PUBLIC_API_BASE,
    NEXT_PUBLIC_STATIC_EXPORT: staticExport ? "1" : "0",
  },
  ...(lowMemoryExport && {
    typescript: { tsconfigPath: "tsconfig.low-memory.json" },
    webpack(config) {
      // 避免编译结束时同时持有模块和序列化后的大型缓存。
      config.cache = false;
      config.parallelism = 2;
      return config;
    },
  }),
  experimental: {
    optimizePackageImports: ["@chakra-ui/react", "react-icons"],
    ...(lowMemoryExport && {
      // 自定义 webpack 后需显式保留独立编译进程，各阶段结束即可释放内存。
      webpackBuildWorker: true,
      webpackMemoryOptimizations: true,
      // 静态导出只用服务端代码预渲染，发布到 dist/ 的客户端代码仍会压缩。
      serverMinification: false,
      cpus: 1,
    }),
  },
};

export default nextConfig;
