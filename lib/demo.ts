/**
 * 离线兜底快照：后端没起来时用它把页面撑住，不假装是实时数据。
 * 数值与 `backend/seed.py` 的种子数据一致，方便对照。
 */

import type {
  Appeal,
  Intervention,
  Level,
  RiderEvent,
  ScorePayload,
  StationOverview,
} from "./api";

export const DEMO_RIDER = {
  rider_id: "r_wang",
  name: "王*",
  station_id: "XX站·中心城",
};

export const DEMO_STATION = "XX站·中心城";

export const demoScore: ScorePayload = {
  rider_id: "r_wang",
  score_date: "2026-11-30",
  total: 50,
  level: "高风险",
  behavior: 20,
  fatigue: 10,
  trend: 10,
  stability: 10,
  hint_count: 3,
  event_count: 16,
  rider: DEMO_RIDER,
  detail: {
    total: 50,
    level: "高风险",
    level_note: "建议约谈、调整排班或培训",
    date: "2026-11-30",
    dimensions: {
      behavior: {
        score: 20,
        max: 40,
        raw_deduct: 21,
        capped_deduct: 20,
        note: "单日扣分上限 20 分",
        deducts: [
          { type: "harsh_brake", label: "急刹 7 次", v: -14 },
          { type: "speeding", label: "超速 4 次", v: -4 },
          { type: "motor_lane", label: "机动车道 1 次", v: -1 },
          { type: "sidewalk", label: "人行道 3 次（当日上限 2 分）", v: -2 },
        ],
      },
      fatigue: {
        score: 10,
        max: 30,
        deducts: [
          { label: "连续骑行 >3 小时 1 次", v: -10 },
          { label: "日累计骑行 11.0 小时（>10h）", v: -10 },
        ],
        note: "当日骑行段 3 条",
      },
      trend: {
        score: 10,
        max: 20,
        deducts: [{ label: "近 7 天事件比前 7 天上升", v: -5 }],
        note: "近 7 天事件 21→28，上升",
      },
      stability: {
        score: 10,
        max: 10,
        deducts: [],
        note: "保活与数据完整性",
      },
    },
  },
};

export const demoEvents: RiderEvent[] = [
  { event_id: "e1", type: "harsh_brake", ts: "2026-11-30T08:12:00", confidence: "medium", deduction: 2, status: "confirmed", review_note: "GPS 2 秒内降速 6.4km/h，确认急刹" },
  { event_id: "e2", type: "motor_lane", ts: "2026-11-30T09:50:00", confidence: "high", deduction: 1, status: "confirmed", review_note: "OSM 该路段有非机动车道，持续 5 秒驶入机动车道" },
  { event_id: "e3", type: "sidewalk", ts: "2026-11-30T12:40:00", confidence: "medium", deduction: 1, status: "confirmed", review_note: "OSM footway + 速度 11km/h，未显示推行特征" },
  { event_id: "e4", type: "harsh_brake", ts: "2026-11-30T13:05:00", confidence: "medium", deduction: 2, status: "appealed", review_note: "GPS 2 秒内降速 7.1km/h，确认急刹；骑手申诉：减速带" },
  { event_id: "e5", type: "speeding", ts: "2026-11-30T14:20:00", confidence: "medium", deduction: 2, status: "confirmed", review_note: "平均 31.6km/h，28–35 档扣 2 分" },
  { event_id: "e6", type: "harsh_brake", ts: "2026-11-30T19:30:00", confidence: "suppressed", deduction: 0, status: "suppressed", review_note: "仅有加速度尖峰、GPS 无对应降速，判为颠簸" },
  { event_id: "e7", type: "speeding", ts: "2026-11-30T20:10:00", confidence: "low", deduction: 0, status: "low_confidence", review_note: "平均 26.4km/h 处于 25–28 容差区，仅提示" },
];

export const demoAppeals: Appeal[] = [
  {
    appeal_id: "ap_demo_1",
    event_id: "e4",
    rider_id: "r_wang",
    rider_name: "王*",
    reason: "事件误判",
    note: "该处为减速带，非急刹",
    status: "pending",
    created_at: "2026-11-30T20:40:00",
    label: "急刹",
    ts: "2026-11-30T13:05:00",
  },
  {
    appeal_id: "ap_demo_2",
    event_id: "z1",
    rider_id: "r_zhao",
    rider_name: "赵*",
    reason: "数据错误",
    note: "GPS 在高架下漂移",
    status: "rejected",
    created_at: "2026-11-29T19:20:00",
    resolved_at: "2026-11-29T21:00:00",
    resolver: "运营",
    resolution_note: "轨迹完整，维持原判",
    label: "超速",
    ts: "2026-11-29T19:05:00",
  },
];

export const demoInterventions: Intervention[] = [
  { id: 1, rider_id: "r_wang", rider_name: "王*", method: "已约谈", operator: "站长", note: "提醒保持车距", created_at: "2026-11-28T10:00:00", effect: { result: "flat", note: "干预后 7 天总分 50→50，未见回升" } },
  { id: 2, rider_id: "r_wang", rider_name: "王*", method: "已调班", operator: "站长", note: "减少夜间班次", created_at: "2026-11-27T15:20:00", effect: { result: "pending", note: "干预后尚无新评分，7 天后再看" } },
  { id: 3, rider_id: "r_liu", rider_name: "刘*", method: "已培训", operator: "站长", note: "安全课程", created_at: "2026-11-25T09:10:00", effect: { result: "effective", note: "干预后 7 天总分 82→88，干预有效" } },
];

const EMPTY_DIST: Record<Level, number> = {
  优秀: 0,
  良好: 0,
  注意: 0,
  高风险: 0,
  样本不足: 0,
};

export const demoOverview: StationOverview = {
  station: DEMO_STATION,
  total_riders: 3,
  rated_riders: 3,
  distribution: { ...EMPTY_DIST, 优秀: 1, 注意: 1, 高风险: 1 },
  levels: [
    { level: "优秀", n: 1, pct: 33 },
    { level: "良好", n: 0, pct: 0 },
    { level: "注意", n: 1, pct: 33 },
    { level: "高风险", n: 1, pct: 33 },
    { level: "样本不足", n: 0, pct: 0 },
  ],
  high_risk: [
    {
      rider_id: "r_wang",
      name: "王*",
      total: 50,
      level: "高风险",
      main_risk: "急刹",
      main_risk_count: 42,
      suggestion: "建议本周内约谈",
    },
  ],
  trend: Array.from({ length: 14 }, (_, i) => ({
    date: `2026-11-${String(17 + i).padStart(2, "0")}`,
    n: i < 7 ? 0 : 1,
  })),
};

export const demoHistory: { score_date: string; total: number; level: Level }[] = [
  72, 70, 68, 66, 64, 62, 61, 58, 56, 55, 53, 52, 51, 50,
].map((total, i) => ({
  score_date: `2026-11-${String(17 + i).padStart(2, "0")}`,
  total,
  level: (total >= 85 ? "优秀" : total >= 70 ? "良好" : total >= 55 ? "注意" : "高风险") as Level,
}));
