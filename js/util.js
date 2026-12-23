/* =========================================================
   AURA Studio · Utilidades
   ========================================================= */
window.U = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const uid = (p = 'id') =>
    `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const fmtTime = (sec) => {
    sec = Math.max(0, sec || 0);
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 1000);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  };

  const fmtClock = (sec) => {
    sec = Math.max(0, sec || 0);
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const fmtDate = (ts) => {
    try {
      return new Date(ts).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
    } catch { return ''; }
  };

  const esc = (str) =>
    String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

  /* ------------------- WAV encoding ------------------- */
  function writeString(view, offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  function audioBufferToWav(buffer, bitDepth = 16) {
    bitDepth = [16, 24, 32].includes(Number(bitDepth)) ? Number(bitDepth) : 16;
    const numCh = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const len = buffer.length;
    const bytesPerSample = bitDepth === 16 ? 2 : bitDepth === 24 ? 3 : 4;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = len * blockAlign;
    const isFloat = bitDepth === 32;
    const headerSize = isFloat ? 58 : 44;
    const ab = new ArrayBuffer(headerSize + dataSize);
    const view = new DataView(ab);

    if (isFloat) {
      // WAV IEEE float: fmt de 18 bytes + chunk fact (cabecera estándar de 58 bytes)
      writeString(view, 0, 'RIFF');
      view.setUint32(4, 50 + dataSize, true);
      writeString(view, 8, 'WAVE');
      writeString(view, 12, 'fmt ');
      view.setUint32(16, 18, true);
      view.setUint16(20, 3, true);
      view.setUint16(22, numCh, true);
      view.setUint32(24, sr, true);
      view.setUint32(28, sr * blockAlign, true);
      view.setUint16(32, blockAlign, true);
      view.setUint16(34, 32, true);
      view.setUint16(36, 0, true);
      writeString(view, 38, 'fact');
      view.setUint32(42, 4, true);
      view.setUint32(46, len, true);
      writeString(view, 50, 'data');
      view.setUint32(54, dataSize, true);
    } else {
      writeString(view, 0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeString(view, 8, 'WAVE');
      writeString(view, 12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, numCh, true);
      view.setUint32(24, sr, true);
      view.setUint32(28, sr * blockAlign, true);
      view.setUint16(32, blockAlign, true);
      view.setUint16(34, bitDepth, true);
      writeString(view, 36, 'data');
      view.setUint32(40, dataSize, true);
    }

    const channels = [];
    for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));

    let offset = headerSize;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < numCh; c++) {
        const raw = channels[c][i];
        if (isFloat) {
          // 32-bit float: sin recorte, conserva la señal tal cual
          view.setFloat32(offset, raw, true);
          offset += 4;
          continue;
        }
        const s = Math.max(-1, Math.min(1, raw));
        if (bitDepth === 16) {
          view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
          offset += 2;
        } else {
          let v = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
          if (v < 0) v += 0x1000000;
          view.setUint8(offset, v & 0xff);
          view.setUint8(offset + 1, (v >> 8) & 0xff);
          view.setUint8(offset + 2, (v >> 16) & 0xff);
          offset += 3;
        }
      }
    }
    return ab;
  }

  /* ------------------- Base64 / tamaño ------------------- */
  function bytesToB64(bytes) {
    let out = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(out);
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /* ------------------- Waveform peaks ------------------- */
  function computePeaks(buffer, buckets = 1800) {
    const chs = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
    const peaks = new Float32Array(buckets);
    const step = buffer.length / buckets;
    for (let i = 0; i < buckets; i++) {
      const start = Math.floor(i * step);
      const end = Math.min(buffer.length, Math.floor((i + 1) * step));
      let max = 0;
      for (let j = start; j < end; j++) {
        for (let c = 0; c < chs.length; c++) {
          const v = Math.abs(chs[c][j]);
          if (v > max) max = v;
        }
      }
      peaks[i] = max;
    }
    return peaks;
  }

  /* ------------------- Password hashing ------------------- */
  async function sha256(text) {
    if (window.crypto && window.crypto.subtle) {
      try {
        const data = new TextEncoder().encode(text);
        const buf = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch { /* contexto no seguro: usamos fallback */ }
    }
    // Fallback determinista para contextos sin crypto.subtle (file://)
    let h1 = 0x811c9dc5;
    let h2 = 0x1000193;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
      h2 = Math.imul(h2 + ch, 0x85ebca6b) >>> 0;
      h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    }
    return 'fb' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  /* ------------------- Descargas / toasts ------------------- */
  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  }

  function toast(msg, type = 'info', ms = 3200) {
    let box = document.getElementById('toastBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toastBox';
      box.className = 'toast-box';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.setAttribute('role', type === 'error' ? 'alert' : 'status');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 300);
    }, ms);
  }

  /* ------------------- IndexedDB ------------------- */
  class DB {
    constructor(name = 'aura-studio', store = 'projects') {
      this.name = name;
      this.store = store;
      this._db = null;
    }

    open() {
      if (this._db) return Promise.resolve(this._db);
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(this.name, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.store)) {
            db.createObjectStore(this.store, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => { this._db = req.result; resolve(this._db); };
        req.onerror = () => reject(req.error);
      });
    }

    async _tx(mode, fn) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.store, mode);
        const store = tx.objectStore(this.store);
        let result;
        try { result = fn(store); } catch (e) { reject(e); return; }
        // Si fn devolvió un IDBRequest (get/put/delete), resolvemos con su resultado real
        // (undefined si la clave no existe) en lugar de devolver el propio request.
        const isReq = result && typeof result === 'object' && 'readyState' in result;
        tx.oncomplete = () => resolve(isReq ? result.result : result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    }

    put(obj) { return this._tx('readwrite', (s) => s.put(obj)); }
    get(id) { return this._tx('readonly', (s) => s.get(id)); }
    all() { return this._tx('readonly', (s) => s.getAll()); }
    del(id) { return this._tx('readwrite', (s) => s.delete(id)); }
  }

  return {
    $, $$, uid, clamp, fmtTime, fmtClock, fmtDate, esc, noteFreq, NOTE,
    writeString, audioBufferToWav, computePeaks, sha256, download, toast, DB,
    bytesToB64, b64ToBytes, fmtBytes,
  };
})();
