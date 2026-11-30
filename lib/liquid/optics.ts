/**
 * 圆角矩形位移贴图：中心平坦，边缘 t² 弯曲。
 *
 * R 通道 = X 方向位移，G 通道 = Y 方向位移，128 = 无位移。
 * 边缘越靠外（t 越接近 1）法线方向位移越大，模拟 Snell 折射在
 * 厚玻璃圆角处被"拉"出去的视觉效果；中心区域 t≈0 保持平坦，
 * 这样卡片中间的文字/背景不会被扭曲。
 */
export function buildDisplacementMap(size = 512): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.42;
  const rim = size * 0.12;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = Math.max(Math.abs(x - cx) - (r - rim), 0);
      const dy = Math.max(Math.abs(y - cy) - (r - rim), 0);
      const dist = Math.hypot(dx, dy) - (r - rim);
      const t = Math.max(0, Math.min(1, 1 - Math.max(0, dist) / rim));
      const len = Math.hypot(cx - x, cy - y) || 1;
      const nx = (cx - x) / len;
      const ny = (cy - y) / len;
      const amp = t * t * 127;
      d[i] = 128 + nx * amp;
      d[i + 1] = 128 + ny * amp;
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
