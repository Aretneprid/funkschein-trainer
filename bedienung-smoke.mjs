/**
 * Walks every Bedienung (PROCS2) scenario at a phone viewport and asserts
 * each step completes by tapping/holding the expected control.
 */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "fs";

const URL = process.env.URL || "http://127.0.0.1:4176/";
const OUT = process.env.SHOT_DIR || "/workspace/bedienung-fix";
mkdirSync(OUT, { recursive: true });

const VIEW = { width: 390, height: 844 };

const SRC = [
  { id: "dsimple", title: /Einfacher Notalarm/ },
  { id: "dnat", title: /Notalarm mit Art der Not/ },
  { id: "dcan", title: /Notalarm stornieren/ },
  { id: "ind", title: /DSC-Einzelanruf Individual Call/ },
  { id: "vs", title: /Einschalten, Lautstärke/ },
  { id: "k16", title: /Kanal 16, Anrufkanal/ },
  { id: "pow", title: /Sendeleistung/ },
  { id: "grp", title: /Kanalgruppe/ },
  { id: "dw", title: /Zwei-\/Dreikanalwache|Zweikanalwache/ },
  { id: "scan", title: /Suchlauf mit TAG/ },
  { id: "rxal", title: /Empfangenen Notalarm bearbeiten/ },
  { id: "urg", title: /Dringlichkeitsanruf An alle/ },
  { id: "saf", title: /Sicherheitsanruf An alle/ },
  { id: "grpcall", title: /Gruppenruf Group Call/ },
  { id: "loop", title: /DSC Loop Test/ },
];
const UBI = [
  { id: "atis", title: /ATIS-Betrieb/ },
  { id: "vs", title: /Einschalten, Lautstärke/ },
  { id: "k16", title: /Kanal 16, Anrufkanal/ },
  { id: "pow", title: /Sendeleistung/ },
  { id: "grp", title: /Kanalgruppe/ },
  { id: "dw", title: /Zwei-\/Dreikanalwache|Zweikanalwache/ },
  { id: "scan", title: /Suchlauf mit TAG/ },
  { id: "nodsc", title: /DISTRESS-Taste im Binnenmodus/ },
  { id: "kan", title: /Kanalwahl und Sendeleistung Binnen/ },
];

