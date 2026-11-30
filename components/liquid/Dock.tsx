"use client";

import { cn } from "@/lib/utils";

export interface DockItem {
  id: string;
  label: string;
  glyph: string;
}

/** 底部/顶部胶囊导航。44px 命中区 + aria-current */
export function Dock({
  items,
  active,
  onChange,
  placement = "bottom",
  tone = "glass",
}: {
  items: DockItem[];
  active: string;
  onChange: (id: string) => void;
  placement?: "top" | "bottom";
  /** glass = 浅色玻璃（用在深色场景上）；dark = 深色药丸（用在白色内容卡上方，保证白字可读） */
  tone?: "glass" | "dark";
}) {
  return (
    // 定位交给外层普通 div：.lg-surface 自带 position: relative，
    // 直接写在 nav 上的 absolute/fixed 会被它覆盖（之前导航跑到手机外框顶部就是这个原因）。
    <div
      className={cn(
        "z-30 flex justify-center",
        placement === "bottom" ? "absolute inset-x-0 bottom-4 px-3" : "sticky top-4 px-4",
      )}
    >
      <nav
        className={cn(
          "flex w-max max-w-full items-center gap-1 rounded-full px-2 py-1.5",
          tone === "dark"
            ? "border border-white/12 bg-[#12282c]/80 shadow-[0_10px_30px_rgba(19,37,41,0.35)] backdrop-blur-xl"
            : "lg-surface",
        )}
        aria-label="主导航"
      >
        {items.map((it) => (
          <button
            key={it.id}
            onClick={() => onChange(it.id)}
            aria-current={active === it.id ? "page" : "false"}
            className={cn(
              "inline-flex min-h-[44px] min-w-[56px] items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
              active === it.id
                ? tone === "dark"
                  ? "bg-white/18 text-white"
                  : "bg-white/20 text-white"
                : "text-white/80 hover:bg-white/10 hover:text-white",
            )}
          >
            <span aria-hidden="true">{it.glyph}</span>
            {it.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
