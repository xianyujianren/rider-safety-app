/**
 * 引擎桥：把 lib/engine 的本地实现打包成 window.SafeRide，
 * 供 public/rider、public/station 两个「设计母版」HTML 直接读取。
 *
 * 设计原则：
 * - 母版只负责外观与交互，数据一律来自这里（同一套评分规则、同一份 localStorage）；
 * - 母版是同步渲染，所以这里先把所有数据算好塞进 data 快照，写操作再整体刷新；
 * - 写操作（申诉 / 复核 / 头盔 / 干预）成功后重新 hydrate，母版重渲染即可看到结果。
 */
import {
  localEvents,
  localHelmetCheck,
  localHelmetStatus,
  localHistory,
  localInterventions,
  localIngestEvents,
  localLogin,
  localMyAppeals,
  localOverview,
  localRecordIntervention,
  localResolveAppeal,
  localScore,
  localStationAppeals,
  localStationRider,
  localSubmitAppeal,
} from "./local";
import { loadDB, dbVersion } from "./store";
import { DATA_RANGE, DEMO_TODAY } from "./store";

const DIM_KEYS = ["behavior", "fatigue", "trend", "stability"] as const;
const DIM_LABEL: Record<string, string> = {
  behavior: "行为安全",
  fatigue: "疲劳健康",
  trend: "风险趋势",
  stability: "骑行稳定",
};
const STATION_KEY: Record<string, "center" | "high"> = {
  "XX站·中心城": "center",
  "XX站·高新": "high",
};

export interface BridgeRider {
  id: string;
  name: string;
  phone?: string;
  station: "center" | "high";
  stationName: string;
  score: number | null;
  level: string;
  note: string;
  date: string;
  eventCount: number;
  hintCount: number;
  dims: Record<string, number | null>;
  dimNotes: Record<string, string>;
  deducts: Record<string, { label: string; score: number | null; max: number; note: string; rows: { label: string; v: number }[] }>;
  events: BridgeEvent[];
  appeals: BridgeAppeal[];
  helmet: { checked: boolean; streak: number };
  history: { date: string; total: number }[];
  suggestions: string[];
}

export interface BridgeEvent {
  id: string;
  rider: string;
  type: string;
  label: string;
  ts: string;
  speed: number;
  confidence: string;
  deduction: number;
  status: string;
  note: string;
}

export interface BridgeAppeal {
  appeal_id: string;
  id: string;
  event_id: string;
  event: string;
  rider_id: string;
  rider: string;
  rider_name: string;
  reason: string;
  note: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
  resolver: string | null;
  resolution_note: string | null;
  resolution: string;
  label: string;
  ts: string | null;
  deduction: number;
  original_deduction: number;
}

