import puppeteer from "puppeteer-core";
import fs from "fs";
const U = process.argv[2] || "file:///D:/serve/rider/index.html";
const OUT = "C:/Users/xianyu/AppData/Local/Temp/deckshots";
fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new",
  args: ["--hide-scrollbars", "--force-device-scale-factor=2", "--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage();
await p.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0, 80)));
await p.goto(U, { waitUntil: "networkidle2", timeout: 120000 });
await new Promise(r => setTimeout(r, 2600));
// 进入演示模式（如果有门）
await p.evaluate(() => { const b = [...document.querySelectorAll("button,a")].find(x => /进入演示/.test(x.textContent)); if (b) b.click(); });
await new Promise(r => setTimeout(r, 1200));
// 隐藏交互专用元素（键盘提示 / 右侧进度点 / 右下页码），让截图更像 PPT 页面
await p.addStyleTag({ content: ".hint,.rail,.pager,header.chrome .chrome-actions,header.chrome .keys,header.chrome .kbd{display:none !important}" });
await new Promise(r => setTimeout(r, 400));

const meta = await p.evaluate(() => [...document.querySelectorAll(".page")].map((s, i) => ({
  i, id: s.id, title: s.dataset.title || "", top: Math.round(s.getBoundingClientRect().top + window.scrollY),
  h: Math.round(s.getBoundingClientRect().height),
})));
console.log("页数:", meta.length);
const notes = [];
for (const m of meta) {
  await p.evaluate(y => window.scrollTo(0, y), m.top);
  await new Promise(r => setTimeout(r, 1700));
  const file = `${OUT}/p${String(m.i + 1).padStart(2, "0")}.png`;
  await p.screenshot({ path: file });
  notes.push({ ...m, file });
}
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(notes, null, 1));
console.log("截图完成:", notes.length, "| 错误:", JSON.stringify(errs.slice(0, 3)));
console.log(notes.map(n => `p${n.i + 1} ${n.title}`).join(" | ").slice(0, 400));
await b.close();
