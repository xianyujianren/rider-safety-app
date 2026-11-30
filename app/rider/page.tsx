import type { Metadata } from "next";

import { RiderApp } from "@/components/rider/RiderApp";

export const metadata: Metadata = {
  title: "骑手端 · 我的安全状态",
  description: "安全状态卡片、四维扣分明细、头盔自查与评分申诉。骑行中零打扰。",
};

export default function RiderPage() {
  return <RiderApp />;
}