/** Planned taps for each scenario. Actions run in order; each item may complete one step. */
const PLANS = {
  vs: [
    { step: 1, act: "hold", hit: "pwr", ms: 1100 },
    { step: 2, act: "tap", hit: "pwr" },
    { step: 3, act: "tap", hit: "kdn", n: 4 },
    { step: 4, act: "tap", hit: "kup", n: 4 },
  ],
  k16: [
    { step: 1, act: "tap", hit: "dn" },
    { step: 2, act: "tap", hit: "k16" },
    { step: 3, act: "tap", hit: "s4" }, // CHAN
    { step: 4, act: "hold", hit: "k16", ms: 1100 },
  ],
  pow: [
    { step: 1, act: "tap", hit: "s3" }, // HI/LO
  ],
  grp_SRC: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "dn", n: 2 },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 3 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "ent" }, // INT already selected
    { step: 5, act: "tap", hit: "s1" }, // EXIT
  ],
  grp_UBI: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "dn", n: 2 },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 3 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "dn" }, // ATIS
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "s1" },
  ],
  dw: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 1, act: "tap", hit: "dn", n: 2 },
    { step: 1, act: "tap", hit: "ent" },
    { step: 1, act: "tap", hit: "dn", n: 2 },
    { step: 1, act: "tap", hit: "ent" },
    { step: 2, act: "tap", hit: "s1" }, // EXIT
    { step: 3, act: "tap", hit: "dn" },
    { step: 4, act: "tap", hit: "s2" }, // DW
    { step: 5, act: "tap", hit: "s2" },
  ],
  scan: [
    { step: 1, act: "tap", hit: "right" },
    { step: 2, act: "tap", hit: "s1" }, // TAG
    { step: 3, act: "tap", hit: "left" },
    { step: 4, act: "tap", hit: "s1" }, // SCAN
    { step: 5, act: "tap", hit: "clear" },
  ],
  dsimple: [
    { step: 1, act: "tap", hit: "flap" },
    { step: 2, act: "hold", hit: "distress", ms: 3200 },
    { step: 3, act: "button", name: /^Weiter$/ },
  ],
  dnat: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 3 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "dn", n: 2 }, // Flooding
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "flap" },
    { step: 5, act: "hold", hit: "distress", ms: 3200 },
  ],
  dcan: [
    { step: 1, act: "tap", hit: "flap" },
    { step: 1, act: "hold", hit: "distress", ms: 3200 },
    { step: 2, act: "tap", hit: "s3" }, // CANCEL
    { step: 3, act: "tap", hit: "s3" }, // CONTINUE
    { step: 4, act: "tap", hit: "s3" }, // FINISH
    { step: 5, act: "tap", hit: "s1" }, // EXIT
  ],
  ind: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 1, act: "tap", hit: "ent" },
    { step: 1, act: "tap", hit: "ent" },
    { step: 2, act: "tap", hit: "ent" }, // Manual Input
    { step: 3, act: "tap", hit: "ent" }, // channel
    { step: 4, act: "tap", hit: "s3" }, // CALL
    { step: 5, act: "button", name: /Gegenstelle bestätigt/ },
    { step: 6, act: "tap", hit: "s1" }, // ALARM OFF
  ],
  rxal: [
    { step: 1, act: "tap", hit: "s1" }, // ALARM OFF
    { step: 2, act: "tap", hit: "s1" }, // ACK
    { step: 3, act: "tap", hit: "menu" },
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "dn", n: 4 },
    { step: 5, act: "tap", hit: "ent" },
  ],
  urg: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 2 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "s3" }, // CALL
    { step: 6, act: "tap", hit: "s1" }, // EXIT
  ],
  saf: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 2 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "dn" },
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "s3" },
    { step: 6, act: "tap", hit: "s1" },
  ],
  grpcall: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn" },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "ent" },
    { step: 5, act: "tap", hit: "ent" },
    { step: 6, act: "tap", hit: "s3" },
    { step: 7, act: "tap", hit: "s1" },
  ],
  loop: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "dn" },
    { step: 2, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "up" },
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "s1" },
  ],
  nodsc: [
    { step: 1, act: "tap", hit: "flap" },
    { step: 2, act: "hold", hit: "distress", ms: 3200 },
    { step: 3, act: "tap", hit: "s1" },
  ],
  kan: [
    { step: 1, act: "tap", hit: "dn", n: 6 },
    { step: 2, act: "button", name: /^Weiter$/ },
    { step: 3, act: "tap", hit: "up", n: 12 },
    { step: 4, act: "tap", hit: "s3" },
  ],
  atis: [
    { step: 1, act: "tap", hit: "menu" },
    { step: 2, act: "tap", hit: "dn", n: 4 },
    { step: 3, act: "tap", hit: "clear" },
    { step: 3, act: "tap", hit: "menu" },
    { step: 3, act: "tap", hit: "dn", n: 2 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn", n: 3 },
    { step: 3, act: "tap", hit: "ent" },
    { step: 3, act: "tap", hit: "dn" }, // ATIS (from INT? UBI starts ATIS but list opens at INT)
    { step: 3, act: "tap", hit: "ent" },
    { step: 4, act: "tap", hit: "s1" }, // EXIT to main
    { step: 4, act: "hold", hit: "ptt", ms: 400 }, // PTT down/up via hold then release
  ],
};

function planFor(id, cert) {
  if (id === "grp") return PLANS[cert === "UBI" ? "grp_UBI" : "grp_SRC"];
  return PLANS[id];
}

