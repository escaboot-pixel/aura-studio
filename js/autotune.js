/* =========================================================
   AURA Studio · Autotune (afinación por detección de tono)
   Usa un Web Worker para no bloquear la interfaz; si el navegador
   no permite Workers (p. ej. file://), procesa en el hilo principal.
   ========================================================= */
window.AutoTune = (() => {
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

  let activeWorker = null;
  let cancelActive = null;

  function makeBuffer(length, sampleRate, channels) {
    try {
      return new AudioBuffer({ length, sampleRate, numberOfChannels: channels });
    } catch {
      const oc = new OfflineAudioContext(1, 1, 44100);
      return oc.createBuffer(channels, length, sampleRate);
    }
  }

  function buildOutput(channelArrays, sampleRate) {
    const len = channelArrays.length ? channelArrays[0].length : 0;
    const out = makeBuffer(len, sampleRate, channelArrays.length || 1);
    channelArrays.forEach((arr, i) => out.copyToChannel(arr, i));
    return out;
  }

  function cleanOpts(opts) {
    const preset = PRESETS[opts.preset] || PRESETS.pop;
    return {
      preset: opts.preset,
      key: opts.key,
      scale: opts.scale,
      strength: Math.min(1, Math.max(0, opts.strength ?? preset.strength)),
    };
  }

  function runWorker(buffer, opts, onProgress) {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker('js/autotune-worker.js');
      } catch (err) {
        const e = new Error('worker-unavailable');
        e.workerUnavailable = true;
        reject(e);
        return;
      }
      activeWorker = worker;
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (activeWorker === worker) activeWorker = null;
        cancelActive = null;
        try { worker.terminate(); } catch { /* noop */ }
        fn(value);
      };
      cancelActive = () => {
        const e = new Error('cancelado');
        e.cancelled = true;
        finish(reject, e);
      };
      worker.onmessage = (e) => {
        const m = e.data || {};
        if (m.type === 'progress') {
          if (onProgress) onProgress(m.value);
        } else if (m.type === 'done') {
          finish(resolve, (m.channels || []).map((b) => new Float32Array(b)));
        } else if (m.type === 'error') {
          finish(reject, new Error(m.message || 'Error al procesar el audio'));
        }
      };
      worker.onerror = (e) => {
        const err = new Error((e && e.message) || 'worker-error');
        err.workerUnavailable = true;
        finish(reject, err);
      };

      // Copiamos los canales para transferirlos sin invalidar el AudioBuffer original
      const channels = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        channels.push(buffer.getChannelData(c).slice());
      }
      worker.postMessage({
        type: 'process',
        channels: channels.map((c) => c.buffer),
        sampleRate: buffer.sampleRate,
        opts,
      }, channels.map((c) => c.buffer));
    });
  }

  /**
   * @param {AudioBuffer} buffer
   * @param {{preset?:string, key?:string, scale?:string, strength?:number, onProgress?:Function}} opts
   * @returns {Promise<AudioBuffer>}
   */
  async function process(buffer, opts = {}) {
    const o = cleanOpts(opts);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

    if (typeof Worker !== 'undefined') {
      try {
        const outChannels = await runWorker(buffer, o, onProgress);
        return buildOutput(outChannels.map((arr) => arr.slice(0, buffer.length)), buffer.sampleRate);
      } catch (err) {
        if (err && err.cancelled) throw new Error('Autotune cancelado.');
        if (!err || !err.workerUnavailable) throw err;
        // El worker no está disponible (p. ej. abierto con file://): seguimos en el hilo principal
      }
    }

    // Respaldo síncrono en el hilo principal
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    const result = self.AutoTuneCore.process({
      channels,
      sampleRate: buffer.sampleRate,
      opts: o,
      onProgress,
    });
    return buildOutput(result.channels, buffer.sampleRate);
  }

  function cancel() {
    if (cancelActive) cancelActive();
  }

  return { process, cancel, PRESETS, SCALES, NOTE };
})();
