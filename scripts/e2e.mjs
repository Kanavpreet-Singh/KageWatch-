// Drives the real UI through every write flow. Needs the web app and a sentinel running.
//   node scripts/e2e.mjs [baseUrl] [screenshotDir]
// It signs up a throwaway account and removes what it created, except the account.
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const [base = "http://localhost:3000", shots] = process.argv.slice(2);
const stamp = Date.now().toString(36);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()}: ${m.text()}`));
page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
page.setDefaultTimeout(20_000);

const go = (path) => page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
const button = (name) => page.getByRole("button", { name, exact: true });
const text = (value) => page.getByText(value).first();
const shoot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }));

/** Reloads until the text appears, for facts that arrive from the sentinel. */
async function eventually(value, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await text(value).isVisible())) {
    if (Date.now() > deadline) throw new Error(`Never saw ${value}`);
    await page.waitForTimeout(2000);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
  }
}

async function step(name, run) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    console.log(`FAIL  ${name}\n      ${error.message.split("\n")[0]}`);
    await shoot("failure");
    await browser.close();
    process.exit(1);
  }
}

await step("private pages require signing in", async () => {
  await go("/app/monitors");
  await page.waitForURL("**/sign-in**");
  await shoot("sign-in");
});

await step("sign up creates a workspace", async () => {
  await go("/sign-up");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name").fill("Mei Tanaka");
  await page.getByLabel("Email").fill(`e2e-${stamp}@example.com`);
  await page.getByLabel("Password").fill(`correct-horse-${stamp}`);
  await button("Create workspace").click();
  await page.waitForURL("**/app");
  await text("Mei's watchtower").waitFor();
  await shoot("empty-dashboard");
});

await step("a cloud metadata address is refused", async () => {
  await go("/app/monitors/new");
  await page.waitForLoadState("networkidle");
  await shoot("monitor-form");
  await page.getByLabel("Name", { exact: true }).fill("Metadata");
  await page.getByLabel("URL").fill("http://169.254.169.254/latest/meta-data/");
  await button("Add monitor").click();
  await page.locator('[aria-invalid="true"]').first().waitFor();
  if (!page.url().endsWith("/new")) throw new Error("The form was accepted");
});

await step("create a monitor and receive its first check", async () => {
  await page.getByLabel("Name", { exact: true }).fill("Drill steady");
  await page.getByLabel("URL").fill(`${base}/api/drill/steady`);
  await button("Add monitor").click();
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
  await eventually("Operational");
});

await step("set an uptime objective and export the history", async () => {
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Uptime objective").selectOption("99.9");
  await page.getByText("Downtime allowed").waitFor();
  await shoot("objective");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  const csv = await readFile(await download.path(), "utf8");
  if (!csv.startsWith("hour_utc,checks,down")) throw new Error(`Unexpected export: ${csv.slice(0, 80)}`);
});

await step("jump to the monitor from the keyboard", async () => {
  await go("/app");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+K");
  const input = page.getByRole("combobox", { name: "Search pages and monitors" });
  await input.fill("drill ste");
  await page.getByRole("option", { name: /Drill steady/ }).waitFor();
  await shoot("palette");
  await input.press("Enter");
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
});

await step("edit it", async () => {
  await page.getByRole("link", { name: "Edit" }).click();
  await page.waitForURL("**/edit");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name", { exact: true }).fill("Drill renamed");
  await button("Save changes").click();
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
  await page.getByRole("heading", { name: "Drill renamed" }).waitFor();
});

await step("pause and resume it", async () => {
  await button("Pause").click();
  await button("Resume").waitFor();
  await button("Resume").click();
  await button("Pause").waitFor();
});

await step("add a webhook channel and deliver a test", async () => {
  await go("/app/notifications");
  await page.waitForLoadState("networkidle");
  await button("Add a channel").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Webhook" }).click();
  await dialog.getByLabel("Endpoint URL").fill(`${base}/api/drill/hook`);
  await dialog.getByLabel("Channel name").fill("Drill hook");
  await button("Add channel").click();
  await dialog.waitFor({ state: "hidden" });
  await button("Send test").click();
  // The app refreshes itself, so no reload is needed.
  await page.getByText("sent", { exact: true }).waitFor({ timeout: 30_000 });
  await shoot("notifications-delivered");
});

await step("publish a status page that anyone can open", async () => {
  await go("/app/status-pages/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title", { exact: true }).fill("Drill status");
  await page.getByLabel("Address", { exact: true }).fill(`e2e-${stamp}`);
  await page.getByRole("switch", { name: "Published" }).or(page.getByRole("checkbox", { name: "Published" })).click();
  await button("Drill renamed").click();
  await page.getByLabel("Public name").fill("Public API");
  await shoot("status-editor");
  await button("Create page").click();
  await page.waitForURL(/\/app\/status-pages\/[0-9a-f-]{36}$/);

  const visitor = await browser.newPage();
  await visitor.goto(`${base}/s/e2e-${stamp}`);
  await visitor.getByRole("heading", { name: "Public API" }).waitFor();
  if ((await visitor.content()).includes("api/drill")) throw new Error("The target URL leaked");
  await visitor.close();
});

await step("delete the status page, channel and monitor", async () => {
  const confirm = async (name) => {
    await button(name).click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  };
  await page.waitForLoadState("networkidle");
  await confirm("Delete");
  await page.waitForURL("**/app/status-pages");
  await go("/app/notifications");
  await page.waitForLoadState("networkidle");
  await confirm("Remove");
  await text("No messengers yet").waitFor();
  await go("/app/monitors");
  await page.getByRole("link", { name: /Drill renamed/ }).click();
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await confirm("Delete");
  await page.waitForURL("**/app/monitors");
});

await step("a failing target raises an incident that can be acknowledged and explained", async () => {
  await go("/app/monitors/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name", { exact: true }).fill("Broken endpoint");
  // An unknown drill answers 404 every time.
  await page.getByLabel("URL").fill(`${base}/api/drill/broken`);
  await button("Add monitor").click();
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
  const monitorUrl = page.url();

  await go("/app/status-pages/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title", { exact: true }).fill("Incident drill");
  await page.getByLabel("Address", { exact: true }).fill(`e2e-inc-${stamp}`);
  await page.getByRole("switch", { name: "Published" }).click();
  await button("Broken endpoint").click();
  await button("Create page").click();
  await page.waitForURL(/\/app\/status-pages\/[0-9a-f-]{36}$/);

  await go("/app/incidents");
  await eventually("Broken endpoint");
  await page.getByRole("link", { name: /Broken endpoint/ }).click();
  await page.waitForURL("**/app/incidents/*");
  await page.waitForLoadState("networkidle");
  await button("Acknowledge").click();
  await text("Acknowledged by Mei Tanaka").waitFor();

  await page.getByLabel("Add to the timeline").fill("We are looking into it.");
  await page.getByRole("switch", { name: "Show on status pages" }).click();
  await button("Publish update").click();
  await text("Public update from Mei Tanaka").waitFor();
  await shoot("incident-response");

  const visitor = await browser.newPage();
  await visitor.goto(`${base}/s/e2e-inc-${stamp}`);
  await visitor.getByText("We are looking into it.").waitFor();
  await visitor.close();

  await go(monitorUrl.replace(base, ""));
  await page.waitForLoadState("networkidle");
  await button("Delete").click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL("**/app/monitors");
});

await step("schedule maintenance and end it early", async () => {
  await go("/app/maintenance");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("What is happening").fill("Database upgrade");
  await button("Schedule").click();
  await text("In progress").waitFor();
  await shoot("maintenance");
  await button("End now").click();
  await text("Recently finished").waitFor();
});

await step("manage a monitor through the REST API, then revoke the key", async () => {
  await go("/app/api-keys");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Key name").fill("e2e");
  await page.getByLabel("May").selectOption("write");
  await button("Create key").click();
  const key = await page.getByLabel("New API key").inputValue();
  await shoot("api-keys");

  const call = (path, init = {}) =>
    fetch(`${base}/api/v1${path}`, { ...init, headers: { authorization: `Bearer ${key}` } });
  const expect = async (response, status) => {
    if (response.status !== status) throw new Error(`Expected ${status}, got ${response.status}`);
    return status === 204 ? null : response.json();
  };
  const created = await expect(
    await call("/monitors", { method: "POST", body: JSON.stringify({ name: "From API", url: `${base}/api/drill/steady` }) }),
    200,
  );
  const id = created.data.id;
  await expect(await call(`/monitors/${id}`, { method: "PATCH", body: '{"paused":true}' }), 200);
  const listed = await expect(await call("/monitors"), 200);
  if (listed.data[0]?.status !== "paused") throw new Error("The pause was not applied");
  await expect(await call("/incidents?state=active"), 200);
  await expect(await call(`/monitors/${id}`, { method: "DELETE" }), 204);

  await button("Revoke").click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await text("Key revoked").waitFor();
  await expect(await call("/monitors"), 401);

  const badge = await fetch(`${base}/s/e2e-inc-${stamp}/badge.svg`);
  if (!badge.headers.get("content-type")?.startsWith("image/svg+xml")) throw new Error("No badge");
});

await step("a heartbeat turns healthy when its job pings", async () => {
  await go("/app/monitors/heartbeat");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Job name").fill("Nightly backup");
  await button("Add heartbeat").click();
  await page.waitForURL(/\/app\/monitors\/[0-9a-f-]{36}$/);
  const url = (await page.locator("pre").first().innerText()).trim();
  const response = await fetch(url, { method: "POST" });
  if (response.status !== 200) throw new Error(`Ping answered ${response.status}`);
  await page.getByText("Operational").first().waitFor({ timeout: 30_000 });
  await shoot("heartbeat");
  await page.waitForLoadState("networkidle");
  await button("Delete").click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL("**/app/monitors");
});

await step("the activity log records what was done", async () => {
  await go("/app/activity");
  await text("deleted the monitor").waitFor();
  await text("added the heartbeat");
  await shoot("activity");
});

await step("invite a teammate who joins as a viewer", async () => {
  await go("/app/team");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Join as").selectOption("viewer");
  await button("Create link").click();
  const link = await page.getByLabel("Invitation link").inputValue();

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guest = await context.newPage();
  guest.on("pageerror", (e) => problems.push(`${guest.url()}: ${e.message}`));
  await guest.goto(link);
  await guest.getByRole("link", { name: "Create an account to join" }).click();
  await guest.waitForLoadState("networkidle");
  await guest.getByLabel("Name").fill("Ren Sato");
  await guest.getByLabel("Email").fill(`e2e-guest-${stamp}@example.com`);
  await guest.getByLabel("Password").fill(`correct-horse-${stamp}`);
  await guest.getByRole("button", { name: "Create workspace" }).click();
  await guest.waitForURL("**/invite/**");
  await guest.getByRole("button", { name: "Accept invitation" }).click();
  await guest.waitForURL("**/app");
  await guest.getByText("Mei's watchtower").filter({ visible: true }).first().waitFor();

  await guest.goto(`${base}/app/team`);
  await guest.getByText("You are a viewer here").waitFor();
  await guest.goto(link);
  await guest.getByText("This invitation cannot be used").waitFor();
  await context.close();

  await page.getByText("Ren Sato").waitFor({ timeout: 15_000 });
  await shoot("team");
});

await step("sign out ends the session", async () => {
  await page.getByRole("button", { name: /sign out/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/app"));
  await go("/app");
  await page.waitForURL("**/sign-in**");
});

console.log(problems.length ? `Browser errors:\n${problems.join("\n")}` : "No browser errors");
await browser.close();
process.exit(problems.length ? 1 : 0);
