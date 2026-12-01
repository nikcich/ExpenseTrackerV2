import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const appRoot = path.resolve(root, "..");
const framesDir = path.join(root, "capture", ".frames");
const outVideo = path.join(root, "public", "recording.mp4");
const outTimeline = path.join(root, "src", "timeline.json");

const VIEW = { width: 1440, height: 810 };
const SCALE = 1920 / VIEW.width;
const PORT = 4173;
const URL = `http://localhost:${PORT}/#/`;
const skipBuild = process.argv.includes("--skip-build");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!skipBuild) {
  console.log("Building demo app…");
  execFileSync("npm", ["run", "build:demo"], { cwd: appRoot, stdio: "inherit" });
}

const server = spawn("npx", ["vite", "preview", "--config", "vite.demo.config.ts", "--port", String(PORT), "--strictPort"], {
  cwd: appRoot,
  stdio: "ignore",
  detached: true,
});
const stopServer = () => {
  try {
    process.kill(-server.pid);
  } catch {}
};
process.on("exit", stopServer);
process.on("unhandledRejection", async (err) => {
  console.error(err);
  await globalThis.__page?.screenshot({ path: path.join(root, "capture", "error.png") }).catch(() => {});
  process.exit(1);
});

for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(URL)).ok) break;
  } catch {}
  await sleep(200);
}

fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });
fs.mkdirSync(path.dirname(outVideo), { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE, colorScheme: "dark" });
const page = await context.newPage();
globalThis.__page = page;

await page.addInitScript(() => {
  const hide = () => {
    for (const el of document.querySelectorAll("#root div")) {
      if (el.childElementCount === 0 && /Mock Data Mode/i.test(el.textContent ?? "")) el.style.display = "none";
    }
  };
  new MutationObserver(hide).observe(document, { childList: true, subtree: true });
  const style = document.createElement("style");
  style.textContent = "*{scrollbar-width:none} ::-webkit-scrollbar{display:none}";
  document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style));
});

await page.goto(URL);
await page.waitForSelector('button[aria-label="Previous period"]');
await page.locator('[class*="navContainer"] [class*="footer"] button').last().click();
await page.mouse.move(VIEW.width * 0.55, VIEW.height * 0.62);
await sleep(2200);

const events = [];
let cursor = { x: VIEW.width * 0.55, y: VIEW.height * 0.62 };
let t0 = 0;
const now = () => Date.now() / 1000 - t0;
const log = (e) => events.push({ t: +now().toFixed(3), ...e });

const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  const file = path.join(framesDir, `${String(frames.length).padStart(6, "0")}.jpg`);
  frames.push({ file, ts: metadata.timestamp });
  fs.writeFile(file, Buffer.from(data, "base64"), () => {});
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});

const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

async function moveTo(x, y, ms) {
  const from = { ...cursor };
  const dist = Math.hypot(x - from.x, y - from.y);
  const dur = ms ?? Math.min(1100, Math.max(450, dist * 1.1));
  const bend = Math.min(60, dist * 0.12) * (from.x < x ? -1 : 1);
  const cx = (from.x + x) / 2 + bend * 0.6;
  const cy = (from.y + y) / 2 - Math.abs(bend);
  const start = Date.now();
  for (;;) {
    const p = Math.min(1, (Date.now() - start) / dur);
    const e = ease(p);
    const px = (1 - e) * (1 - e) * from.x + 2 * (1 - e) * e * cx + e * e * x;
    const py = (1 - e) * (1 - e) * from.y + 2 * (1 - e) * e * cy + e * e * y;
    cursor = { x: px, y: py };
    log({ type: "move", x: +px.toFixed(1), y: +py.toFixed(1) });
    await page.mouse.move(px, py);
    if (p >= 1) break;
    await sleep(12);
  }
}

async function center(locator, dx = 0.5, dy = 0.5) {
  await locator.waitFor({ state: "visible" });
  const box = await locator.boundingBox();
  return { x: box.x + box.width * dx, y: box.y + box.height * dy };
}

