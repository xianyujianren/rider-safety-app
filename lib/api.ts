/**
 * 数据层（双通道）
 *
 * 通道 A · HTTP：配了 `NEXT_PUBLIC_API_BASE` 时走真后端（本机 uvicorn / 隧道）。
 * 通道 B · 本地引擎：没配时用 `lib/engine/*`，在浏览器里跑同一套评分规则 +
 *   `lib/data/seed.json`（从 safety.db 原样导出）。
 *
 * 这样静态站点和 APK 不需要任何服务器也能完整走一遍
 * "看分 → 看事件 → 申诉 → 站长复核 → 扣分回滚 → 记录干预"。
 * 两条通道返回结构完全一致，页面代码不需要分支。
 */

import { ApiError } from "./api-error";
import {
  localEvents,
  localHelmetCheck,
  localHelmetStatus,
  localInterventions,
  localLogin,
  localMyAppeals,
  localOverview,
  localRecordIntervention,
  localResolveAppeal,
  localScore,
  localStationAppeals,
  localStationRider,
  localSubmitAppeal,
} from "./engine/local";

export { ApiError };

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") ?? "http://127.0.0.1:8000";

/** 纯前端模式：没配 API_BASE 时全走本地引擎 */
export const USE_LOCAL = !process.env.NEXT_PUBLIC_API_BASE;

export type Level = "优秀" | "良好" | "注意" | "高风险" | "样本不足";

export interface DeductItem {
  type?: string;
  label: string;
  v: number;
}

export interface Dimension {
  score: number | null;
  max: number;
  deducts: DeductItem[];
  note?: string;
  raw_deduct?: number;
  capped_deduct?: number;
}

export interface ScoreDetail {
  total: number | null;
  level: Level;
  level_note: string;
  date?: string | null;
  dimensions: Record<"behavior" | "fatigue" | "trend" | "stability", Dimension>;
}

export interface ScorePayload {
  rider_id: string;
  score_date: string | null;
  total: number | null;
  level: Level;
  behavior?: number | null;
  fatigue?: number | null;
  trend?: number | null;
  stability?: number | null;
  detail: ScoreDetail;
  rider?: { rider_id: string; name: string; station_id: string };
  hint_count?: number;
  event_count?: number;
  /** 统计口径对应的日期（与 score_date 一致，用于"今日"文案） */
  date?: string | null;
}

export interface RiderEvent {
  event_id: string;
  type: string;
  ts: string;
  lat?: number | null;
  lon?: number | null;
  speed_kmh?: number | null;
  confidence: string;
  deduction: number;
  status: string;
  review_note?: string;
  label?: string;
}

export interface Appeal {
  appeal_id: string;
  event_id: string;
  rider_id: string;
  rider_name?: string;
  reason: string;
  note?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  resolved_at?: string | null;
  resolver?: string | null;
  resolution_note?: string | null;
  label?: string;
  ts?: string;
}

export interface Intervention {
  id: number;
  rider_id: string;
  rider_name?: string;
  method: string;
  operator: string;
  note: string;
  created_at: string;
  effect?: { result: string; note: string; delta?: number };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { detail: text };
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown })?.detail;
    throw new ApiError(
      typeof detail === "string" ? detail : `请求失败（HTTP ${res.status}）`,
      res.status,
    );
  }
  return body as T;
}

/* ------------------------------------------------------------------ 骑手端 */

export const login = (phone: string, code: string, station_id?: string) =>
  USE_LOCAL
    ? localLogin(phone, code, station_id)
    : request<{ rider_id: string; name: string; station_id: string; token: string }>("/api/login", {
        method: "POST",
        body: JSON.stringify({ phone, code, station_id }),
      });

export const fetchScore = (riderId: string) =>
  USE_LOCAL
    ? localScore(riderId)
    : request<ScorePayload>(`/api/score/${encodeURIComponent(riderId)}`);

