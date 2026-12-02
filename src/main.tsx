import { createRoot } from "react-dom/client";
import App from "./App";
import { registerSW } from "virtual:pwa-register";

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    const update = () => { void updateSW(true); };
    (window as unknown as { __ftSwUpdate?: () => void }).__ftSwUpdate = update;
    window.dispatchEvent(new CustomEvent("ft-sw-update", { detail: { update } }));
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { try { void reg.update(); } catch (_e) { /* */ } };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
    });
    window.addEventListener("focus", check);
    window.setInterval(check, 10 * 60 * 1000);
  },
});

createRoot(document.getElementById("root")!).render(<App />);

/* Speech clips are not part of the service-worker install (that keeps updates small and reliable).
   Fetch them quietly in the background so the app also works offline; skipped on data saver / offline. */
function warmAudio() {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!navigator.onLine || (nav.connection && nav.connection.saveData) || typeof caches === "undefined") return;
  fetch("./media-manifest.json", { cache: "no-store" })
    .then((r: Response) => (r.ok ? r.json() : []))
    .then(async (list: string[]) => {
      const cache = await caches.open("ft-audio");
      const queue = list.slice();
      const worker = async () => {
        while (queue.length && navigator.onLine) {
          const rel = queue.shift() as string;
          const url = new URL(rel, document.baseURI).href;
          try {
            if (await cache.match(url)) continue;
            const res = await fetch(url);
            if (res.ok && res.status === 200) await cache.put(url, res);
          } catch (_e) { return; }
          await new Promise((ok) => window.setTimeout(ok, 40));
        }
      };
      await Promise.all([worker(), worker()]);
    })
    .catch(() => { /* offline */ });
}
window.setTimeout(warmAudio, 8000);
