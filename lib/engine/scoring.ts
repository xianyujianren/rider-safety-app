/**
 * 评分引擎（TS 版，从 backend/scoring.py 1:1 移植）
 *
 * 为什么前端要有一份：
 *   1. 静态站点 / APK 不能依赖本机 FastAPI，否则只有局域网能用；
 *   2. 规则必须"看得见"——把判据放到客户端，答辩时可以直接翻代码证明
 *      "超速 25–28 只提示""无车道标注借道豁免"不是口头承诺。
 *
 * 口径一致性：常量、阈值、文案与 Python 版保持逐行对应，
 * 改动时两处必须同时改（README/presentation 里也引用了这些数字）。
 */

export const SPEED_LIMIT_KMH = 25;
export const MAX_ACCURACY_M = 30;
export const MAX_PLAUSIBLE_KMH = 120;
export const ROAD_MATCH_MAX_ACCURACY = 20;
export const ROAD_MATCH_MAX_DIST_M = 20;
export const SIDEWALK_DAILY_CAP = 2;
export const BEHAVIOR_DAILY_CAP = 20;

export const LEVELS = ["优秀", "良好", "注意", "高风险", "样本不足"] as const;
export type Level = (typeof LEVELS)[number];

export const DEDUCTION_TABLE: Record<string, number> = {
  harsh_brake: 2,
  speeding: 3,
  phone_use: 2,
  motor_lane: 1,
  sidewalk: 1,
  reverse: 0,
  red_light_hint: 0,
  accident: 0,
};

export const EVENT_LABEL: Record<string, string> = {
  harsh_brake: "急刹",
  speeding: "超速",
  phone_use: "玩手机",
  motor_lane: "机动车道骑行",
  sidewalk: "人行道骑行",
  reverse: "疑似逆行",
  red_light_hint: "路口减速提示",
  accident: "事故记录",
};

/* ------------------------------------------------------------------ 基础工具 */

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

export const num = (v: unknown, d = 0): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : d;
};

/** 日期字符串归一：2026-11-30 / 2026-11-30T08:12:00 / 2026-11-30 08:12:00 都接受 */
export const dayOf = (ts: string): string => String(ts).slice(0, 10);

export const addDays = (day: string, delta: number): string => {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
};

const hourOf = (ts: string): number => {
  const m = /[T ](\d{2}):/.exec(ts);
  return m ? Number(m[1]) : 0;
};

const tsMs = (ts: string): number => new Date(String(ts).replace(" ", "T")).getTime();

export interface RoadWay {
  way_id: string;
  highway: string | null;
  bicycle: string | null;
  cycleway: string | null;
  geometry: string;
}

const haversineM = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dp = p2 - p1;
  const dl = (lon2 - lon1) * toRad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
};

export interface MatchWay extends RoadWay {
  _distance_m: number;
}

/** 暴力最近路段匹配（与 Python 版同样只比两端点，演示区域够用） */
export const matchRoad = (
  lat: number | null,
  lon: number | null,
  accuracy: number,
  ways: RoadWay[],
): MatchWay | null => {
  if (lat == null || lon == null) return null;
  if (accuracy > ROAD_MATCH_MAX_ACCURACY) return null;
  if (!ways.length) return null;

  let best: RoadWay | null = null;
  let bestDist = Infinity;
  for (const w of ways) {
    let coords: [number, number][];
    try {
      coords = JSON.parse(w.geometry)?.coordinates ?? [];
    } catch {
      continue;
    }
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [x1, y1] = coords[i];
      const [x2, y2] = coords[i + 1];
      const d = Math.min(haversineM(lat, lon, y1, x1), haversineM(lat, lon, y2, x2));
      if (d < bestDist) {
        best = w;
        bestDist = d;
      }
    }
  }
  if (!best || bestDist > ROAD_MATCH_MAX_DIST_M) return null;
  return { ...best, _distance_m: Math.round(bestDist * 10) / 10 };
};

/* ------------------------------------------------------------------ 事件复核 */

export interface RawEvent {
  event_id: string;
  rider_id: string;
  type: string;
  ts: string;
  lat?: number | null;
  lon?: number | null;
  speed_kmh?: number | null;
  heading?: number | null;
  accuracy?: number | null;
  raw_json?: string | Record<string, unknown> | null;
  confidence?: string;
  deduction?: number;
  original_deduction?: number;
  status?: string;
  review_note?: string | null;
  created_at?: string;
}