async function hover(locator, opts = {}) {
  const p = await center(locator, opts.dx, opts.dy);
  await moveTo(p.x, p.y, opts.ms);
  if (opts.dwell) await sleep(opts.dwell);
}

async function click(locator, opts = {}) {
  await hover(locator, opts);
  await sleep(opts.before ?? 160);
  log({ type: "click", x: cursor.x, y: cursor.y });
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
  await sleep(opts.after ?? 650);
}

async function scroll(dy, ms = 900) {
  const steps = Math.round(ms / 16);
  let done = 0;
  for (let i = 1; i <= steps; i++) {
    const target = Math.round(dy * ease(i / steps));
    await page.mouse.wheel(0, target - done);
    done = target;
    await sleep(16);
  }
}

const chapter = (title, subtitle) => log({ type: "chapter", title, subtitle });
const focus = (x, y, zoom) => log({ type: "focus", x, y, zoom });
const unfocus = () => log({ type: "focus", x: VIEW.width / 2, y: VIEW.height / 2, zoom: 1 });
const focusOn = async (locator, zoom, dx = 0.5, dy = 0.5) => {
  const p = await center(locator, dx, dy);
  focus(p.x, p.y, zoom);
};
const nav = (label) => page.locator('[class*="navContainer"] button', { hasText: label }).first();

await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await sleep(300);
t0 = Date.now() / 1000;
log({ type: "move", x: cursor.x, y: cursor.y });

