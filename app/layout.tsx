import type { Metadata, Viewport } from "next";

import { RegisterSW } from "@/components/RegisterSW";

import "./globals.css";

export const metadata: Metadata = {
  title: "安全画像 · 骑手安全状态评估",
  description:
    "可解释、可申诉、只关怀不处罚的四维骑手安全评分：行为安全 / 疲劳健康 / 风险趋势 / 稳定性。",
  applicationName: "安全画像",
  keywords: ["骑手安全", "安全画像", "四维评分", "可解释", "申诉", "干预闭环"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3f2ed",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
