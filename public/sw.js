// Makes the Home Screen icon open at once instead of on a black screen.
//
// When the app is opened fresh, the phone answers from here first:
//   - Today, if this phone saved a copy of it earlier the same day. The page
//     then refreshes itself (see src/components/FastLaunch.tsx).
//   - Otherwise placeholder boxes, which load the real page behind them.
// Everything else goes to the network as usual. A copy from another day is never
// shown, and signing out deletes it.
//
// To switch this off for good, don't delete the file: phones would keep the old
// one. Replace it with a worker that only calls self.registration.unregister().

const CACHE = "launch-v1";
const COPY = "/saved-today";
const DAY_HEADER = "x-saved-day";

// A page is only answered from here once per launch, so a reload that the page
// itself asks for (after a new version ships, say) always reaches the network.
const ONCE_MS = 5000;
let answeredAt = 0;

// Goes up when the copy is thrown away, so a save already under way can't put it back.
let forgets = 0;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "save") event.waitUntil(save().catch(() => {}));
  if (event.data === "forget") event.waitUntil(forget());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (isHome(url)) event.respondWith(open(request, url));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Names change with content, so a saved file is never out of date.
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
});

// Pages the icon might have been saved from. Recipe pages are left alone: Share
// to Paprika reads those.
function isHome(url) {
  return !url.search && /^\/(today|vote|week(\/[\d-]+)?)?$/.test(url.pathname);
}

async function open(request, url) {
  // Already open somewhere: this is a reload or a link, not a launch.
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (pages.length > 0 || Date.now() - answeredAt < ONCE_MS) return fetch(request);

  if (url.pathname === "/" || url.pathname === "/today") {
    const copy = await todaysCopy();
    if (copy && url.pathname === "/") return Response.redirect("/today", 307);
    if (copy) {
      answeredAt = Date.now();
      return copy;
    }
  }
  answeredAt = Date.now();
  return new Response(PLACEHOLDER, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

async function todaysCopy() {
  const copy = await caches.match(COPY);
  return copy && copy.headers.get(DAY_HEADER) === localDay() ? copy : null;
}

async function forget() {
  forgets++;
  await caches.delete(CACHE);
}

// Fetch Today and keep it, with the scripts, styles and fonts it needs.
async function save() {
  const before = forgets;
  const day = localDay();
  const res = await fetch("/", { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) return;
  // Signed out, or someone whose home is Vote.
  if (new URL(res.url).pathname !== "/today") return forget();

  const html = await res.text();
  // Cut off, or the page hit an error part way through.
  if (!html.trimEnd().endsWith("</html>") || html.includes('$RX("')) return;

  const files = new Set(
    (html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []).map((p) => new URL(p, self.location.origin).href),
  );
  if (before !== forgets) return;
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map((r) => r.url));
  await Promise.allSettled([...files].filter((f) => !have.has(f)).map((f) => cache.add(f)));
  await cache.put(
    COPY,
    new Response(html.replace("<html ", '<html data-saved-copy="" '), {
      headers: { "content-type": "text/html; charset=utf-8", [DAY_HEADER]: day },
    }),
  );
  const copyUrl = new URL(COPY, self.location.origin).href;
  for (const old of have) if (old !== copyUrl && !files.has(old)) await cache.delete(old);
  if (before !== forgets) await caches.delete(CACHE);
}

// Colors and sizes match globals.css, AppHeader and loading.tsx. The real page
// is asked for once this has been drawn, and this stays up until it arrives.
const PLACEHOLDER = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Leber Family Meals</title>
<style>
:root{--paper:#f2f5f0;--card:#fdfefc;--rule2:#e6ebe3;--go:#1c6e62;color-scheme:light}
.dark{--paper:#111715;--card:#1a2320;--rule2:#25302b;--go:#4bab9a;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--paper)}
header{border-bottom:1px solid var(--rule2);padding-top:env(safe-area-inset-top)}
header div{height:56px;max-width:1152px;margin:auto;padding:0 16px;display:flex;align-items:center}
header span{width:32px;height:32px;border-radius:.65rem;background:var(--go)}
main{max-width:672px;margin:auto;padding:20px 16px}
main div{border-radius:1rem;background:var(--rule2);animation:p 1.4s ease-in-out infinite}
@keyframes p{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){main div{animation:none}}
nav{position:fixed;inset:auto 0 0;height:calc(65px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--rule2)}
@media (min-width:640px){nav{display:none}}
</style>
<script>try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}</script>
</head>
<body>
<header><div><span></span></div></header>
<main aria-busy="true" aria-label="Loading">
<div style="height:32px;width:192px;border-radius:.65rem"></div>
<div style="height:160px;margin-top:24px"></div>
<div style="height:160px;margin-top:16px"></div>
</main>
<nav></nav>
<script>requestAnimationFrame(function(){setTimeout(function(){location.replace(location.href)},0)})</script>
</body>
</html>`;
