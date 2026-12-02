/**
 * Real-touch (CDP Input.dispatchTouchEvent) tests for the power knob on phone emulations
 * (Pixel 7, iPhone 14, 390 px generic), including Android/iOS long-press side effects:
 * contextmenu, selectstart, dragstart, pointercancel + touchcancel in the middle of the hold.
 */
import { chromium, devices } from "playwright-core";
import { mkdirSync, writeFileSync } from "fs";

const URL = process.env.URL || "http://127.0.0.1:4176/";
const OUT = process.env.SHOT_DIR || "/workspace/bedienung-fix";
mkdirSync(OUT, { recursive: true });

const PROFILES = [
  { name: "Pixel 7", dev: devices["Pixel 7"] },
  { name: "iPhone 14", dev: devices["iPhone 14"] },
  { name: "Generic 390", dev: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36" } },
];

const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
let fails = 0;

async function openScn(page, title = /Einschalten, Lautstärke/) {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  const clickBtn = async (name) => { const l = page.getByRole("button", { name }); if (await l.count()) { await l.first().click({ force: true }); await page.waitForTimeout(280); return true; } return false; };
  await clickBtn(/^SRC\b/);
  await clickBtn(/Funkgerät/);
  await clickBtn(/Bedienung üben/);
  for (let i = 0; i < 4; i++) { if (await clickBtn(title)) return; await clickBtn("Weiter ›"); }
  throw new Error("tile not found " + title);
}

const info = (page) => page.evaluate(() => {
  const t = document.body.innerText;
  const m = t.match(/Schritt\s+(\d+)\s+von\s+(\d+)/);
  return { cur: m ? +m[1] : 0, short: /Noch zu kurz/.test(t), nope: /Noch nicht/.test(t) };
});

async function center(page, sel) {
  await page.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(120);
  const bb = await page.locator(sel).first().boundingBox();
  return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 };
}

/* one touch sequence; events = [{at, kind, jitter?}] */
async function touchHold(page, cdp, pt, ms, mid) {
  const tp = (x, y) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(pt.x, pt.y) });
  const t0 = Date.now();
  let cancelled = false;
  const sched = (mid || []).slice().sort((a, c) => a.at - c.at);
  for (const ev of sched) {
    const wait = ev.at - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    if (ev.kind === "jitter") await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(pt.x + ev.dx, pt.y + ev.dy) });
    if (ev.kind === "android-longpress") {
      /* what Chrome Android does on a ~500 ms long press: contextmenu + selectstart + dragstart, then it cancels the touch stream
         (a REAL touchCancel via CDP => the browser itself fires pointercancel/touchcancel; no pointerup ever follows) */
      await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y) || document.body;
        const fire = (type, C, init) => { const e = new C(type, { bubbles: true, cancelable: true, composed: true, ...init }); el.dispatchEvent(e); return e; };
        fire("contextmenu", MouseEvent, { clientX: x, clientY: y, button: 2 });
        fire("selectstart", Event, {});
        fire("dragstart", Event, {});
      }, pt);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      cancelled = true;
    }
    if (ev.kind === "contextmenu-only") {
      await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y) || document.body; el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })); }, pt);
    }
  }
  const rest = ms - (Date.now() - t0);
  if (rest > 0) await page.waitForTimeout(rest);
  if (!cancelled) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
}

const CASES = [
  { id: "hold-1100", ms: 1100, mid: [], expect: 2 },
  { id: "hold-1100-jitter", ms: 1100, mid: [{ at: 200, kind: "jitter", dx: 6, dy: -5 }, { at: 400, kind: "jitter", dx: -7, dy: 6 }, { at: 700, kind: "jitter", dx: 9, dy: 9 }], expect: 2 },
  { id: "hold-1400-contextmenu-only", ms: 1400, mid: [{ at: 500, kind: "contextmenu-only" }], expect: 2 },
  { id: "hold-1400-android-longpress-cancel", ms: 1400, mid: [{ at: 500, kind: "android-longpress" }], expect: 2 },
  { id: "hold-1400-cancel-at-350", ms: 1400, mid: [{ at: 350, kind: "android-longpress" }], expect: 2 },
  { id: "short-tap-feedback", ms: 120, mid: [], expect: 1, wantShortMsg: true },
  { id: "double-tap", double: true, expect: 2 },
];


