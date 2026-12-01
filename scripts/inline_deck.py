import os, re, base64, mimetypes
from urllib.parse import unquote

SRC = r"D:\xianyu\Downloads\安骑链\index.html"
BASE = r"D:\xianyu\Downloads\产品说明_图表与调研.html"
OUT = r"D:\xianyu\Downloads\安骑链\index-离线版.html"

s = open(SRC, encoding="utf-8", errors="ignore").read()


def local_path(rel: str) -> str:
    rel = rel.replace("&amp;", "&").split("?")[0]
    name = unquote(os.path.basename(rel))
    if rel.startswith("assets/"):
        return os.path.join(BASE, "assets", name)
    return os.path.join(BASE, name)


PATTERN = re.compile(r"/api/projects/[0-9a-f\-]+/raw/([^\"')>\s]+)")
cache = {}
missing = []


def repl(m):
    rel = m.group(1)
    p = local_path(rel)
    if not os.path.isfile(p):
        missing.append((rel, p))
        return m.group(0)
    if p not in cache:
        raw = open(p, "rb").read()
        mime = mimetypes.guess_type(p)[0] or "application/octet-stream"
        cache[p] = "data:%s;base64,%s" % (mime, base64.b64encode(raw).decode())
        print("  内联 %-40s %9d -> %10d chars  %s" % (os.path.basename(p), len(raw), len(cache[p]), mime))
    return cache[p]


out = PATTERN.sub(repl, s)
open(OUT, "w", encoding="utf-8").write(out)
print("写入 %s  %s 字节" % (OUT, format(os.path.getsize(OUT), ",")))
print("剩余 /api 引用:", len(re.findall(r"/api/projects/", out)))
for rel, p in missing:
    print("  缺失:", rel, "->", p)
