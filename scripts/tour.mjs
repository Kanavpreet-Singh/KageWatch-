// Walks the signed-in demo and screenshots each screen.
//   node scripts/tour.mjs <baseUrl> <outDir> [width] [height] [--full]
import { chromium } from "playwright";

const [base = "http://localhost:3000", outDir = "docs/screenshots", width = "1440", height = "900", full] =
  process.argv.slice(2);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()}: ${m.text()}`));
page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));

async function shoot(name) {
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: full === "--full" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) problems.push(`${page.url()}: page scrolls sideways by ${overflow}px`);
}

// `domcontentloaded`, because the live dashboard never goes network-idle for long.
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });

async function firstLink(prefix) {
  return page.evaluate((p) => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).find((h) => h?.startsWith(p)), prefix);
}

for (let attempt = 0; ; attempt++) {
  try {
    await go("/demo");
    break;
  } catch (error) {
    if (attempt > 30) throw error;
    await page.waitForTimeout(1000);
  }
}
await page.waitForURL("**/app");
await shoot("dashboard");

await go("/app/monitors");
await shoot("monitors");
await page.getByRole("link", { name: /Payments API/ }).first().click();
await page.waitForURL("**/app/monitors/*");
await shoot("monitor-detail");

await go("/app/incidents");
await shoot("incidents");
const incident = await firstLink("/app/incidents/");
if (incident) {
  await go(incident);
  await shoot("incident-detail");
}

for (const [path, name] of [
  ["/app/analytics", "analytics"],
  ["/app/scouts", "scouts"],
  ["/app/notifications", "notifications"],
  ["/app/maintenance", "maintenance"],
  ["/app/team", "team"],
  ["/app/api-keys", "api-keys"],
  ["/app/activity", "activity"],
  ["/app/monitors/heartbeat", "heartbeat-new"],
  ["/s/demo", "status-page"],
]) {
  await go(path);
  await shoot(name);
}

console.log(problems.length ? problems.join("\n") : "no problems found");
await browser.close();
