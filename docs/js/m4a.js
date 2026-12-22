/* MUSICLAB · m4a — a render as an M4A file, small enough to send in a chat: about 0.7 MB for half a minute, where the WAV
   takes 9. The browser encodes it (WebCodecs, AAC-LC at 192 kbit/s); the container around it is written here.
   App.m4a(buffer, firstSample, title) resolves a Blob, or null where the browser has no AAC encoder (Firefox, desktop
   Linux) and when anything on the way fails: the caller then saves its WAV. App.m4a.able says beforehand which it is. */
(() => {
  "use strict";
  const PACKET = 1024;                    // the frames one AAC packet holds
  const PIECE = 16 * PACKET, WAITING = 8; // the frames handed to the encoder at a time, and the pieces that may wait in it
  const PATIENCE = 10000;                 // ms: an encoder that says nothing for this long is not coming back
  const CHUNK = 22;                       // the packets a chunk of the file holds, about half a second
  const LEAD = 2, TAIL = 5;               // the packets of silence that go in before a sound and after it (see encode)
  // Constant, because Safari left to vary the rate gives about 50 kbit/s whatever it is asked for.
  const settings = (rate) => ({ codec: "mp4a.40.2", sampleRate: rate, numberOfChannels: 2, bitrate: 192000, bitrateMode: "constant" });

  /* ── The container (ISO/IEC 14496-12): boxes of a length, a name of four letters and a body, every number big-endian.
     moov stands before mdat, so a player can start before the whole file is there. ── */
  const join = (parts) => {
    const list = parts.map(p => typeof p === "string" ? Uint8Array.from(p, c => c.charCodeAt(0)) : p);
    const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of list) { out.set(p, at); at += p.length; }
    return out;
  };
  const u16 = (...v) => v.flatMap(x => [x >> 8 & 255, x & 255]);
  const u32 = (...v) => v.flat().flatMap(x => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255]);
  const nil = (n) => new Uint8Array(n);
  const box = (name, ...body) => { const b = join(body); return join([u32(b.length + 8), name, b]); };
  const descriptor = (tag, ...body) => { const b = join(body); return join([[tag, b.length], b]); };
  const UPRIGHT = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000); // the picture matrix that a movie and a track carry

  // The edit list lets the packets sound from `delay` frames into them and for `frames`. The movie counts its time in
  // frames too, so the song starts where it starts in the WAV and is as long, to the frame.
  function container({ packets, config, rate, delay, frames, title = "" }) {
    const n = packets.length, sizes = packets.map(p => p.length), size = sizes.reduce((a, b) => a + b, 0);
    const chunks = Math.ceil(n / CHUNK), last = n - (chunks - 1) * CHUNK, average = Math.round(size * 8 * rate / (n * PACKET));
    const esds = box("esds", u32(0), descriptor(3, [0, 0, 0],
      descriptor(4, [0x40, 0x15], u32(sizes.reduce((a, b) => Math.max(a, b), 0)).slice(1), u32(Math.max(average, 192000), average), descriptor(5, config)),
      descriptor(6, [2])));
    const sound = box("mp4a", nil(6), u16(1), nil(8), u16(2, 16, 0, 0), u32(rate < 65536 ? rate * 65536 : 0), esds);
    const name = title && box("udta", box("meta", u32(0), box("hdlr", u32(0, 0), "mdirappl", nil(9)),
      box("ilst", box("\xa9nam", box("data", u32(1, 0), new TextEncoder().encode(title))))));
    const moov = (start) => {
      const offsets = [];
      sizes.forEach((s, k) => { if (k % CHUNK === 0) offsets.push(start); start += s; });
      return box("moov",
        box("mvhd", u32(0, 0, 0, rate, frames, 0x10000), u16(0x100), nil(10), UPRIGHT, nil(24), u32(2)),
        box("trak",
          box("tkhd", u32(7, 0, 0, 1, 0, frames, 0, 0), u16(0, 0, 0x100, 0), UPRIGHT, nil(8)),
          box("edts", box("elst", u32(0, 1, frames, delay, 0x10000))),
          box("mdia",
            box("mdhd", u32(0, 0, 0, rate, n * PACKET), u16(0x55c4, 0)),
            box("hdlr", u32(0, 0), "soun", nil(12), "Sound\0"),
            box("minf", box("smhd", nil(8)), box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
              box("stbl",
                box("stsd", u32(0, 1), sound),
                box("stts", u32(0, 1, n, PACKET)),
                box("stsc", u32(0, chunks > 1 && last < CHUNK ? [2, 1, CHUNK, 1, chunks, last, 1] : [1, 1, Math.min(n, CHUNK), 1])),
                box("stsz", u32(0, 0, n, sizes)),
                box("stco", u32(0, chunks, offsets)),
                // A packet sounds right only after the one before it: a player that starts inside the file reads that too.
                box("sgpd", u32(0x1000000), "roll", u32(2, 1), u16(-1)), box("sbgp", u32(0), "roll", u32(1, n, 1)))))),
        name);
    };
    const type = box("ftyp", "M4A ", u32(0), "M4A mp42isom"), start = type.length + moov(0).length + 8;
    return new Blob([join([type, moov(start), u32(size + 8), "mdat"]), ...packets], { type: "audio/mp4" });
  }

  /* The decoder's configuration (AudioSpecificConfig) that the encoder hands back: bare, or, in WebKit, inside the MPEG-4
     descriptors that stand around it in a file. Each is a tag, a length in sevens of bits and a body, one in another. */
  function specific(about) {
    const d = about?.description, bytes = !d ? nil(0) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
    if (bytes[0] !== 3) return bytes.slice();
    for (let at = 0; at < bytes.length;) {
      const tag = bytes[at++];
      let size = 0, byte;
      do { byte = bytes[at++]; size = size << 7 | byte & 127; } while (byte > 127);
      if (tag === 5) return bytes.slice(at, at + size);
      at += tag === 3 ? 3 : tag === 4 ? 13 : size; // the fields before the next descriptor inside, or the whole body
    }
    return nil(0);
  }

  const inTime = (promise) => {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Error("THE ENCODER DOES NOT ANSWER")), PATIENCE); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  };
  /* `frames` frames of the two sides from `from` on, as packets. They go in as the encoder takes them, so a long song
     neither fills the memory nor holds up the page. Silence goes in before them, because Safari's encoder swallows the
     first packet of a sound that starts at once, and after them, to push the end out of the encoder; the packets of the
     silence in front are left out again. */
  async function encode(rate, sides, from, frames) {
    const packets = [], end = frames + TAIL * PACKET;
    let about = null, trouble = null, stir = () => {};
    const encoder = new AudioEncoder({
      output(chunk, more) {
        const bytes = nil(chunk.byteLength);
        chunk.copyTo(bytes); packets.push(bytes);
        about = more?.decoderConfig || about; stir();
      },
      error(e) { trouble = e; stir(); },
    });
    encoder.ondequeue = () => stir();
    try {
      encoder.configure(settings(rate));
      for (let at = -LEAD * PACKET; at < end; at += PIECE) {
        while (!trouble && encoder.encodeQueueSize >= WAITING) await inTime(new Promise(go => { stir = go; }));
        if (trouble) throw trouble;
        const size = Math.min(PIECE, end - at), first = Math.max(0, at), last = Math.max(first, Math.min(frames, at + size)), data = new Float32Array(2 * size);
        sides.forEach((side, k) => data.set(side.subarray(from + first, from + last), k * size + first - at));
        const piece = new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: size, numberOfChannels: 2, timestamp: Math.round((at + LEAD * PACKET) / rate * 1e6), data });
        encoder.encode(piece); piece.close();
      }
      await inTime(encoder.flush());
      if (trouble) throw trouble;
    } finally { if (encoder.state !== "closed") encoder.close(); }
    const config = specific(about);
    if (config.length < 2) throw Error("NO DECODER CONFIGURATION");
    return { packets: packets.slice(LEAD), config };
  }

  /* How late the encoder runs: its first packets leave before the sound has got through it, 2112 frames on a Mac and
     another figure elsewhere, and WebCodecs does not say how many. So it is measured, once for a sample rate: a chirp
     goes in, the file made of all its packets is decoded, and the place where the chirp is found tells. A chirp that
     cannot be found means a file no one could use, and the song goes out as a WAV. */
  const delays = new Map();
  function delayAt(rate) {
    if (!delays.has(rate)) delays.set(rate, measure(rate).catch(e => { delays.delete(rate); throw e; }));
    return delays.get(rate);
  }
  async function measure(rate) {
    const chirp = Float32Array.from({ length: PACKET }, (_, i) => .5 * Math.sin(Math.PI * i / PACKET) ** 2 * Math.sin(2 * Math.PI * i * (.01 + .1 * i / PACKET)));
    const { packets, config } = await encode(rate, [chirp, chirp], 0, PACKET), whole = packets.length * PACKET;
    const file = await container({ packets, config, rate, delay: 0, frames: whole }).arrayBuffer();
    const heard = (await new OfflineAudioContext(2, 1, rate).decodeAudioData(file)).getChannelData(0);
    const energy = chirp.reduce((s, v) => s + v * v, 0);
    let place = -1, best = 0;
    for (let at = 0; at + PACKET <= heard.length; at++) {
      let both = 0, own = 1e-9;
      for (let i = 0; i < PACKET; i++) { const v = heard[at + i]; both += v * chirp[i]; own += v * v; }
      const match = both / Math.sqrt(own * energy);
      if (match > best) { best = match; place = at; }
    }
    // A decoder that takes a delay off by itself, as Apple's does with AAC outside a container, gives back that much less.
    const delay = place + whole - heard.length;
    if (best < .9 || delay < 0 || heard.length > whole) throw Error("THE CHIRP WAS NOT FOUND");
    return delay;
  }

  App.m4a = async (buffer, firstSample = 0, title = "") => {
    try {
      const rate = buffer.sampleRate, frames = buffer.length - firstSample;
      if (frames < 1 || typeof AudioEncoder !== "function" || !(await AudioEncoder.isConfigSupported(settings(rate))).supported) return null;
      const delay = await delayAt(rate), sides = [buffer.getChannelData(0), buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1))];
      const { packets, config } = await encode(rate, sides, firstSample, frames), all = Math.ceil((delay + frames) / PACKET);
      if (packets.length < all) throw Error("THE ENCODER KEPT THE END");
      return container({ packets: packets.slice(0, all), config, rate, delay, frames, title });
    } catch (e) { console.warn("M4A · " + (e?.message || e)); return null; }
  };
  App.m4a.container = container;
  // Whether this browser makes one at all, known a moment after the page opens: what offers a choice of files asks it.
  // The render's own rate is asked for when the file is made.
  App.m4a.able = false;
  try { AudioEncoder.isConfigSupported(settings(48000)).then((r) => { App.m4a.able = !!r.supported; }, () => {}); } catch { /* no AudioEncoder: no M4A */ }
})();