/* ---- other hold keys must survive the same Android long-press cancel ---- */
const tapAt = async (page, sel) => { const pt = await center(page, sel); await page.touchscreen.tap(pt.x, pt.y); await page.waitForTimeout(220); };
async function extraCases(prof, page, cdp) {
  const rows = [];
  const run = async (id, fn) => {
    const row = { profile: prof.name, case: id, ok: false };
    try { row.after = await fn(); row.ok = row.after && row.after.ok; } catch (e) { row.error = String(e.message || e); }
    if (!row.ok) fails++;
    results.push(row);
    console.log((row.ok ? "PASS " : "FAIL ") + prof.name + " / " + id + " " + JSON.stringify(row.after || row.error));
  };
  await run("k16-1s-hold-with-android-cancel", async () => {
    await openScn(page, /Kanal 16, Anrufkanal/);
    await tapAt(page, '[data-hit="up"]'); await tapAt(page, '[data-hit="k16"]'); await tapAt(page, '[data-hit="s4"]');
    const pt = await center(page, '[data-hit="k16"]');
    await touchHold(page, cdp, pt, 1400, [{ at: 500, kind: "android-longpress" }]);
    const r = await info(page); const done = await page.evaluate(() => /Geschafft/.test(document.body.innerText));
    return { ...r, done, ok: done };
  });
  await run("distress-3s-hold-with-android-cancel", async () => {
    await openScn(page, /Einfacher Notalarm/);
    await tapAt(page, '[data-hit="flap"]');
    const pt = await center(page, '[data-hit="distress"]');
    await touchHold(page, cdp, pt, 3400, [{ at: 600, kind: "android-longpress" }]);
    const r = await info(page);
    return { ...r, ok: r.cur === 3 };
  });
  await run("html-pwr-button-fallback", async () => {
    await openScn(page);
    const btn = page.getByRole("button", { name: /Einschalten \(PWR\)/ });
    const n = await btn.count();
    if (n) await btn.first().click();
    await page.waitForTimeout(300);
    const r = await info(page);
    return { ...r, btn: n, ok: n > 0 && r.cur === 2 };
  });
  await run("contextmenu-default-prevented-everywhere", async () => {
    await openScn(page);
    const res = await page.evaluate(() => {
      const out = {};
      for (const hit of ["pwr", "k16", "up", "s1", "ent", "menu"]) {
        const el = document.querySelector('[data-hit="' + hit + '"]');
        if (!el) { out[hit] = "missing"; continue; }
        const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
        el.dispatchEvent(ev); out[hit] = ev.defaultPrevented;
      }
      const cs = getComputedStyle(document.querySelector('[data-hit="pwr"]'));
      out.touchAction = cs.touchAction; out.userSelect = cs.userSelect || cs.webkitUserSelect;
      return out;
    });
    const ok = ["pwr", "k16", "up", "s1", "ent", "menu"].every((k) => res[k] === true) && res.touchAction === "none";
    return { ...res, ok };
  });
  await run("build-label-visible", async () => {
    await openScn(page);
    const t = await page.locator("body").innerText();
    const m = t.match(/Schritt 1 von 4 · (v[0-9a-f]{7}|vdev)/);
    return { label: m && m[1], ok: !!m };
  });
}

for (const prof of PROFILES) {
  const ctx = await b.newContext({ ...prof.dev, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  for (const c of CASES) {
    const row = { profile: prof.name, case: c.id, ok: false };
    try {
      await openScn(page);
      const pt = await center(page, '[data-hit="pwr"]');
      if (c.double) {
        for (let i = 0; i < 2; i++) { await page.touchscreen.tap(pt.x, pt.y); await page.waitForTimeout(150); }
        await page.waitForTimeout(300);
      } else {
        await touchHold(page, cdp, pt, c.ms, c.mid);
      }
      const r = await info(page);
      row.after = r;
      row.ok = r.cur === c.expect && (!c.wantShortMsg || r.short);
      if (!row.ok) await page.screenshot({ path: OUT + "/touchfail-" + prof.name.replace(/\W+/g, "") + "-" + c.id + ".png" });
    } catch (e) { row.error = String(e.message || e); }
    if (!row.ok) fails++;
    results.push(row);
    console.log((row.ok ? "PASS " : "FAIL ") + prof.name + " / " + c.id + " " + JSON.stringify(row.after || row.error));
  }
  await extraCases(prof, page, cdp);
  if (errors.length) console.log("page errors:", errors);
  await ctx.close();
}
writeFileSync(OUT + "/touch-report.json", JSON.stringify({ fails, results }, null, 2));
console.log("touch cases:", results.length, "fails:", fails);
await b.close();
process.exit(fails ? 1 : 0);
