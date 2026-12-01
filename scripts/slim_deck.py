"""把演示稿里的 base64 媒体抽成独立文件并去重，生成 index-lite.html。

用法: python slim_deck.py <目录含 index.html> [输出名]
产物: <输出名>(默认 index-lite.html) + media/ 目录
"""
import base64
import hashlib
import io
import os
import re
import sys

import PIL.Image as Image

SRC_DIR = sys.argv[1] if len(sys.argv) > 1 else "."
OUT_NAME = sys.argv[2] if len(sys.argv) > 2 else "index-lite.html"
MEDIA_DIR = os.path.join(SRC_DIR, "media")
SRC = os.path.join(SRC_DIR, "index.html")

EXT = {"image/webp": ".webp", "image/png": ".png", "image/jpeg": ".jpg", "video/mp4": ".mp4"}


def shrink_webp(raw: bytes, max_w: int = 1280, quality: int = 68) -> bytes:
    try:
        im = Image.open(io.BytesIO(raw))
    except Exception:
        return raw
    if im.width <= max_w:
        return raw
    ratio = max_w / im.width
    im = im.convert("RGB").resize((max_w, int(im.height * ratio)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=quality, method=5)
    out = buf.getvalue()
    return out if len(out) < len(raw) else raw


def main() -> None:
    html = open(SRC, encoding="utf-8").read()
    os.makedirs(MEDIA_DIR, exist_ok=True)

    seen = {}
    stats = {"raw": 0, "written": 0, "dedup": 0}
    pattern = re.compile(r'data:(image/[a-z]+|video/[a-z0-9]+);base64,([A-Za-z0-9+/=]+)')

    def repl(match: "re.Match[str]") -> str:
        mime, b64 = match.group(1), match.group(2)
        raw = base64.b64decode(b64)
        stats["raw"] += len(raw)
        if mime == "image/webp":
            raw = shrink_webp(raw)
        digest = hashlib.sha1(raw).hexdigest()[:12]
        name = digest + EXT.get(mime, ".bin")
        path = os.path.join(MEDIA_DIR, name)
        if not os.path.exists(path):
            with open(path, "wb") as fh:
                fh.write(raw)
            stats["written"] += len(raw)
        else:
            stats["dedup"] += len(raw)
        return "media/" + name

    out = pattern.sub(repl, html)
    out = re.sub(r"<video(?![^>]*\bpreload=)", '<video preload="none"', out)
    with open(os.path.join(SRC_DIR, OUT_NAME), "w", encoding="utf-8") as fh:
        fh.write(out)

    print("原媒体 %.2f MB → 去重后落盘 %.2f MB（省 %.2f MB，去重命中 %.2f MB）"
          % (stats["raw"] / 1048576, stats["written"] / 1048576,
             (stats["raw"] - stats["written"]) / 1048576, stats["dedup"] / 1048576))
    print("新 HTML %.2f MB，媒体文件 %d 个，总计 %.2f MB"
          % (len(out.encode()) / 1048576,
             len(os.listdir(MEDIA_DIR)),
             (len(out.encode()) + stats["written"]) / 1048576))


if __name__ == "__main__":
    main()
