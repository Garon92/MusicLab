/* MUSICLAB · native — the page's side of the Android app (android/), which loads this page from its own assets and
   lends it window.MusicLabAndroid. In a browser there is no such object and this file does nothing.

   In the app: a saved file goes to Downloads in pieces (App.download, and every link with a download attribute), a
   share opens Android's share sheet with a link (App.share) or a file (App.shareFile), a shared link carries the public
   address (App.siteAddress) instead of the app's private one, the back gesture closes what is open (MusicLabBack), the
   music stops when the app leaves the screen (MusicLabPause), the screen stays on while it plays, the page can say which
   version it is (App.version) and bring a newer one (App.Updates), and the app hears which face is shown (setMode) and
   when it is ready to replace the splash. */
(() => {
  "use strict";
  const bridge = window.MusicLabAndroid;
  if (!bridge) return;
  const html = document.documentElement;
  html.classList.add("android");

  // The page lives at https://appassets.androidplatform.net/www/ inside the app; whoever receives a link opens the site.
  const SITE = "https://garon92.github.io/MusicLab/";
  const OWN = /https:\/\/appassets\.androidplatform\.net\/www\/(?:index\.html)?/g;
  App.siteAddress = SITE;
  const publicText = (value) => String(value ?? "").replace(OWN, SITE);

  // The APK is the app's offline copy: no service worker keeps a second one (main.js registers it on https).
  try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, "register", { configurable: true, value: () => Promise.reject(new Error("MusicLab for Android has no service worker")) }); } catch {}

  /* ── Files: base64 pieces of 384 KiB (512 KiB of text each), so a long WAV never becomes one giant string. The app
     writes them to Download/MusicLab and says where in a toast; a piece that fails ends the file with a word. ── */
  const PIECE = 384 * 1024;
  const base64 = (part) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { const s = String(reader.result); resolve(s.slice(s.indexOf(",") + 1)); };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(part);
  });
  async function save(blob, name, end = (token) => bridge.saveEnd(token)) {
    let token = "";
    try {
      if (!(blob instanceof Blob)) blob = new Blob([blob ?? ""]);
      token = bridge.saveBegin(String(name || "MusicLab"), blob.type || "");
      if (!token) return false;
      for (let at = 0; at < blob.size; at += PIECE) if (!bridge.saveChunk(token, await base64(blob.slice(at, at + PIECE)))) { token = ""; return false; }
      const done = end(token);
      token = "";
      return done;
    } catch {
      if (token) try { bridge.saveAbort(token); } catch {}
      return false;
    }
  }
  const saveUrl = async (url, name) => { try { return await save(await (await fetch(url)).blob(), name); } catch { return false; } };
  window.MusicLabSaveUrl = saveUrl; // the app's way in for a download the page did not hand over itself
  const saving = (a) => a.hasAttribute("download") && /^(?:blob|data):/i.test(a.href);
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!saving(this)) return anchorClick.call(this);
    void saveUrl(this.href, this.getAttribute("download") || "");
  };
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[download]") : null;
    if (!a || !saving(a)) return;
    e.preventDefault();
    void saveUrl(a.href, a.getAttribute("download") || "");
  }, true);

  // main.js defines App.download and App.share after this file: the app's versions stay, the page's are kept behind them.
  const pageOwn = {};

  // Android's share sheet: the text with the link after it, every address in them the site's. Without the sheet, the
  // page's own way (navigator.share, then the clipboard) with the same public link.
  async function share(data = {}) {
    const title = publicText(data?.title), text = publicText(data?.text), url = publicText(data?.url);
    const body = text && url && !text.includes(url) ? text + "\n" + url : text || url;
    try { if (bridge.share(title, body)) return "shared"; } catch {}
    const page = pageOwn.share;
    return typeof page === "function" ? page({ ...data, title, text, url }) : "failed";
  }

  // The file itself to another app (WhatsApp, an e-mail): the same pieces, and the sheet in place of Downloads.
  const canShareFile = () => typeof bridge.saveShare === "function";
  const shareFile = async (blob, name, title) => (await save(blob, name, (token) => bridge.saveShare(token, String(title || "")))) ? "shared" : "failed";

  for (const [key, value] of [["download", (blob, name) => save(blob, name)], ["share", share], ["canShareFile", canShareFile], ["shareFile", shareFile]]) {
    pageOwn[key] = App[key];
    Object.defineProperty(App, key, { configurable: true, enumerable: true, get: () => value, set: (f) => { pageOwn[key] = f; } });
  }

  /* ── The version, and a newer one (Updates.kt in the app). The app asks GitHub when it opens or comes back, every few
     hours at most; `at` is what it said last: {state, version, size, done, why, allowed}, the state one of "" (nothing
     known), checking, current, found, loading (done 0 to 1), failed; allowed is false until Android was told that
     MusicLab may install. get() fetches the newer one and opens Android's installer
     over the app. The band offers it on a card and on the parents' page, the console in FILE and on the status line.
     An offer that comes by itself comes once a day at most (due): a version may be out every day. ── */
  try { App.version = String(bridge.version() || ""); } catch {}
  const SAID = "musiclab.update.v1", DAY = 20 * 3600e3; // shorter than a day, so one who opens the app every evening gets it every evening
  if (App.version) {
    const NOTHING = { state: "", version: "", size: 0, done: 0, why: "", allowed: true };
    const Updates = App.Updates = {
      at: NOTHING,
      check(now) { try { bridge.updateCheck(!!now); } catch {} },
      get() { try { bridge.updateGet(); } catch {} },
      stop() { try { bridge.updateStop(); } catch {} },
      get newer() { return ["found", "loading"].includes(Updates.at.state) || Updates.at.state === "failed" && !!Updates.at.version; },
      get due() { let last = 0; try { last = +localStorage.getItem(SAID) || 0; } catch {} return Updates.at.state === "found" && !(Date.now() - last < DAY && Date.now() >= last); },
      offered() { try { localStorage.setItem(SAID, Date.now()); } catch {} },
    };
    window.MusicLabUpdate = (step) => {
      Updates.at = { ...NOTHING, ...step };
      try { App.KidsView?.updated?.(); } catch (e) { console.warn(e); }
      try { App.Top?.updated?.(!kids()); } catch (e) { console.warn(e); }
    };
  }
  // The page of the newest version in the browser, for when the app cannot fetch it.
  App.getNewest = () => { location.href = "https://github.com/Garon92/MusicLab/releases/latest"; };

  /* ── The face: Android colours the window around the page for it, and the splash goes once it is on screen. ── */
  const kids = () => html.classList.contains("face-kids") || document.body.classList.contains("band-open");
  let mode = "";
  const report = () => {
    const now = kids() ? "kids" : "pro";
    if (now !== mode) { mode = now; try { bridge.setMode(now); } catch {} }
  };
  for (const target of [html, document.body]) new MutationObserver(report).observe(target, { attributes: true, attributeFilter: ["class"] });
  report();
  const shown = () => kids() ? !document.getElementById("kids-root")?.hidden : !!(App.P && document.querySelector("#ed canvas"));
  let tries = 0;
  const ready = () => { if (shown()) { try { bridge.ready(); } catch {} App.Updates?.check(); } else if (++tries < 250) setTimeout(ready, 60); };
  setTimeout(ready, 0);

  /* ── Back: the kids' face closes what it has open (App.Kids.back), the console likewise (App.back). false: nothing
     was open, and the app steps back to the home screen. ── */
  window.MusicLabBack = () => {
    try { return (kids() ? App.Kids?.back?.() : App.back?.()) === true; } catch { return false; }
  };

  /* ── Leaving the screen and coming back (phone.js): the transport stops and the audio clock rests. The screen stays on
     through the app's own window. ── */
  window.MusicLabPause = App.rest;
  window.MusicLabResume = () => { App.wake(); App.KidsView?.arrived?.(); App.Updates?.check(); };
  App.screenOn = (on) => { try { bridge.keepAwake(on); } catch {} };

  // The screen's rounded corners: var(--corner) is their radius, for whatever sits right in a corner of the page.
  try { html.style.setProperty("--corner", (Number(bridge.corner()) || 0) + "px"); } catch {}

  // The cutout as the page reads it: env(safe-area-inset-*), which counts only with viewport-fit=cover. The app keeps
  // the page clear of the cutout until this shows that the page reads it itself.
  window.MusicLabSafeArea = () => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    document.body.append(probe);
    const s = getComputedStyle(probe), px = (v) => parseFloat(v) || 0;
    const area = { cover: /viewport-fit\s*=\s*cover/i.test(document.querySelector('meta[name="viewport"]')?.content || ""), top: px(s.paddingTop), right: px(s.paddingRight), bottom: px(s.paddingBottom), left: px(s.paddingLeft) };
    probe.remove();
    return area;
  };
})();
