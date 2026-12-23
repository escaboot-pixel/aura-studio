/* =========================================================
   AURA Studio · Núcleo del Autotune (sin dependencias de AudioBuffer)
   Se usa desde el Web Worker (autotune-worker.js) y como respaldo
   en el hilo principal si el navegador no permite Workers.
   ========================================================= */
self.AutoTuneCore = (() => {
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  };
  const PRESETS = {
    natural: { strength: 0.65, tau: 0.09, maxCents: 120 },
    pop: { strength: 0.95, tau: 0.03, maxCents: 260 },
    trap: { strength: 1.0, tau: 0.008, maxCents: 420 },
  };

  function hann(n) {
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    return w;
  }

  /**
   * @param {{channels: Float32Array[], sampleRate: number, opts?: object, onProgress?: Function}} input
   * @returns {{channels: Float32Array[]}}
   */
  function process(input) {
    const channels = input.channels || [];
    const sr = input.sampleRate || 44100;
    const len = channels.length ? channels[0].length : 0;
    const nCh = channels.length;
    const opts = input.opts || {};
    const onProgress = typeof input.onProgress === 'function' ? input.onProgress : null;

    const preset = PRESETS[opts.preset] || PRESETS.pop;
    const strength = Math.min(1, Math.max(0, opts.strength ?? preset.strength));
    const key = NOTE[opts.key] ?? 9;
    const scale = SCALES[opts.scale] || SCALES.minor;
    const maxCents = preset.maxCents;
    const tau = preset.tau;

    if (!len) return { channels: channels.map((c) => new Float32Array(0)) };

    // Mezcla mono para detectar el tono
    const mono = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let c = 0; c < nCh; c++) s += channels[c][i];
      mono[i] = s / nCh;
    }

    // Detección a la mitad de frecuencia de muestreo (más rápida)
    const dsr = sr / 2;
    const dlen = Math.floor(len / 2);
    const ds = new Float32Array(dlen);
    for (let i = 0; i < dlen; i++) ds[i] = (mono[2 * i] + mono[2 * i + 1]) * 0.5;

    const detFrame = 1024;
    const detHop = 512;
    const minLag = Math.max(2, Math.floor(dsr / 500));
    const maxLag = Math.min(detFrame - 2, Math.ceil(dsr / 75));
    const hopSec = detHop / dsr;
    const totalFrames = Math.max(1, Math.ceil(Math.max(0, dlen - detFrame) / detHop) + 1);
    const ratios = new Float32Array(totalFrames).fill(1);
    const allowed = new Set(scale.map((s) => (key + s) % 12));
    const n = Math.min(detFrame, dlen);
    const x = new Float32Array(n);

    let smoothed = 1;
    const alpha = 1 - Math.exp(-hopSec / Math.max(0.001, tau));

    for (let f = 0; f < totalFrames; f++) {
      const start = f * detHop;
      let r0 = 0;
      for (let i = 0; i < n; i++) {
        const v = ds[start + i] || 0;
        x[i] = v;
        r0 += v * v;
      }

      let targetRatio = 1;
      if (r0 > 1e-6) {
        let bestLag = 0;
        let best = 0;
        for (let lag = minLag; lag <= maxLag; lag++) {
          const count = n - lag;
          let sum = 0;
          for (let i = 0; i < count; i++) sum += x[i] * x[i + lag];
          const norm = sum / r0;
          if (norm > best) { best = norm; bestLag = lag; }
        }

        if (bestLag > minLag && bestLag < maxLag && best > 0.28) {
          const corr = (lag) => {
            let s = 0;
            const count = n - lag;
            for (let i = 0; i < count; i++) s += x[i] * x[i + lag];
            return s / r0;
          };
          const y1 = corr(bestLag - 1);
          const y2 = best;
          const y3 = corr(bestLag + 1);
          const denom = y1 - 2 * y2 + y3;
          const shift = Math.abs(denom) > 1e-9 ? (0.5 * (y1 - y3)) / denom : 0;
          const lag = bestLag + Math.max(-0.5, Math.min(0.5, shift));
          const f0 = dsr / lag;

          if (f0 > 70 && f0 < 600) {
            const midi = 69 + 12 * Math.log2(f0 / 440);
            let target = Math.round(midi);
            const pc = ((target % 12) + 12) % 12;
            if (!allowed.has(pc)) {
              for (let d = 1; d <= 6; d++) {
                if (allowed.has((((target - d) % 12) + 12) % 12)) { target -= d; break; }
                if (allowed.has(((target + d) % 12))) { target += d; break; }
              }
            }
            let cents = (target - midi) * 100 * strength;
            cents = Math.max(-maxCents, Math.min(maxCents, cents));
            targetRatio = Math.pow(2, cents / 1200);
          }
        }
      }

      smoothed += alpha * (targetRatio - smoothed);
      ratios[f] = smoothed;
      if (f % 64 === 0 && onProgress) onProgress((0.45 * f) / totalFrames);
    }

    // Pitch-shift por granos con ventana Hann (50 % de solape)
    const out = channels.map(() => new Float32Array(len));
    const frame = 2048;
    const hop = 1024;
    const win = hann(frame);
    const ratioAt = (sample) => {
      const t = sample / sr;
      const idx = Math.min(totalFrames - 1, Math.max(0, Math.round(t / hopSec)));
      return ratios[idx];
    };

    for (let c = 0; c < nCh; c++) {
      const src = channels[c];
      const dst = out[c];
      let readBase = 0;
      for (let start = 0; start < len; start += hop) {
        const ratio = ratioAt(start);
        for (let j = 0; j < frame; j++) {
          const srcPos = readBase + j * ratio;
          const i0 = Math.floor(srcPos);
          if (i0 < 0 || i0 >= len) continue;
          const frac = srcPos - i0;
          const s0 = src[i0];
          const s1 = i0 + 1 < len ? src[i0 + 1] : 0;
          dst[start + j] += (s0 + (s1 - s0) * frac) * win[j];
        }
        readBase += hop * ratio;
        if (start % (hop * 64) === 0 && onProgress) onProgress(0.45 + 0.55 * Math.min(1, start / len));
      }
    }

    if (onProgress) onProgress(1);
    return { channels: out };
  }

  return { process, PRESETS, SCALES, NOTE };
})();
