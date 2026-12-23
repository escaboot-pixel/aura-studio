/* =========================================================
   AURA Studio · Motor generativo de bases musicales
   Sintetiza trap, reggaetón y balada romántica con Web Audio.
   ========================================================= */
window.Generator = (() => {
  const SR = 44100;

  const STYLE_CFG = {
    trap: {
      label: 'Trap', bpm: 140, root: 33,
      prog: [0, 0, 3, 5], chordType: 'min7',
    },
    reggaeton: {
      label: 'Reggaetón', bpm: 96, root: 33,
      prog: [0, 5, 3, 4], chordType: 'min',
    },
    romantica: {
      label: 'Romántica', bpm: 78, root: 33,
      prog: [0, 5, 3, 4], chordType: 'maj7',
    },
  };

  const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function driveCurve(amount = 2) {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * amount);
    }
    return curve;
  }

  function noise(ctx) {
    if (!ctx._auraNoise) {
      const len = Math.floor(ctx.sampleRate * 0.7);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      ctx._auraNoise = b;
    }
    return ctx._auraNoise;
  }

  function impulse(ctx, seconds = 2.2, decay = 2.6) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }

  function kick(ctx, out, t, { gain = 0.8, dur = 0.4, startFreq = 155, endFreq = 45 } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(startFreq, t);
    o.frequency.exponentialRampToValueAtTime(endFreq, t + dur * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function snare(ctx, out, t, { gain = 0.35, tone = 1800 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = tone;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    src.connect(bp).connect(g).connect(out);
    src.start(t);
    src.stop(t + 0.2);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.16);
  }

  function hat(ctx, out, t, { gain = 0.1, open = false } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 8000;
    const g = ctx.createGain();
    const dur = open ? 0.2 : 0.045;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(g).connect(out);
    src.start(t, Math.random() * 0.25);
    src.stop(t + dur + 0.02);
  }

  function clap(ctx, out, t, gain = 0.3) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    [0, 0.012, 0.024].forEach((d) => {
      g.gain.setValueAtTime(gain, t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.035);
    });
    src.connect(bp).connect(g).connect(out);
    src.start(t);
    src.stop(t + 0.14);
  }

  function bass808(ctx, out, t, freq, dur = 0.5, gain = 0.5) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 2, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve(1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(shaper).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function pluck(ctx, out, t, freq, dur = 0.4, gain = 0.06, type = 'triangle', send) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.min(9000, freq * 6), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.4), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(out);
    if (send) g.connect(send);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function pad(ctx, out, t, freqs, dur, gain = 0.05, send) {
    freqs.forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'sawtooth' : 'triangle';
      o.frequency.value = fr;
      o.detune.value = (i - 1) * 5;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.3);
      g.gain.setValueAtTime(gain, t + Math.max(0.35, dur - 0.35));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(out);
      if (send) g.connect(send);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  }

  async function generate({ style = 'trap', bpm, bars = 8, key = 'A' } = {}) {
    const cfg = STYLE_CFG[style] || STYLE_CFG.trap;
    bpm = Number(bpm) || cfg.bpm;
    bars = Math.max(1, Math.min(32, Number(bars) || 8));

    const spb = 60 / bpm;
    const stepDur = spb / 4;
    const total = bars * 16 * stepDur + 2.5;

    const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);

    const master = ctx.createGain();
    master.gain.value = 0.82;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);

    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    const verbIn = ctx.createGain();
    verbIn.connect(conv);
    conv.connect(wet);
    wet.connect(master);

    const keyOffset = (((U.NOTE[key] ?? 9) - 9) + 12) % 12;
    const rootBase = 45 + keyOffset;
    const scale = [0, 2, 3, 5, 7, 8, 10].map((s) => rootBase + s + 12);

    for (let bar = 0; bar < bars; bar++) {
      const barT = bar * 16 * stepDur;
      const root = cfg.root + keyOffset + cfg.prog[bar % cfg.prog.length];
      const chordRoot = root + 12;

      /* ---------------- Batería ---------------- */
      if (style === 'trap') {
        [0, 3, 6, 10, 14].forEach((s) => kick(ctx, master, barT + s * stepDur, { gain: 0.85, dur: 0.45 }));
        [4, 12].forEach((s) => snare(ctx, master, barT + s * stepDur, { gain: 0.3 }));
        for (let s = 0; s < 16; s += 2) {
          hat(ctx, master, barT + s * stepDur, { gain: s % 4 === 0 ? 0.14 : 0.085 });
        }
        if (bar % 2 === 1) {
          for (let s = 14; s < 16; s += 0.5) hat(ctx, master, barT + s * stepDur, { gain: 0.07 });
        }
      } else if (style === 'reggaeton') {
        [0, 3, 8, 11].forEach((s) => kick(ctx, master, barT + s * stepDur, { gain: 0.8, dur: 0.3 }));
        [3, 7, 11, 15].forEach((s) => snare(ctx, master, barT + s * stepDur, { gain: 0.28, tone: 2200 }));
        [0, 2, 4, 6, 8, 10, 12, 14].forEach((s) => hat(ctx, master, barT + s * stepDur, { gain: 0.075 }));
        if (bar % 4 === 0) clap(ctx, master, barT + 7 * stepDur, 0.2);
      } else {
        [0, 8].forEach((s) => kick(ctx, master, barT + s * stepDur, { gain: 0.4, dur: 0.6, startFreq: 120 }));
        [4, 12].forEach((s) => snare(ctx, master, barT + s * stepDur, { gain: 0.1, tone: 2600 }));
        [2, 6, 10, 14].forEach((s) => hat(ctx, master, barT + s * stepDur, { gain: 0.035, open: true }));
      }

      /* ---------------- Bajo / 808 ---------------- */
      if (style === 'trap') {
        [0, 6, 10].forEach((s) => bass808(ctx, master, barT + s * stepDur, mf(root), stepDur * 3.4, 0.5));
      } else if (style === 'reggaeton') {
        [0, 3, 8, 11].forEach((s) => bass808(ctx, master, barT + s * stepDur, mf(root), stepDur * 1.7, 0.4));
      } else {
        bass808(ctx, master, barT, mf(root), spb * 2, 0.26);
        bass808(ctx, master, barT + 8 * stepDur, mf(root + 7), spb * 1.6, 0.2);
      }

      /* ---------------- Armonía ---------------- */
      const third = style === 'romantica' ? 4 : 3;
      const seventh = style === 'romantica' ? 11 : 10;
      const chordNotes = [0, third, 7, seventh].map((i) => mf(chordRoot + i));

      if (style === 'trap') {
        pad(ctx, master, barT, chordNotes, spb * 4, 0.04, verbIn);
        if (bar % 2 === 0) pluck(ctx, master, barT + 8 * stepDur, chordNotes[2] * 2, spb * 1.6, 0.05, 'triangle', verbIn);
      } else if (style === 'reggaeton') {
        [0, 6, 8, 14].forEach((s) => {
          chordNotes.forEach((f) => pluck(ctx, master, barT + s * stepDur, f, stepDur * 1.8, 0.035, 'sawtooth', verbIn));
        });
      } else {
        pad(ctx, master, barT, chordNotes, spb * 4, 0.05, verbIn);
        for (let s = 0; s < 16; s += 2) {
          const idx = (s / 2) % 4;
          const note = chordNotes[idx] * (idx === 1 || idx === 3 ? 2 : 1);
          pluck(ctx, master, barT + s * stepDur, note, stepDur * 3.2, 0.04, 'sine', verbIn);
        }
      }

      /* ---------------- Melodía ---------------- */
      const melodySteps = style === 'romantica' ? [0, 4, 8, 12] : [2, 7, 11, 13];
      melodySteps.forEach((s) => {
        if (Math.random() < 0.4) return;
        const note = scale[Math.floor(Math.random() * scale.length)] + (style === 'romantica' ? 0 : 12);
        pluck(ctx, master, barT + s * stepDur, mf(note), stepDur * 4, 0.04, style === 'trap' ? 'square' : 'triangle', verbIn);
      });

      /* ---------------- Fill ---------------- */
      if (bar % 4 === 3) {
        for (let s = 12; s < 16; s++) {
          snare(ctx, master, barT + s * stepDur, { gain: 0.08 + (s - 12) * 0.035, tone: 1900 });
        }
      }
    }

    // Acorde final para cerrar el loop
    const endT = bars * 16 * stepDur;
    const finalRoot = cfg.root + keyOffset + cfg.prog[0] + 12;
    [0, 3, 7, 10].forEach((i) => pluck(ctx, master, endT, mf(finalRoot + i), spb * 2, 0.05, 'triangle', verbIn));

    return await ctx.startRendering();
  }

  return { generate, STYLE_CFG, SR };
})();
