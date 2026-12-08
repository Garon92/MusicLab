/* MUSICLAB · pocket — the console on a phone held sideways. Below the console's smallest window, in landscape, html
   takes the class pocket (pocket.css): one panel at a time fills the screen beside a rail of panels, the transport row
   keeps what plays, records, undoes and files the work, and FIND and KIDS join it. The song's own settings (name, swing,
   signature, key, scale, click, tap tempo) move into the song's view, and the editor's two rows of tools stand in a column
   beside the grid, which takes the whole height. Controls are moved, never copied, so each keeps one home; leaving the
   layout puts them back.
   Upright, style.css asks for the phone to be turned. */
(() => {
  "use strict";
  const UI = App.UI, { h, btn } = UI, { pad2, PATS } = App;
  // The console's smallest window is where its notice used to begin: below that, sideways, the pocket layout.
  const QUERY = "(orientation: landscape) and (max-width: 1039.98px), (orientation: landscape) and (max-height: 584.98px)";
  const VIEWS = [
    ["mx", "CLIPS", "CLIP MATRIX AND MIXER · TAP A CLIP = SELECT · TAP IT AGAIN = EDIT · TAP A TRACK AGAIN = ITS DEVICE"],
    ["song", "SONG", "THE SONG'S SLOTS, ITS PATTERNS AND ITS SETTINGS · TAP A LETTER = ADD IT TO THE SONG"],
    ["ed", "EDIT", "THE NOTES OF THE SELECTED CLIP"],
    ["dv", "DEVICE", "THE INSTRUMENT OF THE SELECTED TRACK"],
    ["fx", "MASTER", "SEND EFFECTS, MASTER EQ AND THE OUTPUT"],
    ["sg", "SIGNAL", "SCOPE, PITCH, SPECTRUM, PHASE AND LEVEL OF WHAT PLAYS"],
  ];
  const HOME = "mx";
  const media = matchMedia(QUERY), root = document.documentElement, $ = (id) => document.getElementById(id);
  let on = false, view = HOME, rail = null, tabs = {}, parked = [], tools = null, song = null, letters = [], ticker = 0;

  // A control moved into the layout leaves a mark where it stood; leaving the layout puts it back on its mark.
  const park = (node, into) => {
    if (!node || !into) return;
    const mark = document.createComment("pocket");
    node.before(mark); parked.push([node, mark]); into.append(node);
  };
  const unpark = () => { for (const [node, mark] of parked.reverse()) { if (mark.parentNode) mark.replaceWith(node); } parked = []; };

  function build() {
    if (rail) return;
    rail = h("nav", { id: "pk-rail", "aria-label": "Panels" });
    for (const [id, name, tip] of VIEWS) {
      const b = btn(name, name + " · " + tip, () => show(id), "pk-tab");
      b.dataset.view = id; b.setAttribute("aria-pressed", "false"); b.append(h("small"));
      tabs[id] = b; rail.append(b);
    }
    // The song's view: its settings, then the patterns to add to it, then the slots (the song row of the clip matrix).
    const add = [...PATS].map((L, p) => {
      const e = h("div.pk-pat.dg", { tip: "PATTERN " + L + " · TAP = ADD IT TO THE END OF THE SONG · DRAG ONTO A SLOT = INSERT IT THERE · HOLD = ITS MENU" }, h("b", { text: L }), h("small"));
      e.onpointerdown = (ev) => {
        if (ev.button !== 0) return;
        UI.drag(ev, { type: "pat", data: p, label: "PATTERN " + L, hint: "DROP ON A SONG SLOT = INSERT THE PATTERN THERE", click: () => App.Song.insert(App.P.chain.length, p) });
      };
      e.oncontextmenu = () => App.Mx.patMenu(e, p);
      return e;
    });
    letters = add;
    song = {
      box: h("div.pk-song", { role: "group", "aria-label": "Song settings and patterns" }),
      proj: h("div.pk-proj", { role: "group", "aria-label": "Song settings" }, h("span.tg", { text: "SONG" })),
      pats: h("div.pk-pats", { role: "group", "aria-label": "Patterns to add" }, h("span.tg", { text: "ADD" }), add),
    };
    song.box.append(song.proj, song.pats);
    tools = h("div.pk-tools", { role: "group", "aria-label": "Editor tools" });
  }

  function enter() {
    if (on) return;
    on = true;
    build();
    root.classList.add("pocket");
    const top = $("top"), st = $("st"), mx = $("mx"), ed = $("ed");
    $("app").append(rail);
    // FIND and KIDS join the transport row; the status line below keeps the words.
    park(st.querySelector(".find-console"), top); park($("kids-entry"), top);
    // What belongs to the song as a whole goes to the song's view.
    for (const sel of [".nm", ".tapc", ".pm.swing", ".pm.sig", ".pm.key", ".pm.scale", ".clk"]) park(top.querySelector(sel), song.proj);
    mx.insertBefore(song.box, mx.querySelector(":scope > .mx-s"));
    // The editor's two rows of tools: one column beside the grid, under the right thumb.
    ed.insertBefore(tools, ed.querySelector(":scope > .ed-b"));
    park(ed.querySelector(".ed-tools"), tools); park(ed.querySelector(".ed-actions"), tools);
    show(view);
    clearInterval(ticker); ticker = setInterval(label, 250);
    (said ||= new MutationObserver(roomy)).observe($("st"), { childList: true, subtree: true, characterData: true }); roomy();
    relayout();
  }

  function leave() {
    if (!on) return;
    on = false;
    clearInterval(ticker);
    said?.disconnect(); $("st").classList.remove("pk-full");
    unpark();
    rail.remove(); song.box.remove(); tools.remove();
    root.classList.remove("pocket");
    delete $("app").dataset.pocket;
    App.Workspace.focus("");
    relayout();
  }

  // The status line keeps its words whole: the engine's readout gives way while the hint or the message needs its room.
  let said = null;
  function roomy() {
    const st = $("st"), words = st.querySelector(".st-m:not(:empty)") || st.querySelector(".st-h");
    st.classList.remove("pk-full");
    if (on && words && words.scrollWidth > words.clientWidth + 1) st.classList.add("pk-full");
  }

  // The root size changes with the layout: everything drawn on a canvas is measured again.
  const relayout = () => { App.UI.closeMenu(); dispatchEvent(new Event("resize")); App.Ed.sync(); };

  // One panel at a time. SONG is the clip matrix's song row with the song's settings; the rest are the console's panels.
  function show(id) {
    if (!on) return;
    if (!VIEWS.some(([v]) => v === id)) id = HOME;
    App.Workspace.focus(id === "song" ? "mx" : id);
    if (id === "song") { view = "song"; $("app").dataset.pocket = "song"; }
    mark();
    const panel = $(id === "song" ? "mx" : id);
    if (panel) panel.scrollTop = 0;
  }
  // Workspace.focus reports every change of panel, whoever asked for it (FIND, a tool, the keys).
  function focused(id) { if (!on) return; view = id || HOME; mark(); }
  // Back goes to the first panel, then out of the app.
  function home() { if (!on || view === HOME) return false; show(HOME); return true; }

  function mark() {
    if (!rail) return;
    for (const [id, b] of Object.entries(tabs)) { const here = id === view; b.classList.toggle("on", here); b.setAttribute("aria-pressed", String(here)); }
    label();
  }
  // Under each panel's name, what it shows now.
  function label() {
    if (!on) return;
    const P = App.P, s = P.sel, T = P.tracks[s.t], n = P.chain.length;
    const say = (id, text) => { const e = tabs[id]?.lastChild; if (e && e.textContent !== text) e.textContent = text; };
    say("mx", "PAT " + PATS[s.p]);
    say("song", !n ? "EMPTY" : (App.Seq.songOn() ? "ON " : "OFF ") + n);
    say("ed", pad2(s.t + 1) + "/" + PATS[s.p]);
    say("dv", T.name);
    say("fx", document.querySelector("#top .omv")?.textContent || "");
    say("sg", ({ out: "OUT", trk: "TRACK", in: "INPUT" })[App.Sg.mode?.()] || "");
    letters.forEach((e, p) => {
      const has = P.tracks.some((_, t) => App.filled(t, p)), text = has ? Math.min(P.pats[p].bars, App.maxBars(P)) + " BAR" : "EMPTY";
      e.classList.toggle("has", has);
      if (e.lastChild.textContent !== text) e.lastChild.textContent = text;
    });
  }

  // A tap on the selected clip opens it in the editor, a tap on the selected track's name its device: on a phone the
  // panel beside them is not on screen. A name's switch waits out a double tap, whose second tap renames the track there.
  let chosen = null, waiting = 0;
  const TWICE = 320;
  document.addEventListener("pointerdown", (e) => {
    chosen = null;
    if (!on || e.button !== 0) return;
    const cell = e.target.closest?.("#mx .cl.sel, #mx .mx-n.sel");
    if (cell) chosen = { cell, x: e.clientX, y: e.clientY };
  }, true);
  document.addEventListener("click", (e) => {
    if (e.detail > 1) clearTimeout(waiting); // the second tap of a double tap: no switch
    if (!on || !chosen || e.detail > 1 || !chosen.cell.contains(e.target) || Math.hypot(e.clientX - chosen.x, e.clientY - chosen.y) > 12 || UI.held(e)) return;
    const clip = chosen.cell.classList.contains("cl");
    chosen = null;
    clearTimeout(waiting);
    if (clip) show("ed"); else waiting = setTimeout(() => { if (view === HOME) show("dv"); }, TWICE);
  });
  document.addEventListener("dblclick", () => clearTimeout(waiting), true);

  App.Pocket = { on: () => on, show, home, view: () => view, focused, mark, QUERY };
  media.addEventListener("change", () => (media.matches ? enter() : leave()));
  if (media.matches) enter();
})();
