/**
 * 开屏页：选身份 → 该端的登录页 → 主界面。
 * 全部静态，没有 fetch —— 整套系统的分数都在浏览器/手机本地算。
 */

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const entries = [
  {
    href: "/rider",
    tag: "骑手端",
    title: "我今天安全吗",
    desc: "看今天的安全分、扣分依据，不服就申诉。",
    cta: "以骑手身份进入",
    accent: "#b6483f",
  },
  {
    href: "/station",
    tag: "站长端",
    title: "这周该找谁聊",
    desc: "站点总览、高风险名单、申诉复核与干预记录。",
    cta: "以站长身份进入",
    accent: "#557b79",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-14">
        <header className="animate-fade-slide">
          <div className="flex items-center gap-3">
            <span
              className="grid h-11 w-11 place-items-center rounded-2xl text-[16px] font-semibold text-paper"
              style={{ background: "#1f3a3f" }}
              aria-hidden
            >
              安
            </span>
            <div>
              <p className="text-[13px] tracking-[0.18em] text-ink/50">SAFE RIDE</p>
              <h1 className="mt-0.5 text-[26px] font-semibold leading-tight md:text-[32px]">
                安骑链 SafeRide
              </h1>
            </div>
          </div>
          <p className="mt-6 text-[17px] font-medium text-ink/80">先选身份，再登录。</p>
        </header>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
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
                  className="text-[15px] text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-ink/60"
                  aria-hidden
                >
                  →
                </span>
              </div>
              <h2 className="mt-5 text-[22px] font-semibold">{e.title}</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-ink/65">{e.desc}</p>
              <span className="mt-6 text-[14px] font-medium" style={{ color: e.accent }}>
                {e.cta}
              </span>
            </a>
          ))}
        </div>

        <footer className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-ink/45">
          <span>演示账号 13800000000 · 验证码 1234</span>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href="https://github.com/xianyujianren/rider-safety-app/releases/tag/v1.0.0"
          >
            Android App
          </a>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href={`${BASE}/demo/index.html`}
          >
            演示稿
          </a>
          <a
            className="underline decoration-ink/20 underline-offset-4 hover:text-ink/70"
            href="https://github.com/xianyujianren/rider-safety-app"
          >
            源码
          </a>
        </footer>
      </div>
    </main>
  );
}
