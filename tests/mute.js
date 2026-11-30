/* Injected before any page script in a test browser: everything still renders and every analyser still reads the
   signal, but what reaches the speakers passes a gain of zero, so a test never makes a sound. */
(() => {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || AudioNode.prototype.__muted) return;
  const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect, silent = new WeakMap();
  const quiet = (dest) => { let g = silent.get(dest); if (!g) { g = dest.context.createGain(); g.gain.value = 0; connect.call(g, dest); silent.set(dest, g); } return g; };
  const live = (t) => t instanceof AudioDestinationNode && t.context instanceof AC;
  AudioNode.prototype.connect = function (t, ...rest) { return live(t) ? (connect.call(this, quiet(t), ...rest), t) : connect.call(this, t, ...rest); };
  AudioNode.prototype.disconnect = function (t, ...rest) { return live(t) ? disconnect.call(this, quiet(t), ...rest) : disconnect.apply(this, arguments); };
  AudioNode.prototype.__muted = true;
})();
