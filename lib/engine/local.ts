/**
 * 本地"后端"：把 FastAPI 的 14 个端点用同一份数据在浏览器里实现。
 *
 * 与 HTTP 版的关系：
 *   - 没配 NEXT_PUBLIC_API_BASE 时，lib/api.ts 全部走这里 → 静态站点 / APK 零后端可用；
 *   - 配了就走真后端。两边返回结构完全一致，页面代码不用分支。
 *
 * 诚实边界：这里是浏览器内存 + localStorage，不是多用户服务。
 * 申诉/干预的"闭环"是真的算分重算，但不是"真运营在另一台电脑上复核"。
 */

import { ApiError } from "../api-error";
import type {
  Appeal,
  Intervention,
  Level,
  RiderEvent,
  ScorePayload,
  StationOverview,
  StationRiderDetail,
} from "../api";
import { EVENT_LABEL, dayOf, grade, recomputeScore, reviewEvent, type Dimension, type RawEvent } from "./scoring";
import { DEMO_TODAY, loadDB, nextId, nowIso, saveDB, type DB } from "./store";

const DEMO_SMS_CODE = "1234";
const HISTORY_DAYS = 14;

type Detail = ReturnType<typeof recomputeScore>;

/**
 * 分数口径：**存量优先**。
 * Python 后端是「事件入库时重算、写进 daily_scores，读接口直接查表」；
 * 这里保持一致 —— 有存过的当天结果就用它，没有才算。
 * 否则种子里的历史分数会随查看时间漂移（例如赵* 66 变 69），
 * 报告、PPT、演示稿上的数字就会对不上。
 */
const storedDetail = (db: DB, riderId: string, day: string): Detail | null => {
  const row = (db.daily_scores ?? []).find((r) => r.rider_id === riderId && r.score_date === day);
  if (!row || !row.detail_json) return null;
  try {
    const parsed = JSON.parse(row.detail_json) as Detail;
    if (!parsed || !parsed.dimensions) return null;
    return parsed;
  } catch {
    return null;
  }
};

const saveDetail = (db: DB, riderId: string, detail: Detail): void => {
  if (!db.daily_scores) db.daily_scores = [];
  const row = {
    rider_id: riderId,
    score_date: detail.date,
    behavior: detail.dimensions.behavior.score,
    fatigue: detail.dimensions.fatigue.score,
    trend: detail.dimensions.trend.score,
    stability: detail.dimensions.stability.score,
    total: detail.total,
    level: detail.level,
    detail_json: JSON.stringify(detail),
  };
  const idx = db.daily_scores.findIndex((r) => r.rider_id === riderId && r.score_date === detail.date);
  if (idx >= 0) db.daily_scores[idx] = row;
  else db.daily_scores.push(row);
};

const detailFor = (db: DB, riderId: string, day: string): Detail => {
  const stored = storedDetail(db, riderId, day);
  if (stored) return stored;
  const fresh = recomputeScore(riderId, day, {
    events: db.events,
    trips: db.trips,
    helmets: db.helmet_checks,
  });
  saveDetail(db, riderId, fresh);
  return fresh;
};

const addDays = (day: string, delta: number): string => {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
};

const emptyDim = (max: number): Dimension => ({ score: null, max, deducts: [], note: "尚无评分" });

export const localLogin = async (phone: string, code: string, stationId?: string) => {
  if (code !== DEMO_SMS_CODE) throw new ApiError("验证码不正确（演示固定 1234）", 401);
  const db = loadDB();
  const rider = db.riders.find((r) => r.phone === phone);
  if (!rider) throw new ApiError("该手机号未登记，请联系站长", 401);
  if (stationId && rider.station_id !== stationId) {
    throw new ApiError(`该骑手属于「${rider.station_id}」，与所选站点不符`, 403);
  }
  return {
    rider_id: rider.rider_id,
    name: rider.name,
    station_id: rider.station_id,
    token: `local-${rider.rider_id}`,
  };
};

