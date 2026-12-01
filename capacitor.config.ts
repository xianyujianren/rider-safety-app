import type { CapacitorConfig } from "@capacitor/cli";

/**
 * 把同一份静态导出（out/）装进 Android WebView。
 *
 * 注意：没有 server.url —— 不指向任何远程地址，
 * 页面与评分引擎全部打包进 APK，飞行模式也能打开、能算分。
 */
const config: CapacitorConfig = {
  appId: "cn.xianyujianren.rider",
  appName: "安骑链 SafeRide",
  webDir: "out",
  android: {
    allowMixedContent: false,
    backgroundColor: "#f3f2ed",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
