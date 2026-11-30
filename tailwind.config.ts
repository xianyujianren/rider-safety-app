import type { Config } from "tailwindcss";

/**
 * Tailwind 3 的 `/N` 颜色透明度修饰符走 theme.opacity 比例尺，
 * 默认只有 0/5/10/…/100。文档里用到了 /6 /8 /12 /18 这类值，
 * 这里把 0–100 全量补齐，保证 `bg-ink/8`、`border-ink/12` 都能生成。
 */
const opacityScale = Object.fromEntries(
  Array.from({ length: 101 }, (_, i) => [i, (i / 100).toString()])
);

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { paper: "#f3f2ed", ink: "#202929", focus: "#557b79" },
      opacity: opacityScale,
      keyframes: {
        fadeSlide: {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: { "fade-slide": "fadeSlide 250ms ease-out" },
    },
  },
  plugins: [],
} satisfies Config;
