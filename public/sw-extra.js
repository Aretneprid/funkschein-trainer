/* Imported by the generated service worker. When a NEW worker replaces an old one, reload the open app windows so a
   phone that kept the app open (installed PWA) really runs the new version instead of the old cached page.
   The navigation must NOT run inside the activate event's waitUntil: the navigation request is handled by this very
   worker and would wait for activation to finish (deadlock). So activation completes first, then we navigate. */
var ftHadPrevious = false;
self.addEventListener("install", function () {
  ftHadPrevious = !!(self.registration && self.registration.active);
});
self.addEventListener("activate", function (event) {
  if (!ftHadPrevious) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      setTimeout(function () {
        list.forEach(function (c) { try { c.navigate(c.url).catch(function () {}); } catch (e) {} });
      }, 800);
    })
  );
});