export interface ReviewResult {
  confidence: string;
  deduction: number;
  status: string;
  review_note: string;
}

const parseRaw = (raw: unknown): Record<string, unknown> => {
  if (raw && typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw === "string" && raw.trim()) {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
};

const reviewRoad = (ev: RawEvent, raw: Record<string, unknown>, ways: RoadWay[]): ReviewResult => {
  const acc = num(ev.accuracy, 999);
  const spd = num(ev.speed_kmh, 0);
  const way = matchRoad(
    num(ev.lat, 0) || null,
    num(ev.lon, 0) || null,
    acc,
    ways,
  );

  if (way == null) {
    return {
      confidence: "low",
      deduction: 0,
      status: "low_confidence",
      review_note: "无路网匹配或无 OSM 缓存，仅提示不扣分",
    };
  }

  if (ev.type === "motor_lane") {
    const hasBikeLane = way.cycleway === "lane" || way.cycleway === "track" || way.bicycle === "designated";
    if (!hasBikeLane) {
      return {
        confidence: "suppressed",
        deduction: 0,
        status: "suppressed",
        review_note: `${way.highway} 无非机动车道标注，借道豁免`,
      };
    }
    if (acc < 15 && spd > 10) {
      return {
        confidence: "high",
        deduction: DEDUCTION_TABLE.motor_lane,
        status: "confirmed",
        review_note: `${way.highway} 有非机动车道，accuracy=${acc.toFixed(0)}m`,
      };
    }
    return {
      confidence: "low",
      deduction: 0,
      status: "low_confidence",
      review_note: `有非机动车道但精度/速度不足（acc=${acc.toFixed(0)}m spd=${spd.toFixed(0)}）`,
    };
  }

  // sidewalk
  if (way.highway !== "footway" && way.highway !== "pedestrian") {
    return {
      confidence: "suppressed",
      deduction: 0,
      status: "suppressed",
      review_note: `${way.highway} 非人行道，不成立`,
    };
  }
  if (spd < 6) {
    return {
      confidence: "suppressed",
      deduction: 0,
      status: "suppressed",
      review_note: `速度 ${spd.toFixed(1)}km/h，判为推行/步行`,
    };
  }
  if (raw.smooth_imu) {
    return {
      confidence: "low",
      deduction: 0,
      status: "low_confidence",
      review_note: "IMU 振动特征接近推行，降级只记录",
    };
  }
  if (spd > 8) {
    return {
      confidence: "medium",
      deduction: DEDUCTION_TABLE.sidewalk,
      status: "confirmed",
      review_note: `人行道骑行 ${spd.toFixed(1)}km/h，扣 1 分（单日上限 2 分）`,
    };
  }
  return {
    confidence: "low",
    deduction: 0,
    status: "low_confidence",
    review_note: `速度 ${spd.toFixed(1)}km/h 处于 6–8 过渡区，仅提示`,
  };
};

export const reviewEvent = (ev: RawEvent, ways: RoadWay[] = []): ReviewResult => {
  const acc = num(ev.accuracy, 999);
  const spd = num(ev.speed_kmh, 0);
  const raw = parseRaw(ev.raw_json);

  // 1) 粗差清洗
  if (acc > MAX_ACCURACY_M || spd > MAX_PLAUSIBLE_KMH) {
    return {
      confidence: "suppressed",
      deduction: 0,
      status: "suppressed",
      review_note: `粗差清洗：accuracy=${acc.toFixed(0)}m speed=${spd.toFixed(0)}km/h`,
    };
  }

  switch (ev.type) {
    case "harsh_brake": {
      const gpsDrop = num(raw.gps_drop_kmh, 0);
      if (gpsDrop >= 5) {
        return {
          confidence: acc <= 20 ? "medium" : "low",
          deduction: DEDUCTION_TABLE.harsh_brake,
          status: "confirmed",
          review_note: `GPS 2 秒内降速 ${gpsDrop.toFixed(1)}km/h，确认急刹`,
        };
      }
      return {
        confidence: "suppressed",
        deduction: 0,
        status: "suppressed",
        review_note: "仅有加速度尖峰、GPS 无对应降速，判为颠簸",
      };
    }

    case "speeding": {
      const avg = num(raw.avg_speed, spd);
      if (avg <= SPEED_LIMIT_KMH) {
        return {
          confidence: "suppressed",
          deduction: 0,
          status: "suppressed",
          review_note: `平均 ${avg.toFixed(1)}km/h 未超 25km/h`,
        };
      }
      if (avg <= 28) {
        return {
          confidence: "low",
          deduction: 0,
          status: "low_confidence",
          review_note: `平均 ${avg.toFixed(1)}km/h 处于 25–28 容差区，仅提示`,
        };
      }
      if (avg <= 35) {
        return {
          confidence: "medium",
          deduction: 2,
          status: "confirmed",
          review_note: `平均 ${avg.toFixed(1)}km/h，28–35 档扣 2 分`,
        };
      }
      return {
        confidence: "high",
        deduction: 3,
        status: "confirmed",
        review_note: `平均 ${avg.toFixed(1)}km/h，超过 35km/h 安全边际过薄`,
      };
    }

    case "phone_use": {
      if (spd > 10 && raw.screen_active) {
        return {
          confidence: "medium",
          deduction: DEDUCTION_TABLE.phone_use,
          status: "confirmed",
          review_note: `速度 ${spd.toFixed(0)}km/h 且有屏幕交互`,
        };
      }
      if (spd > 10) {
        return {
          confidence: "low",
          deduction: 0,
          status: "low_confidence",
          review_note: "速度符合但无屏幕交互证据，仅提示",
        };
      }
      return {
        confidence: "suppressed",
        deduction: 0,
        status: "suppressed",
        review_note: `速度 ${spd.toFixed(0)}km/h，停车/低速不计入`,
      };
    }

    case "motor_lane":
    case "sidewalk":
      return reviewRoad(ev, raw, ways);

    case "reverse":
    case "red_light_hint":
      return {
        confidence: "low",
        deduction: 0,
        status: "low_confidence",
        review_note: "无路网方向/信号灯相位数据，仅提示不扣分",
      };

    case "accident":
      return {
        confidence: "high",
        deduction: 0,
        status: "confirmed",
        review_note: "事故记录，只影响风险趋势，不扣行为分",
      };

    default:
      return {
        confidence: "low",
        deduction: 0,
        status: "low_confidence",
        review_note: `未知事件类型 ${ev.type}，仅记录`,
      };
  }
};

/* ------------------------------------------------------------------ 四维评分 */

export interface TripRow {
  trip_id: string;
  rider_id: string;
  start_ts: string;
  end_ts: string;
  distance_m?: number;
  source?: string;
}

export interface HelmetRow {
  id: number;
  rider_id: string;
  check_date: string;
  checked: number;
}

/**
 * 计入扣分的事件集合。
 *
 * 注意 `appealed` 也在内：申诉**不暂停计分**，只有站长点"通过"时
 * 才把 deduction 归零（回滚）。这样骑手端"申诉中"的徽章不会让分数凭空跳动，
 * 站长端按"通过"时能看到真实的一次回滚。
 */
const countedStatus = new Set(["confirmed", "appealed"]);

const confirmedDeductEvents = (events: RawEvent[], riderId: string, day: string) =>
  events.filter(
    (e) =>
      e.rider_id === riderId &&
      dayOf(e.ts) === day &&
      countedStatus.has(String(e.status)) &&
      num(e.deduction) > 0,
  );

export const computeBehavior = (events: RawEvent[], riderId: string, day: string): Dimension => {
  const evs = confirmedDeductEvents(events, riderId, day);

  const sidewalkTotal = evs.filter((e) => e.type === "sidewalk").reduce((s, e) => s + num(e.deduction), 0);
  const sidewalkEffective = Math.min(sidewalkTotal, SIDEWALK_DAILY_CAP);

  const rawDeduct =
    evs.filter((e) => e.type !== "sidewalk").reduce((s, e) => s + num(e.deduction), 0) + sidewalkEffective;
  const capped = Math.min(BEHAVIOR_DAILY_CAP, rawDeduct);
  let score = 40 - capped;

  const from = addDays(day, -2);
  const streakCount = events.filter(
    (e) =>
      e.rider_id === riderId &&
      e.status === "confirmed" &&
      num(e.deduction) > 0 &&
      dayOf(e.ts) >= from &&
      dayOf(e.ts) <= day,
  ).length;
  const streakBonus = streakCount === 0 ? 5 : 0;
  if (streakBonus) score = Math.min(40, score + streakBonus);

  const grouped = new Map<string, { n: number; v: number }>();
  for (const e of evs) {
    const g = grouped.get(e.type) ?? { n: 0, v: 0 };
    g.n += 1;
    g.v += num(e.deduction);
    grouped.set(e.type, g);
  }
  const deducts: DeductItem[] = [...grouped.entries()]
    .sort((a, b) => b[1].v - a[1].v)
    .map(([type, g]) => {
      const v = type === "sidewalk" ? Math.min(g.v, SIDEWALK_DAILY_CAP) : g.v;
      return { type, label: `${EVENT_LABEL[type] ?? type} ${g.n} 次`, v: -Math.round(v * 10) / 10 };
    });

  return {
    score: Math.round(score * 10) / 10,
    max: 40,
    deducts,
    note: `单日扣分上限 ${BEHAVIOR_DAILY_CAP} 分${streakBonus ? "，连续 3 天无事件 +5" : ""}`,
    raw_deduct: Math.round(rawDeduct * 10) / 10,
    capped_deduct: Math.round(capped * 10) / 10,
  };
};

export const computeFatigue = (trips: TripRow[], riderId: string, day: string): Dimension => {
  const todays = trips
    .filter((t) => t.rider_id === riderId && dayOf(t.start_ts) === day)
    .sort((a, b) => tsMs(a.start_ts) - tsMs(b.start_ts));

  const deducts: DeductItem[] = [];
  let penalty = 0;

  const durations = todays.map((t) => Math.max(0, (tsMs(t.end_ts) - tsMs(t.start_ts)) / 3600000));
  if (durations.length) {
    const longest = Math.max(...durations);
    if (longest > 3) {
      penalty += 10;
      deducts.push({ label: `连续骑行 >3 小时 ${durations.filter((d) => d > 3).length} 次`, v: -10 });
    } else if (longest > 2) {
      penalty += 5;
      deducts.push({ label: `连续骑行 >2 小时 ${durations.filter((d) => d > 2).length} 次`, v: -5 });
    }

    const totalH = durations.reduce((s, d) => s + d, 0);
    if (totalH > 10) {
      penalty += 10;
      deducts.push({ label: `日累计骑行 ${totalH.toFixed(1)} 小时（>10h）`, v: -10 });
    } else if (totalH > 8) {
      penalty += 5;
      deducts.push({ label: `日累计骑行 ${totalH.toFixed(1)} 小时（>8h）`, v: -5 });
    }
  }

  const night = todays.filter((t) => {
    const h = hourOf(t.start_ts);
    return h >= 22 || h < 6;
  }).length;
  if (night) {
    const v = Math.min(6, 3 * night);
    penalty += v;
    deducts.push({ label: `夜间骑行 ${night} 次`, v: -v });
  }

  let gaps = 0;
  for (let i = 1; i < todays.length; i += 1) {
    const gap = (tsMs(todays[i].start_ts) - tsMs(todays[i - 1].end_ts)) / 60000;
    if (gap >= 0 && gap < 15) gaps += 1;
  }
  if (gaps >= 3) {
    penalty += 3;
    deducts.push({ label: `休息间隔 <15 分钟 ${gaps} 次`, v: -3 });
  }

  return {
    score: Math.round(Math.max(0, 30 - penalty) * 10) / 10,
    max: 30,
    deducts,
    note: todays.length ? `当日 ${todays.length} 段骑行` : "当日无骑行段",
  };
};

export const computeTrend = (events: RawEvent[], riderId: string, day: string): Dimension => {
  const count = (start: string, end: string) =>
    events.filter(
      (e) =>
        e.rider_id === riderId &&
        (e.status === "confirmed" || e.status === "low_confidence") &&
        dayOf(e.ts) >= start &&
        dayOf(e.ts) <= end,
    ).length;

  const recent = count(addDays(day, -6), day);
  const previous = count(addDays(day, -13), addDays(day, -7));

  let score = 15;
  const notes: string[] = [];
  if (recent < previous) {
    score += 5;
    notes.push(`近 7 天事件 ${previous}→${recent}，下降`);
  } else if (recent > previous) {
    score -= 5;
    notes.push(`近 7 天事件 ${previous}→${recent}，上升`);
  } else {
    notes.push(`近 7 天事件持平（${recent} 条）`);
  }

  const accidents = events.filter(
    (e) => e.rider_id === riderId && e.type === "accident" && dayOf(e.ts) >= addDays(day, -29) && dayOf(e.ts) <= day,
  ).length;
  if (accidents > 0) {
    score -= 10;
    notes.push("近 30 天有事故记录");
  }

  const bad = events.filter(
    (e) =>
      e.rider_id === riderId &&
      (e.type === "harsh_brake" || e.type === "speeding") &&
      e.status === "confirmed" &&
      dayOf(e.ts) >= addDays(day, -6) &&
      dayOf(e.ts) <= day,
  ).length;
  if (bad === 0) {
    score += 5;
    notes.push("近 7 天无急刹/超速");
  }

  return {
    score: Math.round(Math.max(0, Math.min(20, score)) * 10) / 10,
    max: 20,
    deducts: [],
    note: notes.join("；"),
  };
};

export const computeStability = (
  trips: TripRow[],
  helmets: HelmetRow[],
  riderId: string,
  day: string,
): Dimension => {
  let interruptions = 0;
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(day, -i);
    const hasTrip = trips.some((t) => t.rider_id === riderId && dayOf(t.start_ts) === d);
    const hasHelmet = helmets.some((h) => h.rider_id === riderId && h.check_date === d);
    if (!hasTrip && !hasHelmet) interruptions += 1;
  }

  const penalty = interruptions >= 1 ? (interruptions >= 3 ? 5 : 2) : 0;
  const deducts: DeductItem[] = penalty ? [{ label: `记录中断 ${interruptions} 天`, v: -penalty }] : [];

  return {
    score: Math.round(Math.max(0, 10 - penalty) * 10) / 10,
    max: 10,
    deducts,
    note: `保活与数据完整性${penalty ? "，数据不完整评分可能不准" : ""}`,
  };
};

