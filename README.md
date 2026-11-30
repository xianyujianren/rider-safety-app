# 安全画像 · 静态版（网站 + Android App）

同一个评分引擎，三种打开方式，**全部零后端**：数据内嵌、分数在浏览器/手机本地算、存在 localStorage。

| 入口 | 地址 | 用途 |
|---|---|---|
| 站长后台 | https://xianyujianren.github.io/rider-safety-app/station/ | 总览 / 骑手画像 / 申诉复核 / 干预记录 |
| 骑手端 | https://xianyujianren.github.io/rider-safety-app/rider/ | 手机打开，可"添加到主屏幕"当 App 用（PWA） |
| Android App | Release 里的 `安全画像-1.0-debug.apk` | 侧载安装，飞行模式也能开、能算分 |

演示账号：骑手 `13800000000` / 验证码 `1234`（已预填）；站长端直接进。

## 为什么没有服务器

原来那版要跑 FastAPI + SQLite，手机上离了同一 Wi-Fi 就打不开。这一版把 `backend/scoring.py` 的规则 1:1 翻成 TypeScript（`lib/engine/scoring.ts`），种子数据从 `safety.db` 导成 `lib/data/seed.json`，于是：

- 打开就有 6 名骑手、125 条骑行、274 条事件的真实样本；
- 打分、申诉回滚、干预效果都在本地即时重算；
- 站长点"通过"改的是 localStorage，刷新仍在（同一台设备）。

代价：多设备不共享数据、没有真实鉴权。这是演示级取舍，写在这里免得误会。

## 关键约定

- **申诉不暂停计分**：站长点"通过"才把该事件扣分归零并重算 → 王\* 50 → 51（当日行为分已触顶 20，所以只回滚 1 分，正好演示"单日上限"）。
- **"今天"用数据里的最后一天**（2026-11-30），不是系统真实日期，否则演示会显示成空白。
- 分数只做关怀提示：不扣款、不排名惩罚、不公开曝光。

## 本地开发

```bash
npm install
npm run dev            # http://127.0.0.1:3000/rider
npx tsc --noEmit
npm run build          # 静态导出到 out/
```

## 重新发布网站

```bash
MSYS_NO_PATHCONV=1 BASE_PATH=/rider-safety-app npm run build
# 把 out/ 内容推到 gh-pages 分支（Pages 已指向该分支）
```

> Git Bash 会把 `/rider-safety-app` 当成路径改写成 `D:/apps/...`，所以必须带 `MSYS_NO_PATHCONV=1`，否则报 `Specified basePath has to start with a /`。

## 重新打 APK

```bash
npm run build                      # 注意：APK 用**不带** basePath 的构建
npx cap sync android
cd android && ./gradlew assembleDebug
# 产物 android/app/build/outputs/apk/debug/app-debug.apk
```

环境：JDK 21、Android SDK 在 `D:/apps/_android-sdk`（`android/local.properties` 里的 `sdk.dir` **必须用正斜杠**，反斜杠会报"文件名、目录名或卷标语法不正确"）；Gradle 发行版与 Maven 仓库已换腾讯/阿里云镜像。

## 目录

```
app/{page,rider,station,collect,manifest}   五个静态路由
components/{rider,station,liquid}/          骑手端、站长端、玻璃质感组件
lib/engine/{scoring,local,store}.ts         评分引擎 / 本地接口 / 持久化
lib/data/seed.json                          从 SQLite 导出的真实样本
lib/api.ts                                  双通道：本地引擎 或 HTTP 后端
```
