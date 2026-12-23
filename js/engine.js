/* =========================================================
   AURA Studio · Motor de audio (reproducción, mezcla, export)
   ========================================================= */
window.Engine = (() => {
  let ctx = null;
  let playing = false;
  let sources = [];
  let chainNodes = [];
  let live = null; // { master, tracks: Map(trackId -> { chain, analyser }) }
  let raf = 0;
  let startedAt = 0;
  let startPos = 0;
  let editor = null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Tu navegador no soporta Web Audio.');
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function isPlaying() { return playing; }

  function driveCurve(drive = 0) {
    const n = 1024;
    const curve = new Float32Array(n);
    const k = drive * 12;
    const norm = k <= 0.001 ? 1 : Math.tanh(1 + k);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = k <= 0.001 ? x : Math.tanh(x * (1 + k)) / norm;
    }
    return curve;
  }

  /* Impulso de reverb determinista y cacheado por contexto:
     la reproducción y la exportación suenan igual, y no se regenera en cada play. */
  function impulse(c, seconds = 2.2, decay = 2.8) {
    if (c._auraImpulse) return c._auraImpulse;
    const len = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(2, len, c.sampleRate);
    let seed = 0x9e3779b9;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (rand() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    c._auraImpulse = b;
    return b;
  }

  function effectiveGain(track, anySolo) {
    if (track.muted) return 0;
    if (anySolo && !track.solo) return 0;
    return Math.max(0, Math.min(1.5, track.volume ?? 0.9));
  }

  /**
   * Construye la cadena de una pista. Todos los nodos se añaden a `sink` para
   * poder desconectarlos después (o dejar que se liberen al terminar un render offline).
   * Los envíos a delay/reverb salen de `gain` (post-volumen y post-mute).
   */
  function buildChain(c, track, master, sink, withMeter = false) {
    const fx = track.fx || {};
    const add = (n) => { sink.push(n); return n; };

    const input = add(c.createGain());

    const low = add(c.createBiquadFilter());
    low.type = 'lowshelf';
    low.frequency.value = 220;

    const mid = add(c.createBiquadFilter());
    mid.type = 'peaking';
    mid.frequency.value = 1200;
    mid.Q.value = 0.8;

    const high = add(c.createBiquadFilter());
    high.type = 'highshelf';
    high.frequency.value = 6500;

    const comp = add(c.createDynamicsCompressor());
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.005;
    comp.release.value = 0.22;

    const shaper = add(c.createWaveShaper());
    shaper.oversample = '2x';

    const pan = add(c.createStereoPanner());
    const gain = add(c.createGain());

    const delay = add(c.createDelay(1.2));
    delay.delayTime.value = 0.28;
    const fb = add(c.createGain());
    fb.gain.value = 0.24;
    const delayWet = add(c.createGain());

    const conv = add(c.createConvolver());
    conv.buffer = impulse(c);
    const reverbWet = add(c.createGain());

    input.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(comp);
    comp.connect(shaper);
    shaper.connect(pan);
    pan.connect(gain);
    gain.connect(master);

    // Envíos post-volumen: si la pista está silenciada, tampoco suenan sus efectos
    gain.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(master);

    gain.connect(conv);
    conv.connect(reverbWet);
    reverbWet.connect(master);

    let analyser = null;
    if (withMeter && typeof c.createAnalyser === 'function') {
      analyser = add(c.createAnalyser());
      analyser.fftSize = 128;
      gain.connect(analyser);
    }

    return { input, low, mid, high, comp, shaper, pan, gain, delayWet, reverbWet, analyser, track, fx };
  }

  function applyChainParams(chain, track, anySolo) {
    const fx = track.fx || {};
    const now = chain.low.context ? chain.low.context.currentTime : 0;
    const set = (param, value) => {
      try { param.setTargetAtTime(value, now, 0.012); } catch { param.value = value; }
    };
    set(chain.low.gain, Number(fx.low) || 0);
    set(chain.mid.gain, Number(fx.mid) || 0);
    set(chain.high.gain, Number(fx.high) || 0);
    set(chain.comp.threshold, fx.comp ?? -24);
    set(chain.pan.pan, Math.max(-1, Math.min(1, Number(track.pan) || 0)));
    set(chain.delayWet.gain, Math.max(0, Number(fx.delay) || 0));
    set(chain.reverbWet.gain, Math.max(0, Number(fx.reverb) || 0));
    set(chain.gain.gain, effectiveGain(track, anySolo));
    if (chain._drive !== (fx.drive || 0)) {
      chain.shaper.curve = driveCurve(fx.drive || 0);
      chain._drive = fx.drive || 0;
    }
  }

  function scheduleClip(c, clip, input, when, offset, dur, rel, sink) {
    const src = c.createBufferSource();
    src.buffer = clip.buffer;
    const g = c.createGain();
    const base = clip.gain;

    const fi = Math.min(clip.fadeIn || 0, clip.duration);
    const fo = Math.min(clip.fadeOut || 0, clip.duration);

    if (fi > 0 && rel < fi) {
      g.gain.setValueAtTime(Math.max(0.0001, base * (rel / fi)), when);
      g.gain.linearRampToValueAtTime(base, when + Math.min(fi - rel, dur));
    } else {
      g.gain.setValueAtTime(base, when);
    }

    if (fo > 0) {
      const foStartRel = clip.duration - fo;
      if (rel + dur > foStartRel) {
        const rampStart = when + Math.max(0, foStartRel - rel);
        if (rampStart > when + 0.001) g.gain.setValueAtTime(base, rampStart);
        g.gain.linearRampToValueAtTime(0.0001, when + dur);
      }
    }

    src.connect(g);
    g.connect(input);
    src.start(when, offset, dur);
    sink.push(src, g);
    return src;
  }

  /* Metrónomo: un clic por tiempo, programado en el mismo grafo */
  function scheduleMetronome(c, master, when, beatDur, beats, sink) {
    for (let i = 0; i < beats; i++) {
      const t = when + i * beatDur;
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = i % 4 === 0 ? 1320 : 880;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      o.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 0.07);
      sink.push(o, g);
    }
  }

  function stopSources() {
    sources.forEach((s) => {
      try { s.stop(); } catch { /* noop */ }
      try { s.disconnect(); } catch { /* noop */ }
    });
    sources = [];
    chainNodes.forEach((n) => { try { n.disconnect(); } catch { /* noop */ } });
    chainNodes = [];
    live = null;
  }

  function startPlayback(ed, pos) {
    editor = ed;
    const c = ensureCtx();
    stopSources();
    cancelAnimationFrame(raf);

    const master = c.createGain();
    master.gain.value = Math.max(0, Math.min(1.5, ed.masterVolume ?? 0.9));
    master.connect(c.destination);
    chainNodes.push(master);

    let masterAnalyser = null;
    if (typeof c.createAnalyser === 'function') {
      masterAnalyser = c.createAnalyser();
      masterAnalyser.fftSize = 128;
      master.connect(masterAnalyser);
      chainNodes.push(masterAnalyser);
    }

    const anySolo = ed.tracks.some((t) => t.solo);
    const end = Math.max(pos + 0.1, ed.projectEnd());
    const t0 = c.currentTime + 0.06;
    const tracksLive = new Map();
    let scheduled = 0;

    ed.tracks.forEach((track) => {
      if (!track.clips.length) return;
      const clips = track.clips.filter((cl) => cl.start + cl.duration > pos);
      if (!clips.length) return;
      const chain = buildChain(c, track, master, chainNodes, true);
      applyChainParams(chain, track, anySolo);
      tracksLive.set(track.id, { chain, analyser: chain.analyser });
      clips.forEach((clip) => {
        const startOnTimeline = Math.max(clip.start, pos);
        const when = t0 + (startOnTimeline - pos);
        const offset = clip.offset + (startOnTimeline - clip.start);
        const maxDur = clip.buffer.duration - offset;
        const dur = Math.min(clip.start + clip.duration - startOnTimeline, maxDur);
        if (dur <= 0.001) return;
        scheduleClip(c, clip, chain.input, when, offset, dur, startOnTimeline - clip.start, sources);
        scheduled++;
      });
    });

    if (ed.metronome) {
      const beatDur = 60 / (Number(ed.bpm) || 120);
      const totalBeats = Math.ceil((end - pos) / beatDur);
      scheduleMetronome(c, master, t0, beatDur, totalBeats, sources);
    }

    if (!scheduled) {
      stopSources();
      U.toast('No hay audio para reproducir en esta posición.', 'info');
      return;
    }

    live = { master, masterAnalyser, tracks: tracksLive };
    startedAt = t0;
    startPos = pos;
    playing = true;
    tick(end);
  }

  function play(ed) {
    if (playing) stop();
    editor = ed;
    startPlayback(ed, ed.playhead);
  }

  function tick(end) {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!playing) return;
      const pos = startPos + (ctx.currentTime - startedAt);
      if (pos >= end) {
        if (editor && editor.loop) {
          // Bucle del proyecto completo: reprograma desde el inicio
          startPlayback(editor, 0);
          return;
        }
        playing = false;
        cancelAnimationFrame(raf);
        stopSources();
        if (editor) {
          editor.playhead = end;
          if (editor.onPlayhead) editor.onPlayhead(end);
          if (editor.onStop) editor.onStop();
        }
        return;
      }
      const p = Math.max(0, pos);
      if (editor) {
        editor.playhead = p;
        if (editor.onPlayhead) editor.onPlayhead(p);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function stop() {
    const wasPlaying = playing;
    playing = false;
    cancelAnimationFrame(raf);
    stopSources();
    if (wasPlaying && editor && editor.onStop) editor.onStop();
  }

  /* ---------- Mezcla en vivo ---------- */
  function refreshMix() {
    if (!playing || !editor || !live) return;
    const anySolo = editor.tracks.some((t) => t.solo);
    editor.tracks.forEach((t) => {
      const entry = live.tracks.get(t.id);
      if (entry) applyChainParams(entry.chain, t, anySolo);
    });
    live.master.gain.value = Math.max(0, Math.min(1.5, editor.masterVolume ?? 0.9));
  }

  function updateTrack(track) {
    if (!playing || !live || !track) return;
    const entry = live.tracks.get(track.id);
    if (!entry) return;
    const anySolo = editor ? editor.tracks.some((t) => t.solo) : false;
    applyChainParams(entry.chain, track, anySolo);
  }

  function updateMaster(volume) {
    if (!live) return;
    live.master.gain.value = Math.max(0, Math.min(1.5, Number(volume) || 0));
  }

  function levelOf(analyser) {
    if (!analyser) return 0;
    if (!analyser._buf) analyser._buf = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(analyser._buf);
    const buf = analyser._buf;
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sum / buf.length);
    return Math.min(1, Math.max(rms * 2.8, peak * 0.9));
  }

  /** Niveles actuales (0..1) para los vúmetros. Devuelve null si no se está reproduciendo. */
  function getLevels() {
    if (!playing || !live) return null;
    const tracks = {};
    live.tracks.forEach((entry, id) => { tracks[id] = levelOf(entry.analyser); });
    return { master: levelOf(live.masterAnalyser), tracks };
  }

  /* ---------- Exportación ---------- */
  async function exportMix(ed, filename = 'mezcla', opts = {}) {
    const end = ed.projectEnd();
    if (!ed.tracks.length || end <= 0.05) throw new Error('Agrega audio antes de exportar.');
    const bitDepth = [16, 24, 32].includes(Number(opts.bitDepth)) ? Number(opts.bitDepth) : 16;
    const sr = Number(opts.sampleRate) || 44100;
    const tail = Math.max(0, Math.min(6, opts.tail ?? 1.5));
    const length = Math.ceil((end + tail) * sr);
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) throw new Error('Tu navegador no permite renderizar audio offline.');
    const oc = new OAC(2, length, sr);
    const master = oc.createGain();
    master.gain.value = ed.masterVolume;
    master.connect(oc.destination);
    const sink = [];

    const solo = ed.tracks.some((t) => t.solo);
    ed.tracks.forEach((track) => {
      if (!track.clips.length) return;
      if (track.muted || (solo && !track.solo)) return;
      let input;
      const chain = buildChain(oc, track, master, sink, false);
      applyChainParams(chain, track, solo);
      input = chain.input;
      track.clips.forEach((clip) => {
        scheduleClip(oc, clip, input, clip.start, clip.offset, Math.min(clip.duration, clip.buffer.duration - clip.offset), 0, sink);
      });
    });

    const rendered = await oc.startRendering();
    const wav = U.audioBufferToWav(rendered, bitDepth);
    U.download(new Blob([wav], { type: 'audio/wav' }), filename.replace(/[\\/:*?"<>|]/g, '-') + '.wav');
    return rendered.duration;
  }

  async function decode(arrayBuffer) {
    const c = ensureCtx();
    return await c.decodeAudioData(arrayBuffer);
  }

  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Este navegador no permite grabar audio.');
    }
    if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder no está disponible.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      .find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
    });
    rec.start(100);
    return {
      stop: async () => {
        try { rec.stop(); } catch { /* noop */ }
        stream.getTracks().forEach((t) => t.stop());
        return await done;
      },
    };
  }

  return {
    ensureCtx, isPlaying, play, stop, exportMix, decode, startRecording,
    updateTrack, updateMaster, refreshMix, getLevels,
  };
})();