export const localScore = async (riderId: string, day = DEMO_TODAY): Promise<ScorePayload> => {
  const db = loadDB();
  const rider = db.riders.find((r) => r.rider_id === riderId);
  if (!rider) throw new ApiError("骑手不存在", 404);
  const detail = detailFor(db, riderId, day);
  const todays = db.events.filter((e) => e.rider_id === riderId && dayOf(e.ts) === day);
  return {
    rider_id: riderId,
    score_date: day,
    total: detail.total,
    level: detail.level,
    behavior: detail.dimensions.behavior.score,
    fatigue: detail.dimensions.fatigue.score,
    trend: detail.dimensions.trend.score,
    stability: detail.dimensions.stability.score,
    detail: {
      total: detail.total,
      level: detail.level,
      level_note: detail.level_note,
      date: detail.date,
      dimensions: detail.dimensions,
    },
    rider: { rider_id: rider.rider_id, name: rider.name, station_id: rider.station_id },
    hint_count: todays.filter((e) => e.status === "low_confidence").length,
    event_count: todays.length,
    date: day,
  };
};

const toRiderEvent = (e: DB["events"][number]): RiderEvent => ({
  event_id: e.event_id,
  type: e.type,
  ts: e.ts,
  lat: e.lat ?? null,
  lon: e.lon ?? null,
  speed_kmh: e.speed_kmh ?? null,
  confidence: String(e.confidence ?? "low"),
  deduction: Number(e.deduction ?? 0),
  status: String(e.status ?? "confirmed"),
  review_note: e.review_note ?? undefined,
  label: EVENT_LABEL[e.type] ?? e.type,
});

export const localEvents = async (riderId: string, day?: string) => {
  const db = loadDB();
  const target = day ?? DEMO_TODAY;
  const events = db.events
    .filter((e) => e.rider_id === riderId && dayOf(e.ts) === target)
    .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
    .map(toRiderEvent);
  return { rider_id: riderId, date: target, events };
};

/**
 * 真实采集入库：手机端粗筛出的候选事件（带原始特征）走这里。
 * 复核规则与后端一致 —— reviewEvent 定 confidence/deduction，然后按当天重算分数。
 */
export const localIngestEvents = async (payload: {
  rider_id: string;
  events: {
    type: string;
    ts: string;
    lat?: number | null;
    lon?: number | null;
    speed_kmh?: number | null;
    heading?: number | null;
    accuracy?: number | null;
    raw?: Record<string, unknown> | null;
  }[];
}) => {
  const db = loadDB();
  if (!db.riders.some((r) => r.rider_id === payload.rider_id)) throw new ApiError("骑手不存在", 404);
  const accepted: string[] = [];
  const skipped: { type: string; reason: string }[] = [];
  const days = new Set<string>();

  payload.events.forEach((cand, i) => {
    if (!EVENT_LABEL[cand.type]) {
      skipped.push({ type: cand.type, reason: "未知事件类型" });
      return;
    }
    const ev: RawEvent = {
      event_id: nextId(`ev_live_${Date.now().toString(36)}_${i}`, db.events as unknown as Record<string, unknown>[], "event_id"),
      rider_id: payload.rider_id,
      type: cand.type,
      ts: cand.ts,
      lat: cand.lat ?? null,
      lon: cand.lon ?? null,
      speed_kmh: cand.speed_kmh ?? null,
      heading: cand.heading ?? null,
      accuracy: cand.accuracy ?? null,
      raw_json: cand.raw ? JSON.stringify(cand.raw) : null,
    };
    const review = reviewEvent(ev, db.osm_ways ?? []);
    ev.confidence = review.confidence;
    ev.deduction = review.deduction;
    ev.original_deduction = review.deduction;
    ev.status = review.status;
    ev.review_note = review.review_note;
    ev.created_at = nowIso();
    db.events.push(ev);
    accepted.push(ev.event_id);
    days.add(dayOf(ev.ts));
  });

  days.forEach((day) => {
    saveDetail(db, payload.rider_id, recomputeScore(payload.rider_id, day, {
      events: db.events,
      trips: db.trips,
      helmets: db.helmet_checks,
    }));
  });
  saveDB(db);
  return { ok: true, accepted: accepted.length, skipped };
};

