import type { MetadataRoute } from "next";

// 静态导出（output: "export"）要求路由显式声明可静态化
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "安骑链 SafeRide · 骑手安全状态评估",
    short_name: "安骑链",
    description: "四维评分、可解释扣分、可申诉、只关怀不处罚的骑手安全状态。",
    start_url: "./app/rider/",
    scope: "./",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3f2ed",
    theme_color: "#1f3a3f",
    lang: "zh-CN",
    icons: [
      { src: "./icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "./icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "./icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
