"""把演示稿里对 media/ 的引用重新内联成 base64，产出单文件版本。

用法: python inline_deck_media.py <html> <media 目录> <输出 html>
"""
import base64
import os
import re
import sys

MIME = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".mp4": "video/mp4"}


def main() -> None:
    src, media_dir, dst = sys.argv[1], sys.argv[2], sys.argv[3]
    html = open(src, encoding="utf-8").read()

    def repl(match):
        name = match.group(1)
        path = os.path.join(media_dir, name)
        if not os.path.isfile(path):
            print("  缺少媒体:", name)
            return match.group(0)
        ext = os.path.splitext(name)[1].lower()
        mime = MIME.get(ext, "application/octet-stream")
        with open(path, "rb") as fh:
            b64 = base64.b64encode(fh.read()).decode()
        return "data:%s;base64,%s" % (mime, b64)

    out, n = re.subn(r"media/([A-Za-z0-9._-]+)", repl, html)
    open(dst, "w", encoding="utf-8").write(out)
    print("单文件版 %s：内联 %d 处，%.1f MB" % (dst, n, os.path.getsize(dst) / 1048576))


if __name__ == "__main__":
    main()
