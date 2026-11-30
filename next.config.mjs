/**
 * 静态导出（`output: "export"`）：产物是纯静态文件，
 * 既能扔到 GitHub Pages，也能塞进 Capacitor 打成 APK —— 不依赖 Node 服务器。
 *
 * BASE_PATH：部署在子路径（如 https://xianyujianren.github.io/rider-safety-app/）时，
 * 构建前设 `BASE_PATH=/rider-safety-app`，页面/资源/路由都会自动带上前缀。
 */
const basePath = process.env.BASE_PATH ?? "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  env: {
    // 让页面知道自己挂在哪个前缀下（Capacitor 里是空）
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