export const localSubmitAppeal = async (payload: {
  event_id: string;
  rider_id: string;
  reason: string;
  note?: string;
}) => {
  const db = loadDB();
  const ev = db.events.find((e) => e.event_id === payload.event_id);
  if (!ev) throw new ApiError("事件不存在", 404);
  if (ev.rider_id !== payload.rider_id) throw new ApiError("只能对自己的事件申诉", 403);
  if (ev.status === "appealed") throw new ApiError("该事件已在申诉中，请等待复核", 409);

  const existing = db.appeals.find((a) => a.event_id === payload.event_id && a.status === "pending");
  if (existing) {
    return { ok: true, appeal_id: existing.appeal_id, message: "已提交过，正在等待复核" };
  }

  const appealId = nextId("ap", db.appeals as unknown as Record<string, unknown>[], "appeal_id");
  db.appeals.push({
    appeal_id: appealId,
    event_id: payload.event_id,
    rider_id: payload.rider_id,
    reason: payload.reason,
    note: payload.note ?? null,
    status: "pending",
    created_at: nowIso(),
    resolved_at: null,
    resolver: null,
    resolution_note: null,
  });
  // 申诉期间扣分暂不生效（status=appealed 不进扣分集合）
  ev.status = "appealed";
  ev.review_note = `${ev.review_note ?? ""}（骑手已申诉，等待复核）`;
  saveDetail(
    db,
    payload.rider_id,
    recomputeScore(payload.rider_id, dayOf(ev.ts), { events: db.events, trips: db.trips, helmets: db.helmet_checks }),
  );
  saveDB(db);
  return { ok: true, appeal_id: appealId, message: "已提交，复核通过后扣分回滚" };
};

const toAppeal = (db: DB, a: DB["appeals"][number]): Appeal => {
  const ev = db.events.find((e) => e.event_id === a.event_id);
  const rider = db.riders.find((r) => r.rider_id === a.rider_id);
  return {
    appeal_id: a.appeal_id,
    event_id: a.event_id,
    rider_id: a.rider_id,
    rider_name: rider?.name,
    reason: a.reason,
    note: a.note,
    status: a.status,
    created_at: a.created_at,
    resolved_at: a.resolved_at,
    resolver: a.resolver,
    resolution_note: a.resolution_note,
    label: ev ? (EVENT_LABEL[ev.type] ?? ev.type) : undefined,
    ts: ev?.ts,
  };
};

export const localMyAppeals = async (riderId: string) => {
  const db = loadDB();
  return {
    rider_id: riderId,
    appeals: db.appeals
      .filter((a) => a.rider_id === riderId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => toAppeal(db, a)),
  };
};

export const localHelmetCheck = async (riderId: string, date: string, checked = true) => {
  const db = loadDB();
  const has = db.helmet_checks.find((h) => h.rider_id === riderId && h.check_date === date);
  if (!has) {
    db.helmet_checks.push({
      id: (db.helmet_checks.at(-1)?.id ?? 0) + 1,
      rider_id: riderId,
      check_date: date,
      checked: checked ? 1 : 0,
    });
    saveDB(db);
  }
  return { ok: true, stored: date, photo_uploaded: false };
};

