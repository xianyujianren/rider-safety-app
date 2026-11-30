"use client";

import { useEffect } from "react";

export interface MenuItem {
  label: string;
  hint?: string;
  onSelect: () => void;
}

/**
 * 短菜单（tinted，28px 圆角）。
 * - Esc 关闭，点遮罩关闭
 * - 锚定到触发按钮的 rect，超出视口时夹住
 */
export function Menu({
  open,
  onClose,
  title,
  items,
  anchorRect,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  items: MenuItem[];
  anchorRect?: DOMRect | null;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const style: React.CSSProperties = anchorRect
    ? {
        top: Math.max(12, anchorRect.bottom + 8),
        left: Math.max(12, Math.min(window.innerWidth - 260, anchorRect.right - 260)),
      }
    : { top: 80, left: "50%", transform: "translateX(-50%)" };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div
        role="menu"
        aria-label={title}
        className="lg-tinted fixed z-50 min-w-[240px] rounded-[28px] p-2 animate-fade-slide"
        style={style}
      >
        <div className="px-3 pt-2 pb-1 text-[11px] uppercase tracking-wider text-[#202929]/50">
          {title}
        </div>
        {items.map((it) => (
          <button
            key={it.label}
            role="menuitem"
            className="w-full text-left min-h-[44px] px-3 rounded-2xl text-sm font-medium text-[#202929] hover:bg-[#557b79]/12 flex items-center gap-2"
            onClick={() => {
              it.onSelect();
              onClose();
            }}
          >
            {it.label}
            {it.hint && <span className="ml-auto text-[11px] text-[#202929]/45">{it.hint}</span>}
          </button>
        ))}
      </div>
    </>
  );
}
