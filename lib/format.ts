import type { Level } from "./api";

export const EVENT_LABEL: Record<string, string> = {
  harsh_brake: "急刹",
  speeding: "超速",
  phone_use: "骑行中使用手机",
  motor_lane: "机动车道骑行",
  sidewalk: "人行道骑行",
  reverse: "疑似逆行",
  red_light_hint: "路口急减速",
  accident: "事故记录",
};

export const STATUS_LABEL: Record<string, string> = {
  confirmed: "已确认",
  suppressed: "已抑制",
  low_confidence: "仅提示",
  appealed: "申诉中",
  pending: "待复核",
};

export const eventLabel = (type: string) => EVENT_LABEL[type] ?? type;

/** 等级 → 文字色 / 底色 / 主色，骑手端与站长端共用同一套色板 */
export const LEVEL_STYLE: Record<
  Level,
  { text: string; bg: string; ring: string; bar: string; border: string }
> = {
  优秀: { text: "text-[#2f6b4a]", bg: "bg-[#e8f2ec]", ring: "ring-[#4f8f6b]", bar: "bg-[#4f8f6b]", border: "border-[#4f8f6b]" },
  良好: { text: "text-[#3d5f52]", bg: "bg-[#eef4ef]", ring: "ring-[#7fb08f]", bar: "bg-[#7fb08f]", border: "border-[#7fb08f]" },
  注意: { text: "text-[#8a5a12]", bg: "bg-[#fdf0dd]", ring: "ring-[#c98a2e]", bar: "bg-[#c98a2e]", border: "border-[#c98a2e]" },
  高风险: { text: "text-[#9c2f27]", bg: "bg-[#fbe9e7]", ring: "ring-[#b6483f]", bar: "bg-[#b6483f]", border: "border-[#b6483f]" },
  样本不足: { text: "text-[#4a5555]", bg: "bg-[#eef0ee]", ring: "ring-[#8c9a99]", bar: "bg-[#8c9a99]", border: "border-[#8c9a99]" },
};

export const levelStyle = (level: string) => LEVEL_STYLE[(level as Level) ?? "样本不足"] ?? LEVEL_STYLE["样本不足"];

export const DIMENSION_META = [
  { key: "behavior", label: "行为安全", max: 40 },
  { key: "fatigue", label: "疲劳健康", max: 30 },
  { key: "trend", label: "风险趋势", max: 20 },
  { key: "stability", label: "稳定性", max: 10 },
] as const;

export const pct = (value: number | null | undefined, max: number) =>
  value == null || max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));

/** "2026-11-30T08:12:00" → "11-30 08:12" */
export const shortTime = (ts?: string | null) => {
  if (!ts) return "—";
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  return m ? `${m[2]}-${m[3]} ${m[4]}:${m[5]}` : ts;
};

export const dateOnly = (ts?: string | null) => (ts ? ts.slice(0, 10) : "—");

/** 本地今天的 YYYY-MM-DD（前端算，避免时区差一天） */
export const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
