"""把构建产物铺到临时服务目录，并把根路径换成交付的演示稿。

用法: python make_serve.py <out 目录> <serve 目录>
- 根 index.html  = 演示稿精简版（/demo/index-lite.html 的同一份）
- /entry.html    = 原应用入口页（保留可访问）
- /rider /station/... 仍是应用本体
- 演示稿依赖的 media/ 与 saferide-*.html 一并铺到根目录
"""
import os
import shutil
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else r"D:\CollegeCourses\Internet Thinking and Practice\rider-safety-app\out"
SERVE = sys.argv[2] if len(sys.argv) > 2 else r"D:\serve\rider"
DEMO = os.path.join("site-extra", "demo")
EXTRA = ["saferide-rider.html", "saferide-station.html"]

if os.path.isdir(SERVE):
    shutil.rmtree(SERVE)
shutil.copytree(OUT, SERVE)

entry = os.path.join(SERVE, "index.html")
if os.path.isfile(entry):
    shutil.copy2(entry, os.path.join(SERVE, "entry.html"))

# 演示稿铺到 demo/ 与根目录
demo_src = os.path.join(os.path.dirname(OUT), DEMO)
os.makedirs(os.path.join(SERVE, "demo", "media"), exist_ok=True)
shutil.copy2(os.path.join(demo_src, "index-lite.html"), os.path.join(SERVE, "demo", "index-lite.html"))
for name in os.listdir(os.path.join(demo_src, "media")):
    shutil.copy2(os.path.join(demo_src, "media", name), os.path.join(SERVE, "demo", "media", name))

shutil.copy2(os.path.join(demo_src, "index-lite.html"), os.path.join(SERVE, "index.html"))
shutil.copytree(os.path.join(demo_src, "media"), os.path.join(SERVE, "media"), dirs_exist_ok=True)
for name in EXTRA:
    src = os.path.join(demo_src, name)
    if os.path.isfile(src):
        shutil.copy2(src, os.path.join(SERVE, name))
        shutil.copy2(src, os.path.join(SERVE, "demo", name))

total = sum(len(files) for _, _, files in os.walk(SERVE))
size = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(SERVE) for f in fs)
print("serve 目录就绪: %s（%d 文件, %.1f MB）" % (SERVE, total, size / 1048576))
print("根路径 -> 演示稿; 应用入口 -> /entry.html")
