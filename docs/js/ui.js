/* MUSICLAB · ui kit — one value control, menus, drag + drop, status line */
(() => {
  "use strict";
  const { clamp } = App;
  const UI = (App.UI = { tipEl: null });

  const h = (UI.h = (tag, a, ...kids) => {
    const [t, ...cls] = tag.split(".");
    const e = document.createElement(t || "div");
    if (cls.length) e.className = cls.join(" ");
    if (a) for (const k in a) {
      const v = a[k];
      if (v == null || v === false) continue;
      if (k === "text") e.textContent = v;
      else if (k === "html") e.innerHTML = v;
      else if (k === "tip") e.dataset.tip = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c);
    if (t === "input" && a && a.type === "number") numberField(e);
    return e;
  });
  // A number field is the console's own. The browser would write its digits in the language of the system (0,5 on a
  // Czech machine, beside the console's 0.5) and add its own arrows. This is a text field that is a number field to
  // the code that made it: valueAsNumber, min, max, step, required and validity mean what they mean there. A comma is
  // read as a point and written back as one.
  function numberField(e) {
    e.type = "text"; e.inputMode = "decimal"; e.dataset.num = ""; e.setAttribute("role", "spinbutton");
    e.spellcheck = false; e.setAttribute("autocomplete", "off");
    let custom = "";
    const read = () => { const s = e.value.trim().replace(",", "."); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? parseFloat(s) : NaN; };
    const state = () => {
      const s = e.value.trim(), v = read(), lo = parseFloat(e.min), hi = parseFloat(e.max), st = parseFloat(e.step), ok = isFinite(v);
      const o = { customError: !!custom, valueMissing: e.required && s === "", badInput: s !== "" && !ok, rangeUnderflow: ok && isFinite(lo) && v < lo, rangeOverflow: ok && isFinite(hi) && v > hi, stepMismatch: false, tooLong: false };
      if (ok && e.step !== "any") { const step = isFinite(st) && st > 0 ? st : 1, k = (v - (isFinite(lo) ? lo : 0)) / step; o.stepMismatch = Math.abs(k - Math.round(k)) > 1e-6 * Math.max(1, Math.abs(k)); }
      o.valid = !Object.values(o).some(Boolean);
      return o;
    };
    Object.defineProperties(e, {
      valueAsNumber: { configurable: true, get: read, set: (v) => { e.value = Number.isFinite(v) ? String(v) : ""; } },
      validity: { configurable: true, get: state },
      validationMessage: { configurable: true, get: () => custom },
    });
    e.setCustomValidity = (m) => { custom = m || ""; };
    e.checkValidity = () => state().valid;
  }

  // Size a canvas's pixel buffer to its layout box. Returns device pixels per CSS pixel.
  // Uses layout size, not the on-screen rectangle, so drawing stays right if an ancestor is ever scaled.
  UI.fit = (cv) => {
    const d = window.devicePixelRatio || 1, cw = cv.clientWidth, ch = cv.clientHeight;
    const w = Math.max(1, Math.round(cw * d)), hh = Math.max(1, Math.round(ch * d));
    if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
    return cw ? w / cw : d;
  };

  // Editors hand "nothing" to the browser's own append where a part is absent, and the browser would print it as the
  // word null or false. Nothing is nothing here, as it is in h().
  for (const proto of [Element.prototype, DocumentFragment.prototype]) for (const name of ["append", "prepend", "replaceChildren"]) {
    const native = proto[name];
    proto[name] = function (...kids) { return native.apply(this, kids.flat().filter((k) => k != null && k !== false)); };
  }

  /* ── status line: the only place that spells things out ───────── */
  const IDLE = "CLICK GRID = NOTE · SPACE = PLAY · A-K = KEYS · RIGHT-CLICK ANYTHING = ITS MENU · DRAG A GRIP = COPY OR MOVE · CTRL/CMD K = MAP OF EVERYTHING";
  let hintEl, msgEl, sysEl, msgT = 0, fixed = null;
  let tipTarget = (t) => (t.closest ? t.closest("[data-tip]") : null); // widened below to fields, which describe themselves
  UI.init = () => {
    hintEl = document.querySelector(".st-h"); msgEl = document.querySelector(".st-m"); sysEl = document.querySelector(".st-s");
    // The status line keeps its words whole on every screen: the engine's readout gives way while the hint or the message
    // needs its room, so a long hint at 1100 px or on a phone still ends with its gestures.
    const st = document.getElementById("st"), roomy = () => {
      st.classList.remove("full");
      if ([hintEl, msgEl, st].some((e) => e && e.scrollWidth > e.clientWidth + 1)) st.classList.add("full");
    };
    if (st) { new MutationObserver(roomy).observe(st, { childList: true, subtree: true, characterData: true }); addEventListener("resize", roomy); }
    UI.tip();
  };
  // After a finger's press every hint and message speaks of fingers: a right-click is a hold, a click a tap (the CLICK of
  // the metronome stays one), and on a phone (pocket.js) a value's drag is a slide sideways. A part that only names what
  // a phone has not (SHIFT, ALT, CTRL, the wheel, a key) is left out; where a finger has a way of its own, the way is said.
  const IDLE_TOUCH = "TAP GRID = NOTE · DRAG A VALUE = ADJUST · HOLD ANYTHING = ITS MENU · DRAG A GRIP = COPY OR MOVE · FIND = MAP OF EVERYTHING";
  const TOUCH = [
    [/SHIFT-CLICK = ADD \/ REMOVE/i, "TAP = ADD / REMOVE"], [/SHIFT ADDS TO THE SELECTION/i, "A TAP ADDS OR REMOVES ONE · HOLD = SELECT ALL, COPY, PASTE"],
    [/SHIFT-CLICK MORE, OR CTRL\/CMD A/i, "TAP MORE IN SELECT, OR HOLD SELECT = ALL"], [/CTRL\/CMD A SELECTS ALL/i, "HOLD SELECT = SELECT ALL"],
    [/CTRL\/CMD A, THEN/i, "HOLD SELECT = SELECT ALL, THEN"], [/THEN CTRL\/CMD C/i, "THEN HOLD SELECT = COPY"],
    [/CTRL\/CMD V PASTES AT THE STEP UNDER THE POINTER/i, "HOLD SELECT = PASTE AT THE START OF THE PAGE"],
    [/ALT-CLICK = (MUTE ALL THE OTHERS|SOLO ONLY THIS ONE), AGAIN = NONE/i, "HOLD = $1"], [/SHIFT-CLICK A RANGE/i, "HOLD = A RANGE"], [/ENTER = GO$/, "TAP = GO"],
    [/DOUBLE-CLICK = RENAME · RIGHT-CLICK = PAD MENU/i, "HOLD = PAD MENU, RENAME"], // a pad's row in the editor: a finger's taps drum on it
    [/SHIFT = OCTAVE/i, "HOLD = AN OCTAVE"], [/WHEEL OVER GRID = SCROLL PITCH/i, "SLIDE UP OR DOWN ON THE GRID = SCROLL PITCH"], // the editor's arrows and view
    [/HOLD FILL OR \\ WHILE PLAYING/i, "HOLD FILL WHILE PLAYING"],
  ];
  const KEY = /^(?:(?:OR|AND|THEN|HOLD) )?(?:(?:SHIFT|ALT)(?:-|\s*=|\s+ADDS\b|\s*$)|CTRL\b|CMD\b|WHEEL\b|ARROWS\b|(?:SPACE|ESC)(?:\s*=|\s*$)|ESC CANCELS$|\[ AND \]|(?:THE )?A-K\b|DELETE OR BACKSPACE\b|HOLD THE BACKSLASH KEY$)/i;
  const like = (m, s) => (m === m.toUpperCase() ? s : m === m.toLowerCase() ? s.toLowerCase() : s[0] + s.slice(1).toLowerCase());
  const part = (p) => {
    let gone = false; // a part's own list, between commas: "AGAIN = NONE" or "OR …" goes with what it follows
    p = p.split(", ").filter((bit) => !(gone = KEY.test(bit) || (gone && /^(AGAIN|OR|THEN)\b/i.test(bit)))).join(", ");
    return p.replace(/RIGHT-CLICK/gi, (m) => like(m, "HOLD")).replace(/DOUBLE-CLICK/gi, (m) => like(m, "DOUBLE-TAP"))
      .replace(/(THE |ONE )?\b(CLICK)(S?)\b/gi, (m, pre, w, s, at, all) => (pre || /^(\s+(ON|OFF)\b|\s*$)/i.test(all.slice(at + m.length)) ? m : like(w, "TAP") + s))
      .replace(/ \/ WHEEL( \/ ARROWS)?/gi, "").replace(/\bESC OR | OR ESC\b/gi, "");
  };
  const fingers = (UI.fingers = (t) => {
    if (!UI.touch || !t) return t;
    for (const [re, to] of TOUCH) t = t.replace(re, (m, g) => like(m, to.replace("$1", g)));
    const bits = t.split(/( · |\s{3,})/);
    let out = "", gap = "";
    for (let i = 0; i < bits.length; i += 2) { const p = part(bits[i]); if (!p.trim()) continue; out += (out ? gap : "") + p; gap = bits[i + 1] ?? ""; }
    return App.Pocket?.on() ? out.replace(/\bDRAG = (ADJUST|STEP)\b/g, "SLIDE SIDEWAYS = $1").replace("DRAG A VALUE = ADJUST", "SLIDE A VALUE SIDEWAYS = ADJUST") : out;
  });
  UI.tip = () => {
    const el = UI.tipEl?.isConnected ? UI.tipEl : (UI.tipEl = null);
    const text = fingers(fixed ?? (el ? UI.tipOf(el) : null));
    if (hintEl) hintEl.textContent = text ?? (App.Guide?.on() ? "" : fingers(UI.touch ? IDLE_TOUCH : IDLE)); // while the guide says what to do, a control's own hint is all there is beside it
    // An open dialog covers the status line, so it carries its own strip: the same hint, else what the dialog is for.
    const dlg = [...document.querySelectorAll("dialog.console-dialog[open]")].pop();
    if (!dlg) return;
    const own = fingers(dlg.dataset.notice || (el && dlg.contains(el) && text) || [...dlg.querySelectorAll(".dlg-tip")].map(n => n.textContent.trim()).filter(Boolean).join(" · ")) || (UI.touch ? "× = CLOSE" : "ESC = CLOSE · CTRL/CMD K = FIND");
    if (dlg.dataset.st !== own) dlg.dataset.st = own;
  };
  // What a control says for itself. One that cannot be used now says why first (data-why), then what it is.
  UI.off = (el) => el.getAttribute?.("aria-disabled") === "true";
  UI.tipOf = (el) => {
    const tip = el._tip ? el._tip() : el.dataset.tip, note = el.dataset.note ? el.dataset.note + "    " : ""; // note: what a lit dialog button holds
    return UI.off(el) ? (el.dataset.why || "NOT AVAILABLE NOW") + (tip ? "    " + tip : "") : note + (tip ?? "");
  };
  // Takes a control out of use, or gives it back, with the reason it says. Buttons and fields alike stay within reach of
  // the pointer (aria-disabled, never the native attribute, which leaves a control dead to it); a text or number field
  // is also made read-only so nothing can be typed in.
  UI.able = (el, ok, why = "") => {
    if (ok) { el.removeAttribute("aria-disabled"); delete el.dataset.why; }
    else { el.setAttribute("aria-disabled", "true"); el.dataset.why = why; }
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") el.readOnly = !ok;
    return el;
  };
  // A press on a control that cannot be used says why: on the status line, and in the strip of the dialog it is in,
  // which covers that line.
  UI.say = (el) => {
    const text = fingers(UI.tipOf(el)), dlg = el.closest?.("dialog.console-dialog[open]");
    UI.msg(text);
    if (dlg) App.Workspace?.note?.(dlg, text);
  };
  // Canvases describe what is under the cursor themselves.
  UI.hint = (t) => { fixed = t; UI.tip(); };
  UI.msg = (t) => {
    if (!msgEl) return;
    msgEl.textContent = fingers(t);
    clearTimeout(msgT);
    msgT = setTimeout(() => (msgEl.textContent = ""), 6000);
  };
  UI.sys = (t) => { if (UI.touch) t = t.replace("FIRST CLICK OR KEY", "FIRST TAP"); if (sysEl && sysEl.textContent !== t) sysEl.textContent = t; };
  let keyed = false; // the last input was a key: after a finger's tap an engine may still show a focus as the keyboard's
  let spot = ""; // where the pointer was last
  const spotOf = (e) => e.screenX + " " + e.screenY;
  addEventListener("pointermove", (e) => (spot = spotOf(e)), { capture: true, passive: true });
  document.addEventListener("pointerover", (e) => {
    // A browser also says what has come to lie under a pointer at rest, once a dialog has closed: nobody pointed at it,
    // so the line stays with the control the keyboard went to.
    const rests = spotOf(e) === spot;
    spot = spotOf(e);
    if (keyed && rests) return;
    const el = tipTarget(e.target);
    if (el === UI.tipEl) return;
    UI.tipEl = el;
    UI.tip();
  });
  // The keyboard reaches controls the pointer is not on: the status line, and a dialog's strip, follow the focus it moves.
  addEventListener("keydown", () => (keyed = true), true);
  addEventListener("pointerdown", () => (keyed = false), true);
  addEventListener("wheel", () => (keyed = false), { capture: true, passive: true }); // it brings something else under a pointer at rest
  document.addEventListener("focusin", (e) => {
    // Only focus the keyboard moved: the focus a dialog takes when it opens says nothing about intent.
    const el = keyed ? tipTarget(e.target) : null; // WebKit marks a focus :focus-visible only after its focusin
    if (!el || el === UI.tipEl) return;
    UI.tipEl = el;
    UI.tip();
  });

  /* ── popups ───────────────────────────────────────────────────── */
  let open = null;
  let opener = null;
  // A list opened from a control inside a popup lies over that popup: the popup stays, and with it the control the
  // list is anchored to. (Closing it first left the list with nothing to hang from, and it jumped to the corner.)
  let sub = null, subOpener = null;
  let closedFor = null; // the control whose list the current press just closed: that press must not open it again
  const closeSub = (restore = false) => {
    if (!sub) return;
    sub.remove(); sub = null;
    if (restore && subOpener?.isConnected) subOpener.focus?.({preventScroll:true});
    subOpener = null;
  };
  UI.closeMenu = (restore = false) => {
    closeSub();
    if (!open) return;
    open.remove(); open = null;
    if (restore && opener?.isConnected) opener.focus?.({preventScroll:true});
    opener = null;
  };
  UI.menuOpen = () => !!open;
  // A modal dialog makes everything outside it inert, so a popup opened from one lives inside it.
  const layer = (anchor) => (anchor?.closest && anchor.closest("dialog[open]")) || [...document.querySelectorAll("dialog[open]")].pop() || document.body;
  const place = (m, anchor, o = {}) => {
    layer(anchor).append(m);
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
    if (o.width) m.style.minWidth = r.width + "px";
    // Nothing scrolls: a list taller than the window breaks into columns.
    let rows = 0;
    const tall = m.getBoundingClientRect().height, room = innerHeight - 8;
    if (m.classList.contains("mn") && tall > room) {
      m.querySelectorAll(".mn-s").forEach((s) => s.remove());
      const n = m.children.length, cols = Math.ceil(tall / room);
      rows = Math.ceil(n / cols);
      m.classList.add("cols");
      m.style.gridTemplateRows = `repeat(${rows}, auto)`;
    }
    const b = m.getBoundingClientRect();
    let x = r.left, y = r.bottom + 1;
    if (y + b.height > innerHeight) y = r.top - b.height - 1;
    if (y < 0) y = Math.max(0, innerHeight - b.height);
    m.style.left = clamp(x, 0, Math.max(0, innerWidth - b.width)) + "px";
    m.style.top = y + "px";
    if (o.sub) { sub = m; subOpener = anchor; } else { open = m; opener = anchor; }
    return rows;
  };
  // items: { label, value, key, tip, on, disabled } or "-" for a rule. `on` marks the current choice.
  UI.menu = (anchor, items, pick, o = {}) => {
    // Pressing the control whose list is open closes the list; it does not open it again.
    if (closedFor && closedFor === anchor) { closedFor = null; return null; }
    const inside = !!(open && anchor?.nodeType && open.contains(anchor)), shut = (restore) => (inside ? closeSub(restore) : UI.closeMenu(restore));
    if (inside) closeSub(); else UI.closeMenu();
    const m = h("div.mn", {role:"menu", "aria-label":o.label || anchor.getAttribute?.("aria-label") || anchor.textContent || "Actions"});
    let rule = true; // no rule first, last or twice
    for (const it of items) {
      if (it === "-") { if (!rule) { m.append(h("div.mn-s")); rule = true; } continue; }
      rule = false;
      const b = h("button.mn-i" + (it.on ? ".on" : ""), { type:"button", role:"menuitem", "aria-current": it.on ? "true" : null, tip: it.tip || it.label.toUpperCase() }, h("span", { text: it.label }), fingers(it.key) ? h("span.k", { text: fingers(it.key) }) : null); // a key a finger has not is left out; the current choice is said (aria-current), not only lit
      if (it.disabled) { b.setAttribute("aria-disabled", "true"); if (it.why) b.dataset.why = it.why; }
      b.onclick = e => { if (it.disabled) { UI.say(b); return; } shut(e.detail === 0); pick(it.value ?? it.label); };
      m.append(b);
    }
    if (rule && m.lastChild) m.lastChild.remove();
    const rows = place(m, anchor, { ...o, sub: inside });
    const choices = [...m.querySelectorAll('button:not([aria-disabled="true"])')];
    choices.find(b => b.classList.contains("on"))?.focus({preventScroll:true});
    if (!m.contains(document.activeElement)) choices[0]?.focus({preventScroll:true});
    let typed = "", typedT = 0;
    m.onkeydown = e => {
      const i = choices.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(true); return; }
      if (e.key === "Tab") { shut(true); return; }
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Typing jumps to the first choice that starts with what was typed.
        e.preventDefault(); e.stopPropagation();
        clearTimeout(typedT); typedT = setTimeout(() => (typed = ""), 700);
        typed += e.key.toUpperCase();
        (choices.find(b => b.firstChild.textContent.toUpperCase().startsWith(typed)) || choices.find(b => b.firstChild.textContent.toUpperCase().includes(typed)))?.focus({preventScroll:true});
        return;
      }
      const side = rows && (e.key === "ArrowLeft" || e.key === "ArrowRight");
      if (!side && !["ArrowDown","ArrowUp","Home","End"].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const all = [...m.children], at = all.indexOf(document.activeElement);
      const next = side ? choices.indexOf(all[clamp(at + (e.key === "ArrowRight" ? rows : -rows), 0, all.length - 1)])
        : e.key === "Home" ? 0 : e.key === "End" ? choices.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
      choices[next < 0 ? i : next]?.focus({preventScroll:true});
    };
    return m;
  };
  UI.pop = (anchor, content) => {
    UI.closeMenu();
    place(h("div.pop", null, content), anchor);
  };
  document.addEventListener("pointerdown", (e) => {
    closedFor = null;
    if (e.target.closest?.("input.ed")) return; // a value being typed over a control in a popup belongs to that popup
    const inSub = !!(sub && sub.contains(e.target));
    if (sub && !inSub) { closedFor = subOpener?.contains?.(e.target) ? subOpener : null; closeSub(); }
    if (open && !open.contains(e.target) && !inSub) { closedFor = opener?.contains?.(e.target) ? opener : closedFor; UI.closeMenu(); }
  }, true);
  document.addEventListener("click", e => {
    const button = e.target.closest?.("button");
    if (e.detail > 0 && button === document.activeElement && !button?.closest("dialog,.mn,.pop")) button.blur();
  });

  // Inline text entry placed exactly over the thing being edited.
  // `keyboard` says the entry was opened from the keys: only then does the control get the focus back afterwards.
  // After a click the focus goes nowhere, so SPACE plays and the arrows move the selection again.
  UI.edit = (target, text, done, max = 24, keyboard = false) => {
    const r = target.getBoundingClientRect ? target.getBoundingClientRect() : target;
    if (!r.width || !r.height) return; // nothing on screen to type over (a name in a panel out of view): no entry typed blind
    const inp = h("input.ed", { "aria-label": target.getAttribute?.("aria-label") || target.dataset?.tip || "Edit value", maxlength: max, spellcheck: "false", autocomplete: "off" });
    inp.value = text;
    inp.style.cssText = `left:${r.left}px;top:${r.top}px;width:${Math.max(r.width, 70)}px;height:${r.height}px`;
    layer(target).append(inp);
    App.releaseAll && App.releaseAll(); // a note key held while the entry opens would otherwise never get its key-up
    inp.focus(); inp.select();
    let fin = false;
    const close = (ok, restore = false) => {
      if (fin) return;
      fin = true;
      const v = inp.value.trim();
      inp.remove();
      if (ok && v && v !== String(text).trim()) done(v); // unchanged text is not an edit: no rounding, no undo step
      if (restore && keyboard && target.isConnected) target.focus?.({preventScroll:true});
    };
    // Ctrl/Cmd S and O go on to the console's Save and Open, with what was typed committed first, as leaving the field does.
    inp.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && /^[so]$/i.test(e.key)) return close(true, true);
      e.stopPropagation(); if (e.key === "Enter") close(true, true); else if (e.key === "Escape") { e.preventDefault(); close(false, true); } // the entry goes, a dialog it stands in stays
    };
    inp.onblur = () => close(true);
  };

  /* ── a finger's right-click ───────────────────────────────────── */
  // A finger has no right button: a touch held still is a right-click, and opens what a right-click opens. Chrome for
  // Android sends a contextmenu of its own for a long press, a WebView or another engine may not: this one comes after
  // half a second, at what is under the finger then, and whichever of the two comes first is the only one. Neither is a
  // tap when the finger lifts: UI.held says so to the controls that act on the release, and the click that a browser
  // may still send is dropped. The kids' band has holds of its own.
  const HOLD = 500, SLOP = 10;
  let hold = null; // the touch held now: its pointer, where it went down, and whether it already opened a menu
  const stopHold = () => { if (hold) clearTimeout(hold.timer); };
  // A finger has no hover: it holds a control to read it. The last message, which hides the hint on the status line,
  // and a notice in a dialog's strip give way, so what the held control does is said at once.
  const heard = () => {
    if (msgEl?.textContent) { clearTimeout(msgT); msgEl.textContent = ""; }
    const dlg = [...document.querySelectorAll("dialog.console-dialog[open]")].pop();
    if (dlg?.dataset.notice) { clearTimeout(dlg._warnT); delete dlg.dataset.notice; }
    UI.tip();
  };
  UI.held = (e) => !!hold && hold.fired && (e?.type === "contextmenu" || e?.pointerId == null || e.pointerId === hold.id);
  UI.touch = matchMedia("(pointer: coarse)").matches; // the last press was a finger: the status line speaks of taps and holds
  addEventListener("pointerdown", (e) => {
    UI.touch = e.pointerType === "touch";
    stopHold(); hold = null; // a new press, or a second finger: no hold goes on
    if (e.pointerType !== "touch" || !e.isPrimary || App.Kids?.active) return;
    const at = (hold = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false });
    at.timer = setTimeout(() => {
      if (hold !== at || at.fired) return;
      const el = document.elementFromPoint(at.x, at.y);
      if (!el) return;
      at.fired = true; heard();
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, view: window, clientX: at.x, clientY: at.y, button: 2 }));
    }, HOLD);
  }, true);
  addEventListener("pointermove", (e) => {
    if (hold && e.pointerId === hold.id && !hold.fired && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > SLOP) { stopHold(); hold = null; }
  }, true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    stopHold();
    if (hold.fired) hold.up = performance.now(); else hold = null;
  }, true);
  addEventListener("contextmenu", (e) => {
    if (!hold || !e.isTrusted) return;
    if (hold.fired) { e.preventDefault(); e.stopImmediatePropagation(); return; } // this hold already opened its menu
    stopHold(); hold.fired = true; heard(); // the browser's own long press: it is the right-click
  }, true);
  addEventListener("click", (e) => {
    if (!hold?.fired) return;
    const late = hold.up != null && performance.now() - hold.up > 600;
    hold = null;
    if (!late) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // The keyboard's right-click: SHIFT F10, or the menu key, does to the focused control what a right-click does (its menu,
  // a value back to where it starts). A browser that also sends a contextmenu of its own for the key is heard once.
  let keyMenu = -1e9;
  addEventListener("keydown", (e) => {
    if (!(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) || e.ctrlKey || e.metaKey || e.altKey || App.Kids?.active) return;
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement || kindOf(el) === "text" || el.matches?.("input.ed")) return; // text has the browser's own menu
    e.preventDefault(); e.stopPropagation(); keyMenu = performance.now();
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 2 }));
  }, true);
  addEventListener("contextmenu", (e) => { if (e.isTrusted && performance.now() - keyMenu < 600) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  addEventListener("pointerdown", () => (keyMenu = -1e9), true); // a press is the pointer's own right-click, never the key's echo

  /* ── drag + drop between panels ───────────────────────────────── */
  // Targets carry el._drop = { type: handler }. A press that never travels 5px is a click; a finger's, 12 px, past
  // the slop of its hold: a tap that wobbles is still a tap.
  UI.drop = (el, handlers) => { el.dataset.drop = "1"; el._drop = handlers; return el; };
  const target = (x, y, type) => {
    let t = document.elementFromPoint(x, y);
    t = t && t.closest ? t.closest("[data-drop]") : null;
    while (t && !(t._drop && t._drop[type])) t = t.parentElement ? t.parentElement.closest("[data-drop]") : null;
    return t;
  };
  // While something is being dragged, every place that would take it is outlined: the console shows where it can go.
  const reveal = (type) => {
    document.querySelectorAll(".dt").forEach((t) => t.classList.remove("dt"));
    if (type) for (const t of document.querySelectorAll("[data-drop]")) if (t._drop && t._drop[type]) t.classList.add("dt");
  };
  UI.drag = (e, o) => {
    const x0 = e.clientX, y0 = e.clientY, far = e.pointerType === "touch" ? SLOP + 2 : 5;
    let on = false, ghost = null, tgt = null;
    const move = (ev) => {
      if (!on) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < far || UI.held(ev)) return; // a held finger opened a menu instead
        on = true;
        o.start?.();
        ghost = h("div.gh", { text: o.label });
        layer(null).append(ghost);
        document.body.classList.add("dragging");
        reveal(o.type);
        UI.hint(o.hint || "DROP ON AN OUTLINED TARGET · ESC OR RELEASE ELSEWHERE = CANCEL");
      }
      ghost.style.transform = `translate(${ev.clientX + 12}px,${ev.clientY + 12}px)`;
      const t = target(ev.clientX, ev.clientY, o.type);
      if (t !== tgt) { tgt && tgt.classList.remove("dz"); tgt = t; tgt && tgt.classList.add("dz"); }
    };
    const esc = (ev) => { if (ev.key === "Escape" && on) { ev.preventDefault(); ev.stopPropagation(); up({ type: "pointercancel" }); } };
    const up = (ev) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", esc, true);
      if (!on) { o.click && ev.type === "pointerup" && !UI.held(ev) && o.click(ev); return; }
      ghost.remove();
      document.body.classList.remove("dragging");
      reveal(null);
      UI.hint(null);
      if (tgt) { tgt.classList.remove("dz"); if (ev.type === "pointerup") tgt._drop[o.type](o.data, ev, tgt); }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", esc, true);
  };

  // Files dragged in from the OS use the same targets under the type "file".
  let fileTgt = null, fileOver = false;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  const fileDone = () => { fileTgt && fileTgt.classList.remove("dz"); fileTgt = null; if (fileOver) { fileOver = false; reveal(null); UI.hint(null); } };
  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!fileOver) { fileOver = true; reveal("file"); UI.hint("DROP AUDIO ON AN OUTLINED TARGET · A PROJECT OR MIDI FILE ANYWHERE"); }
    const t = target(e.clientX, e.clientY, "file");
    if (t !== fileTgt) { fileTgt && fileTgt.classList.remove("dz"); fileTgt = t; fileTgt && fileTgt.classList.add("dz"); }
  });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) fileDone(); });
  window.addEventListener("dragend", fileDone);
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const t = fileTgt || target(e.clientX, e.clientY, "file");
    fileDone();
    const files = [...e.dataTransfer.files];
    if (t) t._drop.file(files, e, t);
    // With an editor open, a file dropped beside every target would land on the track hidden behind it: it lands nowhere,
    // and the line says so.
    else if (!document.querySelector("dialog[open]") || files.some((f) => /\.(json|midi?)$/i.test(f.name))) App.dropFiles(files, null);
    else if (!App.Kids?.active) UI.msg("NOTHING LOADED · WITH A DIALOG OPEN, DROP AUDIO ON AN OUTLINED TARGET");
  });

  /* ── the value control ────────────────────────────────────────── */
  // Every number, list and switch on the console is this one element:
  // drag or wheel to change, double-click to type, right-click to reset.
  UI.param = (d, obj, onChange, o = {}) => {
    const O = typeof obj === "function" ? obj : () => obj;
    const el = h("div.pm" + (o.cls ? "." + o.cls : "") + (d.bi ? ".bi" : "") + (d.opts ? ".en" : "") + (d.bool ? ".bo" : ""));
    const val = h("span.v"), bar = h("i"), mt = o.meter ? h("u.mt") : null;
    el.append(mt || "", h("span.l", { text: o.label ?? d.l }), val, h("span.b", null, bar));
    el.tabIndex = 0;
    el.setAttribute("role", d.bool ? "switch" : d.opts ? "button" : "slider");
    // Its name says whose it is where the console shows eight alike (a track's level, a pattern's length, a pad's level):
    // o.of, read at each paint, so a renamed track is named anew.
    const named = () => { const of = typeof o.of === "function" ? o.of() : o.of; return (d.name || d.l) + (of ? " · " + of : ""); };
    el.setAttribute("aria-label", named());
    if (d.opts) el.setAttribute("aria-haspopup", "menu");
    if (!d.bool && !d.opts) {
      el.setAttribute("aria-valuemin", d.min); el.setAttribute("aria-valuemax", d.max);
    }
    if (["vol","pan","dly","rev"].includes(d.k) && App.DEF.trk[d.k] === d) {
      const ti = App.P.tracks.indexOf(O());
      if (ti >= 0) { el.dataset.midiTarget = d.k; el.dataset.midiTrack = ti; }
    }
    if (d === App.DEF.syn.cut || d === App.DEF.smp.cut) {
      const ti=App.P.tracks.findIndex(t=>t[t.kind]===O());
      if (ti>=0) { el.dataset.midiTarget="cutoff"; el.dataset.midiTrack=ti; }
    }
    const get = () => O()[d.k];
    // Where a right-click returns: the parameter's default, or what this one object starts with (a drum pad's own sound).
    const defOf = () => (o.def === undefined ? d.def : typeof o.def === "function" ? o.def() : o.def);
    const done = () => { App.commit(); o.done && o.done(); };
    const paint = (el.paint = () => {
      const v = get(), n = App.toN(d, v);
      val.textContent = App.fmt(d, v);
      if (d.bool) { el.setAttribute("aria-checked", String(!!v)); el.setAttribute("aria-label", named()); }
      else if (!d.opts) { el.setAttribute("aria-valuenow", v); el.setAttribute("aria-valuetext", App.said(d, v)); el.setAttribute("aria-label", named()); } // with its unit: 120.0 BPM, -3.9 DB
      else el.setAttribute("aria-label", named() + " · " + val.textContent);
      el.classList.toggle("df", v === defOf()); // at its reset value: shown dim, so what was changed stands out
      const idle = o.idle ? o.idle() : "";         // set, but with no effect now: says what would give it one
      el.classList.toggle("idle", !!idle); el._idle = idle || "";
      if (d.bool) el.classList.toggle("on", !!v);
      if (d.bi) { bar.style.left = Math.min(n, 0.5) * 100 + "%"; bar.style.width = Math.abs(n - 0.5) * 100 + "%"; }
      else if (d.opts || d.bool) { const k = d.max + 1; bar.style.left = (v / k) * 100 + "%"; bar.style.width = 100 / k + "%"; }
      else bar.style.width = n * 100 + "%";
    });
    const put = (v) => {
      v = App.snap(d, clamp(v, d.min, d.max)); // kept on the grid the display shows
      if (v === get()) return false;
      O()[d.k] = v;
      paint();
      onChange && onChange(d.k, v);
      if (UI.tipEl === el) UI.tip();
      return true;
    };
    el.reset = () => put(defOf()); // for whatever resets a whole module, strip or device at once
    el.addEventListener("focus", () => { UI.tipEl = el; UI.tip(); });
    el.dataset.tip = d.name;
    el._tip = () =>
      (el._idle ? el._idle + "    " : "") + (el.dataset.why ? el.dataset.why + "    " : "") + d.name + "  " + App.said(d, get()) +
      // On a phone an idle value's line is why it is idle, its name and its value: the gestures, alike on every value and
      // in its held menu, would push past the line's end.
      (el._idle && App.Pocket?.on() ? "" : "    " + (d.bool ? "CLICK = TOGGLE" : d.opts ? "CLICK = LIST · DRAG / WHEEL = STEP" : "CLICK = TYPE · DRAG / WHEEL = ADJUST · SHIFT = FINE") + " · RIGHT-CLICK = RESET");
    el.meter = mt;

    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); // no focus from the mouse, either button: the keys stay with the transport and the editor
      if (e.button !== 0) return;
      const x0 = e.clientX, y0 = e.clientY, v0 = get(), n0 = App.toN(d, v0), slop = e.pointerType === "touch" ? 8 : 3; // a fingertip wavers
      // On a phone a finger slides a value sideways: a swipe up or down scrolls the panel (pocket.css), and when the
      // browser takes the swipe for that, the value goes back to where it was.
      const side = e.pointerType === "touch" && !!App.Pocket?.on();
      let moved = false, changed = false;
      el.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const dist = ev.clientX - x0 - (side ? 0 : ev.clientY - y0);
        if (!moved && (Math.abs(dist) < slop || UI.held(ev))) return; // held still, the finger reset the value instead
        if (!moved) { moved = true; el.classList.add("dr"); }
        if (d.bool) return;
        const v = d.opts || (d.int && d.max - d.min <= 16)
          ? Math.round(v0 + dist / 14)
          : App.fromN(d, n0 + dist / (ev.shiftKey ? 8 : 1) / (d.sens || 170), ev.shiftKey);
        if (put(v)) changed = true;
      };
      const up = (ev) => {
        el.removeEventListener("pointermove", mv);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        el.classList.remove("dr");
        if (moved && side && ev.type === "pointercancel") { put(v0); return; }
        if (moved) { if (changed) done(); return; }
        if (ev.type !== "pointercancel" && !UI.held(ev)) activate(false);
      };
      el.addEventListener("pointermove", mv);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });

    let wt = 0, acc = 0;
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      // Trackpads send a stream of small deltas; one notch = 40 units.
      acc += e.deltaY || e.deltaX; // with SHIFT held, browsers report the wheel on the X axis
      if (Math.abs(acc) < 40) return;
      const s = acc < 0 ? 1 : -1;
      acc = 0;
      const v = d.bool ? (s > 0 ? 1 : 0)
        : d.opts || d.int ? get() + s
        : d.step ? get() + s * (e.shiftKey && d.fine ? d.fine : d.step)
        : App.nudge(d, get(), s, e.shiftKey);
      if (put(d.step ? +v.toFixed(3) : v)) { clearTimeout(wt); wt = setTimeout(done, 350); }
    }, { passive: false });

    function activate(keyboard) {
      if (d.bool) { put(get() ? 0 : 1); done(); return; }
      if (d.opts) {
        UI.menu(el, d.opts.map((t,i)=>({label:t,value:i,on:i===get()})),i=>{if(put(i)) done();});
        return;
      }
      UI.edit(el, App.fmt(d, get()), (s) => {
        let v = App.parse(d, s, get()); // a bare number is read in the unit the value is showing
        const span = () => (d.name || d.l).split(" · ")[0] + " TAKES " + App.said(d, d.min) + " TO " + App.said(d, d.max);
        if (!isFinite(v)) { UI.msg("NOT A VALUE: " + String(s).slice(0, 16).toUpperCase() + " · " + span()); return; }
        if (d.int) v = Math.round(v);
        if (v < d.min || v > d.max) UI.msg(span());
        if (put(v)) done();
      }, 24, keyboard);
    }
    el.addEventListener("keydown", e => {
      // Enter types, toggles or lists a focused value. SPACE stays the transport on the console, as on a focused button
      // (main.js); in a dialog or a popup, where it plays nothing, it presses the value too.
      if (e.key === "Enter" || (e.key === " " && el.closest("dialog, .pop"))) { e.preventDefault(); e.stopPropagation(); activate(true); return; }
      if (!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const dir = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : -1;
      const v = e.key === "Home" ? d.min : e.key === "End" ? d.max :
        (d.bool || d.opts || d.int) ? get() + dir : d.step ? get()+dir*(e.shiftKey && d.fine ? d.fine : d.step) :
        App.nudge(d, get(), dir, e.shiftKey);
      if (put(v)) { clearTimeout(wt); wt = setTimeout(done, 350); } // a held key is one change, like a turn of the wheel
    });
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); if (put(defOf())) done(); });

    paint();
    return el;
  };

  /* ── native fields speak the console's language ──────────────── */
  // Editors in dialogs are built from select, number, range and checkbox elements. They keep their values and events
  // and take the gestures of the value control: a list opens the console menu, drag or wheel adjusts,
  // right-click puts back the value the field appeared with. Nothing the browser draws itself is left on screen.
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const kindOf = (UI.kindOf = (el) => {
    if (!el || !el.tagName) return "";
    if (el.tagName === "SELECT") return el.multiple || el.size > 1 ? "rows" : "list";
    if (el.tagName === "TEXTAREA") return "text";
    if (el.tagName !== "INPUT") return "";
    const t = el.type;
    if (el.dataset.num != null) return "num";
    return t === "number" ? "num" : t === "range" ? "range" : t === "checkbox" || t === "radio" ? "check" : t === "file" || t === "hidden" ? "" : "text";
  });
  const first = new WeakMap();
  // What a right-click goes back to. A field that names its default in data-reset goes there, and the name is read
  // each time, since an editor may point one field at another object. Any other field goes back to what it showed
  // when it was first touched.
  const seen = (el) => {
    if (!first.has(el)) first.set(el, el.tagName === "SELECT" ? el.selectedIndex : el.value);
    return el.tagName !== "SELECT" && el.dataset.reset != null ? el.dataset.reset : first.get(el);
  };
  const numOf = (el) => {
    const r = el.type === "range", lo = parseFloat(el.min), hi = parseFloat(el.max), st = parseFloat(el.step);
    return { min: isFinite(lo) ? lo : r ? 0 : null, max: isFinite(hi) ? hi : r ? 100 : null, step: isFinite(st) && st > 0 ? st : el.step === "any" ? 0 : 1 };
  };
  const setNum = (el, v) => {
    const { min, max, step } = numOf(el);
    if (!isFinite(v)) return false;
    if (step) { const base = min ?? 0; v = base + Math.round((v - base) / step) * step; }
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    const s = String(+v.toFixed(step ? Math.min(6, (String(step).split(".")[1] || "").length) : 4));
    if (s === el.value) return false;
    el.value = s;
    fire(el, "input");
    return true;
  };
  // The bar under a number shows where it stands between its limits, like the bar under a console value.
  const bar = (el) => {
    const { min, max } = numOf(el), v = parseFloat(el.value);
    const s = min != null && max != null && max > min && isFinite(v) ? clamp((v - min) / (max - min), 0, 1).toFixed(4) : "";
    if (el._n === s) return;
    el._n = s;
    if (s) el.style.setProperty("--n", s); else el.style.removeProperty("--n");
  };
  // An editor that redraws itself after a change replaces the field. Its successor inherits what "reset" goes back to
  // and the keyboard focus, so stepping a list with the arrow keys keeps working. Returns the field that is on screen.
  const changed = (el) => {
    const focused = document.activeElement === el;
    fire(el, "change");
    if (el.isConnected) return el;
    const label = el.getAttribute("aria-label"), root = [...document.querySelectorAll("dialog[open]")].pop() || document;
    const next = label && [...root.querySelectorAll(el.tagName)].find((n) => n.getAttribute("aria-label") === label);
    if (!next) return null;
    if (first.has(el)) first.set(next, first.get(el));
    if (focused) next.focus({ preventScroll: true });
    return next;
  };
  const usable = (o) => o && !o.disabled && !o.hidden;
  const stepList = (el, to, quiet) => {
    const n = el.options.length, dir = to >= el.selectedIndex ? 1 : -1;
    let i = clamp(to, 0, n - 1);
    while (i >= 0 && i < n && !usable(el.options[i])) i += dir;
    if (i < 0 || i >= n || i === el.selectedIndex) return false;
    el.selectedIndex = i;
    fire(el, "input");
    if (!quiet) changed(el);
    return true;
  };
  const openList = (el) => {
    const items = [], add = (o) => { if (!o.hidden) items.push({ label: o.label || o.textContent, value: o.index, on: o.selected, disabled: o.disabled, why: o.dataset.why }); };
    for (const c of el.children) {
      if (c.tagName === "OPTGROUP") { items.push("-"); [...c.children].forEach(add); items.push("-"); }
      else if (c.tagName === "OPTION") add(c);
    }
    UI.menu(el, items, (i) => { if (i !== el.selectedIndex && usable(el.options[i])) { el.selectedIndex = i; fire(el, "input"); el = changed(el); } el && el.focus({ preventScroll: true }); }, { width: true });
  };
  UI.openList = openList;

  // One wheel gesture or one drag is one change, so it is one undo step in whatever the field edits.
  let pending = null, pendT = 0;
  const flush = () => { clearTimeout(pendT); if (pending) { const el = pending; pending = null; if (el.isConnected) changed(el); } };
  const later = (el) => { if (pending && pending !== el) flush(); pending = el; clearTimeout(pendT); pendT = setTimeout(flush, 350); };
  UI.flush = flush;

  const scrub = (e, el, k) => {
    seen(el);
    const x0 = e.clientX, y0 = e.clientY, i0 = el.selectedIndex, s0 = el.value, v0 = parseFloat(s0), q = k === "num" ? numOf(el) : null;
    const side = e.pointerType === "touch" && !!App.Pocket?.on(); // as a value on a phone: sideways, and a scroll puts it back
    let moved = false, dirty = false;
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic pointer has no capture */ }
    const mv = (ev) => {
      const dist = ev.clientX - x0 - (side ? 0 : ev.clientY - y0);
      if (!moved && Math.abs(dist) < 4) return;
      if (!moved) { moved = true; el.classList.add("dr"); }
      if (k === "list") { if (stepList(el, i0 + Math.round(dist / 14), true)) dirty = true; return; }
      const from = isFinite(v0) ? v0 : q.min ?? 0, span = q.min != null && q.max != null ? q.max - q.min : null;
      const unit = span != null ? Math.max(span / 170, q.step / 6) : (q.step || 1) / 6;
      if (setNum(el, from + (dist * unit) / (ev.shiftKey ? 8 : 1))) dirty = true;
    };
    const up = (ev) => {
      el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.classList.remove("dr");
      if (moved && side && ev.type === "pointercancel") { if (dirty && el.isConnected) { if (k === "list") el.selectedIndex = i0; else el.value = s0; fire(el, "input"); } return; }
      if (moved) { if (dirty) changed(el); return; }
      if (ev.type === "pointercancel" || !el.isConnected) return;
      el.focus({ preventScroll: true });
      if (k === "list") openList(el); else el.select();
    };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };
  // A field out of use (UI.able) takes no gesture, as a natively disabled one would, but it still hears the pointer.
  const dead = (el) => el.disabled || UI.off(el);
  document.addEventListener("pointerdown", (e) => {
    flush();
    if (e.button !== 0) return;
    const el = e.target, k = kindOf(el);
    if (k && UI.off(el)) { e.preventDefault(); UI.say(el); return; }
    if (k === "list") { e.preventDefault(); if (!el.disabled) scrub(e, el, k); }
    else if (k === "num" && !el.disabled && !el.readOnly && document.activeElement !== el) { e.preventDefault(); scrub(e, el, k); }
  }, true);
  document.addEventListener("click", (e) => { if (kindOf(e.target) === "check" && UI.off(e.target)) e.preventDefault(); }, true);
  // Belt and braces for engines that open a list on the mouse event instead of the pointer event.
  document.addEventListener("mousedown", (e) => { if (e.button === 0 && kindOf(e.target) === "list") e.preventDefault(); }, true);

  let wEl = null, wAcc = 0;
  document.addEventListener("wheel", (e) => {
    const el = e.target, k = kindOf(el);
    if ((k !== "list" && k !== "num" && k !== "range") || dead(el) || el.readOnly) return;
    e.preventDefault(); e.stopPropagation();
    if (wEl !== el) { wEl = el; wAcc = 0; }
    wAcc += e.deltaY || e.deltaX; // with SHIFT held, browsers report the wheel on the X axis
    if (Math.abs(wAcc) < 40) return;
    const s = wAcc < 0 ? 1 : -1;
    wAcc = 0;
    seen(el);
    if (k === "list") { stepList(el, el.selectedIndex + s); return; }
    const { min, max, step } = numOf(el), v = parseFloat(el.value), unit = step || (min != null && max != null ? (max - min) / 1000 : 0.01);
    const coarse = min != null && max != null ? Math.max(1, Math.round((max - min) / 100 / unit)) : 1;
    if (setNum(el, (isFinite(v) ? v : min ?? 0) + s * unit * (e.shiftKey ? 1 : coarse))) later(el);
  }, { passive: false, capture: true });

  document.addEventListener("contextmenu", (e) => {
    const el = e.target, k = kindOf(el);
    if (!k || k === "text") return;
    e.preventDefault();
    if (dead(el) || k === "rows" || k === "check") return;
    const d = seen(el);
    if (k === "list") { if (d !== el.selectedIndex && usable(el.options[d])) { el.selectedIndex = d; fire(el, "input"); changed(el); } }
    else if (el.value !== d) { el.value = d; fire(el, "input"); changed(el); }
  }, true);

  document.addEventListener("keydown", (e) => {
    const el = e.target, k = e.key;
    // The arrows step a number, as the wheel does: a held key is one change when it comes to rest. SHIFT = ten steps.
    if (kindOf(el) === "num" && (k === "ArrowUp" || k === "ArrowDown") && !dead(el) && !el.readOnly && !(e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault(); closedFor = null; seen(el);
      const { min, step } = numOf(el), v = parseFloat(String(el.value).replace(",", "."));
      if (setNum(el, (isFinite(v) ? v : min ?? 0) + (k === "ArrowUp" ? 1 : -1) * (step || 0.01) * (e.shiftKey ? 10 : 1))) later(el);
      return;
    }
    flush();
    closedFor = null;
    if (kindOf(el) !== "list" || dead(el) || e.ctrlKey || e.metaKey) return;
    const down = k === "ArrowDown" || k === "ArrowRight", up = k === "ArrowUp" || k === "ArrowLeft";
    if (k === "Enter" || k === " " || (e.altKey && (down || up))) { e.preventDefault(); seen(el); openList(el); }
    else if (down || up) { e.preventDefault(); seen(el); stepList(el, el.selectedIndex + (down ? 1 : -1)); }
    else if (k === "Home" || k === "End") { e.preventDefault(); seen(el); stepList(el, k === "Home" ? 0 : el.options.length - 1); }
  }, true);

  // A number field never hands its editor an empty, out-of-range or off-step value. A field that had a value and is
  // left empty returns to its last good one; anything else is pulled onto the field's own limits and step. Editors
  // therefore never see NaN, and the browser's own validation bubble never has a reason to appear.
  const good = new WeakMap();
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (kindOf(el) !== "num") return;
    let v = el.valueAsNumber;
    if (!Number.isFinite(v)) {
      const back = good.has(el) ? good.get(el) : seen(el);
      if (back === "" || el.value === back) return; // empty is where this field rests (an optional limit, a search bound)
      el.value = back;
      bar(el);
      e.stopImmediatePropagation();
      return;
    }
    const { min, max, step } = numOf(el);
    if (step) { const base = min ?? 0; v = base + Math.round((v - base) / step) * step; }
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    const text = String(+v.toFixed(step ? Math.min(6, (String(step).split(".")[1] || "").length) : 6));
    if (text !== el.value && +text !== +el.value) el.value = text;
    good.set(el, el.value);
    bar(el);
  }, true);

  // Names typed into the console are not prose: the browser's spell-check underline and autofill stay out of them.
  document.addEventListener("focusin", (e) => {
    if (kindOf(e.target) === "text") { e.target.spellcheck = false; e.target.setAttribute("autocomplete", "off"); }
  });

  // Bars follow values that editors set from code, and every field remembers the value it appeared with.
  UI.fields = (root = document) => {
    for (const el of root.querySelectorAll("select,input[data-num],input[type=number],input[type=range]")) {
      seen(el);
      if (el.tagName !== "INPUT") continue;
      bar(el);
      // A field that names its default is dim while it sits there, like a value on the console.
      if (el.dataset.reset != null) el.classList.toggle("df", +el.value === +el.dataset.reset);
    }
  };
  document.addEventListener("input", (e) => { const k = kindOf(e.target); if (k === "num" || k === "range") bar(e.target); });
  setInterval(() => UI.fields(), 150);

  const LEGEND = {
    list: "CLICK = LIST · DRAG / WHEEL = STEP · RIGHT-CLICK = RESET",
    num: "CLICK = TYPE · DRAG / WHEEL / ARROWS = ADJUST · SHIFT = FINE · RIGHT-CLICK = RESET",
    range: "DRAG / WHEEL = ADJUST · SHIFT = FINE · RIGHT-CLICK = RESET",
    check: "CLICK = TOGGLE", rows: "CLICK = SELECT · WHEEL = STEP", text: "TYPE · ENTER = APPLY",
  };
  const barOf = (step) => { const m = App.Conductor.position(App.P, Math.floor(step)); return "BAR " + (m.bar + 1) + "." + (Math.floor(m.inside / m.beatSteps) + 1) + "." + ((m.inside % m.beatSteps) + 1); };
  UI.barOf = barOf;
  const fieldTip = (el) => {
    const k = kindOf(el);
    const name = el.dataset.tip || el.closest("[data-tip]")?.dataset.tip || el.getAttribute("aria-label") || el.labels?.[0]?.textContent.trim() || el.placeholder || "";
    const value = k === "list" ? el.options[el.selectedIndex]?.textContent ?? "" : k === "check" ? (el.checked ? "ON" : "OFF") : k === "num" || k === "range" ? el.value : "";
    // One way to read a place or a pitch, whatever the field counts in: a step field also says its bar.beat.step as the
    // console counts them, and a key field its note name (data-reads = "step", "step1" for fields that count from 1, "note").
    const said = ((el.getAttribute("aria-label") || "") + " | " + (el.labels?.[0]?.textContent || "")).toLowerCase();
    const reads = el.dataset.reads || (k !== "num" ? "" : /\bstep\b/.test(said) && !/offset|loop/.test(said) ? (/event step/.test(said) ? "step1" : "step") : /root note|low key|high key|\bpitch\b/.test(said) && !/ratio|sequence|phase/.test(said) ? "note" : "");
    const n = parseFloat(el.value);
    const also = !reads || !isFinite(n) ? "" : reads === "note" ? " = " + App.noteName(clamp(Math.round(n), 0, 127)) : " = " + barOf(Math.max(0, n - (reads === "step1" ? 1 : 0)));
    return name + (value !== "" ? "  " + value : "") + also + "    " + (el._bad ? el._bad + " · " : "") + LEGEND[k];
  };
  // An editor that checks a field before acting gets its answer, but the browser's own bubble never appears:
  // the field turns red and the strip says, in the console's words, what it needs.
  const why = (el) => {
    const v = el.validity;
    return v.customError ? el.validationMessage.replace(/\.$/, "").toUpperCase() : v.valueMissing ? "NEEDS A VALUE" : v.badInput ? "NOT A NUMBER" : v.rangeUnderflow || v.rangeOverflow ? "MUST BE " + (el.min || "ANY") + " TO " + (el.max || "ANY")
      : v.stepMismatch ? "IN STEPS OF " + el.step : v.tooLong ? "TOO LONG" : "NOT VALID";
  };
  const quiet = (el) => {
    const ok = el.checkValidity();
    el.classList.toggle("bad", !ok);
    el._bad = ok ? "" : why(el);
    if (!ok) { if (!el._tip) el._tip = () => fieldTip(el); el.focus({ preventScroll: true }); UI.tipEl = el; UI.tip(); }
    return ok;
  };
  for (const proto of [HTMLInputElement.prototype, HTMLSelectElement.prototype, HTMLTextAreaElement.prototype]) proto.reportValidity = function () { return quiet(this); };
  HTMLFormElement.prototype.reportValidity = function () { return [...this.elements].filter((el) => el.willValidate).map(quiet).every(Boolean); };
  document.addEventListener("input", (e) => { const el = e.target; if (el._bad) { el._bad = ""; el.classList.remove("bad"); if (UI.tipEl === el) UI.tip(); } });
  // What the status line describes: a field describes itself, anything else carries data-tip.
  tipTarget = (t) => {
    const f = t.closest ? t.closest("select,input,textarea") : null;
    if (f && kindOf(f)) { if (!f._tip) f._tip = () => fieldTip(f); return f; }
    return t.closest ? t.closest("[data-tip]") : null;
  };

  UI.btn = (text, tip, fn, cls) => {
    const b = h("button.bt" + (cls ? "." + cls : ""), { text, tip, type: "button" });
    // A button that cannot be used now stays within reach of the pointer, so the status line can say why
    // (data-why): it only stops acting. Code reads and writes `disabled` as on any button.
    Object.defineProperty(b, "disabled", { configurable: true, get: () => UI.off(b), set: (v) => { if (v) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled"); } });
    b.onclick = (e) => { if (UI.off(b)) { e.stopImmediatePropagation(); UI.say(b); return; } fn && fn(e); };
    // A button that holds a state (tog) says so as its lamp does: pressed while it is lit. One that opens a list says it.
    if (b.classList.contains("tog")) {
      const lit = () => { const v = String(b.classList.contains("on")); if (b.getAttribute("aria-pressed") !== v) b.setAttribute("aria-pressed", v); };
      lit(); new MutationObserver(lit).observe(b, { attributes: true, attributeFilter: ["class"] });
    }
    if (b.classList.contains("mnu")) b.setAttribute("aria-haspopup", "menu");
    // A button that shows one letter or a mark (A, ×) is named by what it does, the first part of its hint, not by the
    // mark; a caller that names it itself still does.
    if (text && [...String(text).trim()].length < 2 && tip) b.setAttribute("aria-label", tip.split(" · ")[0]);
    return b;
  };


  document.addEventListener("contextmenu", (e) => { if (!e.target.closest || !e.target.closest("input")) e.preventDefault(); });
})();
