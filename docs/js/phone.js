/* MUSICLAB · phone — what a phone or tablet needs from the page to be a music app: sound from an iPhone whose ring
   switch is on silent, a screen that stays on while the music plays, taps that count after a drag, and quiet once the
   page has left the screen.
   Where a browser has no such call nothing happens. In the Android app native.js puts the app's own way in place. */
(() => {
  "use strict";

  /* ── Sound past the ring switch. Safari files a page's Web Audio under "ambient" sounds, which an iPhone or iPad on
     silent does not play: the band dances, its meters move and nothing is heard. "playback" is what a music app asks
     for. WebKit opens no microphone under it, so the input asks for "play-and-record" for as long as it is open. ── */
  App.session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };

  /* ── The screen stays on while the transport plays or the tape rolls. A browser takes its lock back from a page that
     goes out of sight, and refuses one to save the battery: it is asked once when the music starts and once after each
     lock it took back, never over and over. ── */
  let lock = null, wanted = false, awake = false;
  App.screenOn = (on) => {
    wanted = on;
    if (!on) { const old = lock; lock = null; old?.release().catch(() => {}); return; }
    try {
      navigator.wakeLock?.request("screen").then((got) => {
        if (!wanted || lock) { got.release().catch(() => {}); return; }
        lock = got;
        got.addEventListener("release", () => { if (lock === got) { lock = null; awake = false; } });
      }).catch(() => {});
    } catch {}
  };
  setInterval(() => {
    const on = !!(App.Seq?.playing || App.taping) && !document.hidden;
    if (on !== awake) { awake = on; App.screenOn(on); }
  }, 250);

  /* ── A finger that drags something is the page's own. Chromium (Android, Windows, Linux) throws whatever a finger lets
     go of while it moves, also where nothing can scroll, and the next tap then only stops that throw: it makes no click.
     After a picture thrown onto the board, or a quick stroke on the effect pad, the next tap was lost. A move the
     browser could not have scrolled with (touch-action) is taken away from it, and nothing is thrown. A slider of the
     browser's own follows these moves itself; WebKit throws nothing here. ── */
  if (!("GestureEvent" in window)) {
    const down = new Map(); // the touches on the glass: where each went down and, once it moved, whether it is the page's
    const fixed = (e, across) => {
      for (; e instanceof Element; e = e.parentElement) {
        const s = getComputedStyle(e), pans = s.touchAction;
        if (pans === "none" || pans === "pinch-zoom" || (pans.includes("pan-") && !(across ? /pan-(x|left|right)/ : /pan-(y|up|down)/).test(pans))) return true;
        if (/auto|scroll/.test(across ? s.overflowX : s.overflowY) && (across ? e.scrollWidth > e.clientWidth : e.scrollHeight > e.clientHeight)) return false;
      }
      return false;
    };
    addEventListener("touchstart", (e) => { for (const t of e.changedTouches) down.set(t.identifier, { x: t.clientX, y: t.clientY, own: null }); }, { capture: true, passive: true });
    addEventListener("touchmove", (e) => {
      let own = false;
      for (const t of e.changedTouches) {
        const from = down.get(t.identifier), dx = t.clientX - from?.x, dy = t.clientY - from?.y;
        if (!from || !(Math.hypot(dx, dy) >= 8)) continue;
        if (from.own === null) from.own = !t.target.matches?.("input[type=range]") && fixed(t.target, Math.abs(dx) > Math.abs(dy));
        if (from.own) own = true;
      }
      if (own && e.cancelable) e.preventDefault();
    }, { capture: true, passive: false });
    for (const type of ["touchend", "touchcancel"]) addEventListener(type, (e) => { for (const t of e.changedTouches) down.delete(t.identifier); }, { capture: true, passive: true });
  }

  /* ── Leaving the screen of a phone: the transport stops as its own button stops it, and the audio clock rests until
     the page comes back, so a silent page costs no battery. The Android app calls these; on an iPhone or iPad "playback"
     would go on behind a locked screen, where Safari used to stop a page by itself. A Mac has the same call and no
     touch, and there the music goes on behind another tab. ── */
  let rested = false;
  App.rest = () => {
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
  App.wake = () => {
    if (!rested) return;
    rested = false;
    try { App.E?.ctx?.resume().catch(() => {}); } catch {}
  };
  if (navigator.audioSession && navigator.maxTouchPoints > 1) document.addEventListener("visibilitychange", () => { if (document.hidden) App.rest(); else App.wake(); });
})();
