/** Layout guard: at every phone size all Bedienung controls are >= 44 px, inside the screen, tappable (not covered), and never overlap. */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "fs";
const URL = process.env.URL || "http://127.0.0.1:4176/";
const OUT = process.env.SHOT_DIR || "/workspace/bedienung-fix";
mkdirSync(OUT, { recursive: true });
const WIDTHS = [360, 375, 390, 412, 430];
const HEIGHTS = [640, 740, 844, 926];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let fails = 0; const rows = [];
for (const w of WIDTHS) for (const h of HEIGHTS) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: "networkidle" });
  const click = async (n) => { const l = page.getByRole("button", { name: n }); if (await l.count()) { await l.first().click({ force: true }); await page.waitForTimeout(250); } };
  await click(/^SRC\b/); await click(/Funkgerät/); await click(/Bedienung üben/);
  for (let i = 0; i < 3; i++) { if (await page.getByRole("button", { name: /Einschalten, Lautstärke/ }).count()) break; await click("Weiter ›"); }
  await click(/Einschalten, Lautstärke/);
  /* open the flap so DISTRESS exists too */
  await page.evaluate(() => { const f = document.querySelector('[data-hit="flap"]'); if (f) f.scrollIntoView({ block: "center" }); });
  const res = await page.evaluate(async () => {
    const out = { problems: [], count: 0 };
    const vw = window.innerWidth;
    const els = [...document.querySelectorAll("[data-hit]")];
    const boxes = [];
    for (const el of els) {
      const id = el.getAttribute("data-hit");
      el.scrollIntoView({ block: "center" });
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const r = el.getBoundingClientRect();
      boxes.push({ id, el });
      out.count++;
      if (r.width < 44 || r.height < 44) out.problems.push(id + " too small " + Math.round(r.width) + "x" + Math.round(r.height));
      if (r.left < 0 || r.right > vw + 0.5) out.problems.push(id + " outside screen " + Math.round(r.left) + ".." + Math.round(r.right));
      const kn = el.querySelector("[data-knob]"); const kr = kn ? kn.getBoundingClientRect() : r;
      const top = document.elementFromPoint(kr.left + kr.width / 2, kr.top + kr.height / 2);
      if (!(top && (el === top || el.contains(top)))) out.problems.push(id + " covered by " + (top ? (top.getAttribute("data-hit") || top.tagName) : "nothing"));
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i].el, B = boxes[j].el;
      if (A.contains(B) || B.contains(A)) continue;
      const a = A.getBoundingClientRect(), c = B.getBoundingClientRect();
      /* compare in page coordinates (scroll offsets differ per element) */
      const ay = a.top + 0, cy = c.top + 0; void ay; void cy;
    }
    return out;
  });
  /* overlap check in document coordinates of the scroll container */
  const ov = await page.evaluate(() => {
    const sc = document.querySelector("[data-rig-scroll]");
    sc.scrollTop = 0;
    const base = sc.getBoundingClientRect().top;
    const els = [...sc.querySelectorAll("[data-hit]")].map((el) => { const r = el.getBoundingClientRect(); return { id: el.getAttribute("data-hit"), el, x: r.left, y: r.top - base + sc.scrollTop, w: r.width, h: r.height }; });
    const probs = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const A = els[i], B = els[j];
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (ox > 0.5 && oy > 0.5) probs.push(A.id + " overlaps " + B.id + " " + Math.round(ox) + "x" + Math.round(oy));
    }
    return { probs, hscroll: document.documentElement.scrollWidth > window.innerWidth + 1 || sc.scrollWidth > sc.clientWidth + 1 };
  });
  const problems = [...res.problems, ...ov.probs, ...(ov.hscroll ? ["horizontal overflow"] : [])];
  rows.push({ w, h, controls: res.count, problems });
  if (problems.length) { fails++; await page.screenshot({ path: OUT + "/layout-fail-" + w + "x" + h + ".png" }); }
  console.log((problems.length ? "FAIL " : "PASS ") + w + "x" + h + " controls=" + res.count + (problems.length ? " " + problems.join("; ") : ""));
  await ctx.close();
}
writeFileSync(OUT + "/layout-report.json", JSON.stringify({ fails, rows }, null, 2));
await b.close();
process.exit(fails ? 1 : 0);