const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await b.newContext({
  viewport: VIEW,
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

async function stepInfo() {
  return page.evaluate(() => {
    const t = document.body.innerText;
    const m = t.match(/Schritt\s+(\d+)\s+von\s+(\d+)/);
    const done = /Ablauf komplett|Geschafft/.test(t);
    const fail = /Noch nicht|Noch zu kurz/.test(t);
    const msg = (t.match(/Noch nicht[^\n]*|Noch zu kurz[^\n]*/ ) || [""])[0];
    return { cur: m ? +m[1] : (done ? 99 : 0), total: m ? +m[2] : 0, done, fail, msg };
  });
}

/* Scroll the control into view, then make sure nothing sits on top of it (sticky LCD, overlap...) at the point we tap. */
async function boxOf(hit) {
  const loc = page.locator('[data-hit="' + hit + '"]').first();
  if (!(await loc.count())) return null;
  const r = await page.evaluate(async (h) => {
    const el = document.querySelector('[data-hit="' + h + '"]');
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const bb = el.getBoundingClientRect();
    const knob = el.querySelector("[data-knob]");
    const kb = knob ? knob.getBoundingClientRect() : null;
    const x = kb ? kb.left + kb.width / 2 : bb.left + bb.width / 2;
    const y = kb ? kb.top + kb.height / 2 : bb.top + bb.height / 2;
    const top = document.elementFromPoint(x, y);
    const covered = !(top && (el === top || el.contains(top)));
    const vw = window.innerWidth, vh = window.innerHeight;
    return { x: bb.left, y: bb.top, width: bb.width, height: bb.height, px: x, py: y, covered, offscreen: x < 0 || y < 0 || x > vw || y > vh, coveredBy: covered && top ? (top.getAttribute("data-hit") || top.tagName) : "" };
  }, hit);
  if (!r) return null;
  if (r.covered || r.offscreen) throw new Error("control not tappable: " + hit + " " + JSON.stringify(r));
  return r;
}

async function doAct(act) {
  const n = act.n || 1;
  for (let i = 0; i < n; i++) {
    if (act.act === "button") {
      const btn = page.getByRole("button", { name: act.name });
      await btn.first().click({ force: true, timeout: 5000 });
    } else if (act.act === "wheel") {
      const box = await boxOf(act.hit);
      if (!box) throw new Error("missing " + act.hit);
      await page.mouse.move(box.px, box.py);
      await page.mouse.wheel(0, act.dy || 120);
    } else if (act.act === "hold") {
      const box = await boxOf(act.hit);
      if (!box) throw new Error("missing " + act.hit);
      await page.mouse.move(box.px, box.py);
      await page.mouse.down();
      await page.waitForTimeout(act.ms || 1100);
      await page.mouse.up();
    } else if (act.act === "tap") {
      const box = await boxOf(act.hit);
      if (!box) throw new Error("missing " + act.hit);
      await page.touchscreen.tap(box.px, box.py);
    } else {
      throw new Error("unknown act " + act.act);
    }
    await page.waitForTimeout(180);
  }
}

async function dismissUbiKind() {
  const voll = page.getByRole("button", { name: /Vollprüfung UBI/ });
  if (await voll.count()) {
    await voll.first().click();
    await page.waitForTimeout(300);
  }
}

async function pickCert(cert) {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  const certBtn = page.getByRole("button", { name: new RegExp("^" + cert + "\\b") });
  if (await certBtn.count()) {
    await certBtn.first().click();
    await page.waitForTimeout(300);
  }
  if (cert === "UBI") await dismissUbiKind();
}

async function openAblauf(cert) {
  await pickCert(cert);
  if (cert === "UBI") await dismissUbiKind();
  const funk = page.getByRole("button", { name: /Funkgerät/ });
  if (await funk.count()) {
    await funk.first().click();
    await page.waitForTimeout(250);
  }
  const pill = page.getByRole("button", { name: new RegExp("^" + cert + "$") });
  if (await pill.count()) {
    await pill.last().click();
    await page.waitForTimeout(250);
  }
  if (cert === "UBI") await dismissUbiKind();
  const funk2 = page.getByRole("button", { name: /Funkgerät/ });
  if (await funk2.count()) {
    await funk2.first().click();
    await page.waitForTimeout(250);
  }
  const bed = page.getByRole("button", { name: /Bedienung üben/ });
  if (await bed.count()) {
    await bed.first().click();
    await page.waitForTimeout(300);
  }
}

async function backToList() {
  // If a scenario is open, the named back control is "Bedienung"
  for (let i = 0; i < 3; i++) {
    const tileHint = page.getByRole("button", { name: /Einschalten, Lautstärke|Einfacher Notalarm|ATIS-Betrieb/ });
    if (await tileHint.count()) return;
    const back = page.getByRole("button", { name: /^(‹ )?Bedienung$/ });
    if (await back.count()) {
      await back.first().click({ force: true });
      await page.waitForTimeout(250);
      continue;
    }
    const bed = page.getByRole("button", { name: /Bedienung üben/ });
    if (await bed.count()) {
      await bed.first().click({ force: true });
      await page.waitForTimeout(300);
    }
    return;
  }
}

async function openScenario(title) {
  await backToList();
  for (let pageTry = 0; pageTry < 6; pageTry++) {
    const tile = page.getByRole("button", { name: title });
    if (await tile.count()) {
      await tile.first().click({ force: true });
      await page.waitForTimeout(300);
      return;
    }
    const next = page.getByRole("button", { name: "Weiter ›" });
    if ((await next.count()) && await next.first().isEnabled()) {
      await next.first().click({ force: true });
      await page.waitForTimeout(250);
      continue;
    }
    // wrap to first page and stop
    const prev = page.getByRole("button", { name: "Vorherige" });
    while ((await prev.count()) && await prev.first().isEnabled()) {
      await prev.first().click({ force: true });
      await page.waitForTimeout(200);
    }
    break;
  }
  const names = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => (b.innerText || "").split("\n")[0]).slice(0, 30));
  throw new Error("scenario tile missing: " + title + " buttons=" + JSON.stringify(names));
}

