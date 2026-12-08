// Visual check helper: node scripts/peek.mjs <url> <outDir> [width] [height] [scroll,fractions]
import { chromium } from "playwright";

const [url, outDir, width = "1440", height = "900", stops = "0"] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(e.message));

// The dev server may still be starting.
for (let attempt = 0; ; attempt++) {
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 90_000 });
    break;
  } catch (error) {
    if (attempt >= 20) throw error;
    await page.waitForTimeout(1000);
  }
}
await page.waitForTimeout(1500);
for (const [i, stop] of stops.split(",").entries()) {
  // A stop up to 1 is a fraction of the page; larger values are pixels.
  await page.evaluate((f) => window.scrollTo(0, f > 1 ? f : f * (document.body.scrollHeight - window.innerHeight)), Number(stop));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${outDir}/shot-${width}-${i}.png` });
}
console.log(problems.length ? problems.join("\n") : "no console errors");
await browser.close();
