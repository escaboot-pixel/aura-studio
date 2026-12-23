/* =========================================================
   AURA Studio · Motor de audio (reproducción, mezcla, export)
   ========================================================= */
window.Engine = (() => {
  let ctx = null;
  let playing = false;
  let sources = [];
  let chainNodes = [];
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

  function impulse(c, seconds = 2.2, decay = 2.8) {
    const len = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }

  function buildChain(c, track, master) {
    const input = c.createGain();

    const low = c.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 220;
    low.gain.value = track.fx.low || 0;

    const mid = c.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1200;
    mid.Q.value = 0.8;
    mid.gain.value = track.fx.mid || 0;

    const high = c.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 6500;
    high.gain.value = track.fx.high || 0;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = track.fx.comp ?? -24;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.005;
    comp.release.value = 0.22;

    const shaper = c.createWaveShaper();
    shaper.curve = driveCurve(track.fx.drive || 0);
    shaper.oversample = '2x';

    const pan = c.createStereoPanner();
    pan.pan.value = track.pan || 0;

    const gain = c.createGain();
    gain.gain.value = track.muted ? 0 : (track.volume ?? 0.9);

    input.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(comp);
    comp.connect(shaper);
    shaper.connect(pan);
    pan.connect(gain);
    gain.connect(master);

    if ((track.fx.delay || 0) > 0.001) {
      const delay = c.createDelay(1.2);
      delay.delayTime.value = 0.28;
      const fb = c.createGain();
      fb.gain.value = 0.24;
      const wet = c.createGain();
      wet.gain.value = track.fx.delay;
      pan.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(master);
    }

    if ((track.fx.reverb || 0) > 0.001) {
      const conv = c.createConvolver();
      conv.buffer = impulse(c);
      const wet = c.createGain();
      wet.gain.value = track.fx.reverb;
      pan.connect(conv);
      conv.connect(wet);
      wet.connect(master);
    }

    return input;
  }

  function scheduleClip(c, clip, input, when, offset, dur, rel) {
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
    sources.push(src);
    return src;
  }

  function play(ed) {
    editor = ed;
    if (playing) stop();
    const c = ensureCtx();
    const master = c.createGain();
    master.gain.value = ed.masterVolume;
    master.connect(c.destination);
    chainNodes.push(master);

    const solo = ed.tracks.some((t) => t.solo);
    const pos = ed.playhead;
    const end = Math.max(pos + 0.1, ed.projectEnd());
    const t0 = c.currentTime + 0.08;
    let scheduled = 0;

    ed.tracks.forEach((track) => {
      if (track.muted || (solo && !track.solo)) return;
      const clips = track.clips.filter((cl) => cl.start + cl.duration > pos);
      if (!clips.length) return;
      const input = buildChain(c, track, master);
      chainNodes.push(input);
      clips.forEach((clip) => {
        const startOnTimeline = Math.max(clip.start, pos);
        const when = t0 + (startOnTimeline - pos);
        const offset = clip.offset + (startOnTimeline - clip.start);
        const maxDur = clip.buffer.duration - offset;
        const dur = Math.min(clip.start + clip.duration - startOnTimeline, maxDur);
        if (dur <= 0.001) return;
        scheduleClip(c, clip, input, when, offset, dur, startOnTimeline - clip.start);
        scheduled++;
      });
    });

    if (!scheduled) {
      try { master.disconnect(); } catch { /* noop */ }
      U.toast('No hay audio para reproducir en esta posición.', 'info');
      return;
    }

    startedAt = t0;
    startPos = pos;
    playing = true;
    tick(end);
  }

  function tick(end) {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!playing) return;
      const pos = startPos + (ctx.currentTime - startedAt);
      if (pos >= end) {
        stop();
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
    playing = false;
    cancelAnimationFrame(raf);
    sources.forEach((s) => {
      try { s.stop(); } catch { /* noop */ }
      try { s.disconnect(); } catch { /* noop */ }
    });
    sources = [];
    chainNodes.forEach((n) => { try { n.disconnect(); } catch { /* noop */ } });
    chainNodes = [];
    if (editor && editor.onStop) editor.onStop();
  }

  async function exportMix(ed, filename = 'mezcla') {
    const end = ed.projectEnd();
    if (!ed.tracks.length || end <= 0.05) throw new Error('Agrega audio antes de exportar.');
    const sr = 44100;
    const length = Math.ceil((end + 1.5) * sr);
    const oc = new OfflineAudioContext(2, length, sr);
    const master = oc.createGain();
    master.gain.value = ed.masterVolume;
    master.connect(oc.destination);

    const solo = ed.tracks.some((t) => t.solo);
    ed.tracks.forEach((track) => {
      if (track.muted || (solo && !track.solo)) return;
      if (!track.clips.length) return;
      const input = buildChain(oc, track, master);
      track.clips.forEach((clip) => {
        scheduleClip(oc, clip, input, clip.start, clip.offset, Math.min(clip.duration, clip.buffer.duration - clip.offset), 0);
      });
    });

    const rendered = await oc.startRendering();
    const wav = U.audioBufferToWav(rendered);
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

  return { ensureCtx, isPlaying, play, stop, exportMix, decode, startRecording };
})();