const report = [];
let passed = 0, failed = 0, stepsOk = 0, stepsFail = 0;

async function runCert(cert, list) {
  await openAblauf(cert);
  for (const sc of list) {
    const row = { cert, id: sc.id, title: String(sc.title), steps: [], ok: false, error: "" };
    try {
      await openScenario(sc.title);
      const info0 = await stepInfo();
      const plan = planFor(sc.id, cert);
      if (!plan) throw new Error("no plan");
      const total = info0.total || plan.filter((a, i, arr) => arr.findIndex((x) => x.step === a.step) === i).length;
      // sanity: expected keys exist
      const hits = [...new Set(plan.filter((a) => a.hit).map((a) => a.hit))];
      for (const h of hits) {
        // some hits appear only later (EXIT, CALL, ALARM OFF, CANCEL, distress after flap)
        if (["s1", "s2", "s3", "s4", "distress"].indexOf(h) >= 0) continue;
        const b = await boxOf(h);
        if (!b) throw new Error("control not visible at start: " + h);
        if (b.width < 44 || b.height < 44) throw new Error("tap target below 44 px: " + h + " " + Math.round(b.width) + "x" + Math.round(b.height));
      }
      if (sc.id === "vs" && cert === "SRC") {
        // overlap check + before-like after screenshot later
        const ov = await page.evaluate(() => {
          const k16 = document.querySelector('[data-hit="k16"]');
          const pwr = document.querySelector('[data-hit="pwr"]');
          if (!k16 || !pwr) return { err: "missing" };
          const a = k16.getBoundingClientRect(), b = pwr.getBoundingClientRect();
          const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return { ox, oy, area: ox * oy, k16: { x: a.x, y: a.y, w: a.width, h: a.height }, pwr: { x: b.x, y: b.y, w: b.width, h: b.height } };
        });
        row.overlap = ov;
        if (ov.area > 2) throw new Error("16/C still overlaps knob: " + JSON.stringify(ov));
        await page.screenshot({ path: OUT + "/after-step1.png", animations: "disabled" });
      }
      let expected = 1;
      for (const act of plan) {
        const before = await stepInfo();
        await doAct(act);
        const after = await stepInfo();
        // After the last action of a step, we should have advanced
        const lastOfStep = plan.indexOf(act) === plan.map((a) => a.step).lastIndexOf(act.step);
        if (lastOfStep) {
          const wantDone = act.step === total;
          const ok = wantDone ? after.done : (after.cur === act.step + 1 || after.done);
          row.steps.push({ step: act.step, act, before, after, ok, failMsg: after.msg });
          if (ok) {
            stepsOk += 1;
            expected = act.step + 1;
          } else {
            stepsFail += 1;
            await page.screenshot({ path: OUT + "/fail-" + cert + "-" + sc.id + "-s" + act.step + ".png", animations: "disabled" });
            throw new Error("step " + act.step + " did not advance: " + JSON.stringify({ before, after, act }));
          }
        }
      }
      const end = await stepInfo();
      if (!end.done) throw new Error("scenario not marked done: " + JSON.stringify(end));
      row.ok = true;
      passed += 1;
    } catch (e) {
      row.ok = false;
      row.error = e && e.message ? e.message : String(e);
      failed += 1;
      try { await page.screenshot({ path: OUT + "/fail-" + cert + "-" + sc.id + ".png", animations: "disabled" }); } catch (_e) { /* */ }
    }
    report.push(row);
    console.log((row.ok ? "PASS" : "FAIL") + " " + cert + " " + sc.id + (row.error ? "  " + row.error : "") + (row.steps ? "  steps=" + row.steps.length : ""));
  }
}

await runCert("SRC", SRC);
await runCert("UBI", UBI);

const extra = { errors, passed, failed, stepsOk, stepsFail, scenarios: report.length };
writeFileSync(OUT + "/smoke-report.json", JSON.stringify({ extra, report }, null, 2));
console.log("\n==== SUMMARY ====");
console.log(JSON.stringify(extra, null, 2));
if (failed || stepsFail) process.exit(1);
await ctx.close();
await b.close();
