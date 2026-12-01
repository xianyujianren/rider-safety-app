import type { Metadata } from "next";

import { Collector } from "@/components/rider/Collector";

export const metadata: Metadata = {
  title: "真机采集 · 安骑链 SafeRide",
  description: "用手机浏览器真实采集定位与加速度，端侧粗筛候选事件并上传后端复核。",
};

export default function CollectPage() {
  return <Collector />;
}
