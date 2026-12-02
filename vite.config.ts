import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir: string, rel: string): string[] => readdirSync(dir).flatMap((n: string) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f, rel + "/" + n) : [rel + "/" + n]; });
/* The ~9.5 MB of speech clips are NOT part of the service-worker install (a failed/slow install would block every app update on a phone). They are cached on first use and warmed in the background. */
const audioFiles = ["spell", "dict", "vocab"].flatMap((d: string) => { try { return walk(join("public/media", d), "media/" + d); } catch (_e) { return []; } }).filter((f: string) => /\.(mp3|m4a|ogg|wav|webm)$/.test(f));

/* Build identity shown in the app (tiny "v<hash>" label) and published as version.json so a running app can tell it is stale. */
const sha = (process.env.GITHUB_SHA || (() => { try { return execSync("git rev-parse HEAD").toString().trim(); } catch (_e) { return "dev"; } })()).slice(0, 7);
const builtAt = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }).format(new Date());

export default defineConfig({
  base: "./",
  define: { __BUILD_ID__: JSON.stringify(sha), __BUILD_TIME__: JSON.stringify(builtAt) },
  plugins: [
    react(),
    {
      name: "ft-version-json",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ id: sha, time: builtAt }) });
        this.emitFile({ type: "asset", fileName: "media-manifest.json", source: JSON.stringify(audioFiles) });
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "favicon-32.png", "apple-touch-icon.png", "media/*.webp"],
      manifest: {
        name: "Funkschein-Trainer",
        short_name: "Funkschein",
        description: "UBI & SRC lernen: Kurs, amtliche Fragen, Prüfungsbögen, Funkgerät IC-M423 und Funk-Simulator.",
        lang: "de",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        theme_color: "#0B2F4D",
        background_color: "#0B2F4D",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webp,mp3,json,webmanifest}"],
        globIgnores: ["version.json", "media-manifest.json", "sw-extra.js", "media/spell/**", "media/dict/**", "media/vocab/**"],
        importScripts: ["sw-extra.js"],
        runtimeCaching: [
          { urlPattern: ({ url }: { url: URL }) => /\/media\/(spell|dict|vocab)\//.test(url.pathname), handler: "CacheFirst", options: { cacheName: "ft-audio", rangeRequests: true, cacheableResponse: { statuses: [200] } } },
        ],
        maximumFileSizeToCacheInBytes: 5000000,
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        cacheId: "funkschein-trainer-v4",
      },
    }),
  ],
});
