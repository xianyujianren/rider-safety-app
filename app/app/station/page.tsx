import type { Metadata } from "next";

import { StationApp } from "@/components/station/StationApp";

export const metadata: Metadata = {
  title: "站长端 · 安骑链 SafeRide",
  description: "等级分层总览、骑手画像详情、干预记录与申诉复核。只做关怀预防。",
};

export default function StationPage() {
  return <StationApp />;
}
