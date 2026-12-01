"""把演示稿的逐屏截图 + 演讲备注装配成 16:9 PPTX。

用法: python build_ppt_from_deck.py <截图目录> <输出 pptx>
截图目录需含 p01.png … pNN.png 与 notes.json（由 deckshots.mjs / decknotes.mjs 产出）
"""
import json
import os
import sys

from pptx import Presentation
from pptx.util import Inches, Pt

SHOT_DIR = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\xianyu\AppData\Local\Temp\deckshots"
OUT = sys.argv[2] if len(sys.argv) > 2 else r"D:\xianyu\Downloads\安骑链\演示稿_19屏.pptx"

W, H = 13.3333, 7.5  # 16:9，单位英寸


def main() -> None:
    notes_path = os.path.join(SHOT_DIR, "notes.json")
    notes = {}
    if os.path.isfile(notes_path):
        for row in json.load(open(notes_path, encoding="utf-8")):
            notes[row["i"]] = row

    shots = sorted(f for f in os.listdir(SHOT_DIR) if f.startswith("p") and f.endswith(".png"))
    prs = Presentation()
    prs.slide_width = Inches(W)
    prs.slide_height = Inches(H)
    blank = prs.slide_layouts[6]

    for idx, name in enumerate(shots):
        slide = prs.slides.add_slide(blank)
        slide.shapes.add_picture(os.path.join(SHOT_DIR, name), 0, 0, width=Inches(W), height=Inches(H))

        row = notes.get(idx)
        if row:
            tf = slide.notes_slide.notes_text_frame
            tf.text = "第 %02d 屏 · %s" % (idx + 1, row.get("title") or "")
            for line in (row.get("note") or "").splitlines():
                if line.strip():
                    para = tf.add_paragraph()
                    para.text = line.strip()
                    para.font.size = Pt(12)

    prs.save(OUT)
    size = os.path.getsize(OUT) / 1048576
    print("已生成 %s（%d 屏, %.1f MB）" % (OUT, len(shots), size))


if __name__ == "__main__":
    main()
