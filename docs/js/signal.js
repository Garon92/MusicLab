/* MUSICLAB · signal — scope, pitch, spectrum, spectrogram, phase, level. Every pixel is measured audio. */
(() => {
  "use strict";
  const { clamp } = App, UI = App.UI, { h, btn } = UI;
  const FMIN = 20, FMAX = 20000, DBMIN = -96, N = 4096;
  // An analyser bin of a sine reads its amplitude times half the Blackman window's mean (0.42): a full-scale sine sat
  // at -13.6 dB on the axis. Lifted by that much, a sine reads its own level in dBFS wherever it is.
  const SINE = -20 * Math.log10(0.21);
  // Meters fall by the clock, not by the frame: a 120 Hz screen made them fall twice as fast as a 60 Hz one.
  const FRAME = 1000 / 60;

  App.Sg = (() => {
    const L = new Float32Array(N), Rr = new Float32Array(N), mono = new Float32Array(N);
    let spec = null, peakHold = null, ysF = null, vals = null, col = null, lut = null, lastT = 0;
    let cvS, cvF, cvG, cvP, cvM, xS, xF, xG, xP, xM, srcB = {}, monB, holdB, ptN, ptC, ptH, ptM, fRd, probe;
    let frozen = null, inputRequest = 0;
    let mode = "out", hold = false, mon = false, tick = 0, cur = null, D = 1, binOf = null, lastHz = 0;
    const lvl = { pk: [0, 0], rms: [0, 0], hold: [0, 0], holdT: [0, 0] };
    // Silence that has settled is not drawn again. Once every display shows what silence shows (a flat scope, the
    // spectrum and its peaks on the floor, a blank spectrogram, a still phase dot, the level at the floor, no note), a
    // frame of silence would draw the same pixels, and the spectrum analyser, whose state has stopped changing, has
    // nothing new to say. Any sample that is not silent, a gap in the frames longer than the scope's window (a sound
    // could hide in it), a new size, the pointer on a display or a change of source draws again.
    const before = new Float32Array(N);
    let settled = false, quietFrames = 0, blank = 0, readAt = 0;

    const fx = (f, w) => (Math.log(f / FMIN) / Math.log(FMAX / FMIN)) * w;
    const xf = (x, w) => FMIN * (FMAX / FMIN) ** (x / w);
    const font = (k = 1) => `500 ${Math.round(Math.max(9, App.rem * k) * D)}px ${App.FONT}`;
    const frequencyMark = f => f >= 1000 ? f / 1000 + "K" : String(f);

    function build() {
      const el = document.getElementById("sg");
      el.innerHTML = "";
      for (const [k, t, tip] of [["out", "OUT", "ANALYSE THE MASTER OUTPUT"], ["trk", "TRACK", "ANALYSE THE SELECTED TRACK ALONE"], ["in", "INPUT", "ANALYSE MIC / LINE INPUT · ASKS FOR PERMISSION"]])
        srcB[k] = btn(t, tip, () => setMode(k));
      monB = btn("MON", "MONITOR · HEAR THE INPUT THROUGH THE MASTER · USE HEADPHONES", () => { mon = !mon; App.E && App.E.monitor(mon && mode === "in"); sync(); }, "tog");
      holdB = btn("HOLD", "FREEZE ALL DISPLAYS", () => {
        hold = !hold;
        frozen = hold ? [cvS, cvF, cvG, cvP, cvM].map(canvas => {
          const copy = document.createElement("canvas");
          copy.width = canvas.width; copy.height = canvas.height;
          copy.getContext("2d").drawImage(canvas, 0, 0);
          return copy;
        }) : null;
        sync();
      }, "tog");
      const pane = (cls, tip) => { const c = h("canvas"), w = h("div.sp-p" + (cls ? "." + cls : ""), { tip }, c); return [w, c, c.getContext("2d")]; };
      let wS, wF, wG, wP, wM;
      [wS, cvS, xS] = pane("", "SCOPE · WAVEFORM OVER TIME · TRIGGERED SO A STEADY TONE STANDS STILL");
      [wF, cvF, xF] = pane("", "SPECTRUM · DBFS · A SINE PEAKS AT ITS OWN LEVEL · DOTS = RECENT PEAKS");
      [wG, cvG, xG] = pane("", "SPECTROGRAM · FREQUENCY UP, TIME ACROSS, NEWEST AT THE RIGHT · BRIGHTER = LOUDER");
      [wP, cvP, xP] = pane("", "PHASE · STEREO IMAGE · VERTICAL = MONO · WIDE CLOUD = WIDE · BAR = L/R CORRELATION (-1 CANCELS IN MONO)");
      [wM, cvM, xM] = pane("", "LEVEL · DBFS · SOLID = PEAK · INNER = RMS · LINE AND FIGURE = PEAK HELD 2.5 S");
      ptN = h("b", { text: "--" }); ptM = h("u"); ptC = h("span.pc", { text: "" }); ptH = h("span.ph", { text: "" });
      // The spectrogram scrolls by copying itself. Its scale and cursor stay put above that image.
      fRd = h("span.ov.r");
      for (const f of [100, 1000, 5000]) {
        const mark = h("span.sg-scale", { "aria-hidden": "true" }, h("span", { text: frequencyMark(f) }));
        mark.style.top = (100 - fx(f, 100)) + "%";
        wG.append(mark);
      }
      probe = h("span.sg-scale.probe", { hidden: true, "aria-hidden": "true" });
      wG.append(probe, h("span.ov", { text: "SPECTROGRAM" }), fRd);
      el.append(
        h("div.hd", null, h("span.tg", { text: "SIGNAL" }), h("span.grp", null, srcB.out, srcB.trk, srcB.in), monB, h("span.sp"), btn("BENCH…","Measure the transfer, distortion and delay of an insert path",() => App.SignalBench.open()),holdB),
        wS,
        h("div.pt", { tip: "PITCH · DETECTED NOTE, CENTS OFF AND FREQUENCY · WORKS AS A TUNER ON INPUT" }, h("span.tg", { text: "PITCH" }), ptN, h("span.cb", null, ptM), ptC, ptH),
        wF, wG, h("div.sg-bt", null, wP, wM),
      );
      const track = (cv, kind) => {
        cv.addEventListener("pointermove", (e) => {
          const r = cv.getBoundingClientRect();
          // A whole-pixel pointer reports the pixel's left edge. Sample its centre, even on a fractional grid.
          const center = Number.isInteger(e.clientX) ? e.clientX + .5 : e.clientX;
          cur = { kind, x: clamp((center - r.left) / r.width, 0, 1), y: (e.clientY - r.top) / r.height };
          settled = false; overlaySpectrogram();
          if (hold || !App.E) redrawStatic();
        });
        cv.addEventListener("pointerleave", () => { cur = null; settled = false; UI.hint(null); overlaySpectrogram(); if (hold || !App.E) redrawStatic(); });
      };
      track(cvF, "f"); track(cvG, "g");
      // Sample the console's phosphor scale once. The quietest bin matches the empty display exactly.
      const strip = h("canvas", { width: 256, height: 1 }).getContext("2d");
      const ramp = strip.createLinearGradient(.5, 0, 255.5, 0);
      ramp.addColorStop(0, App.C.r0); ramp.addColorStop(.24, App.C.ln2);
      ramp.addColorStop(.65, App.C.t2); ramp.addColorStop(1, App.C.t1);
      strip.fillStyle = ramp; strip.fillRect(0, 0, 256, 1);
      lut = strip.getImageData(0, 0, 256, 1).data;
      sync();
      resize();
    }

    async function setMode(k) {
      const request = ++inputRequest;
      const E = App.audio();
      if (!E) return;
      if (k === "in" && !E.input) {
        try { await E.openInput(); } catch (e) { if (request !== inputRequest) return; UI.msg(App.inputTrouble(e)); return; }
      }
      if (request !== inputRequest) return;
      mode = k;
      source();
      sync();
    }
    function source() {
      const E = App.E;
      settled = false;
      if (!E) return;
      E.source(mode, App.P.sel.t);
      E.monitor(mon && mode === "in");
    }
    function sync() {
      settled = false;
      for (const k in srcB) { srcB[k].classList.toggle("on", k === mode); srcB[k].setAttribute("aria-pressed", String(k === mode)); } // which one is analysed
      monB.classList.toggle("on", mon && mode === "in"); // lit only while the input is really heard
      monB.disabled = mode !== "in"; monB.dataset.why = "MONITORING NEEDS INPUT AS THE SOURCE · CLICK INPUT";
      holdB.classList.toggle("on", hold);
    }

    function resize() {
      settled = false;
      if (!cvS || !cvS.clientWidth) return;
      for (const c of [cvS, cvF, cvG, cvP, cvM]) D = UI.fit(c);
      binOf = null; col = null;
      if (hold && frozen) { redrawStatic(); return; }
      xG.fillStyle = App.C.r0; xG.fillRect(0, 0, cvG.width, cvG.height); blank = cvG.width;
      xP.fillStyle = App.C.pn; xP.fillRect(0, 0, cvP.width, cvP.height);
      redrawStatic();
    }
    // What the displays look like with no signal: graticules only.
    function redrawStatic(force = false) {
      if (hold && frozen) {
        [xS, xF, xG, xP, xM].forEach((g, i) => g.drawImage(frozen[i], 0, 0, g.canvas.width, g.canvas.height));
        if (cur?.kind === "f") spectrumOverlay();
        return;
      }
      if (!force && App.E && !hold) return;
      if (App.E && spec) { drawSpectrum(App.E.ctx.sampleRate); return; }
      const C = App.C;
      xS.font = font(); App.lettering(xS, redrawStatic);
      xS.fillStyle = C.pn; xS.fillRect(0, 0, cvS.width, cvS.height);
      gridScope();
      label(xS, "SCOPE");
      xF.fillStyle = C.pn; xF.fillRect(0, 0, cvF.width, cvF.height);
      gridSpectrum();
      spectrumOverlay();
      gridPhase(true);
      drawLevel();
    }
    const label = (x, t, right) => {
      const rem = App.rem * D;
      x.font = font(); x.textBaseline = "top"; x.textAlign = "left";
      if (x === xS || x === xF) {
        x.fillStyle = App.C.pn;
        x.fillRect(0, 0, x.measureText(t).width + 1.2 * rem, 1.75 * rem);
        if (right) x.fillRect(x.canvas.width, 0, -x.measureText(right).width - 1.2 * rem, 1.75 * rem);
      }
      x.fillStyle = App.C.t2;
      x.fillText(t, 0.7 * rem, 0.55 * rem);
      if (right) { x.textAlign = "right"; x.fillStyle = App.C.t1; x.fillText(right, x.canvas.width - 0.7 * rem, 0.55 * rem); }
    };
    const gridScope = () => {
      const W = cvS.width, H = cvS.height, C = App.C, l = Math.max(1, Math.round(D));
      const mid = Math.round(H / 2), center = Math.round(W / 2);
      xS.fillStyle = C.ln;
      for (let i = 1; i < 8; i++) xS.fillRect(Math.round(W * i / 8), 0, l, H);
      // The trace uses 94% of the height. Put each amplitude division on the trace's own scale.
      for (let i = -3; i <= 3; i++) xS.fillRect(0, Math.round(H * (0.5 + 0.47 * i / 4)), W, l);
      xS.fillStyle = C.ln2;
      xS.fillRect(0, mid, W, l); xS.fillRect(center, 0, l, H);
      xS.fillStyle = C.ln3;
      for (let i = 1; i < 40; i++) {
        const half = i % 5 ? l : 3 * l;
        xS.fillRect(Math.round(W * i / 40), mid - half, l, half * 2 + l);
      }
      for (let i = -4; i <= 4; i++) xS.fillRect(center - 3 * l, Math.round(H * (0.5 + 0.47 * i / 4)), 7 * l, l);
      xS.font = font(.9); xS.textBaseline = "middle"; xS.textAlign = "left"; xS.fillStyle = C.t3;
      for (const a of [-0.5, 0.5]) xS.fillText(a > 0 ? "+.5" : "-.5", .7 * App.rem * D, H * (0.5 - 0.47 * a));
    };
    const gridSpectrum = () => {
      const W = cvF.width, H = cvF.height, C = App.C, l = Math.max(1, Math.round(D));
      for (const f of [30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]) {
        const dec = f === 100 || f === 1000 || f === 10000, x = Math.round(fx(f, W));
        xF.fillStyle = dec ? C.ln2 : C.ln; xF.fillRect(x, 0, l, H);
      }
      for (let db = -12; db > DBMIN; db -= 12) {
        const y = Math.round((db / DBMIN) * H);
        xF.fillStyle = db % 24 ? C.ln : C.ln2; xF.fillRect(0, y, W, l);
      }
    };
    const gridPhase = (clear) => {
      const W = cvP.width, H = cvP.height, C = App.C, rem = App.rem * D, l = Math.max(1, Math.round(D));
      const bar = Math.round(1.6 * rem), head = Math.round(1.5 * rem), cxp = W / 2, cyp = (H - bar + head) / 2;
      const s = Math.max(1, Math.min(W - 3 * rem, H - bar - head) / 2 - 0.35 * rem);
      if (clear) { xP.fillStyle = C.pn; xP.fillRect(0, 0, W, H); }
      // The diagonal axes are the left and right channels. Both at full scale, in phase, reach the top.
      xP.strokeStyle = C.ln; xP.lineWidth = l;
      xP.beginPath(); xP.arc(cxp, cyp, s / 2, 0, Math.PI * 2);
      xP.moveTo(cxp, cyp - s); xP.lineTo(cxp, cyp + s); xP.moveTo(cxp - s, cyp); xP.lineTo(cxp + s, cyp);
      xP.stroke();
      xP.strokeStyle = C.ln2;
      xP.beginPath(); xP.arc(cxp, cyp, s, 0, Math.PI * 2);
      for (const sign of [-1, 1]) {
        const d = s * Math.SQRT1_2;
        xP.moveTo(cxp - d, cyp + sign * d); xP.lineTo(cxp + d, cyp - sign * d);
      }
      xP.stroke();
      xP.font = font(.9); xP.fillStyle = C.t3; xP.textBaseline = "middle"; xP.textAlign = "center";
      xP.fillText("L", cxp - s * .8 - .55 * rem, cyp - s * .75);
      xP.fillText("R", cxp + s * .8 + .55 * rem, cyp - s * .75);
      xP.fillStyle = C.pn; xP.fillRect(0, H - bar, W, bar);
      const margin = Math.round(.8 * rem), bw = W - 2 * margin, by = H - bar + Math.round(.3 * rem), bh = Math.round(.5 * rem);
      xP.fillStyle = C.ln2; xP.fillRect(margin, by, bw, bh);
      xP.fillStyle = C.t3; xP.fillRect(margin + Math.round(bw / 2), by - l, l, bh + 2 * l);
      label(xP, "PHASE");
      return { s, cxp, cyp, by, bh, bw };
    };

    // Normalised square difference (McLeod): robust fundamental for single notes, 40 Hz – 2 kHz (measured).
    // Coarse search on a 4× decimated copy, then the winning lag is refined at the full rate: cents-accurate at a fraction of the cost.
    const DEC = 4, dec = new Float32Array(N / DEC), nsdf = new Float32Array(N / DEC);
    const nsd = (buf, lag, win, hop) => {
      let ac = 0, m = 0;
      for (let i = 0; i < win; i += hop) { const a = buf[i], b = buf[i + lag]; ac += a * b; m += a * a + b * b; }
      return m > 0 ? (2 * ac) / m : 0;
    };
    function pitch(buf, sr) {
      let e = 0;
      for (let i = 0, j = 0; i < N; i += DEC, j++) { const x = (buf[i] + buf[i + 1] + buf[i + 2] + buf[i + 3]) * 0.25; dec[j] = x; e += x * x; }
      if (e / dec.length < 1e-5) return 0;
      const hi = Math.min(Math.floor(sr / DEC / 40), dec.length / 2), win = dec.length - hi - 2;
      for (let lag = 1; lag <= hi + 1; lag++) nsdf[lag] = nsd(dec, lag, win, 1);
      let best = 0, i = 1;
      while (i < hi && nsdf[i] > 0) i++; // skip the zero-lag lobe
      // Each peak is judged by its height between the integer lags (a parabola through its three samples): a bright
      // note's first peak, sampled off its top on the decimated copy, fell below the 93% bar and read an octave low.
      const peaks = [], tops = [];
      for (; i < hi; i++) if (nsdf[i] > 0 && nsdf[i] > nsdf[i - 1] && nsdf[i] >= nsdf[i + 1]) {
        const a = nsdf[i - 1], b = nsdf[i], c = nsdf[i + 1], d = a - 2 * b + c, top = d < 0 ? b - ((a - c) * (a - c)) / (8 * d) : b;
        peaks.push(i); tops.push(top); if (top > best) best = top;
      }
      if (best < 0.8) return 0;
      const coarse = peaks[tops.findIndex((t) => t >= best * 0.93)] * DEC, span = N - coarse - DEC - 4;
      let p = coarse, top = -1;
      for (let lag = coarse - DEC; lag <= coarse + DEC; lag++) { const v = nsd(buf, lag, span, 2); if (v > top) { top = v; p = lag; } }
      const a = nsd(buf, p - 1, span, 2), c = nsd(buf, p + 1, span, 2), d = a - 2 * top + c;
      return sr / (p + (d ? (0.5 * (a - c)) / d : 0));
    }

    // What the curve shows at a pixel, as the hover says it: the drawn value, not one bin of the many under a pixel.
    const here = (v) => {
      return !(v > -200) ? "-INF" : v < DBMIN ? "UNDER " + DBMIN + " DB" : Math.round(v) + " DB";
    };
    function drawSpectrum(sr, fall = 0) {
      const W = cvF.width, H = cvF.height, C = App.C, l = Math.max(1, Math.round(D)), nb = spec.length;
      if (!binOf || binOf.length !== W + 1) {
        binOf = new Float32Array(W + 1);
        for (let x = 0; x <= W; x++) binOf[x] = (xf(x, W) / (sr / 2)) * nb;
        peakHold = new Float32Array(W).fill(DBMIN);
      }
      xF.fillStyle = C.pn; xF.fillRect(0, 0, W, H);
      gridSpectrum();
      if (!vals || vals.length !== W) { ysF = new Float32Array(W); vals = new Float32Array(W); }
      for (let x = 0; x < W; x++) {
        const b0 = binOf[x], b1 = binOf[x + 1];
        let v;
        if (b1 - b0 < 1) { const i = Math.min(nb - 2, Math.floor(b0)), fr = b0 - i; v = spec[i] + (spec[i + 1] - spec[i]) * fr; } // between bins: interpolate
        else { v = -200; for (let i = Math.floor(b0); i < b1 && i < nb; i++) if (spec[i] > v) v = spec[i]; } // many bins per pixel: keep the loudest
        vals[x] = v;
        v = v > DBMIN ? Math.min(v, 0) : DBMIN; // silent bins are -Infinity and interpolate to NaN: both become the floor
        if (!hold) peakHold[x] = Math.max(v, peakHold[x] - 0.35 * fall);
        ysF[x] = (v / DBMIN) * H;
      }
      xF.beginPath();
      xF.moveTo(0, H);
      for (let x = 0; x < W; x++) xF.lineTo(x + 0.5, ysF[x]);
      xF.lineTo(W, H);
      xF.fillStyle = C.fill; xF.fill();
      xF.beginPath();
      for (let x = 0; x < W; x++) x ? xF.lineTo(x + 0.5, ysF[x]) : xF.moveTo(0.5, ysF[0]);
      xF.strokeStyle = C.t1; xF.lineWidth = Math.max(1, D * 1.3); xF.lineJoin = "round"; xF.stroke();
      xF.fillStyle = C.t2;
      for (let x = 0; x < W; x += 3 * l) xF.fillRect(x, Math.round((peakHold[x] / DBMIN) * H), l, l);
      spectrumOverlay();
    }

    function spectrumOverlay() {
      const W = cvF.width, H = cvF.height, C = App.C, l = Math.max(1, Math.round(D));
      let rd = "DBFS";
      if (cur && cur.kind === "f") {
        const x = Math.floor(cur.x * W), y = Math.round(cur.y * H), f = xf(cur.x, 1), n = App.InstrumentLab.nearest(f).note;
        xF.fillStyle = C.am; xF.fillRect(x, 0, l, H); xF.fillRect(0, y, W, l);
        rd = App.sayHz(f) + "  " + App.noteName(n) + "  " + Math.round(cur.y * DBMIN) + " DB";
        // Bin i spans [i, i + 1), centred at i + .5. A held frame keeps its original bins on resize.
        const signal = vals?.[clamp(Math.floor(cur.x * vals.length), 0, vals.length - 1)];
        if (signal >= DBMIN) {
          const point = Math.round(clamp(signal / DBMIN, 0, 1) * H);
          xF.fillRect(x - 2 * l, point - 2 * l, 5 * l, 5 * l);
        }
        UI.hint("SPECTRUM    " + rd + (vals ? "    SIGNAL HERE " + here(signal) : ""));
        if (hold) return; // the frozen image already carries its own scales and captions
      }
      // Read the axes above the trace, even where it crosses a tick.
      const rem = App.rem * D;
      xF.font = font(.9); xF.textBaseline = "bottom"; xF.textAlign = "center";
      for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
        const x = Math.round(fx(f, W));
        xF.fillStyle = C.pn; xF.fillRect(x - rem, H - 1.55 * rem, 2 * rem, 1.25 * rem);
        xF.fillStyle = f === 100 || f === 1000 || f === 10000 ? C.t2 : C.t3;
        xF.fillRect(x, H - 3 * l, l, 3 * l);
        xF.fillText(frequencyMark(f), x, H - .45 * rem);
      }
      xF.textAlign = "right"; xF.textBaseline = "middle";
      for (let db = -24; db > DBMIN; db -= 24) {
        const y = Math.round((db / DBMIN) * H);
        xF.fillStyle = C.pn; xF.fillRect(W - 2.6 * rem, y - 1.35 * rem, 2.6 * rem, 1.3 * rem);
        xF.fillStyle = C.t3; xF.fillRect(W - 4 * l, y, 4 * l, l);
        xF.fillText(String(db), W - .7 * rem, y - .7 * rem);
      }
      label(xF, "SPECTRUM", rd);
    }

    function drawSpectrogram(sr) {
      const W = cvG.width, H = cvG.height, nb = spec.length, step = Math.max(1, Math.round(D));
      if (!col || col.height !== H) col = xG.createImageData(step, H);
      xG.drawImage(cvG, -step, 0);
      const d = col.data;
      let dark = true;
      for (let y = 0; y < H; y++) {
        const b0 = (xf(H - 1 - y, H) / (sr / 2)) * nb, b1 = (xf(H - y, H) / (sr / 2)) * nb;
        let v;
        if (b1 - b0 < 1) { const i = Math.min(nb - 2, Math.floor(b0)); v = spec[i] + (spec[i + 1] - spec[i]) * (b0 - i); }
        else { v = -200; for (let i = Math.floor(b0); i < b1 && i < nb; i++) if (spec[i] > v) v = spec[i]; }
        const k = Math.round((v > -78 ? Math.min(1, (v + 78) / 80) : 0) * 255) * 4;
        if (k) dark = false;
        for (let s = 0; s < step; s++) { const o = (y * step + s) * 4; d[o] = lut[k]; d[o + 1] = lut[k + 1]; d[o + 2] = lut[k + 2]; d[o + 3] = 255; }
      }
      xG.putImageData(col, W - step, 0);
      blank = dark ? blank + step : 0; // consecutive quiet columns at the right, in device pixels
    }
    const overlaySpectrogram = () => {
      if (cur && cur.kind === "g") {
        const f = xf((1 - cur.y) * cvG.height, cvG.height), n = App.InstrumentLab.nearest(f).note;
        const t = App.sayHz(f) + "  " + App.noteName(n);
        if (fRd.textContent !== t) fRd.textContent = t;
        const top = Math.round(cur.y * 100000) / 1000 + "%";
        if (probe.style.top !== top) probe.style.top = top;
        if (probe.hidden) probe.hidden = false;
        UI.hint("SPECTROGRAM · TIME RUNS LEFT, PITCH RUNS UP, BRIGHTNESS = LEVEL    " + t);
      } else if (fRd.textContent) { fRd.textContent = ""; probe.hidden = true; }
    };

    function drawLevel() {
      const W = cvM.width, H = cvM.height, C = App.C, l = Math.max(1, Math.round(D)), rem = App.rem * D;
      const top = Math.round(2 * rem), bot = H - Math.round(3.4 * rem), hh = bot - top, FLOOR = -60;
      const y = (db) => top + Math.round((clamp(db, FLOOR, 0) / FLOOR) * hh), dbv = (x) => (x > 1e-6 ? 20 * Math.log10(x) : -200);
      xM.fillStyle = C.pn; xM.fillRect(0, 0, W, H);
      label(xM, "LEVEL", mode === "out" ? "OUT" : mode === "trk" ? "TRACK" : "INPUT");
      xM.font = font(0.9); xM.textAlign = "right"; xM.textBaseline = "middle";
      const sx = Math.round(3.6 * rem), bw = Math.max(4, Math.round((W - sx - 2.2 * rem) / 2 - 0.5 * rem));
      const left = k => sx + Math.round(0.6 * rem) + k * (bw + Math.round(0.6 * rem));
      xM.fillStyle = C.r2;
      for (let k = 0; k < 2; k++) xM.fillRect(left(k), top, bw, hh);
      for (let db = 0; db >= FLOOR; db -= 6) {
        xM.fillStyle = db % 12 ? C.ln : C.ln2; xM.fillRect(sx, y(db), W - sx - Math.round(rem), l);
        if (db % 12 === 0) { xM.fillStyle = C.t3; xM.fillText(String(db), sx - 0.5 * rem, y(db)); }
      }
      for (let k = 0; k < 2; k++) {
        const x = left(k), pk = dbv(lvl.pk[k]), rms = dbv(lvl.rms[k]), hd = dbv(lvl.hold[k]);
        xM.fillStyle = C.fill; xM.fillRect(x, y(pk), bw, bot - y(pk));
        xM.fillStyle = C.t2; xM.fillRect(x + Math.round(bw * 0.25), y(rms), bw - 2 * Math.round(bw * 0.25), bot - y(rms));
        xM.fillStyle = hd > -0.2 ? C.rd : C.t1;
        if (hd >= FLOOR) xM.fillRect(x, y(hd), bw, 2 * l);
        xM.textAlign = "center"; xM.textBaseline = "top"; xM.fillStyle = C.t3; xM.font = font(.9);
        xM.fillText(k ? "R" : "L", x + bw / 2, bot + 0.4 * rem);
        xM.fillStyle = hd > -0.2 ? C.rd : C.t1; xM.font = font(1.1);
        xM.fillText(hd < -99 ? "-INF" : App.fixed(hd, 1), x + bw / 2, bot + 1.7 * rem);
      }
    }

    // shown: whether the displays take room, read by the frame loop before it writes anything.
    const shown = () => !!cvS && cvS.clientWidth > 0;
    function frame(on = shown()) {
      const E = App.E;
      if (!E || hold || !cvS || !on) return;
      tick++;
      const sr = E.ctx.sampleRate, C = App.C, l = Math.max(1, Math.round(D));
      E.anL.getFloatTimeDomainData(L); E.anR.getFloatTimeDomainData(Rr);
      let silent = true;
      for (let i = 0; i < N; i++) if (L[i] !== 0 || Rr[i] !== 0) { silent = false; break; }
      const at = E.ctx.currentTime, near = at - readAt < (N - 256) / sr; // this window joins the last one: nothing slipped between
      readAt = at;
      const resting = settled && silent && near && !cur;
      if (!spec) spec = new Float32Array(E.anF.frequencyBinCount);
      if (!resting) {
        E.anF.getFloatFrequencyData(spec);
        for (let i = 0; i < spec.length; i++) spec[i] += SINE;
      }

      // level + correlation over the newest 2048 samples
      let sl = 0, srr = 0, slr = 0, pl = 0, pr = 0;
      for (let i = 0; i < N; i++) {
        const a = L[i], b = Rr[i];
        mono[i] = (a + b) * 0.5;
        if (i >= N - 2048) { sl += a * a; srr += b * b; slr += a * b; const aa = a < 0 ? -a : a, bb = b < 0 ? -b : b; if (aa > pl) pl = aa; if (bb > pr) pr = bb; }
      }
      const now = performance.now(), fall = clamp(now - (lastT || now), 0, 250) / FRAME;
      lastT = now;
      [[pl, sl], [pr, srr]].forEach(([p, s], k) => {
        lvl.pk[k] = Math.max(p, lvl.pk[k] * 0.9 ** fall);
        lvl.rms[k] = Math.sqrt(s / 2048);
        if (p >= lvl.hold[k] || now - lvl.holdT[k] > 2500) { lvl.hold[k] = p; lvl.holdT[k] = now; }
      });
      // Silence on both sides has no correlation to show; one silent side reads 0, as unrelated sides do.
      const corr = sl > 1e-9 && srr > 1e-9 ? slr / Math.sqrt(sl * srr) : 0, quiet = sl <= 1e-9 && srr <= 1e-9;
      if (resting) return;

      // scope: start at a rising zero crossing
      {
        const W = cvS.width, H = cvS.height, span = 1536;
        let t0 = 0;
        for (let i = 1; i < N - span - 1; i++) if (mono[i - 1] <= 0 && mono[i] > 0) { t0 = i; break; }
        xS.fillStyle = C.pn; xS.fillRect(0, 0, W, H);
        gridScope();
        xS.strokeStyle = C.t1; xS.lineWidth = Math.max(1, D * 1.4); xS.lineJoin = "round";
        xS.beginPath();
        for (let x = 0; x <= W; x += 1) {
          const y = (0.5 - clamp(mono[t0 + Math.floor((x / W) * span)], -1, 1) * 0.47) * H;
          x ? xS.lineTo(x, y) : xS.moveTo(x, y);
        }
        xS.stroke();
        label(xS, "SCOPE", ((span / sr) * 1000).toFixed(0) + " MS");
      }

      if (tick % 4 === 0) {
        const hz = pitch(mono, sr);
        if (hz) {
          const pitch = App.InstrumentLab.nearest(hz), n = pitch.note, ct = Math.round(pitch.cents);
          ptN.textContent = App.noteName(n);
          ptC.textContent = (ct > 0 ? "+" : "") + ct + " CT";
          ptH.textContent = hz.toFixed(1) + " HZ";
          ptM.style.left = clamp(50 + ct,0,100) + "%"; ptM.style.display = "block";
          ptM.classList.toggle("ok", Math.abs(ct) <= 5);
        } else if (lastHz) { ptN.textContent = "--"; ptC.textContent = ""; ptH.textContent = ""; ptM.style.display = "none"; }
        lastHz = hz;
      }

      drawSpectrum(sr, fall);
      if (tick % 2 === 0) drawSpectrogram(sr);
      overlaySpectrogram();

      // phase: each sample pair is a dot; older frames fade like phosphor
      {
        const W = cvP.width, H = cvP.height;
        xP.fillStyle = C.fade; xP.fillRect(0, 0, W, H);
        const g = gridPhase(false), k = g.s / 2;
        xP.fillStyle = C.t1;
        for (let i = N - 1536; i < N; i += 2) {
          const x = g.cxp + (Rr[i] - L[i]) * k, y = g.cyp - (L[i] + Rr[i]) * k;
          xP.fillRect(x, y, l, l);
        }
        const { by, bh, bw } = g;
        xP.fillStyle = corr < 0 ? C.rd : C.t1;
        xP.fillRect(g.cxp, by, corr * bw / 2, bh);
        // The phosphor fade would leave the last few figures under the new one, so the figure gets a clean ground.
        const nx = W - 0.7 * App.rem * D, ny = 0.55 * App.rem * D;
        xP.font = font(0.85); xP.textBaseline = "top"; xP.textAlign = "right";
        const nw = xP.measureText("+0.00").width, pad = Math.ceil(0.15 * App.rem * D);
        xP.fillStyle = C.pn; xP.fillRect(Math.floor(nx - nw) - pad, Math.floor(ny) - pad, Math.ceil(nw) + 2 * pad, Math.ceil(Math.max(9, .85 * App.rem) * D) + 2 * pad);
        xP.fillStyle = corr < 0 ? C.rd : C.t1;
        xP.fillText(quiet ? "--" : (corr >= 0 ? "+" : "") + corr.toFixed(2), nx, ny);
      }
      drawLevel();
      // Settled: the analyser gave what it gave last time (silence keeps it there), the peaks lie on the floor, the
      // spectrogram is blank across, the phosphor of the phase display has faded for a second, the level shows the floor.
      quietFrames = silent ? quietFrames + 1 : 0;
      let same = silent && quietFrames > 1 && spec.length === N;
      for (let i = 0; same && i < N; i++) if (spec[i] !== before[i]) same = false;
      if (spec.length === N) before.set(spec);
      let floor = same && blank >= cvG.width && quietFrames >= 60 && !lastHz && !cur;
      for (let x = 0; floor && x < peakHold.length; x++) if (peakHold[x] !== DBMIN) floor = false;
      for (let k = 0; floor && k < 2; k++) if (lvl.pk[k] > 1e-3 || lvl.hold[k] !== 0 || lvl.rms[k] !== 0) floor = false;
      settled = floor;
    }

    function reset() {
      inputRequest++;
      mode = "out"; hold = mon = false; frozen = cur = spec = peakHold = binOf = vals = null;
      tick = lastHz = lastT = 0; settled = false; quietFrames = blank = 0;
      for (const pair of Object.values(lvl)) pair.fill(0);
      if (App.E) source();
      if (!cvS) return;
      ptN.textContent = "--"; ptC.textContent = ptH.textContent = fRd.textContent = "";
      ptM.style.display = "none"; probe.hidden = true;
      xG.fillStyle = App.C.r0; xG.fillRect(0, 0, cvG.width, cvG.height); blank = cvG.width;
      redrawStatic(true); sync();
    }

    // pitch: the detector behind the PITCH readout, for tests that measure it on a rendered note.
    return { build, frame, shown, resize, source, sync, reset, mode: () => mode, pitch };
  })();
})();
