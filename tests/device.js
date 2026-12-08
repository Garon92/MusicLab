/* Injected before any page script in a test browser: the test's own output device. Every AudioContext runs at 48 kHz
   and hears what it plays 10 ms later, as on a wired output, whatever the machine has: Bluetooth headphones run at
   44.1 kHz and are heard 0.2 s late, which moves every level, beat and pad the suites measure. The browser converts to
   the real device as it does for any context. A test that stands in for another latency defines it on its context,
   which comes before these. */
(() => {
  const Base = window.AudioContext || window.webkitAudioContext;
  if (!Base || Base.__testDevice) return;
  const LAG = 0.01;
  class TestContext extends Base {
    constructor(options = {}) { super({ ...options, sampleRate: options.sampleRate || 48000 }); }
  }
  Object.defineProperty(TestContext.prototype, "outputLatency", { configurable: true, get() { return LAG; } });
  Object.defineProperty(TestContext.prototype, "getOutputTimestamp", { configurable: true, writable: true,
    value() { return { contextTime: Math.max(0, this.currentTime - LAG), performanceTime: performance.now() }; } });
  TestContext.__testDevice = true;
  window.AudioContext = TestContext;
  if (window.webkitAudioContext) window.webkitAudioContext = TestContext;
})();