export const grade = (
  total: number,
  trips: TripRow[],
  riderId: string,
): { level: Level; note: string } => {
  const mine = trips.filter((t) => t.rider_id === riderId);
  const validDays = new Set(mine.map((t) => dayOf(t.start_ts))).size;
  const n = mine.length;
  if (validDays < 3 || n < 5) {
    return { level: "样本不足", note: `有效骑行 ${validDays} 天 / ${n} 次，样本不足不评级` };
  }
  if (total >= 85) return { level: "优秀", note: "安全习惯好，可做站点榜样" };
  if (total >= 70) return { level: "良好", note: "整体可控，关注个别事件" };
  if (total >= 55) return { level: "注意", note: "有风险苗头，建议沟通与自查" };
  return { level: "高风险", note: "建议约谈、调整排班或培训" };
};

export interface ScoreDetailPayload {
  total: number | null;
  level: Level;
  level_note: string;
  date: string;
  dimensions: Record<"behavior" | "fatigue" | "trend" | "stability", Dimension>;
}

export const recomputeScore = (
  riderId: string,
  day: string,
  data: { events: RawEvent[]; trips: TripRow[]; helmets: HelmetRow[] },
): ScoreDetailPayload => {
  const behavior = computeBehavior(data.events, riderId, day);
  const fatigue = computeFatigue(data.trips, riderId, day);
  const trend = computeTrend(data.events, riderId, day);
  const stability = computeStability(data.trips, data.helmets, riderId, day);
  const total = Math.round((behavior.score! + fatigue.score! + trend.score! + stability.score!) * 10) / 10;
  const { level, note } = grade(total, data.trips, riderId);
  return {
    total,
    level,
    level_note: note,
    date: day,
    dimensions: { behavior, fatigue, trend, stability },
  };
};

export const emptyDetail = (): ScoreDetailPayload => ({
  total: null,
  level: "样本不足",
  level_note: "尚无评分，先跑一段骑行",
  date: "",
  dimensions: {
    behavior: { score: null, max: 40, deducts: [], note: "尚无评分" },
    fatigue: { score: null, max: 30, deducts: [], note: "尚无评分" },
    trend: { score: null, max: 20, deducts: [], note: "尚无评分" },
    stability: { score: null, max: 10, deducts: [], note: "尚无评分" },
  },
});
