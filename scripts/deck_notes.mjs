import puppeteer from "puppeteer-core";
import fs from "fs";
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new", args: ["--hide-scrollbars"] });
const p = await b.newPage();
await p.setViewport({ width: 1920, height: 1080 });
await p.goto("http://127.0.0.1:4020/index.html", { waitUntil: "networkidle2", timeout: 120000 });
await new Promise(r => setTimeout(r, 2400));
await p.evaluate(() => { const b = [...document.querySelectorAll("button,a")].find(x => /进入演示/.test(x.textContent)); if (b) b.click(); });
await new Promise(r => setTimeout(r, 1000));
const pages = await p.evaluate(() => [...document.querySelectorAll(".page")].map((s, i) => ({ i, id: s.id, title: s.dataset.title || "", top: Math.round(s.getBoundingClientRect().top + window.scrollY) })));
const out = [];
for (const pg of pages) {
  await p.evaluate(y => window.scrollTo(0, y), pg.top);
  await new Promise(r => setTimeout(r, 900));
  await p.keyboard.press("n");
  await new Promise(r => setTimeout(r, 420));
  const note = await p.evaluate(() => { const n = document.querySelector("#notesBody"); return n ? n.innerText.trim() : ""; });
  await p.keyboard.press("Escape");
  await new Promise(r => setTimeout(r, 280));
  out.push({ ...pg, note });
}
fs.writeFileSync("C:/Users/xianyu/AppData/Local/Temp/deckshots/notes.json", JSON.stringify(out, null, 1));
console.log("收集备注:", out.length, "条；示例:", JSON.stringify(out[1]));
await b.close();