export const localHelmetStatus = async (riderId: string) => {
  const db = loadDB();
  const mine = new Set(
    db.helmet_checks.filter((h) => h.rider_id === riderId && h.checked).map((h) => h.check_date),
  );
  // 种子的头盔打卡是按"真实今天"写的，可能比演示日（DEMO_TODAY）还晚；
  // 取两者较晚者当锚点，连续天数才不会因为跨了一天就归零。
  const latest = [...mine].sort().pop();
  let streak = 0;
  let cursor = latest && latest > DEMO_TODAY ? latest : DEMO_TODAY;
  while (mine.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return { rider_id: riderId, checked_today: mine.has(DEMO_TODAY), streak };
};

export const localHistory = async (riderId: string) => {
  const db = loadDB();
  const out: { score_date: string; total: number; level: Level }[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const day = addDays(DEMO_TODAY, -i);
    const d = detailFor(db, riderId, day);
    out.push({ score_date: day, total: d.total ?? 0, level: d.level });
  }
  return out;
};

export const localOverview = async (station?: string): Promise<StationOverview> => {
  const db = loadDB();
  const riders = db.riders.filter((r) => (station ? r.station_id === station : true));

  const scored = riders.map((r) => {
    const d = detailFor(db, r.rider_id, DEMO_TODAY);
    return { rider: r, detail: d };
  });

  const distribution: Record<Level, number> = {
    优秀: 0,
    良好: 0,
    注意: 0,
    高风险: 0,
    样本不足: 0,
  };
  for (const s of scored) distribution[s.detail.level] += 1;

  const highRisk = scored
    .filter((s) => s.detail.level === "高风险")
    .map((s) => {
      const since = addDays(DEMO_TODAY, -6);
      const counts = new Map<string, number>();
      for (const e of db.events) {
        if (e.rider_id !== s.rider.rider_id) continue;
        if (e.status !== "confirmed" || Number(e.deduction) <= 0) continue;
        if (dayOf(e.ts) < since || dayOf(e.ts) > DEMO_TODAY) continue;
        counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
      }
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      return {
        rider_id: s.rider.rider_id,
        name: s.rider.name,
        total: s.detail.total,
        level: s.detail.level,
        main_risk: top ? (EVENT_LABEL[top[0]] ?? "多项风险") : "多项风险",
        main_risk_count: top ? top[1] : 0,
        suggestion: s.detail.level_note,
      };
    })
    .sort((a, b) => (a.total ?? 999) - (b.total ?? 999));

  const trend: { date: string; n: number }[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const day = addDays(DEMO_TODAY, -i);
    const n = scored.filter((s) => detailFor(db, s.rider.rider_id, day).level === "高风险").length;
    trend.push({ date: day, n });
  }

  return {
    station: station ?? null,
    total_riders: riders.length,
    rated_riders: riders.filter((r) => detailFor(db, r.rider_id, DEMO_TODAY).level !== "样本不足").length,
    distribution,
    high_risk: highRisk,
    trend,
    levels: (["优秀", "良好", "注意", "高风险"] as Level[]).map((lv) => ({
      level: lv,
      n: distribution[lv],
      pct: riders.length ? Math.round((distribution[lv] / riders.length) * 100) : 0,
    })),
  };
};

const buildSuggestions = (payload: ScorePayload, recent: RiderEvent[]): string[] => {
  const tips: string[] = [];
  const dims = payload.detail.dimensions;
  if (dims.fatigue?.deducts?.length) tips.push("疲劳分下滑：优先调整连续骑行时长与夜间班次");
  if (recent.slice(0, 20).some((e) => e.type === "harsh_brake")) {
    tips.push("急刹集中在近 7 天：可提示保持车距、提前观察路口");
  }
  if (dims.behavior?.deducts?.length) {
    tips.push("行为分有扣分事件：建议结合详情页逐条复盘，而非直接处罚");
  }
  if (!tips.length) tips.push("暂无明确风险点，保持每周查看一次画像即可");
  if (tips.length < 3) tips.push("低置信度事件只做提示，不进入扣分，可在详情页核对");
  return tips.slice(0, 3);
};

const interventionEffect = (db: DB, record: DB["interventions"][number]) => {
  const createdDay = record.created_at.slice(0, 10);
  const before = detailFor(db, record.rider_id, createdDay);
  const afterDay = addDays(createdDay, 1);
  const after = detailFor(db, record.rider_id, afterDay);

  if (before.total == null || after.total == null) {
    return { result: "pending", note: "干预后尚无新评分，7 天后再看" };
  }
  const delta = Math.round((after.total - before.total) * 10) / 10;
  if (delta >= 5) return { result: "effective", note: `干预后总分 ${before.total}→${after.total}`, delta };
  if (delta <= -5) return { result: "not_effective", note: `总分继续下降 ${before.total}→${after.total}`, delta };
  return { result: "flat", note: `总分基本持平 ${before.total}→${after.total}`, delta };
};

export const localStationRider = async (riderId: string): Promise<StationRiderDetail> => {
  const db = loadDB();
  const rider = db.riders.find((r) => r.rider_id === riderId);
  if (!rider) throw new ApiError("骑手不存在", 404);
  const score = await localScore(riderId);
  const events = (await localEvents(riderId)).events;
  const history = await localHistory(riderId);
  const interventions: Intervention[] = db.interventions
    .filter((i) => i.rider_id === riderId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((i) => ({
      id: i.id,
      rider_id: i.rider_id,
      rider_name: rider.name,
      method: i.method,
      operator: i.operator,
      note: i.note,
      created_at: i.created_at,
      effect: interventionEffect(db, i),
    }));

  return {
    rider: rider,
    score,
    events,
    history,
    interventions,
    suggestions: buildSuggestions(score, events),
  };
};

export const localStationAppeals = async (station?: string) => {
  const db = loadDB();
  const allowed = station ? new Set(db.riders.filter((r) => r.station_id === station).map((r) => r.rider_id)) : null;
  const appeals = db.appeals
    .filter((a) => (allowed ? allowed.has(a.rider_id) : true))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => toAppeal(db, a));
  return { appeals, pending: appeals.filter((a) => a.status === "pending").length };
};

export const localResolveAppeal = async (
  appealId: string,
  action: "approve" | "reject",
  resolver = "站长",
  note = "",
) => {
  const db = loadDB();
  const appeal = db.appeals.find((a) => a.appeal_id === appealId);
  if (!appeal) throw new ApiError("申诉不存在", 404);
  if (appeal.status !== "pending") throw new ApiError("该申诉已复核，无需重复操作", 409);

  const ev = db.events.find((e) => e.event_id === appeal.event_id);
  if (action === "approve") {
    if (ev) {
      ev.status = "suppressed";
      const original = Number(ev.original_deduction ?? ev.deduction ?? 0);
      ev.original_deduction = original;
      ev.deduction = 0;
      ev.review_note = `${ev.review_note ?? ""}；申诉通过，扣分已回滚`.replace(/^；/, "");
    }
    appeal.status = "approved";
    appeal.resolution_note = note || "已复核，判据不足，扣分回滚";
  } else {
    if (ev) {
      ev.status = "confirmed";
      ev.review_note = `${ev.review_note ?? ""}；申诉驳回，维持原判`.replace(/^；/, "");
    }
    appeal.status = "rejected";
    appeal.resolution_note = note || "证据充分，维持原判";
  }
  appeal.resolved_at = nowIso();
  appeal.resolver = resolver;
  if (ev) {
    saveDetail(
      db,
      appeal.rider_id,
      recomputeScore(appeal.rider_id, dayOf(ev.ts), { events: db.events, trips: db.trips, helmets: db.helmet_checks }),
    );
  }
  saveDB(db);

  return {
    ok: true,
    status: appeal.status,
    message: action === "approve" ? "已通过，扣分回滚并重算分数" : "已驳回，维持原判",
  };
};

export const localRecordIntervention = async (payload: {
  rider_id: string;
  method: string;
  operator?: string;
  note?: string;
}) => {
  const db = loadDB();
  const rider = db.riders.find((r) => r.rider_id === payload.rider_id);
  if (!rider) throw new ApiError("骑手不存在", 404);
  const id = (db.interventions.at(-1)?.id ?? 0) + 1;
  db.interventions.push({
    id,
    rider_id: payload.rider_id,
    method: payload.method,
    operator: payload.operator ?? "站长",
    note: payload.note ?? "",
    created_at: nowIso(),
  });
  saveDB(db);
  return { ok: true, id };
};

export const localInterventions = async (station?: string) => {
  const db = loadDB();
  const allowed = station ? new Set(db.riders.filter((r) => r.station_id === station).map((r) => r.rider_id)) : null;
  const rows: Intervention[] = db.interventions
    .filter((i) => (allowed ? allowed.has(i.rider_id) : true))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((i) => ({
      id: i.id,
      rider_id: i.rider_id,
      rider_name: db.riders.find((r) => r.rider_id === i.rider_id)?.name,
      method: i.method,
      operator: i.operator,
      note: i.note,
      created_at: i.created_at,
      effect: interventionEffect(db, i),
    }));
  return {
    interventions: rows,
    effective: rows.filter((r) => r.effect?.result === "effective").length,
    pending: rows.filter((r) => r.effect?.result === "pending").length,
  };
};

/** 给"设置/关于"用：一屏看清数据口径 */
export const localMeta = () => {
  const db = loadDB();
  return {
    demo_today: DEMO_TODAY,
    riders: db.riders.length,
    events: db.events.length,
    trips: db.trips.length,
    appeals: db.appeals.length,
    interventions: db.interventions.length,
    stations: [...new Set(db.riders.map((r) => r.station_id))],
  };
};

export { grade, emptyDim };
