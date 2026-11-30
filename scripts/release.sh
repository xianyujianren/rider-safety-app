#!/usr/bin/env bash
# 一键把 opendesign 交付的前端接进成品、验收、发网站、重打 APK。
#
#   bash scripts/release.sh --check     # 只检查有没有新交付（不构建）
#   bash scripts/release.sh --sync      # 交付到了：同步源码 → 验收 → 发站 → 打 APK
#
# 交付位置（二选一，先找到哪个用哪个）：
#   ..\App前端重做素材包\13_你的产出_放这里\
#   ..\App前端重做素材包\10_源码\            （若对方直接改了这个目录）
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACK_DIR="$(cd "$APP_DIR/.." && pwd)/App前端重做素材包"
DROP_DIR="$PACK_DIR/13_你的产出_放这里"
SRC_DIR="$PACK_DIR/10_源码"
STAMP="$APP_DIR/.watch/last-sync.txt"
REPO="xianyujianren/rider-safety-app"
BASE_PATH_VAL="/rider-safety-app"

cd "$APP_DIR"

# ---------- 1. 有没有新东西 ----------
fingerprint() {
  find "$PACK_DIR" -type f \
    -not -path "*/node_modules/*" -not -path "*/.git/*" \
    -printf "%T@ %p\n" 2>/dev/null | sort | md5sum | cut -d' ' -f1
}

check() {
  local now prev
  now="$(fingerprint)"
  prev="$(cat "$STAMP" 2>/dev/null || echo none)"
  local n_drop n_src
  n_drop="$(find "$DROP_DIR" -type f 2>/dev/null | wc -l | tr -d ' ')"
  n_src="$(find "$SRC_DIR" -type f -not -path "*/node_modules/*" 2>/dev/null | wc -l | tr -d ' ')"
  echo "交付目录文件数: $n_drop  |  源码目录文件数: $n_src"
  echo "指纹: now=$now  prev=$prev"
  if [ "$now" != "$prev" ]; then
    echo "→ 有变化，可以 --sync"
    return 0
  fi
  echo "→ 与上次同步时一致，暂无需动作"
  return 1
}

# ---------- 2. 同步源码 ----------
sync() {
  local from="$SRC_DIR"
  if [ -n "$(find "$DROP_DIR" -type f 2>/dev/null | head -1)" ]; then
    from="$DROP_DIR"
  fi
  echo "从 $from 同步组件..."

  mkdir -p /tmp/od_incoming && rm -rf /tmp/od_incoming/* && cp -r "$from/." /tmp/od_incoming/

  # 只接收这三个目录（其余是对方的工作区残留，不覆盖我们的配置）
  for d in components lib app; do
    if [ -d "/tmp/od_incoming/$d" ]; then
      rm -rf "$APP_DIR/$d.old" && [ -d "$APP_DIR/$d" ] && mv "$APP_DIR/$d" "$APP_DIR/$d.old"
      cp -r "/tmp/od_incoming/$d" "$APP_DIR/$d"
      echo "  替换 $d/"
    else
      echo "  跳过 $d/（对方没交）"
    fi
  done

  # 保住我们自己的引擎与种子数据，别被对方的 mock 覆盖
  if [ -f "$APP_DIR/lib.old/engine/scoring.ts" ]; then
    mkdir -p "$APP_DIR/lib/engine" "$APP_DIR/lib/data"
    cp "$APP_DIR/lib.old/engine/"*.ts "$APP_DIR/lib/engine/" 2>/dev/null || true
    cp "$APP_DIR/lib.old/data/seed.json" "$APP_DIR/lib/data/" 2>/dev/null || true
    cp "$APP_DIR/lib.old/api.ts" "$APP_DIR/lib/api.ts" 2>/dev/null || true
    cp "$APP_DIR/lib.old/api-error.ts" "$APP_DIR/lib/api-error.ts" 2>/dev/null || true
    echo "  已保留本地引擎 lib/engine + seed.json + api.ts（对方若也交了，以引擎为准）"
  fi

  if [ "${SKIP_SHIP:-0}" = "1" ]; then
    echo "  （SKIP_SHIP=1：只做文件同步，不构建不发站）"
    return 0
  fi
  verify_and_ship
}

# ---------- 3. 验收 → 发站 → 打 APK ----------
verify_and_ship() {
  echo "== 1/5 类型检查 =="
  npx tsc --noEmit

  echo "== 2/5 静态构建（无 basePath，给 APK 用）=="
  rm -rf out && npm run build

  echo "== 3/5 打 APK =="
  npx cap sync android >/dev/null
  ( cd android && ./gradlew assembleDebug --no-daemon -q )
  local apk="android/app/build/outputs/apk/debug/app-debug.apk"
  ls -l "$apk"
  mkdir -p release && cp "$apk" "release/rider-safety-app-1.0-debug.apk"

  echo "== 4/5 子路径构建并发到 gh-pages =="
  rm -rf out && MSYS_NO_PATHCONV=1 BASE_PATH="$BASE_PATH_VAL" npm run build
  touch out/.nojekyll
  rm -rf /tmp/pages_deploy && mkdir -p /tmp/pages_deploy && cp -r out/. /tmp/pages_deploy/
  ( cd /tmp/pages_deploy && git init -q -b gh-pages && git add -A \
      && git -c user.name=xianyujianren -c user.email=xianyujianren@gmail.com commit -qm "deploy: $(date +%F\ %H:%M)" \
      && git remote add origin "https://github.com/$REPO.git" \
      && git push -u origin gh-pages --force )

  echo "== 5/5 传 APK 到 Release =="
  gh release upload v1.0.0 release/rider-safety-app-1.0-debug.apk -R "$REPO" --clobber

  mkdir -p "$(dirname "$STAMP")" && fingerprint > "$STAMP"
  echo "完成："
  echo "  网站 https://xianyujianren.github.io$BASE_PATH_VAL/station/"
  echo "  APK  https://github.com/$REPO/releases/tag/v1.0.0"
  echo "  提示：Pages 生效要等 30–90 秒，验收时记得等"
}

case "${1:---check}" in
  --check) check ;;
  --sync)  sync ;;
  *) echo "用法: bash scripts/release.sh [--check|--sync]"; exit 1 ;;
esac
