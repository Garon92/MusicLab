/* MUSICLAB · service worker. Once the site has been opened online it starts and plays without a connection, the band
   above all: on a tablet in the car or on a plane. main.js registers it on https, and when a test asks with ?sw.
   - The page: network first, so a deploy is seen on the next visit; offline, the copy fetched last.
   - Stamped files (index.html names them with ?v=) and the band's sounds (?v=SOUNDS in kids-world.js): cache first.
     Their address changes with their content, so a kept copy is never an old one.
   - Anything else of the site (fonts, icons, manifests): network first, the kept copy offline.
   Installing fetches the page, the stamped files it names, the fonts its stylesheet names and the icons, so the first
   visit is enough to go offline. Each page fetched online stocks what the new index names and drops the stamped files
   it no longer names. The band's sounds are kept in IndexedDB as well (core.js): a band opened once online plays offline
   even where this worker never saw its sounds, so they are not fetched on install.
   Raise VERSION with every change to this file: the new worker takes over at once and drops the caches of the old. */
"use strict";
const VERSION = 1;
const SITE = "musiclab-site-" + VERSION, SOUNDS = "musiclab-sounds-" + VERSION;
const ROOT = new URL("./", self.location).href, HOME = new URL(ROOT).pathname;
const SHELL = ["manifest.webmanifest", "kids.webmanifest", "assets/mark.svg",
  ...["console", "band"].flatMap(face => [180, 192, 512].map(size => "assets/icons/" + face + "-" + size + ".png"))].map(p => new URL(p, ROOT).href);

// The stylesheets and scripts the page names with a stamp, as absolute addresses.
const stamped = html => [...html.matchAll(/(?:href|src)="\.\/([^"?]+\?v=[^"]+)"/g)].map(m => new URL(m[1], ROOT).href);
const isPage = url => url.pathname === HOME || url.pathname === HOME + "index.html";

async function keep(cache, url) {
  if (await cache.match(url)) return;
  const response = await fetch(url, { cache: "no-cache" });
  if (response.ok) await cache.put(url, response);
}
// What one version of the page needs: its stamped files and the fonts its font sheet names. Stamped files an older page
// named are dropped; sounds live in their own cache.
async function stock(html) {
  const cache = await caches.open(SITE), files = stamped(html);
  await Promise.all(files.map(url => keep(cache, url)));
  for (const sheet of files.filter(url => /\.css\?/.test(url))) {
    const css = await (await cache.match(sheet))?.text() || "";
    await Promise.all([...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(m => keep(cache, new URL(m[1], sheet).href).catch(() => {})));
  }
  for (const request of await cache.keys()) if (new URL(request.url).searchParams.has("v") && !files.includes(request.url)) await cache.delete(request);
}
async function storePage(response) {
  const html = await response.clone().text();
  await (await caches.open(SITE)).put(ROOT, response);
  await stock(html);
}

self.addEventListener("install", event => event.waitUntil((async () => {
  const response = await fetch(ROOT, { cache: "no-cache" });
  if (!response.ok) throw new Error("THE PAGE ANSWERED " + response.status);
  await storePage(response);
  const cache = await caches.open(SITE);
  await Promise.all(SHELL.map(url => keep(cache, url).catch(() => {})));
  await self.skipWaiting();
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("musiclab-") && key !== SITE && key !== SOUNDS) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || !request.url.startsWith(ROOT)) return; // other sites and uploads go the browser's way
  if (request.mode === "navigate") event.respondWith(page(event, url));
  else if (url.searchParams.has("v")) event.respondWith(lasting(event, url));
  else event.respondWith(fresh(event));
});

// The page, from the network while there is one: offline, the copy fetched last, whatever the query (?kids, a song).
async function page(event, url) {
  try {
    const response = await fetch(event.request);
    if (response.ok && isPage(url)) event.waitUntil(storePage(response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    const kept = isPage(url) && await (await caches.open(SITE)).match(ROOT);
    if (kept) return kept;
    throw error;
  }
}
// A file whose address carries its version: the kept copy, else the network's, kept for next time. A sound keeps
// only its newest version.
async function lasting(event, url) {
  const sound = url.pathname.startsWith(HOME + "audio/kids/"), cache = await caches.open(sound ? SOUNDS : SITE);
  const kept = await cache.match(event.request);
  if (kept) return kept;
  const response = await fetch(event.request);
  if (response.ok && response.status === 200) {
    const copy = response.clone();
    event.waitUntil((async () => {
      if (sound) for (const old of await cache.keys()) if (new URL(old.url).pathname === url.pathname) await cache.delete(old);
      await cache.put(event.request, copy);
    })().catch(() => {}));
  }
  return response;
}
// Any other file of the site: the network's, kept; offline, the kept copy.
async function fresh(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok && response.status === 200 && response.type === "basic") {
      const copy = response.clone();
      event.waitUntil(caches.open(SITE).then(cache => cache.put(event.request, copy)).catch(() => {}));
    }
    return response;
  } catch (error) {
    const kept = await caches.match(event.request);
    if (kept) return kept;
    throw error;
  }
}
