"use client";

import { useEffect, useState } from "react";
import { buildDisplacementMap } from "@/lib/liquid/optics";

/**
 * 注入全局 SVG 滤镜 `#lg-refract`。
 * `.lg-surface` 通过 `@supports (backdrop-filter: url(#lg-refract))` 检测后启用，
 * 因此不支持该特性的浏览器会自动退回普通 blur，不会白屏。
 *
 * 注意：滤镜只作用于 backdrop-filter（背景层），前景 DOM 文字始终由浏览器
 * 正常栅格化，所以文字保持锐利。
 */
export function OpticFilter() {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl(buildDisplacementMap(512));
  }, []);

  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter
          id="lg-refract"
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          {url && <feImage href={url} result="map" preserveAspectRatio="none" />}
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale="12"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
