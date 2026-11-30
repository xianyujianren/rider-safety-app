/**
 * 场景底层：等高线 + 网格 + 颗粒。
 * 纯装饰，aria-hidden，不参与命中测试。
 */
export function Scene({ dense = false }: { dense?: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden lg-scene" aria-hidden="true">
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full opacity-55"
      >
        <g fill="none" stroke="rgba(228,239,235,.35)" strokeWidth="1">
          <path d="M-100 620 C 200 560, 420 700, 720 640 S 1200 520, 1560 600" />
          <path d="M-100 660 C 200 600, 420 740, 720 680 S 1200 560, 1560 640" />
          <path d="M-100 700 C 200 640, 420 780, 720 720 S 1200 600, 1560 680" />
          <path d="M-100 740 C 200 680, 420 820, 720 760 S 1200 640, 1560 720" />
        </g>
        <g stroke="rgba(228,239,235,.18)" strokeWidth="1">
          <path d="M0 180 H1440 M0 300 H1440 M0 420 H1440" />
          <path d="M240 0 V900 M520 0 V900 M800 0 V900 M1080 0 V900 M1360 0 V900" />
        </g>
        {dense && (
          <g fill="rgba(228,239,235,.5)">
            <circle cx="1080" cy="240" r="3" />
            <circle cx="1160" cy="300" r="2" />
            <circle cx="320" cy="360" r="2" />
          </g>
        )}
      </svg>
      <div
        className="absolute inset-0 opacity-[0.06] pointer-events-none"
        style={{
          backgroundImage: "radial-gradient(#fff 1px, transparent 1px)",
          backgroundSize: "3px 3px",
        }}
      />
    </div>
  );
}
