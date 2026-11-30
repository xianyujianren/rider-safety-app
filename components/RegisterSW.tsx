"use client";

import { useEffect } from "react";

/** 注册 Service Worker：让「添加到主屏幕」可用（PWA 安装条件之一）。 */
export function RegisterSW() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    const id = window.setTimeout(() => {
      navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/sw.js`).catch(() => {
        /* 注册失败不影响页面使用 */
      });
    }, 1200);
    return () => window.clearTimeout(id);
  }, []);
  return null;
}