try {
// 1. Overview
chapter("Your month at a glance", "Income, spending and savings, compared with last month automatically");
await sleep(700);
await focusOn(page.locator('button[aria-label^="Spent:"]'), 1.4, 0, 0.6);
await hover(page.locator('button[aria-label^="Income:"]'), { dwell: 450 });
await hover(page.locator('button[aria-label^="Spent:"]'), { dwell: 450 });
await hover(page.locator('button[aria-label^="Saved:"]'), { dwell: 350 });
unfocus();
await click(page.locator('button[aria-label="Previous period"]'), { after: 900 });
const sparkTitle = await page.getByText("Net by month", { exact: true }).first().boundingBox();
if (sparkTitle) {
  const y = sparkTitle.y + 38;
  const span = VIEW.width - 40 - sparkTitle.x;
  await moveTo(sparkTitle.x + span * 0.45, y);
  await moveTo(sparkTitle.x + span * 0.9, y, 1000);
  await sleep(250);
}
await scroll(330);
await sleep(300);
await click(page.getByText("Tags", { exact: true }).first(), { after: 700 });
const slices = page.locator('svg[aria-label="Spending by category"] path');
const sliceCount = await slices.count();
await focusOn(page.locator('svg[aria-label="Spending by category"]'), 1.5, 1.25, 0.5);
for (const i of [0, 1, 2].filter((i) => i < sliceCount)) {
  await hover(slices.nth(i), { dx: 0.5, dy: 0.5, dwell: 420, ms: 550 });
}

// 2. Drill into transactions
chapter("Every number is clickable", "Jump straight to the transactions behind it");
const rows = page.locator('[class*="legendRow"]');
await hover(rows.nth(1), { dwell: 300 });
unfocus();
await click(rows.filter({ hasText: "Food" }).first().or(rows.nth(2)).first(), { after: 1100 });
const table = page.locator("tbody tr");
if (await table.count()) {
  for (const i of [0, 1, 2, 3]) {
    const row = table.nth(i);
    if (await row.isVisible().catch(() => false)) await hover(row, { dx: 0.35, dwell: 260, ms: 420 });
  }
}
await click(page.locator('[class*="back"]').filter({ hasText: "Overview" }).first(), { after: 500 });

// 3. Budget
chapter("Budgets that keep you honest", "See what's left in each group before the month runs out");
await click(nav("Budget"), { after: 900 });
const budgetRows = page.getByRole("button", { name: /^(Essentials|Discretionary|Irregular)\b/ });
await focusOn(budgetRows.nth(1), 1.4);
await hover(budgetRows.nth(1), { dwell: 350 });
await hover(budgetRows.nth(2), { dwell: 250 });
await click(budgetRows.nth(0), { after: 1300 });

// 4. Charts
chapter("See where every dollar goes", "Charts for trends, categories and cash flow");
unfocus();
await click(nav("Charts"), { after: 800 });
const cards = page.getByRole("button", { name: /^(Income vs\. expenses|Money in & out|Spending by category|Year over year|Where your money goes)/ });
await hover(cards.filter({ hasText: "Income vs. expenses" }), { dwell: 300 });
await hover(cards.filter({ hasText: "Year over year" }), { dwell: 300 });
await click(cards.filter({ hasText: "Where your money goes" }), { after: 1400 });
const links = page.locator('svg path[class*="link"]');
for (const i of [0, 1, 3]) {
  if (i < (await links.count())) await hover(links.nth(i), { dx: 0.5, dy: 0.5, dwell: 550, ms: 650 });
}

// 5. Forecast
chapter("Know what's coming", "Forecast your balance and catch a shortfall before it happens");
await click(nav("Forecast"), { after: 1000 });
const tiles = page.locator('[class*="panel" i] [class*="metric" i], [class*="SummaryPanel" i] > *');
if (await tiles.count()) await hover(tiles.nth(1), { dwell: 500 });
const balance = page.getByText("Balance over time", { exact: true }).first();
const target = await balance.boundingBox();
if (target) {
  await scroll(target.y - 230, 1500);
  await sleep(500);
  const b = await balance.boundingBox();
  focus(b.x + 560, b.y + 100, 1.45);
  await moveTo(b.x + 300, b.y + 110);
  await moveTo(b.x + 900, b.y + 120, 1400);
  await sleep(300);
}

// 6. Groups
chapter("Trips and projects, grouped", "Keep a vacation or a renovation together, across every category");
unfocus();
await click(nav("Groups"), { after: 900 });
await hover(page.getByRole("button", { name: /^Bathroom Reno/ }), { dwell: 400 });
await click(page.getByRole("button", { name: /^Japan Trip/ }), { after: 1400 });
const donut = page.locator('svg[aria-label="Spending by category"] path');
if (await donut.count()) await hover(donut.first(), { dwell: 700 });
await sleep(800);

} catch (err) {
  await page.screenshot({ path: path.join(root, "capture", "error.png") });
  throw err;
}

log({ type: "end" });
await cdp.send("Page.stopScreencast");
await sleep(300);
await browser.close();
stopServer();

const startTs = t0;
const endTs = t0 + events.at(-1).t;
const usable = frames.filter((f, i) => fs.existsSync(f.file) && (f.ts >= startTs || frames[i + 1]?.ts > startTs));
const list = [];
for (let i = 0; i < usable.length; i++) {
  const from = Math.max(usable[i].ts, startTs);
  const to = i + 1 < usable.length ? usable[i + 1].ts : endTs;
  if (to <= from) continue;
  list.push(`file '${usable[i].file}'`, `duration ${(to - from).toFixed(4)}`);
}
list.push(`file '${usable.at(-1).file}'`);
const listFile = path.join(framesDir, "list.txt");
fs.writeFileSync(listFile, list.join("\n"));
console.log(`Encoding ${usable.length} frames…`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-vf", "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-crf", "16", "-preset", "slow", outVideo], { stdio: "inherit" });

const duration = endTs - startTs;
fs.writeFileSync(outTimeline, JSON.stringify({ viewport: VIEW, duration: +duration.toFixed(3), events }, null, 0));
fs.rmSync(framesDir, { recursive: true, force: true });
console.log(`Wrote ${path.relative(root, outVideo)} (${duration.toFixed(1)}s) and ${path.relative(root, outTimeline)} (${events.length} events)`);
process.exit(0);
