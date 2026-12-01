"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/liquid/Button";
import { Menu } from "@/components/liquid/Menu";
import { OpticFilter } from "@/components/liquid/OpticFilter";
import { Scene } from "@/components/liquid/Scene";
import { Solid } from "@/components/liquid/Solid";
import {
  ApiError,
  fetchInterventions,
  fetchOverview,
  fetchStationAppeals,
  fetchStationRider,
  recordIntervention,
  resolveAppeal,
  type Appeal,
  type Intervention,
  type Level,
  type StationOverview,
  type StationRiderDetail,
} from "@/lib/api";
import {
  DEMO_STATION,
  demoAppeals,
  demoHistory,
  demoInterventions,
  demoOverview,
  demoScore,
} from "@/lib/demo";
import { DIMENSION_META, eventLabel, levelStyle, pct, shortTime, STATUS_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

type View = "overview" | "detail" | "appeals" | "interventions";

const VIEWS: { id: View; label: string; kbd: string }[] = [
  { id: "overview", label: "总览", kbd: "1" },
  { id: "detail", label: "骑手", kbd: "2" },
  { id: "appeals", label: "申诉", kbd: "3" },
  { id: "interventions", label: "干预", kbd: "4" },
];

const STATIONS = ["XX站·中心城", "XX站·高新"];
const LEVEL_ORDER: Level[] = ["优秀", "良好", "注意", "高风险", "样本不足"];

export function StationApp() {
  const [station, setStation] = useState(DEMO_STATION);
  const [view, setView] = useState<View>("overview");
  const [filter, setFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState<Level | "">("");
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  // 驳回必须写理由：骑手端会看到这段话，不写就等于黑箱
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [toast, setToast] = useState("");

  const [overview, setOverview] = useState<StationOverview>(demoOverview);
  const [riderId, setRiderId] = useState("r_wang");
  const [detail, setDetail] = useState<StationRiderDetail | null>(null);
  const [appeals, setAppeals] = useState<Appeal[]>(demoAppeals);
  const [interventions, setInterventions] = useState<Intervention[]>(demoInterventions);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<DOMRect | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const [drag, setDrag] = useState({ start: null as number | null, value: 70, committed: 70 });
  const sliderRef = useRef<HTMLDivElement>(null);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2800);
  }, []);

  const loadOverview = useCallback(async (target: string) => {
    try {
      const data = await fetchOverview(target);
      setOverview(data);
      setOffline(false);
      return data;
    } catch {
      setOverview({ ...demoOverview, station: target });
      setOffline(true);
      return demoOverview;
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const data = await fetchStationRider(id);
      setDetail(data);
      setOffline(false);
    } catch {
      setDetail({
        rider: { rider_id: id, name: "王*", station_id: DEMO_STATION },
        score: demoScore,
        events: [],
        history: demoHistory as StationRiderDetail["history"],
        interventions: demoInterventions,
        suggestions: [
          "疲劳分下滑：优先调整连续骑行时长与夜间班次",
          "急刹集中在近 7 天：可提示保持车距、提前观察路口",
          "行为分有扣分事件：建议结合详情页逐条复盘，而非直接处罚",
        ],
      });
      setOffline(true);
    }
  }, []);

  const loadAppeals = useCallback(async (target: string) => {
    try {
      const data = await fetchStationAppeals(target);
      setAppeals(data.appeals ?? []);
      setOffline(false);
    } catch {
      setAppeals(demoAppeals);
      setOffline(true);
    }
  }, []);

  const loadInterventions = useCallback(async (target: string) => {
    try {
      const data = await fetchInterventions(target);
      setInterventions(data.interventions ?? []);
      setOffline(false);
    } catch {
      setInterventions(demoInterventions);
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void loadOverview(station);
    void loadDetail(riderId);
    void loadAppeals(station);
    void loadInterventions(station);
  }, [station, riderId, loadOverview, loadDetail, loadAppeals, loadInterventions]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && el.closest("input,textarea,select")) return;
      const map: Record<string, View> = { "1": "overview", "2": "detail", "3": "appeals", "4": "interventions" };
      if (map[e.key]) setView(map[e.key]);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const filteredRisk = useMemo(() => {
    const rows = overview.high_risk ?? [];
    return rows.filter(
      (r) =>
        (!filter || r.name.includes(filter)) &&
        (!levelFilter || r.level === levelFilter),
    );
  }, [overview, filter, levelFilter]);

  const openMenu = () => {
    setMenuAnchor(menuBtnRef.current?.getBoundingClientRect() ?? null);
    setMenuOpen(true);
  };

  const applyIntervention = async (method: string, note: string) => {
    setBusy(true);
    try {
      await recordIntervention({ rider_id: riderId, method, note });
      flash(`已记录干预：${method}`);
      await Promise.all([loadInterventions(station), loadDetail(riderId)]);
      setView("interventions");
    } catch (err) {
      flash(err instanceof ApiError ? err.message : "记录失败，后端未连接");
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (appealId: string, action: "approve" | "reject", note?: string) => {
    setBusy(true);
    try {
      const res = await resolveAppeal(
        appealId,
        action,
        "站长",
        note ?? (action === "approve" ? "复核通过：该事件判为误判，扣分已回滚" : ""),
      );
      flash(res.message || "已复核");
      await Promise.all([
        loadAppeals(station),
        loadOverview(station),
        loadDetail(riderId),
      ]);
    } catch (err) {
      flash(err instanceof ApiError ? err.message : "复核失败");
    } finally {
      setBusy(false);
    }
  };

  const setSlider = (v: number) =>
    setDrag((d) => ({ ...d, value: Math.max(0, Math.min(100, Math.round(v))) }));

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.start === null || !sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    setSlider(((e.clientX - rect.left) / rect.width) * 100);
  };

  const score = detail?.score ?? null;
  const dims = score?.detail?.dimensions;
  const level = score?.level ?? "样本不足";
  const style = levelStyle(level);
  const dist = overview.distribution ?? {};
  const totalRiders = overview.total_riders || 0;

  const donut = useMemo(() => {
    const order = LEVEL_ORDER.filter((l) => (dist[l] ?? 0) > 0);
    if (!order.length) return "conic-gradient(#e6e4dd 0 100%)";
    let acc = 0;
    const stops = order.map((l) => {
      const share = ((dist[l] ?? 0) / (totalRiders || 1)) * 100;
      const from = acc;
      acc += share;
      return `${levelStyle(l).bar.replace("bg-[", "").replace("]", "")} ${from}% ${acc}%`;
    });
    return `conic-gradient(${stops.join(", ")})`;
  }, [dist, totalRiders]);

  const trendPoints = useMemo(() => {
    const rows = overview.trend ?? [];
    if (rows.length < 2) return "";
    const max = Math.max(1, ...rows.map((r) => r.n));
    return rows
      .map((r, i) => `${(i / (rows.length - 1)) * 620},${70 - (r.n / max) * 60}`)
      .join(" ");
  }, [overview]);

  const historyPoints = useMemo(() => {
    const rows = detail?.history ?? [];
    if (rows.length < 2) return "";
    return rows
      .map((r, i) => `${(i / (rows.length - 1)) * 620},${120 - (r.total / 100) * 100}`)
      .join(" ");
  }, [detail]);

  return (
    <div className="relative min-h-screen text-ink">
      <OpticFilter />
      <Scene dense />

      <header className="relative z-30 mx-auto mt-4 max-w-6xl px-4">
        <nav className="lg-surface flex items-center gap-2 rounded-full px-2 py-1.5" aria-label="主导航">
          <span className="flex h-11 items-center gap-2 px-3 text-sm font-semibold text-white">
            <span className="h-2 w-2 rounded-full bg-white/80" aria-hidden="true" />
            安骑链 SafeRide
          </span>
          <ul className="flex flex-1 items-center gap-1">
            {VIEWS.map((v) => (
              <li key={v.id}>
                <button
                  onClick={() => setView(v.id)}
                  aria-current={view === v.id ? "page" : "false"}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm transition-colors",
                    view === v.id ? "bg-white/20 text-white" : "text-white/85 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {v.label}
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white/80">{v.kbd}</span>
                </button>
              </li>
            ))}
          </ul>
          <label className="sr-only" htmlFor="station-select">
            选择站点
          </label>
          <select
            id="station-select"
            value={station}
            onChange={(e) => {
              setStation(e.target.value);
              setFilter("");
              setLevelFilter("");
            }}
            className="min-h-[44px] max-w-[180px] rounded-full border border-white/50 bg-[#eff5f2]/90 px-3 text-sm text-ink"
          >
            {STATIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <div className="flex min-h-[44px] max-w-[240px] items-center gap-2 rounded-full border border-white/50 bg-[#eff5f2]/90 px-3">
            <span aria-hidden="true" className="text-[#3d5555]">
              ⌕
            </span>
            <label className="sr-only" htmlFor="rider-search">
              搜索骑手
            </label>
            <input
              id="rider-search"
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="搜索骑手姓名"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink/45"
            />
            {filter && (
              <button aria-label="清除搜索" onClick={() => setFilter("")} className="text-ink/50 hover:text-ink">
                ✕
              </button>
            )}
          </div>
        </nav>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 pb-24 pt-10">
        <div className="mb-8 text-white">
          <h1 className="mb-2 text-4xl font-semibold tracking-tight">骑手安全画像</h1>
          <p className="max-w-xl text-white/80">
            四维评分、可解释扣分、干预闭环。只做关怀预防，不做处罚排名。
            {offline && <span className="ml-2 rounded bg-white/15 px-2 py-0.5 text-xs">离线快照</span>}
          </p>
        </div>

        {view === "overview" && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {DIMENSION_META.map((meta) => {
                const d = dims?.[meta.key];
                return (
                  <Solid key={meta.key}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <h3 className="text-sm text-ink/75">{meta.label}</h3>
                      <span className="text-2xl font-semibold tabular-nums">
                        {d?.score == null ? "—" : Math.round(d.score)}
                        <span className="text-xs text-ink/50">/{meta.max}</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-ink/8">
                      <div
                        className={cn("h-full rounded-full", pct(d?.score, meta.max) >= 80 ? "bg-[#4f8f6b]" : pct(d?.score, meta.max) >= 55 ? "bg-[#c98a2e]" : "bg-[#b6483f]")}
                        style={{ width: `${pct(d?.score, meta.max)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-ink/55">
                      {d?.deducts?.length ? d.deducts.map((x) => x.label).join(" · ") : (d?.note ?? "—")}
                    </p>
                  </Solid>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {LEVEL_ORDER.filter((l) => l !== "样本不足").map((l) => (
                <button
                  key={l}
                  onClick={() => setLevelFilter((prev) => (prev === l ? "" : l))}
                  aria-pressed={levelFilter === l}
                  className={cn(
                    "lg-solid rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5",
                    levelFilter === l && "ring-2 ring-focus",
                  )}
                >
                  <div
                    className={cn(
                      "text-2xl font-semibold tabular-nums",
                      l === "高风险" && "text-[#b6483f]",
                      l === "注意" && "text-[#8a5a12]",
                    )}
                  >
                    {dist[l] ?? 0}
                  </div>
                  <div className="mt-1.5 text-xs text-ink/60">
                    {l} · {totalRiders ? Math.round(((dist[l] ?? 0) / totalRiders) * 100) : 0}%
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Solid className="lg:col-span-1">
                <h2 className="mb-1 text-lg font-semibold">等级分布</h2>
                <p className="mb-4 text-sm text-ink/60">
                  {overview.station ?? station} · {totalRiders} 名骑手，有效样本 {overview.rated_riders} 人
                </p>
                <div className="flex items-center gap-5">
                  <div
                    className="relative h-36 w-36 flex-none rounded-full"
                    style={{ background: donut }}
                    role="img"
                    aria-label="等级分布环形图"
                  >
                    <div className="absolute inset-[22px] rounded-full bg-[#fcfcfa] shadow-inner" />
                  </div>
                  <ul className="space-y-2 text-sm">
                    {LEVEL_ORDER.map((l) => (
                      <li key={l}>
                        <i className={cn("mr-2 inline-block h-2.5 w-2.5 rounded-sm", levelStyle(l).bar)} />
                        {l} {dist[l] ?? 0} 人
                      </li>
                    ))}
                    <li className="pt-1 text-xs text-ink/45">样本不足不评级，不进高风险列表</li>
                  </ul>
                </div>
              </Solid>

              <Solid className="lg:col-span-2">
                <div className="mb-1 flex items-center justify-between">
                  <h2 className="text-lg font-semibold">高风险骑手（{filteredRisk.length} 人）</h2>
                  <span className="text-xs text-ink/55">建议本周内约谈</span>
                </div>
                <p className="mb-3 text-sm text-ink/60">分数不用于扣款、排名惩罚或公开曝光。</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase tracking-wider text-ink/55">
                      <tr>
                        <th className="py-2 text-left">姓名</th>
                        <th className="py-2 text-left">总分</th>
                        <th className="py-2 text-left">主要风险</th>
                        <th className="py-2 text-left">风险事件数</th>
                        <th className="py-2 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRisk.map((r) => (
                        <tr key={r.rider_id} className="border-t border-ink/8">
                          <td className="py-3">{r.name}</td>
                          <td className="py-3 tabular-nums">{r.total == null ? "—" : Math.round(r.total)}</td>
                          <td className="py-3">
                            <span className="inline-flex rounded-full bg-[#fbe9e7] px-2.5 py-1 text-xs font-medium text-[#9c2f27]">
                              {r.main_risk || "—"}
                            </span>
                          </td>
                          <td className="py-3 tabular-nums">{r.main_risk_count}</td>
                          <td className="py-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRiderId(r.rider_id);
                                setView("detail");
                              }}
                            >
                              查看画像
                            </Button>
                          </td>
                        </tr>
                      ))}
                      {filteredRisk.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-ink/50">
                            {levelFilter || filter ? "无匹配骑手" : "本站暂无高风险骑手"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4">
                  <h3 className="mb-2 text-xs uppercase tracking-wider text-ink/50">
                    近 14 天高风险人数趋势
                  </h3>
                  <svg viewBox="0 0 640 80" preserveAspectRatio="none" className="h-[80px] w-full" role="img" aria-label="高风险人数趋势">
                    <g stroke="rgba(32,41,41,.1)">
                      <line x1="0" y1="25" x2="640" y2="25" />
                      <line x1="0" y1="50" x2="640" y2="50" />
                    </g>
                    {trendPoints && (
                      <polyline
                        fill="none"
                        stroke="#b6483f"
                        strokeWidth="2.5"
                        vectorEffect="non-scaling-stroke"
                        points={trendPoints}
                      />
                    )}
                  </svg>
                </div>
              </Solid>
            </div>
          </>
        )}

        {view === "detail" && (
          <>
            <Solid className="mb-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="grid h-[52px] w-[52px] place-items-center rounded-full bg-[#1f3a3f] font-semibold text-white">
                  {(detail?.rider.name ?? "王").slice(0, 1)}
                </div>
                <div className="min-w-[200px] flex-1">
                  <h2 className="mb-0.5 flex flex-wrap items-center gap-2 text-xl font-semibold">
                    {detail?.rider.name ?? "—"} 的安全画像
                    <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", style.bg, style.text)}>
                      {level}
                    </span>
                  </h2>
                  <p className="text-sm text-ink/65">
                    站点：{detail?.rider.station_id ?? station} · 总分{" "}
                    <strong className="text-ink">{score?.total == null ? "—" : Math.round(score.total)}</strong> ·{" "}
                    {score?.detail?.level_note ?? "数据不足"}
                  </p>
                </div>
                <Button ref={menuBtnRef} variant="primary" onClick={openMenu}>
                  记录干预
                </Button>
                <Button variant="outline" onClick={() => window.print()}>
                  导出画像 PDF
                </Button>
              </div>
            </Solid>

            <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
              <Solid>
                <h3 className="mb-3 text-base font-semibold">四维雷达</h3>
                <div className="grid place-items-center py-3">
                  <svg width="260" height="240" viewBox="0 0 260 240" role="img" aria-label="四维雷达">
                    <g transform="translate(130,120)" fill="none" stroke="rgba(32,41,41,.15)">
                      <polygon points="0,-90 90,0 0,90 -90,0" />
                      <polygon points="0,-60 60,0 0,60 -60,0" />
                      <polygon points="0,-30 30,0 0,30 -30,0" />
                      <line x1="0" y1="-90" x2="0" y2="90" />
                      <line x1="-90" y1="0" x2="90" y2="0" />
                    </g>
                    <g transform="translate(130,120)">
                      <polygon
                        points={[
                          [0, -90 * pct(dims?.behavior?.score, 40) / 100],
                          [90 * pct(dims?.fatigue?.score, 30) / 100, 0],
                          [0, 90 * pct(dims?.trend?.score, 20) / 100],
                          [-90 * pct(dims?.stability?.score, 10) / 100, 0],
                        ]
                          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
                          .join(" ")}
                        fill="rgba(85,123,121,.28)"
                        stroke="#557b79"
                        strokeWidth="2"
                      />
                    </g>
                    <g fontSize="11" fill="rgba(32,41,41,.7)" textAnchor="middle">
                      <text x="130" y="20">行为安全</text>
                      <text x="238" y="124">疲劳健康</text>
                      <text x="130" y="232">风险趋势</text>
                      <text x="26" y="124">稳定性</text>
                    </g>
                  </svg>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-ink/60">
                  {DIMENSION_META.map((m) => (
                    <li key={m.key} className="flex justify-between">
                      <span>{m.label}</span>
                      <span className="tabular-nums">
                        {dims?.[m.key]?.score == null ? "—" : Math.round(dims[m.key].score!)} / {m.max}
                      </span>
                    </li>
                  ))}
                </ul>
              </Solid>
              <Solid>
                <h3 className="mb-3 text-base font-semibold">扣分明细</h3>
                {DIMENSION_META.flatMap((m) =>
                  (dims?.[m.key]?.deducts ?? []).map((d, i) => (
                    <div
                      key={`${m.key}-${i}`}
                      className="flex justify-between border-b border-dashed border-ink/12 py-2.5 last:border-0"
                    >
                      <span>
                        <span className="mr-2 text-xs text-ink/45">{m.label}</span>
                        {d.label}
                      </span>
                      <span className={cn("tabular-nums font-medium", d.v === 0 ? "text-ink/50" : "text-[#9c2f27]")}>
                        {d.v === 0 ? "仅提示" : `${d.v} 分`}
                      </span>
                    </div>
                  )),
                )}
                {!dims?.behavior?.deducts?.length && !dims?.fatigue?.deducts?.length && (
                  <p className="py-3 text-sm text-ink/55">本期没有扣分事件。</p>
                )}
                <p className="mt-3 text-xs text-ink/45">
                  低置信度事件只提示不扣分；逆行与闯红灯在当前版本仅提示。
                </p>
              </Solid>
            </div>

            <Solid className="mb-4">
              <h3 className="mb-3 text-base font-semibold">近 30 天总分趋势</h3>
              <svg viewBox="0 0 640 140" preserveAspectRatio="none" className="h-[140px] w-full" role="img" aria-label="近 30 天总分趋势">
                <g stroke="rgba(32,41,41,.1)">
                  <line x1="0" y1="35" x2="640" y2="35" />
                  <line x1="0" y1="70" x2="640" y2="70" />
                  <line x1="0" y1="105" x2="640" y2="105" />
                </g>
                {historyPoints && (
                  <polyline
                    fill="none"
                    stroke="#557b79"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                    points={historyPoints}
                  />
                )}
              </svg>
              <p className="mt-1 text-xs text-ink/45">
                最近记录 {detail?.history?.length ?? 0} 天；趋势分 {dims?.trend?.note ?? "—"}
              </p>
            </Solid>

            <Solid className="mb-4">
              <h3 className="mb-3 text-base font-semibold">事件明细</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs uppercase tracking-wider text-ink/55">
                    <tr>
                      <th className="py-2 text-left">时间</th>
                      <th className="py-2 text-left">类型</th>
                      <th className="py-2 text-left">置信度</th>
                      <th className="py-2 text-left">扣分</th>
                      <th className="py-2 text-left">状态</th>
                      <th className="py-2 text-left">复核说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail?.events ?? []).slice(0, 12).map((e) => (
                      <tr key={e.event_id} className="border-t border-ink/8">
                        <td className="py-2.5 whitespace-nowrap">{shortTime(e.ts)}</td>
                        <td className="py-2.5">{eventLabel(e.type)}</td>
                        <td className="py-2.5 text-ink/65">{e.confidence}</td>
                        <td className="py-2.5 tabular-nums">{e.deduction > 0 ? `-${e.deduction}` : "—"}</td>
                        <td className="py-2.5">{STATUS_LABEL[e.status] ?? e.status}</td>
                        <td className="py-2.5 text-xs text-ink/55">{e.review_note ?? "—"}</td>
                      </tr>
                    ))}
                    {!detail?.events?.length && (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-ink/50">
                          暂无事件记录
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Solid>

            <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Solid>
                <h3 className="mb-3 text-base font-semibold">系统建议</h3>
                <ul className="space-y-2 text-sm text-ink/75">
                  {(detail?.suggestions ?? []).map((s) => (
                    <li key={s} className="flex gap-2">
                      <span aria-hidden="true">·</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </Solid>
              <Solid>
                <h3 className="mb-3 text-base font-semibold">干预记录</h3>
                <ul className="relative">
                  {(detail?.interventions ?? []).length === 0 && (
                    <li className="text-sm text-ink/55">还没有干预记录。</li>
                  )}
                  {(detail?.interventions ?? []).map((it, i, arr) => (
                    <li key={it.id} className="relative pb-4 pl-6 last:pb-0">
                      <span className="absolute left-1 top-1.5 h-2 w-2 rounded-full bg-focus" />
                      {i !== arr.length - 1 && (
                        <span className="absolute bottom-0 left-[7px] top-4 w-px bg-ink/15" />
                      )}
                      <div className="text-sm">
                        <strong>
                          {shortTime(it.created_at)} {it.method}
                        </strong>{" "}
                        · {it.note || "—"}
                        {it.effect && (
                          <span
                            className={cn(
                              "ml-2 inline-flex rounded-full px-2 py-0.5 text-[11px]",
                              it.effect.result === "effective"
                                ? "bg-[#e8f2ec] text-[#2f6b4a]"
                                : it.effect.result === "not_effective"
                                  ? "bg-[#fbe9e7] text-[#9c2f27]"
                                  : "bg-[#eef0ee] text-ink/60",
                            )}
                          >
                            {it.effect.result === "effective"
                              ? "干预有效"
                              : it.effect.result === "not_effective"
                                ? "建议升级干预"
                                : it.effect.result === "flat"
                                  ? "暂无改善"
                                  : "7 天观察中"}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Solid>
            </div>

            <Solid>
              <h3 className="mb-3 text-base font-semibold">
                排班强度（拖拽调整，Esc 取消恢复起点）
              </h3>
              <div
                ref={sliderRef}
                role="slider"
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={drag.value}
                aria-label="排班强度"
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  setDrag((d) => ({ ...d, start: d.value }));
                }}
                onPointerMove={onPointerMove}
                onPointerUp={() => setDrag((d) => ({ ...d, start: null }))}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") setSlider(drag.value + 5);
                  if (e.key === "ArrowLeft") setSlider(drag.value - 5);
                  if (e.key === "Escape" && drag.start !== null) {
                    setDrag((d) => ({ ...d, value: drag.start!, start: null }));
                  }
                }}
                className="relative flex h-11 touch-none select-none items-center rounded-full bg-ink/6 px-1"
              >
                <div className="absolute inset-1 rounded-full bg-[#4f8f6b]/18" />
                <div
                  className="relative grid h-9 w-11 cursor-grab place-items-center rounded-full bg-[#1f3a3f] text-xs font-medium text-white shadow active:cursor-grabbing"
                  style={{ marginLeft: `calc(${drag.value}% - 36px)` }}
                >
                  {drag.value}
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => void applyIntervention("已调班", `排班强度调整至 ${drag.value}%`)}
                >
                  记录调班
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setDrag((d) => ({ ...d, value: d.committed, start: null }))}
                >
                  取消
                </Button>
              </div>
            </Solid>
          </>
        )}

        {view === "appeals" && (
          <Solid>
            <h2 className="mb-1 text-lg font-semibold">申诉复核</h2>
            <p className="mb-4 text-sm text-ink/60">
              运营复核后修正评分；申诉不影响干预记录。通过 → 扣分置 0 并回滚分数，原始扣分留档可审计。
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase tracking-wider text-ink/55">
                  <tr>
                    <th className="py-2 text-left">骑手</th>
                    <th className="py-2 text-left">事件</th>
                    <th className="py-2 text-left">原因</th>
                    <th className="py-2 text-left">状态</th>
                    <th className="py-2 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {appeals.map((a) => (
                    <tr key={a.appeal_id} className="border-t border-ink/8">
                      <td className="py-3">{a.rider_name ?? a.rider_id}</td>
                      <td className="py-3">
                        {eventLabel(a.label ?? "")} {shortTime(a.ts)}
                        {a.note && <div className="text-xs text-ink/50">{a.note}</div>}
                      </td>
                      <td className="py-3">{a.reason}</td>
                      <td className="py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
                            a.status === "approved"
                              ? "bg-[#e8f2ec] text-[#2f6b4a]"
                              : a.status === "rejected"
                                ? "bg-[#eef3f0] text-[#3d5555]"
                                : "bg-[#fdf0dd] text-[#8a5a12]",
                          )}
                        >
                          {a.status === "approved"
                            ? "已通过 · 分数已回滚"
                            : a.status === "rejected"
                              ? "已驳回"
                              : "待复核"}
                        </span>
                      </td>
                      <td className="space-x-2 py-3 text-right">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={a.status !== "pending" || busy}
                          onClick={() => void handleResolve(a.appeal_id, "approve")}
                        >
                          通过
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={a.status !== "pending" || busy}
                          onClick={() => {
                            setRejectFor(a.appeal_id);
                            setRejectNote("");
                          }}
                        >
                          驳回
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {appeals.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-ink/50">
                        本站暂无申诉
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Solid>
        )}

        {rejectFor && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-[#132529]/45 p-4">
            <div className="lg-tinted w-full max-w-md rounded-2xl p-5 shadow-2xl">
              <h3 className="text-base font-semibold text-ink">驳回理由</h3>
              <p className="mt-1 mb-3 text-sm text-ink/65">
                这段话骑手会在申诉记录里看到，写清"为什么不构成误判"。
              </p>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                rows={3}
                placeholder="例如：GPS 连续 4 个点 >28km/h，且持续 6 秒，维持原判"
                className="mb-4 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRejectFor(null);
                    setRejectNote("");
                  }}
                >
                  取消
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || rejectNote.trim().length < 4}
                  onClick={() => {
                    const id = rejectFor;
                    setRejectFor(null);
                    void handleResolve(id, "reject", rejectNote.trim());
                  }}
                >
                  确认驳回
                </Button>
              </div>
            </div>
          </div>
        )}

        {view === "interventions" && (
          <Solid>
            <h2 className="mb-1 text-lg font-semibold">干预记录</h2>
            <p className="mb-4 text-sm text-ink/60">
              干预后观察 7 天等级变化；不因干预失败处罚站长或骑手。
            </p>
            <ul className="relative">
              {interventions.map((it, i) => (
                <li key={it.id} className="relative pb-4 pl-6 last:pb-0">
                  <span className="absolute left-1 top-1.5 h-2 w-2 rounded-full bg-focus" />
                  {i !== interventions.length - 1 && (
                    <span className="absolute bottom-0 left-[7px] top-4 w-px bg-ink/15" />
                  )}
                  <div className="text-sm">
                    <strong>
                      {shortTime(it.created_at)} {it.rider_name ?? it.rider_id} · {it.method}
                    </strong>{" "}
                    · 操作人：{it.operator} · 备注：{it.note || "—"}
                    {it.effect && (
                      <div className="mt-1 text-xs text-ink/55">
                        {it.effect.note}
                        <span
                          className={cn(
                            "ml-2 inline-flex rounded-full px-2 py-0.5 text-[11px]",
                            it.effect.result === "effective"
                              ? "bg-[#e8f2ec] text-[#2f6b4a]"
                              : it.effect.result === "not_effective"
                                ? "bg-[#fbe9e7] text-[#9c2f27]"
                                : "bg-[#eef0ee] text-ink/60",
                          )}
                        >
                          {it.effect.result === "effective"
                            ? "干预有效"
                            : it.effect.result === "not_effective"
                              ? "建议升级干预"
                              : it.effect.result === "flat"
                                ? "暂无改善"
                                : "7 天观察中"}
                        </span>
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {interventions.length === 0 && <li className="text-sm text-ink/55">本站暂无干预记录。</li>}
            </ul>
          </Solid>
        )}
      </main>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1f3a3f] px-5 py-2.5 text-sm text-white shadow-lg animate-fade-slide"
        >
          {toast}
        </div>
      )}

      <Menu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="记录干预"
        anchorRect={menuAnchor}
        items={[
          { label: "已约谈", hint: "线下沟通", onSelect: () => void applyIntervention("已约谈", "由画像详情记录") },
          { label: "已调班", hint: "减少连续/夜间", onSelect: () => void applyIntervention("已调班", "由画像详情记录") },
          { label: "已培训", hint: "安全课程", onSelect: () => void applyIntervention("已培训", "由画像详情记录") },
          { label: "取消", hint: "Esc", onSelect: () => {} },
        ]}
      />
    </div>
  );
}