export const fetchEvents = (riderId: string, date?: string) =>
  USE_LOCAL
    ? localEvents(riderId, date)
    : request<{ events: RiderEvent[] }>(
        `/api/events/${encodeURIComponent(riderId)}${date ? `?date=${date}` : ""}`,
      );

export const submitAppeal = (payload: {
  event_id: string;
  rider_id: string;
  reason: string;
  note?: string;
}) =>
  USE_LOCAL
    ? localSubmitAppeal(payload)
    : request<{ ok: boolean; appeal_id: string; message: string }>("/api/appeal", {
        method: "POST",
        body: JSON.stringify(payload),
      });

export const fetchMyAppeals = (riderId: string) =>
  USE_LOCAL
    ? localMyAppeals(riderId)
    : request<{ rider_id: string; appeals: Appeal[] }>(`/api/appeal/${encodeURIComponent(riderId)}`);

export const postHelmetCheck = (rider_id: string, date: string, checked = true) =>
  USE_LOCAL
    ? localHelmetCheck(rider_id, date, checked)
    : request<{ ok: boolean; stored: string; photo_uploaded: boolean }>("/api/helmet-check", {
        method: "POST",
        body: JSON.stringify({ rider_id, date, checked }),
      });

export const fetchHelmetStatus = (riderId: string) =>
  USE_LOCAL
    ? localHelmetStatus(riderId)
    : request<{ rider_id: string; checked_today: boolean; streak: number }>(
        `/api/helmet/${encodeURIComponent(riderId)}`,
      );

/* ------------------------------------------------------------------ 站长端 */

export interface StationOverview {
  station: string | null;
  total_riders: number;
  rated_riders: number;
  distribution: Record<Level, number>;
  levels: { level: Level; n: number; pct: number }[];
  high_risk: {
    rider_id: string;
    name: string;
    total: number | null;
    level: Level;
    main_risk: string | null;
    main_risk_count: number;
    suggestion?: string;
  }[];
  trend: { date: string; n: number }[];
}

export const fetchOverview = (station?: string) =>
  USE_LOCAL
    ? localOverview(station)
    : request<StationOverview>(
        `/api/station/overview${station ? `?station=${encodeURIComponent(station)}` : ""}`,
      );

export interface StationRiderDetail {
  rider: { rider_id: string; name: string; station_id: string; phone?: string };
  score: ScorePayload;
  events: RiderEvent[];
  history: { score_date: string; total: number; level: Level }[];
  interventions: Intervention[];
  suggestions: string[];
}

export const fetchStationRider = (riderId: string) =>
  USE_LOCAL
    ? localStationRider(riderId)
    : request<StationRiderDetail>(`/api/station/rider/${encodeURIComponent(riderId)}`);

export const fetchStationAppeals = (station?: string) =>
  USE_LOCAL
    ? localStationAppeals(station)
    : request<{ appeals: Appeal[]; pending: number }>(
        `/api/station/appeals${station ? `?station=${encodeURIComponent(station)}` : ""}`,
      );

export const resolveAppeal = (
  appealId: string,
  action: "approve" | "reject",
  resolver = "站长",
  note = "",
) =>
  USE_LOCAL
    ? localResolveAppeal(appealId, action, resolver, note)
    : request<{ ok: boolean; status: string; message: string }>(
        `/api/appeal/${encodeURIComponent(appealId)}/resolve`,
        { method: "POST", body: JSON.stringify({ action, resolver, note }) },
      );

export const recordIntervention = (payload: {
  rider_id: string;
  method: string;
  operator?: string;
  note?: string;
}) =>
  USE_LOCAL
    ? localRecordIntervention(payload)
    : request<{ ok: boolean; id: number }>("/api/intervention", {
        method: "POST",
        body: JSON.stringify({ operator: "站长", ...payload }),
      });

export const fetchInterventions = (station?: string) =>
  USE_LOCAL
    ? localInterventions(station)
    : request<{ interventions: Intervention[]; effective: number; pending: number }>(
        `/api/station/interventions${station ? `?station=${encodeURIComponent(station)}` : ""}`,
      );