export interface BridgeData {
  version: number;
  today: string;
  range: { from: string; to: string };
  riders: Record<string, BridgeRider>;
  riderList: BridgeRider[];
  events: BridgeEvent[];
  appeals: BridgeAppeal[];
  interventions: {
    id: number;
    rider_id: string;
    rider_name: string;
    method: string;
    operator: string;
    note: string;
    created_at: string;
    effect: { result: string; note: string };
  }[];
  counts: { riders: number; trips: number; events: number; appeals: number; interventions: number };
  overview: Record<string, unknown>;
  updatedAt: string;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const dimNote = (d: { note?: string; deducts?: { label?: string; v?: number }[] } | undefined): string => {
  if (!d) return "";
  if (d.note) return d.note;
  if (d.deducts && d.deducts.length) {
    return d.deducts.map((x) => `${x.label ?? ""} ${x.v ?? ""}`).join(" · ");
  }
  return "本维度无扣分";
};

async function buildRider(riderId: string): Promise<BridgeRider> {
  const [scorePayload, eventsPayload, appealsPayload, helmet, historyPayload, detail] = await Promise.all([
    localScore(riderId),
    localEvents(riderId),
    localMyAppeals(riderId),
    localHelmetStatus(riderId),
    localHistory(riderId),
    localStationRider(riderId).catch(() => null),
  ]);

  const score = scorePayload as unknown as {
    total: number | null;
    level: string;
    level_note?: string;
    score_date?: string;
    rider?: { name?: string; station_id?: string; phone?: string };
    event_count?: number;
    hint_count?: number;
    detail?: { dimensions?: Record<string, { score: number | null; max: number; deducts?: { label?: string; v?: number }[]; note?: string; raw_deduct?: number; capped_deduct?: number }> };
  };

  const dimsSrc = score.detail?.dimensions ?? (scorePayload as unknown as { detail?: { dimensions?: Record<string, never> } }).detail?.dimensions ?? {};
  const dims: Record<string, number | null> = {};
  const dimNotes: Record<string, string> = {};
  const deducts: BridgeRider["deducts"] = {};

  for (const key of DIM_KEYS) {
    const d = (dimsSrc as Record<string, { score: number | null; max: number; deducts?: { label?: string; v?: number }[]; note?: string; raw_deduct?: number; capped_deduct?: number }>)[key];
    dims[key] = d ? d.score : null;
    dimNotes[key] = dimNote(d);
    const rows = (d?.deducts ?? []).map((x) => ({ label: String(x.label ?? ""), v: num(x.v) }));
    let note = dimNote(d);
    if (d && typeof d.raw_deduct === "number" && typeof d.capped_deduct === "number" && d.raw_deduct !== d.capped_deduct) {
      note = `原始扣 ${Math.abs(d.raw_deduct)}，单日封顶 ${Math.abs(d.capped_deduct)}`;
    }
    deducts[key] = { label: DIM_LABEL[key], score: d ? d.score : null, max: d ? d.max : 0, note, rows };
  }

  const rawEvents = (eventsPayload as unknown as { events?: Record<string, unknown>[] }).events ?? [];
  const events: BridgeEvent[] = rawEvents.map((e) => ({
    id: String(e.event_id ?? e.id ?? ""),
    rider: riderId,
    type: String(e.type ?? ""),
    label: String(e.label ?? e.type ?? ""),
    ts: String(e.ts ?? ""),
    speed: num(e.speed_kmh ?? e.speed),
    confidence: String(e.confidence ?? ""),
    deduction: num(e.deduction),
    status: String(e.status ?? ""),
    note: String(e.review_note ?? e.note ?? ""),
  }));

  const rawAppeals = (appealsPayload as unknown as { appeals?: Record<string, unknown>[] }).appeals ?? [];
  const appeals: BridgeAppeal[] = rawAppeals.map((a) => {
    const ev = events.find((x) => x.id === String(a.event_id));
    return {
      appeal_id: String(a.appeal_id ?? ""),
      id: String(a.appeal_id ?? ""),
      event_id: String(a.event_id ?? ""),
      event: String(a.event_id ?? ""),
      rider_id: riderId,
      rider: riderId,
      rider_name: String(a.rider_name ?? score.rider?.name ?? ""),
      reason: String(a.reason ?? ""),
      note: String(a.note ?? ""),
      status: String(a.status ?? "pending"),
      created_at: String(a.created_at ?? ""),
      resolved_at: (a.resolved_at as string | null) ?? null,
      resolver: (a.resolver as string | null) ?? null,
      resolution_note: (a.resolution_note as string | null) ?? null,
      resolution: String(a.resolution_note ?? ""),
      label: String(a.label ?? ev?.label ?? "事件"),
      ts: (a.ts as string) ?? ev?.ts ?? null,
      deduction: num(a.deduction ?? ev?.deduction),
      original_deduction: num(a.original_deduction ?? ev?.deduction),
    };
  });

  // localHistory 返回数组；HTTP 版返回 {history:[...]}。两种都吃下。
  const historyList = Array.isArray(historyPayload)
    ? (historyPayload as { score_date: string; total: number }[])
    : ((historyPayload as unknown as { history?: { score_date: string; total: number }[] }).history ?? []);
  const history = historyList.map((h) => ({
    date: String(h.score_date ?? ""),
    total: num(h.total),
  }));

  const suggestions = ((detail as unknown as { suggestions?: string[] } | null)?.suggestions ?? []).slice(0, 3);

  const stationName = String(score.rider?.station_id ?? "");

  return {
    id: riderId,
    name: String(score.rider?.name ?? ""),
    phone: score.rider?.phone,
    station: STATION_KEY[stationName] ?? "center",
    stationName,
    score: score.total ?? null,
    level: String(score.level ?? "样本不足"),
    note: String((score.detail as { level_note?: string } | undefined)?.level_note ?? score.level_note ?? ""),
    date: String(score.score_date ?? DEMO_TODAY),
    eventCount: num(score.event_count ?? events.length),
    hintCount: num(score.hint_count ?? events.filter((e) => e.status === "low_confidence").length),
    dims,
    dimNotes,
    deducts,
    events,
    appeals,
    helmet: { checked: Boolean(helmet.checked_today), streak: num(helmet.streak) },
    history,
    suggestions,
  };
}

const RIDER_IDS = ["r_wang", "r_zhao", "r_liu", "r_chen", "r_sun", "r_xu", "r_ma", "r_hu", "r_guo", "r_deng"];

async function collect(): Promise<BridgeData> {
  const riders: Record<string, BridgeRider> = {};
  for (const id of RIDER_IDS) {
    riders[id] = await buildRider(id);
  }
  const riderList = Object.values(riders).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  const stationAppeals = await localStationAppeals();
  const interventions = await localInterventions();
  const overview = await localOverview();

  const allEvents = riderList.flatMap((r) => r.events);
  const appeals: BridgeAppeal[] = ((stationAppeals as unknown as { appeals?: Record<string, unknown>[] }).appeals ?? []).map((a) => {
    const riderId = String(a.rider_id ?? "");
    const ev = allEvents.find((x) => x.id === String(a.event_id));
    const r = riders[riderId];
    return {
      appeal_id: String(a.appeal_id ?? ""),
      id: String(a.appeal_id ?? ""),
      event_id: String(a.event_id ?? ""),
      event: String(a.event_id ?? ""),
      rider_id: riderId,
      rider: riderId,
      rider_name: String(a.rider_name ?? r?.name ?? ""),
      reason: String(a.reason ?? ""),
      note: String(a.note ?? ""),
      status: String(a.status ?? "pending"),
      created_at: String(a.created_at ?? ""),
      resolved_at: (a.resolved_at as string | null) ?? null,
      resolver: (a.resolver as string | null) ?? null,
      resolution_note: (a.resolution_note as string | null) ?? null,
      resolution: String(a.resolution_note ?? ""),
      label: String(a.label ?? ev?.label ?? "事件"),
      ts: (a.ts as string) ?? ev?.ts ?? null,
      deduction: num(a.deduction ?? ev?.deduction),
      original_deduction: num(a.original_deduction ?? ev?.deduction),
    };
  });

  return {
    version: dbVersion(),
    today: DEMO_TODAY,
    range: DATA_RANGE,
    riders,
    riderList,
    events: allEvents,
    appeals,
    interventions: ((interventions as unknown as { interventions?: Record<string, unknown>[] }).interventions ?? []).map((i) => ({
      id: num(i.id),
      rider_id: String(i.rider_id ?? ""),
      rider_name: String(i.rider_name ?? ""),
      method: String(i.method ?? ""),
      operator: String(i.operator ?? ""),
      note: String(i.note ?? ""),
      created_at: String(i.created_at ?? ""),
      effect: {
        result: String((i.effect as { result?: string } | undefined)?.result ?? "pending"),
        note: String((i.effect as { note?: string } | undefined)?.note ?? ""),
      },
    })),
    counts: (() => {
      const db = loadDB();
      return {
        riders: riderList.length,
        trips: db.trips.length,
        events: db.events.length,
        appeals: db.appeals.length,
        interventions: db.interventions.length,
      };
    })(),
    overview: overview as unknown as Record<string, unknown>,
    updatedAt: new Date().toISOString(),
  };
}

const api = {
  data: null as BridgeData | null,
  async hydrate(): Promise<BridgeData> {
    api.data = await collect();
    return api.data;
  },
  async login(payload: { phone: string; code: string; station?: string }) {
    // 母版传的是 center/high，引擎要的是站点全名
    const stationId = payload.station
      ? (Object.keys(STATION_KEY) as string[]).find((k) => STATION_KEY[k] === payload.station)
      : undefined;
    const res = await localLogin(payload.phone, payload.code, stationId);
    await api.hydrate();
    return res;
  },
  /** 手机端真实采集上报：候选事件进引擎复核、入库、重算当天分数 */
  async ingestEvents(payload: {
    rider_id: string;
    events: {
      type: string; ts: string; lat?: number | null; lon?: number | null;
      speed_kmh?: number | null; heading?: number | null; accuracy?: number | null;
      raw?: Record<string, unknown> | null;
    }[];
  }) {
    const res = await localIngestEvents(payload);
    await api.hydrate();
    return res;
  },
  async submitAppeal(payload: { rider_id: string; event_id: string; reason: string; note?: string }) {
    const res = await localSubmitAppeal(payload);
    await api.hydrate();
    return res;
  },
  async resolveAppeal(appealId: string, action: "approve" | "reject", note = "", resolver = "站长账号") {
    const res = await localResolveAppeal(appealId, action, resolver, note);
    await api.hydrate();
    return res;
  },
  async helmetCheck(riderId: string) {
    const res = await localHelmetCheck(riderId, DEMO_TODAY, true);
    await api.hydrate();
    return res;
  },
  async recordIntervention(payload: { rider_id: string; method: string; operator?: string; note?: string }) {
    const res = await localRecordIntervention(payload);
    await api.hydrate();
    return res;
  },
  dimLabel: DIM_LABEL,
  stationKey: STATION_KEY,
};

export default api;

declare global {
  interface Window {
    SafeRide?: typeof api;
  }
}

if (typeof window !== "undefined") {
  window.SafeRide = api;
}
