/**
 * 入口页：给「把链接发给别人」用的。三张卡片分别进两个端。
 * 全部静态，没有 fetch —— 这版整套系统的分数都在浏览器里算。
 */
import Link from "next/link";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const entries = [
  {
    href: "/rider",
    tag: "骑手端",
    title: "我今天安全吗",
    desc: "安全状态卡片、四维拆解、扣分明细、申诉、头盔自查。手机浏览器可「添加到主屏幕」。",
    bullets: ["50 高风险 · 王*", "扣分看得见来源", "申诉通过后分数回滚"],
    cta: "以骑手身份进入",
    accent: "#b6483f",
  },
  {
    href: "/station",
    tag: "站长端",
    title: "这周该找谁聊",
    desc: "站点总览、等级分布、高风险名单、骑手画像与雷达图、申诉复核、干预记录与 7 天效果。",
    bullets: ["中心城 5 人 / 高新 5 人", "点「通过」扣分立即回滚", "干预时间线"],
    cta: "以站长身份进入",
    accent: "#557b79",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
        <header className="animate-fade-slide">
          <div className="flex items-center gap-3">
            <span
              className="grid h-10 w-10 place-items-center rounded-2xl text-[15px] font-semibold text-paper"
              style={{ background: "#1f3a3f" }}
              aria-hidden
            >
              安
            </span>
            <div>
              <p className="text-[13px] tracking-[0.18em] text-ink/50">SAFE RIDE · 安全画像</p>
              <h1 className="mt-1 text-[28px] font-semibold leading-tight md:text-[34px]">
                骑手安全状态评估
              </h1>
            </div>
          </div>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-ink/70">
            用四维评分把「骑得稳不稳」变成骑手看得懂、站长能行动的数字。
            <span className="text-ink">不扣款、不排名惩罚、不公开曝光</span>
            ——评分只用于提醒与关怀。
          </p>
          <p className="mt-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full bg-ink/6 px-4 py-2 text-[13px] text-ink/60">
            <span>演示数据 10 名骑手 · 405 条事件</span>
            <span aria-hidden>·</span>
            <span>分数在本机计算，无需联网</span>
            <span aria-hidden>·</span>
            <span>数据只存在这台设备</span>
          </p>
        </header>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {entries.map((e, i) => (
            <a
              key={e.href}
              href={`${BASE}${e.href}/index.html`}
              className="group flex flex-col rounded-[24px] border border-ink/8 bg-[#fcfcfa] p-6 transition hover:-translate-y-0.5 hover:border-ink/16 hover:shadow-[0_18px_40px_rgba(19,37,41,0.10)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              style={{ animation: `fadeSlide 420ms ease-out ${120 + i * 90}ms both` }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="rounded-full px-3 py-1 text-[12px] font-medium"
                  style={{ background: `${e.accent}1a`, color: e.accent }}
                >
                  {e.tag}
                </span>
                <span
                  className="text-[13px] text-ink/35 transition group-hover:text-ink/60"
                  aria-hidden
                >
                  →
                </span>
              </div>
              <h2 className="mt-4 text-[22px] font-semibold">{e.title}</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-ink/65">{e.desc}</p>
              <ul className="mt-4 space-y-1.5 text-[13px] text-ink/60">
                {e.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink/30" aria-hidden />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <span className="mt-5 text-[14px] font-medium" style={{ color: e.accent }}>
                {e.cta}
              </span>
            </a>
          ))}
        </div>

        <p className="mt-8 text-[13px] leading-relaxed text-ink/55">
          以上两个入口是重做后的界面母版（可点、可切屏，数据为演示快照）。
          另有一版把评分引擎装进前端的工程实现：
          <Link className="mx-1 underline decoration-ink/20 underline-offset-4 hover:text-ink" href={`${BASE}/app/rider/index.html`}>
            骑手端
          </Link>
          ·
          <Link className="mx-1 underline decoration-ink/20 underline-offset-4 hover:text-ink" href={`${BASE}/app/station/index.html`}>
            站长端
          </Link>
          ——分数在本地按同一套规则实时计算，申诉通过会真的回滚。
        </p>

        <footer className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-ink/45">
          <span>演示账号：13800000000 / 1234（已预填）</span>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href="https://github.com/xianyujianren/rider-safety-app/releases/tag/v1.0.0"
          >
            Android App 下载
          </a>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href="https://github.com/xianyujianren/rider-safety-app"
          >
            源码
          </a>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href={`${BASE}/demo/index.html`}
          >
            演示稿（答辩用，19 屏）
          </a>
          <span className="w-full text-ink/35 md:w-auto">
            课程小组作业 · 演示原型，非生产系统
          </span>
        </footer>
      </div>
    </main>
  );
}
