/* =========================================================
   AURA Studio · Worker del Autotune (procesa fuera del hilo principal)
   ========================================================= */
/* global AutoTuneCore */
importScripts('autotune-core.js');

self.onmessage = (e) => {
  const msg = e.data || {};
  if (msg.type !== 'process') return;
  try {
    const channels = (msg.channels || []).map((buf) => new Float32Array(buf));
    const result = AutoTuneCore.process({
      channels,
      sampleRate: msg.sampleRate,
      opts: msg.opts,
      onProgress: (value) => self.postMessage({ type: 'progress', value }),
    });
    self.postMessage({ type: 'done', channels: result.channels.map((c) => c.buffer) }, result.channels.map((c) => c.buffer));
  } catch (err) {
    self.postMessage({ type: 'error', message: (err && err.message) || String(err) });
  }
};
