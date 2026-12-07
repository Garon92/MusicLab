/* MUSICLAB · native — the page's side of the Android app (android/), which loads this page from its own assets and
   lends it window.MusicLabAndroid. In a browser there is no such object and this file does nothing.

   In the app: a saved file goes to Downloads in pieces (App.download, and every link with a download attribute), a
   share opens Android's share sheet (App.share), a shared link carries the public address (App.siteAddress) instead of
   the app's private one, the back gesture closes what is open (MusicLabBack), the music stops when the app leaves the
   screen (MusicLabPause), the screen stays on while it plays, and the app hears which face is shown (setMode) and when
   it is ready to replace the splash. */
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
  async function save(blob, name) {
    let token = "";
    try {
      if (!(blob instanceof Blob)) blob = new Blob([blob ?? ""]);
      token = bridge.saveBegin(String(name || "MusicLab"), blob.type || "");
      if (!token) return false;
      for (let at = 0; at < blob.size; at += PIECE) if (!bridge.saveChunk(token, await base64(blob.slice(at, at + PIECE)))) { token = ""; return false; }
      const done = bridge.saveEnd(token);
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

  for (const [key, value] of [["download", save], ["share", share]]) {
    pageOwn[key] = App[key];
    Object.defineProperty(App, key, { configurable: true, enumerable: true, get: () => value, set: (f) => { pageOwn[key] = f; } });
  }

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
  const ready = () => { if (shown()) { try { bridge.ready(); } catch {} } else if (++tries < 250) setTimeout(ready, 60); };
  setTimeout(ready, 0);

  /* ── Back: the kids' face closes what it has open (App.Kids.back), the console likewise (App.back). false: nothing
     was open, and the app steps back to the home screen. ── */
  window.MusicLabBack = () => {
    try { return (kids() ? App.Kids?.back?.() : App.back?.()) === true; } catch { return false; }
  };

  /* ── Leaving the screen: the transport stops as its own button stops it, and the audio clock rests until the app
     comes back (MusicLabResume), so a silent page costs no battery in the background. ── */
  let rested = false;
  window.MusicLabPause = () => {
    try {
      if (App.Seq?.playing) {
        if (App.Kids?.active) App.Kids.play();
        else if (App.playToggle) App.playToggle();
        else App.Seq.stop();
      }
    } catch {}
    try { const ctx = App.E?.ctx; if (ctx?.state === "running") { rested = true; ctx.suspend().catch(() => {}); } } catch {}
    return true;
  };
  window.MusicLabResume = () => {
    if (!rested) return;
    rested = false;
    try { App.E?.ctx?.resume().catch(() => {}); } catch {}
  };

  // The screen stays on while the transport plays or the tape rolls.
  let awake = false;
  setInterval(() => {
    const on = !!(App.Seq?.playing || App.taping);
    if (on !== awake) { awake = on; try { bridge.keepAwake(on); } catch {} }
  }, 250);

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
