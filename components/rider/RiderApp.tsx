"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Dock } from "@/components/liquid/Dock";
import { Button } from "@/components/liquid/Button";
import { Input } from "@/components/liquid/Input";
import { OpticFilter } from "@/components/liquid/OpticFilter";
import { Scene } from "@/components/liquid/Scene";
import { Solid } from "@/components/liquid/Solid";
import {
  ApiError,
  fetchEvents,
  fetchHelmetStatus,
  fetchMyAppeals,
  fetchScore,
  login as apiLogin,
  postHelmetCheck,
  submitAppeal,
  type Appeal,
  type RiderEvent,
  type ScorePayload,
} from "@/lib/api";
import { demoEvents, demoScore } from "@/lib/demo";
import {
  DIMENSION_META,
  eventLabel,
  levelStyle,
  pct,
  shortTime,
  STATUS_LABEL,
  todayStr,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type Screen = "login" | "home" | "status" | "appeal" | "selfie";

const DOCK = [
  { id: "home", label: "首页", glyph: "⌂" },
  { id: "status", label: "安全", glyph: "◔" },
  { id: "appeal", label: "申诉", glyph: "✎" },
  { id: "selfie", label: "自查", glyph: "◉" },
];

const STATIONS = ["XX站·中心城", "XX站·高新"];

export function RiderApp() {
  const [screen, setScreen] = useState<Screen>("login");
  const [phone, setPhone] = useState("13800000000");
  const [code, setCode] = useState("1234");
  const [station, setStation] = useState(STATIONS[0]);
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);

  const [riderId, setRiderId] = useState<string | null>(null);
  const [riderName, setRiderName] = useState("骑手");
  const [score, setScore] = useState<ScorePayload | null>(null);
  const [events, setEvents] = useState<RiderEvent[]>([]);
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [streak, setStreak] = useState(0);
  const [checkedToday, setCheckedToday] = useState(false);
  const [offline, setOffline] = useState(false);

  const [detailOpen, setDetailOpen] = useState(true);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const [appealEventId, setAppealEventId] = useState("");
  const [appealReason, setAppealReason] = useState("事件误判");
  const [appealNote, setAppealNote] = useState("");
  const [toast, setToast] = useState("");

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2600);
  }, []);

  const loadRider = useCallback(async (id: string) => {
    try {
      const [scoreRes, eventRes, appealRes, helmetRes] = await Promise.all([
        fetchScore(id),
        fetchEvents(id),
        fetchMyAppeals(id),
        fetchHelmetStatus(id),
      ]);
      setScore(scoreRes);
      setEvents(eventRes.events ?? []);
      setAppeals(appealRes.appeals ?? []);
      setStreak(helmetRes.streak ?? 0);
      setCheckedToday(helmetRes.checked_today ?? false);
      setOffline(false);
    } catch {
      // 后端没起来：用离线快照把界面撑住，并在顶部明确标注
      setScore(demoScore);
      setEvents(demoEvents);
      setAppeals([]);
      setOffline(true);
    }
  }, []);

  const handleLogin = async () => {
    setLoginError("");
    setBusy(true);
    try {
      const res = await apiLogin(phone.trim(), code.trim(), station);
      setRiderId(res.rider_id);
      setRiderName(res.name);
      await loadRider(res.rider_id);
      setScreen("home");
    } catch (err) {
      if (err instanceof ApiError) {
        setLoginError(
          err.status === 401
            ? "验证码不对。演示环境固定 1234。"
            : err.status === 403
              ? "该骑手不属于所选站点。"
              : err.message,
        );
      } else {
        setLoginError("连不上后端。先 npm run backend，或用离线快照看界面。");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAppeal = async () => {
    if (!riderId) return;
    if (!appealEventId) {
      flash("先选一条要申诉的事件");
      return;
    }
    try {
      const res = await submitAppeal({
        event_id: appealEventId,
        rider_id: riderId,
        reason: appealReason,
        note: appealNote,
      });
      flash(res.message || "已提交，等待复核");
      setAppealNote("");
      await loadRider(riderId);
    } catch (err) {
      flash(err instanceof ApiError ? err.message : "提交失败，稍后再试");
    }
  };

  const handleHelmet = async () => {
    if (!riderId) return;
    try {
      const res = await postHelmetCheck(riderId, todayStr());
      setCheckedToday(true);
      flash(res.photo_uploaded === false ? "已记录自查（未上传照片）" : "已记录自查");
      const status = await fetchHelmetStatus(riderId);
      setStreak(status.streak ?? 0);
    } catch {
      setCheckedToday(true);
      setStreak((s) => s + 1);
      flash("离线记录：仅本机标记，未上传");
    }
  };

  const dimensions = useMemo(() => {
    const dims = score?.detail?.dimensions;
    return DIMENSION_META.map((meta) => ({
      ...meta,
      value: dims?.[meta.key]?.score ?? null,
      deducts: dims?.[meta.key]?.deducts ?? [],
      note: dims?.[meta.key]?.note ?? "",
    }));
  }, [score]);

  const appealableEvents = events.filter(
    (e) => e.deduction > 0 || e.status === "appealed",
  );

  const suggestions = useMemo(() => {
    const tips: string[] = [];
    const fatigue = score?.detail?.dimensions?.fatigue;
    const behavior = score?.detail?.dimensions?.behavior;
    if ((fatigue?.score ?? 30) < 24) tips.push("注意休息，连续骑行别超过 2 小时，每 2 小时下车活动 10 分钟");
    if (behavior?.deducts?.some((d) => d.type === "harsh_brake")) tips.push("急刹偏多：路口提前松油门，保持车距");
    if (behavior?.deducts?.some((d) => d.type === "speeding")) tips.push("速度接近上限的路段慢一点，超时比超速划算");
    if ((score?.detail?.dimensions?.stability?.score ?? 10) < 8) tips.push("记录不完整：请允许后台保活，评分才准");
    if (tips.length < 3) tips.push("出发前花 3 秒确认头盔系带，降低 60%–70% 头部重伤风险");
    return tips.slice(0, 3);
  }, [score]);

  const level = score?.level ?? "样本不足";
  // 页面上的"今天"必须跟着评分日期走：演示数据只覆盖到昨天，
  // 硬写"今日事件"会让人以为今天没记录 = 系统坏了。
  const recordDay = score?.date ?? score?.score_date ?? "今天";
  const style = levelStyle(level);
  const total = score?.total;
  const insufficient = level === "样本不足";

  return (
    <div className="min-h-screen grid grid-cols-[minmax(0,1fr)] place-items-center bg-[#d9d7cf] p-4">
      <OpticFilter />
      <div
        className="relative w-full max-w-[390px] h-[780px] max-h-[94vh] overflow-hidden rounded-[44px] bg-paper shadow-[0_30px_60px_rgba(19,37,41,0.3),0_0_0_10px_#1a1a1a,0_0_0_12px_#2c2c2c]"
        role="application"
        aria-label="骑手端安全状态"
      >
        <div className="absolute inset-x-0 top-0 z-20 flex h-11 items-center justify-between px-6 text-xs font-semibold text-white/75">
          <span>9:41</span>
          <span aria-hidden="true">▮▮▮ ⌁</span>
        </div>
        <div
          className="absolute left-1/2 top-2.5 z-20 h-7 w-[120px] -translate-x-1/2 rounded-2xl bg-[#1a1a1a]"
          aria-hidden="true"
        />
        <Scene />

        {offline && screen !== "login" && (
          <div className="absolute inset-x-4 top-14 z-30 rounded-xl bg-[#fdf0dd]/95 px-3 py-2 text-[11px] text-[#8a5a12] shadow">
            离线快照：连不上后端，当前显示示例数据
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="absolute inset-x-6 bottom-24 z-40 rounded-xl bg-[#1f3a3f] px-4 py-2.5 text-center text-[13px] text-white shadow-lg animate-fade-slide"
          >
            {toast}
          </div>
        )}

        {screen === "login" && (
          <section
            className="absolute inset-0 z-10 flex flex-col overflow-y-auto px-4 pb-6 pt-14"
            aria-label="登录"
          >
            <div className="grid min-h-full place-items-center">
              <div className="w-full rounded-3xl border border-[#202929]/10 bg-[#fcfcfa]/95 p-6 shadow-xl animate-fade-slide">
                <h1 className="mb-1 text-2xl font-semibold text-ink">欢迎回来</h1>
                <p className="mb-5 text-sm text-ink/60">
                  登录后查看你的安全状态。评分只用于关怀，不用于处罚。
                </p>
                <div className="space-y-3">
                  <Input
                    label="手机号"
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  <Input
                    label="验证码"
                    inputMode="numeric"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    hint="演示环境固定为 1234"
                  />
                  <div className="space-y-1.5">
                    <label htmlFor="rider-station" className="block text-sm font-medium text-ink/90">
                      选择站点
                    </label>
                    <select
                      id="rider-station"
                      value={station}
                      onChange={(e) => setStation(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#202929]/15 bg-white/90 px-3 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      {STATIONS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {loginError && (
                  <p role="alert" className="mt-3 text-[13px] text-[#9c2f27]">
                    {loginError}
                  </p>
                )}
                <Button variant="primary" className="mt-5 w-full" onClick={handleLogin} disabled={busy}>
                  {busy ? "登录中…" : "登录"}
                </Button>
                <p className="mt-3 text-center text-[11px] text-ink/45">
                  演示账号 13800000000 / 1234
                </p>
              </div>
            </div>
          </section>
        )}

        {screen === "home" && (
          <section
            className="absolute inset-0 z-10 flex flex-col overflow-y-auto px-4 pb-28 pt-14 animate-fade-slide"
            aria-label="首页"
          >
            <div className="mb-4 flex min-h-[44px] items-center gap-2">
              <h1 className="flex-1 text-xl font-semibold text-white">你好，{riderName}</h1>
              <span className="text-[11px] text-white/55">{score?.rider?.station_id ?? station}</span>
            </div>

            <button
              onClick={() => setScreen("status")}
              className={cn(
                "mb-4 w-full rounded-[22px] border-l-[5px] p-4 text-left",
                insufficient ? "border-[#8c9a99] bg-[#eef0ee]" : `border-l-[5px] bg-[#FFF7EC] ${style.border}`,
              )}
              aria-label="查看我的安全状态"
            >
              {insufficient ? (
                <div>
                  <div className="text-[15px] font-semibold text-ink">样本不足，多骑几天再来看看</div>
                  <div className="mt-1 text-[13px] text-ink/60">
                    {score?.detail?.level_note ?? "有效骑行不足 3 天，暂不评级"}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "grid h-12 w-12 place-items-center rounded-full text-sm font-semibold",
                      style.bg,
                      style.text,
                    )}
                  >
                    {level}
                  </span>
                  <div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-[28px] font-semibold leading-none tabular-nums">
                        {total == null ? "—" : Math.round(total)}
                      </span>
                      <span className="text-[13px] text-ink/65">/ 100</span>
                    </div>
                    <div className="mt-1.5 text-[13px] text-ink/70">
                      {score?.detail?.level_note ?? "—"}
                    </div>
                  </div>
                  <span className="ml-auto text-xl text-ink/40" aria-hidden="true">
                    ›
                  </span>
                </div>
              )}
              <div className="mt-2.5 text-xs text-ink/45">
                数据更新于 {shortTime(score?.score_date ? `${score.score_date}T00:00:00` : null)}
              </div>
            </button>

            <Solid className="mb-3 !p-4">
              <h2 className="text-[15px] font-semibold">最近一次骑行记录</h2>
              <p className="mt-1 text-[13px] text-ink/60">
                {recordDay} · 事件 {events.length} 条 · 仅提示 {score?.hint_count ?? 0} 条
              </p>
              <p className="mt-1 text-[11px] text-ink/45">
                骑行中静默记录，不弹窗、不语音、不覆盖导航
              </p>
            </Solid>

            <Solid className="mb-3 !p-4">
              <h2 className="text-[15px] font-semibold">头盔自查</h2>
              <p className="mt-1 mb-3 text-[13px] text-ink/60">
                出发前花 3 秒确认头盔和系带。照片只存本机，站长看不到，不扣分。
              </p>
              <Button variant="outline" className="w-full" onClick={() => setScreen("selfie")}>
                {checkedToday ? "今日已自查" : "今日自拍自查"}
              </Button>
            </Solid>

            <Solid className="!p-4">
              <h2 className="text-[15px] font-semibold">接单</h2>
              <p className="mt-1 mb-3 text-[13px] text-ink/60">
                安全模块静默记录，不打扰导航。
              </p>
              <Button variant="primary" className="w-full" onClick={() => flash("已开始接单（演示不启动原生定位）")}>
                开始接单
              </Button>
            </Solid>
          </section>
        )}

        {screen === "status" && (
          <section
            className="absolute inset-0 z-10 flex flex-col overflow-y-auto px-4 pb-28 pt-14 animate-fade-slide"
            aria-label="我的安全状态"
          >
            <div className="mb-3 flex min-h-[44px] items-center gap-2">
              <button
                onClick={() => setScreen("home")}
                className="grid h-11 w-11 place-items-center rounded-full text-white/80 hover:bg-white/10"
                aria-label="返回首页"
              >
                ‹
              </button>
              <h1 className="text-xl font-semibold text-white">我的安全状态</h1>
            </div>

            <div className="relative grid place-items-center py-2">
              <svg viewBox="0 0 200 120" className="h-[120px] w-[200px]" aria-hidden="true">
                <path
                  d="M20 110 A80 80 0 0 1 180 110"
                  fill="none"
                  stroke="rgba(32,41,41,.1)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  d="M20 110 A80 80 0 0 1 180 110"
                  fill="none"
                  stroke={
                    insufficient
                      ? "#8c9a99"
                      : level === "高风险"
                        ? "#b6483f"
                        : level === "注意"
                          ? "#c98a2e"
                          : "#4f8f6b"
                  }
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray="251"
                  strokeDashoffset={251 - (251 * (total ?? 0)) / 100}
                />
              </svg>
              <div className="absolute inset-x-0 top-[52px] text-center">
                <div className="text-3xl font-semibold tabular-nums">
                  {total == null ? "—" : Math.round(total)}
                </div>
                <div className={cn("mt-1 text-[13px] font-medium", style.text)}>{level}</div>
              </div>
            </div>
            <p className="mb-4 text-center text-sm text-white/75">
              {score?.detail?.level_note ?? "尚无评分"}
            </p>

            <Solid className="mb-3">
              <h2 className="mb-3 text-[15px] font-semibold">四维构成</h2>
              {dimensions.map((d) => (
                <div key={d.key} className="mb-3 last:mb-0">
                  <div className="mb-1.5 flex justify-between text-[13px]">
                    <span>{d.label}</span>
                    <span className="font-medium tabular-nums">
                      {d.value == null ? "—" : Math.round(d.value)} / {d.max}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-ink/8">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        pct(d.value, d.max) >= 80
                          ? "bg-[#4f8f6b]"
                          : pct(d.value, d.max) >= 55
                            ? "bg-[#c98a2e]"
                            : "bg-[#b6483f]",
                      )}
                      style={{ width: `${pct(d.value, d.max)}%` }}
                    />
                  </div>
                </div>
              ))}
            </Solid>

            <Solid className="mb-3">
              <button
                className="flex w-full items-center justify-between py-2.5 text-[15px] font-semibold"
                aria-expanded={detailOpen}
                onClick={() => setDetailOpen((v) => !v)}
              >
                <span>扣分明细</span>
                <span className={cn("transition-transform", detailOpen && "rotate-180")} aria-hidden="true">
                  ⌄
                </span>
              </button>
              {detailOpen && (
                <div className="mt-1">
                  {dimensions.every((d) => d.deducts.length === 0) && (
                    <p className="py-3 text-[13px] text-ink/55">今天没有扣分事件，保持住。</p>
                  )}
                  {dimensions.flatMap((d) =>
                    d.deducts.map((item, i) => (
                      <div
                        key={`${d.key}-${item.label}-${i}`}
                        className="flex items-center gap-3 border-b border-dashed border-ink/10 py-2.5 text-[13px] last:border-0"
                      >
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-focus/12 text-[11px]">
                          {d.label.slice(0, 2)}
                        </span>
                        <span>{item.label}</span>
                        <span
                          className={cn(
                            "ml-auto tabular-nums",
                            item.v === 0 ? "text-ink/50" : "font-medium text-[#9c2f27]",
                          )}
                        >
                          {item.v === 0 ? "仅提示" : `${item.v} 分`}
                        </span>
                      </div>
                    )),
                  )}

                  <h3 className="mt-4 mb-1 text-[13px] font-semibold text-ink/70">{recordDay} 的事件</h3>
                  {events.length === 0 && (
                    <p className="py-2 text-[13px] text-ink/55">今天还没有记录到事件。</p>
                  )}
                  {events.map((e) => (
                    <div key={e.event_id} className="border-b border-dashed border-ink/10 last:border-0">
                      <button
                        className="flex w-full items-center gap-2 py-2.5 text-left text-[13px]"
                        aria-expanded={openEvent === e.event_id}
                        onClick={() => setOpenEvent((v) => (v === e.event_id ? null : e.event_id))}
                      >
                        <span>{eventLabel(e.type)}</span>
                        <span className="text-ink/45">{shortTime(e.ts)}</span>
                        <span
                          className={cn(
                            "ml-auto rounded-full px-2 py-0.5 text-[11px]",
                            e.deduction > 0
                              ? "bg-[#fbe9e7] text-[#9c2f27]"
                              : "bg-[#eef0ee] text-ink/60",
                          )}
                        >
                          {e.status === "appealed"
                            ? "申诉中"
                            : e.deduction > 0
                              ? `-${e.deduction} 分`
                              : STATUS_LABEL[e.status] ?? e.status}
                        </span>
                      </button>
                      {openEvent === e.event_id && (
                        <div className="pb-3 text-[12px] leading-relaxed text-ink/65">
                          <div>置信度：{e.confidence}</div>
                          {e.speed_kmh != null && <div>GPS 速度：{e.speed_kmh} km/h</div>}
                          {e.lat != null && (
                            <div>
                              位置：{e.lat.toFixed(5)}, {e.lon?.toFixed(5)}
                            </div>
                          )}
                          {e.review_note && <div>复核说明：{e.review_note}</div>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Solid>

            <Solid className="mb-3">
              <h2 className="mb-2 text-[15px] font-semibold">建议</h2>
              <ul className="space-y-2 text-[13px] text-ink/75">
                {suggestions.map((s) => (
                  <li key={s} className="flex gap-2.5">
                    <span aria-hidden="true">·</span>
                    {s}
                  </li>
                ))}
              </ul>
            </Solid>

            <Button variant="outline" className="w-full" onClick={() => setScreen("appeal")}>
              对评分有疑问？申诉
            </Button>
          </section>
        )}

        {screen === "appeal" && (
          <section
            className="absolute inset-0 z-10 flex flex-col overflow-y-auto px-4 pb-28 pt-14 animate-fade-slide"
            aria-label="评分申诉"
          >
            <div className="mb-3 flex min-h-[44px] items-center gap-2">
              <button
                onClick={() => setScreen("status")}
                className="grid h-11 w-11 place-items-center rounded-full text-white/80 hover:bg-white/10"
                aria-label="返回安全状态"
              >
                ‹
              </button>
              <h1 className="text-xl font-semibold text-white">评分申诉</h1>
            </div>

            <Solid className="mb-3">
              <h2 className="mb-3 text-[15px] font-semibold">选择要申诉的事件</h2>
              {appealableEvents.length === 0 ? (
                <p className="text-[13px] text-ink/60">
                  暂时没有可申诉的扣分事件。低置信度事件本来就不扣分。
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="appeal-event" className="block text-sm font-medium text-ink/90">
                      事件
                    </label>
                    <select
                      id="appeal-event"
                      value={appealEventId}
                      onChange={(e) => setAppealEventId(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-white px-3 text-ink"
                    >
                      <option value="">请选择事件</option>
                      {appealableEvents.map((e) => (
                        <option key={e.event_id} value={e.event_id}>
                          {eventLabel(e.type)} · {shortTime(e.ts)} · -{e.deduction} 分
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="appeal-reason" className="block text-sm font-medium text-ink/90">
                      原因
                    </label>
                    <select
                      id="appeal-reason"
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-white px-3 text-ink"
                    >
                      <option>事件误判</option>
                      <option>数据错误</option>
                      <option>特殊情况（如道路施工）</option>
                    </select>
                  </div>
                  <Input
                    label="说明"
                    value={appealNote}
                    onChange={(e) => setAppealNote(e.target.value)}
                    placeholder="简单描述当时情况"
                  />
                </div>
              )}
              <Button
                variant="primary"
                className="mt-4 w-full"
                onClick={handleAppeal}
                disabled={appealableEvents.length === 0}
              >
                提交申诉
              </Button>
            </Solid>

            <Solid>
              <h2 className="mb-2 text-[15px] font-semibold">我的申诉</h2>
              {appeals.length === 0 && (
                <p className="py-2 text-[13px] text-ink/55">还没有提交过申诉。</p>
              )}
              {appeals.map((a) => (
                <div
                  key={a.appeal_id}
                  className="flex items-center gap-2 border-b border-ink/8 py-3 last:border-0"
                >
                  <div className="flex-1 text-[13px]">
                    {eventLabel(a.label ?? "")} · {shortTime(a.ts)}
                    <div className="text-[11px] text-ink/45">
                      {a.reason}
                      {a.note ? ` · ${a.note}` : ""}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium",
                      a.status === "approved"
                        ? "bg-[#e8f2ec] text-[#2f6b4a]"
                        : a.status === "rejected"
                          ? "bg-[#eef0ee] text-ink/60"
                          : "bg-[#fdf0dd] text-[#8a5a12]",
                    )}
                  >
                    {a.status === "approved"
                      ? "已通过 · 分数已回滚"
                      : a.status === "rejected"
                        ? "已驳回"
                        : "待复核"}
                  </span>
                </div>
              ))}
            </Solid>
          </section>
        )}

        {screen === "selfie" && (
          <section
            className="absolute inset-0 z-10 flex flex-col overflow-y-auto px-4 pb-28 pt-14 animate-fade-slide"
            aria-label="头盔自查"
          >
            <div className="mb-3 flex min-h-[44px] items-center gap-2">
              <button
                onClick={() => setScreen("home")}
                className="grid h-11 w-11 place-items-center rounded-full text-white/80 hover:bg-white/10"
                aria-label="返回首页"
              >
                ‹
              </button>
              <h1 className="text-xl font-semibold text-white">今日头盔自查</h1>
            </div>
            <Solid>
              <div className="mb-3 grid h-[180px] w-full place-items-center overflow-hidden rounded-2xl border border-dashed border-ink/20 bg-[#eceae3] text-center text-[13px] text-ink/45">
                {checkedToday ? (
                  <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#cfd8d2] to-[#a9bdb4] text-center text-white">
                    已记录今日自查
                    <br />
                    连续打卡 {streak} 天
                  </div>
                ) : (
                  <div>
                    前置摄像头预览
                    <br />
                    <span className="text-xs">演示版不调用相机，只提交自查标记</span>
                  </div>
                )}
              </div>
              <p className="mb-3 text-[13px] text-ink/60">
                请确认：头盔戴好、系带扣紧。照片只存本机，可随时删除，不上传、站长看不到、不扣分；
                本演示不上传任何照片，只记录「今天自查过」这一个标记。
              </p>
              <Button variant="primary" className="w-full" onClick={handleHelmet}>
                {checkedToday ? "再记一次" : "确认自查"}
              </Button>
              <Button variant="outline" className="mt-2 w-full" onClick={() => setScreen("home")}>
                今天不再提示
              </Button>
              <p className="mt-3 text-[11px] text-ink/45">
                连续打卡 7 天点亮「安全习惯」徽章，不计入 100 分总分。
              </p>
            </Solid>
          </section>
        )}

        {screen !== "login" && (
          <Dock items={DOCK} active={screen} onChange={(id) => setScreen(id as Screen)} placement="bottom" tone="dark" />
        )}
      </div>
    </div>
  );
}
