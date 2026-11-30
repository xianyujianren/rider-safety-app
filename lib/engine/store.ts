/**
 * 本地数据仓（离线 / 静态站点 / APK 用）
 *
 * 数据来源：`lib/data/seed.json` —— 由 backend/safety.db 原样导出
 * （6 骑手 / 125 骑行段 / 274 事件 / 2 申诉 / 3 干预 / 14 次头盔打卡 / 4 条 OSM 路段）。
 *
 * 持久化：localStorage。用户点的每一次"申诉 / 复核 / 干预 / 头盔自查"都会写回，
 * 刷新页面不丢；`resetDB()` 恢复初始快照（设置页里有入口）。
 *
 * 为什么要有"演示今天"：
 *   种子数据的最后一天是 2026-11-30，而用户打开页面的真实日期随时在变。
 *   若按真实今天计算，所有维度都会因为"今天没有骑行"而掉分，看起来像 bug。
 *   所以统一把 DEMO_TODAY 固定为数据里最新的评分日，页面上明确标注这个日期。
 */

import seed from "../data/seed.json";
import type { HelmetRow, RawEvent, RoadWay, TripRow } from "./scoring";

export interface RiderRow {
  rider_id: string;
  name: string;
  phone: string;
  station_id: string;
  created_at: string;
}

export interface AppealRow {
  appeal_id: string;
  event_id: string;
  rider_id: string;
  reason: string;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  resolved_at: string | null;
  resolver: string | null;
  resolution_note: string | null;
}

export interface InterventionRow {
  id: number;
  rider_id: string;
  method: string;
  operator: string;
  note: string;
  created_at: string;
  follow_up_result?: string | null;
  follow_up_at?: string | null;
  follow_up_score?: number | null;
}

export interface DailyScoreRow {
  rider_id: string;
  score_date: string;
  behavior: number | null;
  fatigue: number | null;
  trend: number | null;
  stability: number | null;
  total: number | null;
  level: string;
  detail_json: string | null;
}

export interface DB {
  riders: RiderRow[];
  daily_scores: DailyScoreRow[];
  trips: TripRow[];
  events: RawEvent[];
  appeals: AppealRow[];
  interventions: InterventionRow[];
  helmet_checks: HelmetRow[];
  osm_ways: RoadWay[];
}

const STORAGE_KEY = "rider-safety-db-v3";

const seedDb = (): DB => {
  const s = seed as unknown as {
    riders: RiderRow[];
    trips: TripRow[];
    events: RawEvent[];
    appeals: AppealRow[];
    interventions: InterventionRow[];
    helmet_checks: HelmetRow[];
    osm_ways: RoadWay[];
  };
  return {
    riders: structuredClone(s.riders),
    daily_scores: structuredClone((s as unknown as { daily_scores?: DailyScoreRow[] }).daily_scores ?? []),
    trips: structuredClone(s.trips),
    events: structuredClone(s.events),
    appeals: structuredClone(s.appeals),
    interventions: structuredClone(s.interventions),
    helmet_checks: structuredClone(s.helmet_checks),
    osm_ways: structuredClone(s.osm_ways),
  };
};

let cache: DB | null = null;

export const loadDB = (): DB => {
  if (cache) return cache;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DB;
        if (parsed?.riders?.length) {
          cache = parsed;
          return cache;
        }
      }
    } catch {
      /* 忽略损坏的本地数据，回落到种子 */
    }
  }
  cache = seedDb();
  return cache;
};

export const saveDB = (db: DB): void => {
  cache = db;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* 配额满了也不该让页面崩 */
  }
  bumpVersion();
};

export const resetDB = (): DB => {
  const fresh = seedDb();
  cache = fresh;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* noop */
    }
  }
  bumpVersion();
  return fresh;
};

/* 版本号：任何写操作后自增，供 React 侧订阅刷新 */
let version = 0;
const listeners = new Set<() => void>();
const bumpVersion = () => {
  version += 1;
  listeners.forEach((fn) => fn());
};
export const subscribeDB = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const dbVersion = () => version;

/** 演示"今天" = 种子数据里最新的评分日 */
export const DEMO_TODAY: string = (() => {
  const s = seed as unknown as { daily_scores?: { score_date: string }[] };
  const dates = (s.daily_scores ?? []).map((r) => r.score_date).sort();
  return dates.length ? dates[dates.length - 1] : new Date().toISOString().slice(0, 10);
})();

/** 演示数据覆盖的天数区间（页面要标注，避免被当成实时数据） */
export const DATA_RANGE: { from: string; to: string } = (() => {
  const s = seed as unknown as { daily_scores?: { score_date: string }[] };
  const dates = (s.daily_scores ?? []).map((r) => r.score_date).sort();
  return { from: dates[0] ?? DEMO_TODAY, to: DEMO_TODAY };
})();

export const nowIso = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())}`;
};

export const nextId = (prefix: string, rows: { [k: string]: unknown }[], key: string): string => {
  let max = 0;
  for (const r of rows) {
    const m = new RegExp(`${prefix}_(\\d+)`).exec(String(r[key] ?? ""));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}_${max + 1}`;
};
