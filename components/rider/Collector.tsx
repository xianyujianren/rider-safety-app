"use client";

/**
 * 真机采集页：用浏览器真实的 DeviceMotion + Geolocation 采集骑行数据，
 * 端侧只做「粗筛」——够可能的候选才上传，判定与定分全部在后端复核。
 *
 * 采集范围（与 docs/scoring.md 一致）：
 *   急刹 harsh_brake   —— 线性加速度峰值 > 3.3 m/s² 持续 ≥ 0.4 s，且 2 秒内 GPS 降速 ≥ 5 km/h
 *   超速 speeding      —— 最近 5 个有效点里 ≥ 4 个 > 25 km/h，且窗口跨度 ≥ 3 s
 *   其它类型（机动车道 / 人行道 / 玩手机 / 逆行）需要 OSM 路网匹配或屏幕交互，原生端才能稳定采，
 *   本页不伪造，页面上明确标出「本页未采集」。
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/liquid/Button";
import { Input } from "@/components/liquid/Input";
import { OpticFilter } from "@/components/liquid/OpticFilter";
import { Scene } from "@/components/liquid/Scene";
import { Solid } from "@/components/liquid/Solid";
import { API_BASE, ApiError, login as apiLogin } from "@/lib/api";
import { cn } from "@/lib/utils";

type Pt = { t: number; lat: number; lon: number; spd: number; acc: number; hdg: number | null };

type Candidate = {
  event_id: string;
  rider_id: string;
  type: string;
  ts: string;
  lat: number | null;
  lon: number | null;
  speed_kmh: number | null;
  heading: number | null;
  accuracy: number | null;
  raw_json: Record<string, unknown>;
};

const BRAKE_ACCEL = 3.3;      // m/s²
const BRAKE_SUSTAIN_MS = 400; // 持续多久算一次冲击
const BRAKE_DROP_KMH = 5;     // 2 秒内至少要降这么多
const BRAKE_WINDOW_MS = 2000;
const SPEED_LIMIT = 25;
const SPEED_WINDOW = 5;
const COOLDOWN_MS = 60_000;   // 同类事件冷却，合并减速带
const UPLOAD_EVERY_MS = 15_000;

const iso = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

function haversine(a: Pt, b: Pt) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function Collector() {
  const [riderId, setRiderId] = useState<string>("");
  const [phone, setPhone] = useState("13800000000");
  const [code, setCode] = useState("1234");
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [live, setLive] = useState({ spd: 0, acc: 0, pts: 0, dist: 0, accel: 0 });
  const [queue, setQueue] = useState<Candidate[]>([]);
  const [uploaded, setUploaded] = useState(0);
  const [sensorOk, setSensorOk] = useState<{ motion: boolean; geo: boolean }>({ motion: false, geo: false });
  const [trace, setTrace] = useState<number[]>([]);
  const [log, setLog] = useState<string[]>([]);

  const pts = useRef<Pt[]>([]);
  const queueRef = useRef<Candidate[]>([]);
  const accel = useRef({ peak: 0, since: 0, triggerAt: 0, triggerSpd: 0, waiting: false, lastDrop: 0 });
  const cooldown = useRef<Record<string, number>>({});
  const watchId = useRef<number | null>(null);
  const timer = useRef<number | null>(null);
  const trip = useRef<{ start: number; dist: number } | null>(null);
  const geoErr = useRef(0);

  const push = useCallback((line: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString("zh-CN", { hour12: false })}　${line}`, ...prev].slice(0, 8));
  }, []);

  const emit = useCallback((cand: Omit<Candidate, "event_id" | "rider_id" | "ts"> & { ts?: string }) => {
    if (!riderId) return;
    const now = Date.now();
    const cd = cooldown.current[cand.type] ?? 0;
    if (now - cd < COOLDOWN_MS) return;
    cooldown.current[cand.type] = now;
    const ev: Candidate = {
      event_id: `ev_web_${now}_${Math.random().toString(36).slice(2, 7)}`,
      rider_id: riderId,
      type: cand.type,
      ts: cand.ts ?? iso(now),
      lat: cand.lat,
      lon: cand.lon,
      speed_kmh: cand.speed_kmh,
      heading: cand.heading,
      accuracy: cand.accuracy,
      raw_json: { ...cand.raw_json, source: "web-sensor" },
    };
    queueRef.current = [...queueRef.current, ev];
    setQueue(queueRef.current);
    push(`候选事件 ${cand.type} 已入队（待上传复核）`);
  }, [riderId, push]);

  const flush = useCallback(async () => {
    const batch = queueRef.current;
    if (!batch.length || !riderId) return;
    try {
      const res = await fetch(`${API_BASE}/api/events/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: batch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? "上传失败");
      queueRef.current = [];
      setQueue([]);
      setUploaded((n) => n + Number(data.accepted ?? 0) + Number(data.duplicated ?? 0));
      push(`已上传 ${data.accepted ?? 0} 条（重复 ${data.duplicated ?? 0}）→ 后端复核中`);
    } catch (err) {
      const text = err instanceof Error ? err.message : "上传失败";
      push(`上传失败：${text}（数据仍在本机队列）`);
    }
  }, [riderId, push]);

  // ---- 定位 ----
  useEffect(() => {
    if (!running) return;
    if (!("geolocation" in navigator)) {
      push("这台设备没有定位能力，速度与位置采不到");
      return;
    }
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const c = pos.coords;
        const prev = pts.current[pts.current.length - 1];
        let spd = c.speed != null && !Number.isNaN(c.speed) ? c.speed * 3.6 : NaN;
        let dist = 0;
        if (prev) dist = haversine(prev, { ...prev, lat: c.latitude, lon: c.longitude });
        if (Number.isNaN(spd) && prev) spd = (dist / Math.max(now - prev.t, 1)) * 3600;
        const pt: Pt = {
          t: now,
          lat: c.latitude,
          lon: c.longitude,
          spd: Number.isFinite(spd) ? spd : 0,
          acc: c.accuracy ?? 999,
          hdg: c.heading != null && !Number.isNaN(c.heading) ? c.heading : null,
        };
        pts.current = [...pts.current, pt].slice(-60);
        if (trip.current) trip.current.dist += dist;
        setSensorOk((s) => ({ ...s, geo: true }));
        setLive({
          spd: pt.spd,
          acc: pt.acc,
          pts: pts.current.length,
          dist: trip.current?.dist ?? 0,
          accel: accel.current.peak,
        });
        setTrace((prevTrace) => [...prevTrace, Math.min(pt.spd, 45)].slice(-48));

        // 急刹：冲击之后 2 秒内是否真的降速
        const a = accel.current;
        if (a.waiting && a.triggerSpd - pt.spd >= BRAKE_DROP_KMH && now - a.triggerAt <= BRAKE_WINDOW_MS) {
          a.waiting = false;
          a.lastDrop = a.triggerSpd - pt.spd;
          emit({
            type: "harsh_brake",
            lat: pt.lat,
            lon: pt.lon,
            speed_kmh: pt.spd,
            heading: pt.hdg,
            accuracy: pt.acc,
            raw_json: { peak_accel: Number(a.peak.toFixed(2)), gps_drop_kmh: Number(a.lastDrop.toFixed(1)) },
          });
        } else if (a.waiting && now - a.triggerAt > BRAKE_WINDOW_MS) {
          a.waiting = false; // 没降速 → 当颠簸，不上报（后端也会再判一次）
        }

        // 超速：最近 5 个有效点中 ≥4 个 > 25 且跨度 ≥3 秒
        const valid = pts.current.filter((p) => p.acc <= 30).slice(-SPEED_WINDOW);
        if (valid.length >= SPEED_WINDOW && valid[valid.length - 1].t - valid[0].t >= 3000) {
          const fast = valid.filter((p) => p.spd > SPEED_LIMIT).length;
          if (fast >= 4) {
            const avg = valid.reduce((s, p) => s + p.spd, 0) / valid.length;
            emit({
              type: "speeding",
              lat: pt.lat,
              lon: pt.lon,
              speed_kmh: avg,
              heading: pt.hdg,
              accuracy: pt.acc,
              raw_json: { avg_speed: Number(avg.toFixed(1)), points: valid.length },
            });
          }
        }
      },
      (err) => {
        geoErr.current += 1;
        if (geoErr.current === 1) {
          push(`定位暂不可用（${err.message || "等待卫星/网络定位"}）：需要 HTTPS 或 localhost，并允许定位权限`);
        } else if (geoErr.current % 20 === 0) {
          push(`定位仍不可用，已重试 ${geoErr.current} 次`);
        }
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    );
    return () => {
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    };
  }, [running, emit, push]);

  // ---- 加速度 ----
  useEffect(() => {
    if (!running) return;
    const onMotion = (e: DeviceMotionEvent) => {
      const lin = e.acceleration;
      let mag = 0;
      if (lin && lin.x != null && lin.y != null && lin.z != null) {
        mag = Math.hypot(lin.x, lin.y, lin.z);
      } else if (e.accelerationIncludingGravity) {
        const g = e.accelerationIncludingGravity;
        if (g.x != null && g.y != null && g.z != null) {
          mag = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
        }
      }
      setSensorOk((s) => (s.motion ? s : { ...s, motion: true }));
      const a = accel.current;
      const now = Date.now();
      if (mag >= BRAKE_ACCEL) {
        if (!a.since) a.since = now;
        a.peak = Math.max(a.peak, mag);
        if (now - a.since >= BRAKE_SUSTAIN_MS && !a.waiting) {
          a.waiting = true;
          a.triggerAt = now;
          a.triggerSpd = pts.current[pts.current.length - 1]?.spd ?? 0;
          push(`冲击判定：峰值 ${mag.toFixed(1)} m/s²，等 2 秒看是否真降速`);
        }
      } else {
        a.since = 0;
        a.peak = Math.max(0, a.peak * 0.92);
      }
      setLive((l) => ({ ...l, accel: a.peak }));
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [running, push]);

  // ---- 定时上传 ----
  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(() => { void flush(); }, UPLOAD_EVERY_MS);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [running, flush]);

  const start = async () => {
    setMsg(null);
    if (!riderId) {
      setMsg("先登录再开始采集");
      return;
    }
    if (typeof DeviceMotionEvent !== "undefined" &&
        typeof (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === "function") {
      try {
        const r = await (DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
        if (r !== "granted") push("运动传感器未授权（iOS 需在弹窗里点“允许”）：定位仍可估速，但急刹要靠它");
      } catch {
        push("运动传感器授权失败，急刹检测不可用");
      }
    }
    pts.current = [];
    geoErr.current = 0;
    trip.current = { start: Date.now(), dist: 0 };
    setRunning(true);
    push("开始记录：静默采集，不弹窗、不响、不覆盖导航");
  };

  const stop = async () => {
    setRunning(false);
    await flush();
    const t = trip.current;
    if (t && riderId) {
      try {
        await fetch(`${API_BASE}/api/trips/batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            trips: [{
              trip_id: `trip_web_${t.start}`,
              rider_id: riderId,
              start_ts: iso(t.start),
              end_ts: iso(Date.now()),
              distance_m: Math.round(t.dist),
            }],
          }),
        });
        push(`本次骑行已记录：${(t.dist / 1000).toFixed(2)} km`);
      } catch {
        push("骑行记录上传失败");
      }
    }
    trip.current = null;
  };

  const doLogin = async () => {
    try {
      const r = await apiLogin(phone, code);
      setRiderId(r.rider_id);
      setMsg(`已登录：${r.name}（${r.station_id}）`);
      push(`登录成功 ${r.rider_id}`);
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "登录失败：后端没起来？");
    }
  };

  return (
    <div className="relative min-h-screen bg-paper text-ink">
      <OpticFilter />
      <div className="pointer-events-none absolute inset-0 opacity-60">
        <Scene dense />
      </div>
      <main className="relative mx-auto w-full max-w-2xl px-5 py-8">
        <header className="mb-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-ink/40">真机采集 · 端侧粗筛</p>
          <h1 className="mt-2 text-2xl font-semibold">手机采集页</h1>
          <p className="mt-2 text-sm leading-6 text-ink/60">
            用手机浏览器的真实传感器采集：定位 + 加速度。端侧只挑「可能的事件」上传，判定与扣分在后端复核。
            手机浏览器需要 HTTPS 才能读传感器，本机调试用 localhost 即可。
          </p>
        </header>

        <Solid className="mb-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="手机号" value={phone} onChange={(e) => setPhone(e.target.value)} hint="演示账号 13800000000" />
            <Input label="验证码" value={code} onChange={(e) => setCode(e.target.value)} hint="固定 1234" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={doLogin} variant="outline" size="sm">登录（换取 rider_id）</Button>
            {running ? (
              <Button onClick={stop} size="sm" variant="primary">结束并上传</Button>
            ) : (
              <Button onClick={start} size="sm" variant="primary">开始记录</Button>
            )}
            <Button variant="outline" size="sm" onClick={() => { void flush(); }}>手动上传队列</Button>
          </div>
          {msg && <p className="mt-3 text-xs text-ink/60">{msg}</p>}
          <p className="mt-2 text-xs text-ink/40">
            传感器状态：定位 {sensorOk.geo ? "已就绪" : "未就绪"}　/　加速度 {sensorOk.motion ? "已就绪" : "未就绪"}
            　｜　rider_id {riderId || "未登录"}
          </p>
        </Solid>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { k: "速度", v: `${live.spd.toFixed(1)}`, u: "km/h" },
            { k: "定位精度", v: `${Math.round(live.acc)}`, u: "m" },
            { k: "冲击峰值", v: live.accel.toFixed(1), u: "m/s²" },
            { k: "本次里程", v: (live.dist / 1000).toFixed(2), u: "km" },
          ].map((it) => (
            <Solid key={it.k} className="p-4">
              <p className="text-[11px] text-ink/50">{it.k}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {it.v}
                <span className="ml-1 text-xs font-normal text-ink/40">{it.u}</span>
              </p>
            </Solid>
          ))}
        </div>

        <Solid className="mb-4 p-5">
          <p className="text-sm font-medium">速度曲线（近 48 个采样点）</p>
          <svg viewBox="0 0 480 90" preserveAspectRatio="none" className="mt-3 h-[90px] w-full">
            <line x1="0" y1={90 - (SPEED_LIMIT / 45) * 90} x2="480" y2={90 - (SPEED_LIMIT / 45) * 90}
                  stroke="#c98a2e" strokeWidth="1" strokeDasharray="4 4" />
            <polyline
              fill="none"
              stroke="#1f3a3f"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              points={trace.map((v, i) => `${(i / Math.max(trace.length - 1, 1)) * 480},${90 - (v / 45) * 90}`).join(" ")}
            />
          </svg>
          <p className="mt-1 text-[11px] text-ink/40">橙色虚线 = 25 km/h（GB 17761—2024 最高设计车速）</p>
        </Solid>

        <Solid className="mb-4 p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">候选事件队列</p>
            <p className="text-xs text-ink/50">待上传 {queue.length} · 已上传 {uploaded}</p>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {queue.length === 0 && <li className="text-ink/40">暂无：满 3.3 m/s² 且真降速，或连续 5 点超 25 km/h 才会入队。</li>}
            {queue.map((q) => (
              <li key={q.event_id} className="flex items-center justify-between rounded-xl border border-ink/8 px-3 py-2">
                <span>{q.type === "harsh_brake" ? "急刹" : q.type === "speeding" ? "超速" : q.type}</span>
                <span className="text-xs text-ink/50">
                  {String(q.raw_json.gps_drop_kmh ?? q.raw_json.avg_speed ?? "")} · {q.ts.slice(11)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-5 text-ink/40">
            本页未采集：机动车道 / 人行道（需 OSM 路网匹配）、玩手机（需屏幕交互事件）、逆行 / 闯红灯（本版本按设计不自动判定）。
          </p>
        </Solid>

        <Solid className="p-5">
          <p className="text-sm font-medium">采集日志</p>
          <ul className="mt-2 space-y-1 text-xs text-ink/55">
            {log.length === 0 && <li>等待开始…</li>}
            {log.map((l, i) => <li key={i} className={cn(i === 0 && "text-ink/80")}>{l}</li>)}
          </ul>
        </Solid>
      </main>
    </div>
  );
}
