/* =========================================================
   AURA Studio · Editor multipista
   ========================================================= */
window.Editor = (() => {
  const LANE_H = 92;
  const RULER_H = 30;
  const COLORS = ['#ff8a3d', '#4dd4ac', '#7c9dff', '#f472b6', '#facc15', '#a78bfa', '#38bdf8', '#fb7185'];

  const E = {
    tracks: [],
    bpm: 120,
    masterVolume: 0.9,
    pxPerSec: 70,
    playhead: 0,
    selected: { trackId: null, clipId: null },
    snapping: true,
    snapBeats: 0.25, // 0.25 = semicorchea, 1 = tiempo, 4 = compás
    loop: false,
    metronome: false,
    projectName: 'Sin título',
    projectId: null,
    onPlayhead: null,
    onStop: null,
    onTransport: null,
    onChange: null,
    onSelect: null,
    onSave: null,
  };

  let lanes, lctx, ruler, rctx, content, scroll, playheadEl, hintEl, trackListEl, trackScroll;
  let drag = null;
  let clipboard = null;
  let lastLanesH = 220;
  let editKey = null;
  let scrollRaf = 0;
  let lastScrollLeft = -1;
  const undoStack = [];
  const redoStack = [];

  /* =====================================================
     Utilidades internas
     ===================================================== */
  const getTrack = (id) => E.tracks.find((t) => t.id === id) || null;

  function selectedClip() {
    const track = getTrack(E.selected.trackId);
    const clip = track ? track.clips.find((c) => c.id === E.selected.clipId) || null : null;
    return { track, clip };
  }

  function trackEnd(track) {
    return track.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
  }

  function projectEnd() {
    return E.tracks.reduce((m, t) => Math.max(m, trackEnd(t)), 0);
  }

  function timelineDuration() {
    return Math.max(30, Math.ceil((projectEnd() + 10) / 5) * 5);
  }

  function snapTime(t) {
    const grid = (60 / E.bpm) * (E.snapBeats || 0.25);
    return Math.round(t / grid) * grid;
  }

  function sortClips(track) {
    track.clips.sort((a, b) => a.start - b.start);
  }

  function select(trackId, clipId) {
    E.selected = { trackId: trackId || null, clipId: clipId || null };
  }

  function notifySelect() {
    if (E.onSelect) E.onSelect();
    else onChange();
  }

  /* Avisa al motor de que la mezcla de una pista cambió (para que suene en vivo) */
  function liveTrack(track) {
    if (window.Engine && Engine.isPlaying() && track) Engine.updateTrack(track);
  }
  function liveMix() {
    if (window.Engine && Engine.isPlaying()) Engine.refreshMix();
  }

  function hexA(hex, a) {
    const h = String(hex || '#ff8a3d').replace('#', '');
    const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
    const n = parseInt(full, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function roundRect(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    if (typeof c.roundRect === 'function') {
      c.roundRect(x, y, w, h, r);
      return;
    }
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function resizeCanvas(cv, w, h, dpr) {
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    cv.width = Math.max(1, Math.floor(w * dpr));
    cv.height = Math.max(1, Math.floor(h * dpr));
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return c;
  }

  /* =====================================================
     Creación de pistas / clips
     ===================================================== */
  function makeTrack(name, color) {
    return {
      id: U.uid('trk'),
      name: name || `Pista ${E.tracks.length + 1}`,
      color: color || COLORS[E.tracks.length % COLORS.length],
      volume: 0.9,
      pan: 0,
      muted: false,
      solo: false,
      fx: { low: 0, mid: 0, high: 0, reverb: 0.05, delay: 0, drive: 0, comp: -24 },
      clips: [],
    };
  }

  function addTrack(opts = {}, internal = false) {
    if (!internal) pushUndo();
    const track = makeTrack(opts.name, opts.color);
    E.tracks.push(track);
    if (!internal) {
      select(track.id, null);
      render();
      onChange();
    }
    return track;
  }

  function removeTrack(id) {
    pushUndo();
    E.tracks = E.tracks.filter((t) => t.id !== id);
    if (E.selected.trackId === id) E.selected = { trackId: null, clipId: null };
    render();
    onChange();
  }

  function toggleTrack(id, prop) {
    const track = getTrack(id);
    if (!track) return;
    pushUndo();
    track[prop] = !track[prop];
    render();
    liveMix();
    onChange();
  }

  function makeClip(buffer, opts = {}) {
    return {
      id: U.uid('clip'),
      name: opts.name || 'Audio',
      buffer,
      peaks: U.computePeaks(buffer),
      start: opts.start || 0,
      offset: 0,
      duration: Math.min(opts.duration || buffer.duration, buffer.duration),
      gain: 1,
      fadeIn: 0,
      fadeOut: 0,
    };
  }

  function addClip(trackId, clip, internal = false) {
    const track = getTrack(trackId);
    if (!track || !clip) return null;
    if (!internal) pushUndo();
    track.clips.push(clip);
    sortClips(track);
    if (!internal) {
      select(trackId, clip.id);
      render();
      onChange();
    }
    return clip;
  }

  /* =====================================================
     Historial
     ===================================================== */
  function snapshot() {
    return {
      tracks: E.tracks.map((t) => ({ ...t, fx: { ...t.fx }, clips: t.clips.map((c) => ({ ...c })) })),
      selected: { ...E.selected },
    };
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
  }

  /* Agrupa una edición continua (arrastrar un slider, teclear) en un solo paso de deshacer */
  function beginEdit(key) {
    if (editKey === key) return;
    editKey = key;
    pushUndo();
  }

  function endEdit() { editKey = null; }

  function restore(s) {
    editKey = null;
    E.tracks = s.tracks;
    E.selected = s.selected;
    render();
    if (window.Engine && Engine.isPlaying()) {
      E.tracks.forEach((t) => Engine.updateTrack(t));
      Engine.refreshMix();
    }
    onChange();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restore(undoStack.pop());
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restore(redoStack.pop());
  }

  /* =====================================================
     Render
     ===================================================== */
  function updatePlayheadEl() {
    if (!playheadEl) return;
    playheadEl.style.transform = `translateX(${E.playhead * E.pxPerSec}px)`;
    playheadEl.style.height = `${RULER_H + lastLanesH}px`;
  }

  /* Reutiliza el canvas si el tamaño no cambió (evita reasignar memoria en cada scroll) */
  function prepareCanvas(cv, w, h, dpr) {
    if (cv._w !== w || cv._h !== h || cv._dpr !== dpr) {
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      cv.width = Math.max(1, Math.floor(w * dpr));
      cv.height = Math.max(1, Math.floor(h * dpr));
      cv._w = w; cv._h = h; cv._dpr = dpr;
    }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return c;
  }

  function updateZoomLabel() {
    const el = document.getElementById('zoomLabel');
    if (el) el.textContent = `${Math.round((E.pxPerSec / 70) * 100)}%`;
  }

  /* Los canvas miden solo el viewport y se pegan al borde visible (position: sticky).
     Aquí dibujamos únicamente el tramo de tiempo visible: el proyecto puede durar horas. */
  function drawRuler(dur) {
    const W = ruler._w;
    const viewX = scroll.scrollLeft;
    const px = E.pxPerSec;
    const c = rctx;
    c.clearRect(0, 0, W, RULER_H);
    c.fillStyle = '#121419';
    c.fillRect(0, 0, W, RULER_H);

    const beat = 60 / E.bpm;
    const bar = beat * 4;
    let barStep = 1;
    while (bar * barStep * px < 80) barStep *= 2;
    const step = bar * barStep;
    const startT = Math.max(0, Math.floor(viewX / px / step) * step);
    const endT = Math.min(dur, (viewX + W) / px);

    c.textBaseline = 'middle';
    c.font = '10px Consolas, monospace';

    for (let t = startT; t < endT + 0.0001; t += step) {
      const x = Math.floor(t * px - viewX) + 0.5;
      c.strokeStyle = '#2c3039';
      c.beginPath();
      c.moveTo(x, 9);
      c.lineTo(x, RULER_H);
      c.stroke();

      const m = Math.floor(t / 60);
      const s = Math.floor(t % 60);
      c.fillStyle = '#8f96a8';
      c.fillText(`${m}:${String(s).padStart(2, '0')}`, x + 5, RULER_H / 2 + 2);

      for (let b = 1; b < 4 * barStep; b++) {
        const bx = (t + b * beat) * px - viewX;
        if (bx < 0) continue;
        if (bx > W) break;
        c.strokeStyle = b % 4 === 0 ? '#262a33' : '#1e222a';
        c.beginPath();
        c.moveTo(Math.round(bx) + 0.5, RULER_H - 7);
        c.lineTo(Math.round(bx) + 0.5, RULER_H);
        c.stroke();
      }
    }

    c.strokeStyle = '#282c35';
    c.beginPath();
    c.moveTo(0, RULER_H - 0.5);
    c.lineTo(W, RULER_H - 0.5);
    c.stroke();
  }

  function drawClip(c, clip, track, laneY, viewX) {
    const px = E.pxPerSec;
    const x = clip.start * px - viewX;
    const w = Math.max(2, clip.duration * px);
    if (x + w < -4 || x > (lanes._w || 0) + 4) return;
    const y = laneY + 8;
    const h = LANE_H - 16;
    const selected = E.selected.clipId === clip.id;

    c.save();
    roundRect(c, x, y, w, h, 6);
    c.clip();

    const grad = c.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, hexA(track.color, 0.36));
    grad.addColorStop(1, hexA(track.color, 0.13));
    c.fillStyle = grad;
    c.fillRect(x, y, w, h);

    // Rejilla interna
    c.strokeStyle = 'rgba(0,0,0,0.14)';
    c.beginPath();
    c.moveTo(x, y + h / 2);
    c.lineTo(x + w, y + h / 2);
    c.stroke();

    // Forma de onda
    const peaks = clip.peaks;
    const cy = y + h / 2;
    const n = Math.min(Math.max(2, Math.floor(w)), 1800);
    c.fillStyle = hexA(track.color, 0.95);
    const half = h / 2 - 5;
    for (let i = 0; i < n; i++) {
      const t = clip.offset + (i / n) * clip.duration;
      const idx = Math.min(peaks.length - 1, Math.max(0, Math.floor((t / clip.buffer.duration) * peaks.length)));
      const amp = Math.min(half, peaks[idx] * half * (clip.gain || 1));
      const px = x + (i / n) * w;
      c.fillRect(px, cy - amp, Math.max(0.8, w / n), amp * 2);
    }

    // Fundidos
    if (clip.fadeIn > 0) {
      const fw = Math.min(w, clip.fadeIn * E.pxPerSec);
      c.fillStyle = 'rgba(8,9,12,0.55)';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + fw, y);
      c.lineTo(x, y + h);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.38)';
      c.beginPath();
      c.moveTo(x, y + h);
      c.lineTo(x + fw, y);
      c.stroke();
    }
    if (clip.fadeOut > 0) {
      const fw = Math.min(w, clip.fadeOut * E.pxPerSec);
      c.fillStyle = 'rgba(8,9,12,0.55)';
      c.beginPath();
      c.moveTo(x + w, y);
      c.lineTo(x + w - fw, y);
      c.lineTo(x + w, y + h);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.38)';
      c.beginPath();
      c.moveTo(x + w - fw, y);
      c.lineTo(x + w, y + h);
      c.stroke();
    }

    // Etiqueta
    c.fillStyle = 'rgba(255,255,255,0.86)';
    c.font = '10.5px "Segoe UI", sans-serif';
    const maxChars = Math.max(0, Math.floor((w - 14) / 6.2));
    const label = clip.name.length > maxChars ? clip.name.slice(0, Math.max(0, maxChars - 1)) + '…' : clip.name;
    if (maxChars > 2) c.fillText(label, x + 7, y + 13);

    c.restore();

    // Borde
    c.strokeStyle = selected ? '#ffffff' : hexA(track.color, 0.6);
    c.lineWidth = selected ? 2 : 1;
    roundRect(c, x + 0.5, y + 0.5, Math.max(1, w - 1), h - 1, 6);
    c.stroke();

    if (selected) {
      c.fillStyle = '#fff';
      c.fillRect(x + 2, y + h / 2 - 12, 3, 24);
      c.fillRect(x + w - 5, y + h / 2 - 12, 3, 24);
    }
  }

  function drawLanes(dur, width, height) {
    const c = lctx;
    const viewX = scroll.scrollLeft;
    const px = E.pxPerSec;
    const t0 = viewX / px;
    const t1 = (viewX + width) / px;
    c.clearRect(0, 0, width, height);
    c.fillStyle = '#101116';
    c.fillRect(0, 0, width, height);

    const beat = 60 / E.bpm;
    const firstBeat = Math.max(0, Math.floor(t0 / beat));
    const lastBeat = Math.ceil(t1 / beat) + 1;

    E.tracks.forEach((track, i) => {
      const y = i * LANE_H;
      c.fillStyle = i % 2 ? '#14161b' : '#171920';
      c.fillRect(0, y, width, LANE_H);

      if (E.selected.trackId === track.id) {
        c.fillStyle = 'rgba(255,138,61,0.035)';
        c.fillRect(0, y, width, LANE_H);
      }

      // Líneas de pulso y de compás (solo el tramo visible)
      for (let bi = firstBeat; bi <= lastBeat; bi++) {
        const x = Math.round(bi * beat * px - viewX) + 0.5;
        if (x < -1 || x > width + 1) continue;
        c.strokeStyle = bi % 4 === 0 ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.035)';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, y + LANE_H);
        c.stroke();
      }

      track.clips.forEach((clip) => drawClip(c, clip, track, y, viewX));

      c.strokeStyle = '#22262e';
      c.beginPath();
      c.moveTo(0, y + LANE_H - 0.5);
      c.lineTo(width, y + LANE_H - 0.5);
      c.stroke();
    });
  }

  function redraw() {
    if (!lanes) return;
    const dpr = window.devicePixelRatio || 1;
    const viewW = Math.max(1, scroll.clientWidth);
    const viewH = Math.max(1, scroll.clientHeight);
    const dur = timelineDuration();
    const lanesH = Math.max(E.tracks.length * LANE_H, viewH - RULER_H);
    lastLanesH = lanesH;

    content.style.width = `${Math.ceil(Math.max(dur * E.pxPerSec, viewW))}px`;
    content.style.height = `${RULER_H + lanesH}px`;

    lctx = prepareCanvas(lanes, viewW, lanesH, dpr);
    rctx = prepareCanvas(ruler, viewW, RULER_H, dpr);
    drawRuler(dur);
    drawLanes(dur, viewW, lanesH);

    if (hintEl) hintEl.classList.toggle('hidden', E.tracks.some((t) => t.clips.length > 0));

    updatePlayheadEl();
    updateZoomLabel();
  }

  /* Al hacer scroll horizontal solo se redibuja el viewport (una vez por frame) */
  function onScroll() {
    if (trackScroll) trackScroll.scrollTop = scroll.scrollTop;
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (Math.abs(scroll.scrollLeft - lastScrollLeft) > 0.5) {
        lastScrollLeft = scroll.scrollLeft;
        redraw();
      }
    });
  }

  function render() {
    redraw();
    renderTrackList();
  }

  function onChange() {
    if (E.onChange) E.onChange();
  }

  /* Marca el fin de una edición continua y notifica el cambio */
  function touch() {
    endEdit();
    redraw();
    onChange();
  }

  /* =====================================================
     Lista de pistas
     ===================================================== */
  function renderTrackList() {
    if (!trackListEl) return;
    trackListEl.innerHTML = '';
    E.tracks.forEach((track) => {
      const row = document.createElement('div');
      row.className = `track-row${E.selected.trackId === track.id ? ' selected' : ''}`;
      row.dataset.trackId = track.id;
      row.style.setProperty('--track-color', track.color);
      row.innerHTML = `
        <div class="track-color" style="background:${track.color}"></div>
        <div class="track-top">
          <span class="track-name" title="Doble clic para renombrar">${U.esc(track.name)}</span>
          <button class="mini" data-act="del" title="Eliminar pista" aria-label="Eliminar pista ${U.esc(track.name)}">×</button>
        </div>
        <div class="track-controls">
          <button class="mini${track.muted ? ' on' : ''}" data-act="mute" title="Silenciar" aria-label="Silenciar pista" aria-pressed="${track.muted}">M</button>
          <button class="mini${track.solo ? ' on solo' : ''}" data-act="solo" title="Solo" aria-label="Solo de la pista" aria-pressed="${track.solo}">S</button>
          <input type="range" min="0" max="1" step="0.01" value="${track.volume}" data-act="vol" title="Volumen" aria-label="Volumen de la pista" />
          <span class="vol-val">${Math.round(track.volume * 100)}</span>
        </div>
        <div class="track-meta">${track.clips.length} clip${track.clips.length === 1 ? '' : 's'}${track.clips.length ? ' · ' + U.fmtTime(trackEnd(track)) : ' · vacía'}</div>
        <div class="meter" aria-hidden="true"><i data-meter="${track.id}"></i></div>`;
      trackListEl.appendChild(row);
    });
  }

  function syncVolumeUI(track) {
    if (!track) return;
    if (trackListEl) {
      const row = trackListEl.querySelector(`.track-row[data-track-id="${track.id}"]`);
      if (row) {
        const inp = row.querySelector('[data-act="vol"]');
        if (inp && document.activeElement !== inp) inp.value = track.volume;
        const val = row.querySelector('.vol-val');
        if (val) val.textContent = Math.round(track.volume * 100);
      }
    }
    const insp = document.getElementById('inspectorBody');
    if (insp) {
      const inp = insp.querySelector('[data-track="volume"]');
      if (inp && document.activeElement !== inp) inp.value = track.volume;
      const out = insp.querySelector('[data-val="volume"]');
      if (out) out.textContent = `${Math.round(track.volume * 100)}%`;
    }
  }

  function bindTrackList() {
    trackListEl.addEventListener('click', (e) => {
      const row = e.target.closest('.track-row');
      if (!row) return;
      const id = row.dataset.trackId;
      const act = e.target.dataset ? e.target.dataset.act : null;
      if (act === 'mute') toggleTrack(id, 'muted');
      else if (act === 'solo') toggleTrack(id, 'solo');
      else if (act === 'del') removeTrack(id);
      else {
        select(id, null);
        notifySelect();
      }
    });

    trackListEl.addEventListener('input', (e) => {
      if (e.target.dataset.act !== 'vol') return;
      const row = e.target.closest('.track-row');
      const track = getTrack(row.dataset.trackId);
      if (!track) return;
      beginEdit(`row:${track.id}:volume`);
      track.volume = Number(e.target.value);
      syncVolumeUI(track);
      liveTrack(track);
    });

    trackListEl.addEventListener('change', (e) => {
      if (e.target.dataset.act === 'vol') {
        endEdit();
        onChange();
      }
    });

    trackListEl.addEventListener('dblclick', (e) => {
      if (!e.target.classList.contains('track-name')) return;
      const row = e.target.closest('.track-row');
      const track = getTrack(row.dataset.trackId);
      if (!track) return;
      const name = prompt('Nombre de la pista:', track.name);
      if (name && name.trim()) {
        pushUndo();
        track.name = name.trim();
        render();
        onChange();
      }
    });
  }

  /* =====================================================
     Interacción con el lienzo
     ===================================================== */
  function hitTest(x, y) {
    const lane = Math.floor(y / LANE_H);
    if (lane < 0 || lane >= E.tracks.length) return null;
    const track = E.tracks[lane];
    const time = x / E.pxPerSec;
    for (let i = track.clips.length - 1; i >= 0; i--) {
      const clip = track.clips[i];
      if (time >= clip.start && time <= clip.start + clip.duration) {
        const left = clip.start * E.pxPerSec;
        const right = (clip.start + clip.duration) * E.pxPerSec;
        let mode = 'move';
        if (x - left <= 8) mode = 'trimL';
        else if (right - x <= 8) mode = 'trimR';
        return { track, clip, mode };
      }
    }
    return { track, clip: null };
  }

  function pointerPos(e) {
    const rect = lanes.getBoundingClientRect();
    return { x: e.clientX - rect.left + scroll.scrollLeft, y: e.clientY - rect.top };
  }

  function onPointerDown(e) {
    if (e.button !== 0 || e.isPrimary === false) return;
    const { x, y } = pointerPos(e);
    const hit = hitTest(x, y);

    // En pantallas táctiles, arrastrar una zona vacía desplaza la línea de tiempo
    if (e.pointerType === 'touch' && (!hit || !hit.clip)) {
      drag = {
        mode: 'pan',
        clip: null,
        track: hit ? hit.track : null,
        startClientX: e.clientX,
        startClientY: e.clientY,
        scrollLeft: scroll.scrollLeft,
        scrollTop: scroll.scrollTop,
        moved: false,
      };
      return;
    }

    if (!hit) {
      select(null, null);
      notifySelect();
      return;
    }
    if (!hit.clip) {
      select(hit.track.id, null);
      notifySelect();
      return;
    }
    select(hit.track.id, hit.clip.id);
    notifySelect();
    drag = {
      mode: hit.mode,
      clip: hit.clip,
      track: hit.track,
      startX: x,
      startY: y,
      origStart: hit.clip.start,
      origOffset: hit.clip.offset,
      origDuration: hit.clip.duration,
      moved: false,
    };
  }

  function onPointerMove(e) {
    if (!drag) return;

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      scroll.scrollLeft = Math.max(0, drag.scrollLeft - dx);
      scroll.scrollTop = Math.max(0, drag.scrollTop - dy);
      return;
    }

    const { x, y } = pointerPos(e);
    const dx = x - drag.startX;
    const dy = y - drag.startY;
    const dist = drag.mode === 'move' ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.abs(dx);
    if (!drag.moved && dist < 3) return;
    if (!drag.moved) {
      pushUndo();
      drag.moved = true;
    }
    const clip = drag.clip;
    const dt = dx / E.pxPerSec;

    if (drag.mode === 'move') {
      let ns = Math.max(0, drag.origStart + dt);
      if (E.snapping) ns = snapTime(ns);
      clip.start = ns;
      // Arrastrar en vertical mueve el clip a otra pista
      const lane = Math.min(E.tracks.length - 1, Math.max(0, Math.floor(y / LANE_H)));
      const target = E.tracks[lane];
      if (target && target !== drag.track) {
        drag.track.clips = drag.track.clips.filter((c) => c.id !== clip.id);
        target.clips.push(clip);
        drag.track = target;
        select(target.id, clip.id);
      }
    } else if (drag.mode === 'trimL') {
      const minStart = Math.max(0, drag.origStart - drag.origOffset);
      const maxStart = drag.origStart + drag.origDuration - 0.05;
      let ns = U.clamp(drag.origStart + dt, minStart, maxStart);
      if (E.snapping) ns = U.clamp(snapTime(ns), minStart, maxStart);
      const delta = ns - drag.origStart;
      clip.start = ns;
      clip.offset = drag.origOffset + delta;
      clip.duration = drag.origDuration - delta;
    } else if (drag.mode === 'trimR') {
      const maxDur = clip.buffer.duration - clip.offset;
      let nd = U.clamp(drag.origDuration + dt, 0.05, maxDur);
      if (E.snapping) nd = U.clamp(snapTime(drag.origStart + nd) - drag.origStart, 0.05, maxDur);
      clip.duration = nd;
    }

    clip.fadeIn = Math.min(clip.fadeIn, clip.duration);
    clip.fadeOut = Math.min(clip.fadeOut, clip.duration - clip.fadeIn);
    redraw();
  }

  function onPointerUp() {
    if (!drag) return;
    const state = drag;
    drag = null;
    if (state.mode === 'pan') {
      // Un toque sin arrastre selecciona la pista o clip bajo el dedo
      if (!state.moved) {
        if (state.clip) select(state.track.id, state.clip.id);
        else if (state.track) select(state.track.id, null);
        else select(null, null);
        notifySelect();
      }
      return;
    }
    if (state.moved) {
      E.tracks.forEach(sortClips);
      render();
      onChange();
    }
  }

  function onWheel(e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const scrollRect = scroll.getBoundingClientRect();
    const localX = e.clientX - scrollRect.left;
    const time = (scroll.scrollLeft + localX) / E.pxPerSec;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    E.pxPerSec = U.clamp(E.pxPerSec * factor, 12, 400);
    scroll.scrollLeft = Math.max(0, time * E.pxPerSec - localX);
    redraw();
  }

  function onRulerDown(e) {
    if (Engine.isPlaying()) Engine.stop();
    const rect = ruler.getBoundingClientRect();
    const seek = (ev) => setPlayhead((ev.clientX - rect.left + scroll.scrollLeft) / E.pxPerSec);
    seek(e);
    const move = (ev) => seek(ev);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function setPlayhead(t) {
    const max = Math.max(0, timelineDuration() - 0.5);
    E.playhead = U.clamp(t, 0, max);
    updatePlayheadEl();
    if (E.onPlayhead) E.onPlayhead(E.playhead);
  }

  /* =====================================================
     Acciones de clips
     ===================================================== */
  function split() {
    const { track, clip } = selectedClip();
    if (!track || !clip) {
      U.toast('Selecciona un clip para dividirlo.', 'info');
      return;
    }
    const t = E.playhead;
    if (t <= clip.start + 0.02 || t >= clip.start + clip.duration - 0.02) {
      U.toast('Coloca el cursor dentro del clip para dividir.', 'info');
      return;
    }
    pushUndo();
    const rel = t - clip.start;
    const right = {
      ...clip,
      id: U.uid('clip'),
      start: t,
      offset: clip.offset + rel,
      duration: clip.duration - rel,
      fadeIn: 0,
      fadeOut: clip.fadeOut,
    };
    clip.duration = rel;
    clip.fadeOut = 0;
    track.clips.push(right);
    sortClips(track);
    select(track.id, right.id);
    render();
    onChange();
  }

  function duplicate() {
    const { track, clip } = selectedClip();
    if (!track || !clip) return;
    pushUndo();
    const copy = { ...clip, id: U.uid('clip'), start: clip.start + clip.duration, fadeIn: 0, fadeOut: 0 };
    track.clips.push(copy);
    sortClips(track);
    select(track.id, copy.id);
    render();
    onChange();
  }

  function deleteSelected() {
    const { track, clip } = selectedClip();
    if (!clip) {
      if (track) removeTrack(track.id);
      return;
    }
    pushUndo();
    track.clips = track.clips.filter((c) => c.id !== clip.id);
    E.selected.clipId = null;
    render();
    onChange();
  }

  /* ---------------- Portapapeles de clips ---------------- */
  function copySelected() {
    const { clip } = selectedClip();
    if (!clip) {
      U.toast('Selecciona un clip para copiar.', 'info');
      return;
    }
    clipboard = { ...clip };
    U.toast('Clip copiado. Pégalo en otra línea con Ctrl+V.', 'success', 1800);
  }

  function cutSelected() {
    const { clip } = selectedClip();
    if (!clip) {
      U.toast('Selecciona un clip para cortar.', 'info');
      return;
    }
    clipboard = { ...clip };
    deleteSelected();
    U.toast('Clip cortado. Pégalo en otra línea con Ctrl+V.', 'success', 1800);
  }

  function pasteClip() {
    if (!clipboard) {
      U.toast('No hay nada en el portapapeles.', 'info');
      return;
    }
    if (!E.tracks.length) addTrack({ name: 'Pista 1' });
    const track = getTrack(E.selected.trackId) || E.tracks[0];
    pushUndo();
    const copy = { ...clipboard, id: U.uid('clip'), start: E.playhead, fadeIn: 0, fadeOut: 0 };
    track.clips.push(copy);
    sortClips(track);
    select(track.id, copy.id);
    render();
    onChange();
    U.toast('Clip pegado a la altura del cursor.', 'success', 1400);
  }

  /**
   * Divide el clip seleccionado en 3 partes iguales y las coloca en 3 líneas
   * consecutivas, respetando el orden temporal. Funciona igual con música o voz.
   */
  function distributeInLines(count = 3) {
    const { track, clip } = selectedClip();
    if (!track || !clip) {
      U.toast('Selecciona un clip para repartirlo en líneas.', 'info');
      return;
    }
    if (clip.duration < 0.3) {
      U.toast('El clip es demasiado corto para repartirlo.', 'info');
      return;
    }
    pushUndo();
    const index = E.tracks.indexOf(track);
    const partDur = clip.duration / count;
    const baseStart = clip.start;
    const baseOffset = clip.offset;
    const originalName = clip.name;
    track.clips = track.clips.filter((c) => c.id !== clip.id);

    const parts = [];
    for (let i = 0; i < count; i++) {
      let target = E.tracks[index + i];
      if (!target) target = addTrack({ name: `${originalName} · L${i + 1}` }, true);
      const part = {
        ...clip,
        id: U.uid('clip'),
        name: `${originalName} · ${i + 1}/${count}`,
        start: baseStart + i * partDur,
        offset: baseOffset + i * partDur,
        duration: partDur,
        fadeIn: 0,
        fadeOut: 0,
      };
      target.clips.push(part);
      sortClips(target);
      parts.push({ track: target, clip: part });
    }

    select(parts[0].track.id, parts[0].clip.id);
    render();
    onChange();
    U.toast(`Clip repartido en ${count} líneas. Funciona igual con voz o música.`, 'success');
  }

  function replaceClipAudio(buffer, label = '') {
    const { clip } = selectedClip();
    if (!clip) return;
    pushUndo();
    clip.buffer = buffer;
    clip.peaks = U.computePeaks(buffer);
    clip.offset = Math.min(clip.offset, Math.max(0, buffer.duration - 0.05));
    clip.duration = Math.min(clip.duration, buffer.duration - clip.offset);
    if (label) clip.name = clip.name.replace(/ · Autotune.*$/, '') + ` · Autotune ${label}`;
    render();
    onChange();
  }

  function duplicateTrack() {
    const track = getTrack(E.selected.trackId);
    if (!track) {
      U.toast('Selecciona una pista para duplicar.', 'info');
      return;
    }
    pushUndo();
    const copy = {
      ...track,
      id: U.uid('trk'),
      name: `${track.name} copia`,
      fx: { ...track.fx },
      clips: track.clips.map((c) => ({ ...c, id: U.uid('clip') })),
    };
    const index = E.tracks.indexOf(track);
    E.tracks.splice(index + 1, 0, copy);
    select(copy.id, null);
    render();
    onChange();
    U.toast('Pista duplicada.', 'success', 1600);
  }

  function setClipProp(key, value) {
    const { clip } = selectedClip();
    if (!clip) return;
    beginEdit(`clip:${clip.id}:${key}`);
    if (key === 'name') clip.name = String(value);
    else clip[key] = Number(value);
    const maxDur = clip.buffer.duration - clip.offset;
    clip.duration = U.clamp(clip.duration, 0.05, maxDur);
    clip.offset = U.clamp(clip.offset, 0, clip.buffer.duration - 0.05);
    clip.start = Math.max(0, clip.start);
    clip.gain = U.clamp(clip.gain, 0, 2);
    clip.fadeIn = U.clamp(clip.fadeIn, 0, clip.duration);
    clip.fadeOut = U.clamp(clip.fadeOut, 0, clip.duration - clip.fadeIn);
    redraw();
  }

  function setTrackProp(key, value) {
    const track = getTrack(E.selected.trackId);
    if (!track) return;
    beginEdit(`track:${track.id}:${key}`);
    if (key === 'volume') {
      track.volume = U.clamp(Number(value), 0, 1);
      syncVolumeUI(track);
    } else if (key === 'pan') {
      track.pan = U.clamp(Number(value), -1, 1);
    } else if (key === 'name') {
      track.name = String(value);
    }
    liveTrack(track);
  }

  function setTrackFx(key, value) {
    const track = getTrack(E.selected.trackId);
    if (!track) return;
    beginEdit(`fx:${track.id}:${key}`);
    track.fx[key] = Number(value);
    liveTrack(track);
  }

  const PRESETS = {
    voz: { low: -3, mid: 1.5, high: 2.5, reverb: 0.08, delay: 0.05, drive: 0.08, comp: -22 },
    bateria: { low: 2, mid: 0, high: 1.5, reverb: 0.03, delay: 0, drive: 0.18, comp: -16 },
    bajo: { low: 3, mid: -1, high: -2, reverb: 0, delay: 0, drive: 0.15, comp: -20 },
    master: { low: 1, mid: 0, high: 1, reverb: 0.05, delay: 0, drive: 0, comp: -18 },
    limpio: { low: 0, mid: 0, high: 0, reverb: 0.05, delay: 0, drive: 0, comp: -24 },
  };

  function applyPreset(name) {
    const track = getTrack(E.selected.trackId);
    if (!track || !PRESETS[name]) return;
    pushUndo();
    Object.assign(track.fx, PRESETS[name]);
    liveTrack(track);
    onChange();
  }

  function zoom(factor) {
    const anchor = E.playhead;
    E.pxPerSec = U.clamp(E.pxPerSec * factor, 12, 400);
    redraw();
    scroll.scrollLeft = Math.max(0, anchor * E.pxPerSec - scroll.clientWidth / 2);
  }

  /* =====================================================
     Teclado
     ===================================================== */
  function onKey(e) {
    const t = e.target || {};
    const tag = (t.tagName || '').toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const key = (e.key || '').toLowerCase();
    // Con un diálogo abierto, los atajos del editor no deben actuar sobre el proyecto
    if (document.querySelector('.modal-backdrop:not(.hidden)')) return;
    // En el modo Crear los atajos del editor no deben actuar sobre el proyecto oculto
    if (document.querySelector('.app.create-mode')) return;

    // Guardar funciona también mientras se escribe en un campo
    if (mod && key === 's') {
      e.preventDefault();
      if (E.onSave) E.onSave();
      return;
    }

    if (['input', 'textarea', 'select'].includes(tag) || t.isContentEditable) return;
    /* Un botón enfocado con el teclado merece su Space nativo (accesibilidad) */
    const ae = document.activeElement;
    if (ae && ae.tagName === 'BUTTON' && e.code === 'Space' && ae.matches && ae.matches(':focus-visible')) return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (E.onTransport) E.onTransport('toggle');
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setPlayhead(0);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
      return;
    }
    if (key === 's' && !mod) {
      e.preventDefault();
      split();
      return;
    }
    if (mod && key === 's') {
      e.preventDefault();
      if (E.onSave) E.onSave();
      return;
    }
    if (mod && key === 'x') {
      e.preventDefault();
      cutSelected();
      return;
    }
    if (mod && key === 'c') {
      e.preventDefault();
      copySelected();
      return;
    }
    if (mod && key === 'v') {
      e.preventDefault();
      pasteClip();
      return;
    }
    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (mod && key === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (mod && key === 'd') {
      e.preventDefault();
      duplicate();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const sel = selectedClip();
      if (!sel.clip) return;
      e.preventDefault();
      const delta = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
      pushUndo();
      sel.clip.start = Math.max(0, sel.clip.start + delta);
      redraw();
      onChange();
    }
  }

  /* =====================================================
     Serialización
     ===================================================== */
  function serialize() {
    return {
      name: E.projectName,
      bpm: E.bpm,
      masterVolume: E.masterVolume,
      pxPerSec: E.pxPerSec,
      tracks: E.tracks.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        volume: t.volume,
        pan: t.pan,
        muted: t.muted,
        solo: t.solo,
        fx: { ...t.fx },
        clips: t.clips.map((c) => ({
          id: c.id,
          name: c.name,
          start: c.start,
          offset: c.offset,
          duration: c.duration,
          gain: c.gain,
          fadeIn: c.fadeIn,
          fadeOut: c.fadeOut,
          audio: {
            sampleRate: c.buffer.sampleRate,
            length: c.buffer.length,
            channels: Array.from({ length: c.buffer.numberOfChannels }, (_, ch) => c.buffer.getChannelData(ch).slice()),
          },
        })),
      })),
    };
  }

  async function loadProject(data) {
    if (!data || !Array.isArray(data.tracks)) throw new Error('Proyecto no válido.');
    if (window.Engine && Engine.isPlaying()) Engine.stop();

    function makeBuffer(length, sampleRate, channels) {
      try {
        return new AudioBuffer({ length, sampleRate, numberOfChannels: channels });
      } catch {
        const oc = new OfflineAudioContext(1, 1, 44100);
        return oc.createBuffer(channels, length, sampleRate);
      }
    }

    const tracks = data.tracks.map((t) => ({
      id: t.id || U.uid('trk'),
      name: t.name || 'Pista',
      color: t.color || COLORS[0],
      volume: t.volume ?? 0.9,
      pan: t.pan || 0,
      muted: !!t.muted,
      solo: !!t.solo,
      fx: { low: 0, mid: 0, high: 0, reverb: 0.05, delay: 0, drive: 0, comp: -24, ...(t.fx || {}) },
      clips: (t.clips || []).map((c) => {
        const audio = c.audio || {};
        const chans = (audio.channels || []).map((ch) => (ch instanceof Float32Array ? ch : Float32Array.from(ch)));
        const buffer = makeBuffer(audio.length, audio.sampleRate, chans.length || 1);
        chans.forEach((arr, i) => buffer.copyToChannel(arr, i));
        return {
          id: c.id || U.uid('clip'),
          name: c.name || 'Audio',
          buffer,
          peaks: U.computePeaks(buffer),
          start: c.start || 0,
          offset: c.offset || 0,
          duration: c.duration || buffer.duration,
          gain: c.gain ?? 1,
          fadeIn: c.fadeIn || 0,
          fadeOut: c.fadeOut || 0,
        };
      }),
    }));

    E.tracks = tracks;
    E.bpm = data.bpm || 120;
    E.masterVolume = data.masterVolume ?? 0.9;
    E.pxPerSec = U.clamp(Number(data.pxPerSec) || 70, 12, 400);
    E.projectName = data.name || 'Sin título';
    E.selected = { trackId: null, clipId: null };
    E.playhead = 0;
    undoStack.length = 0;
    redoStack.length = 0;
    editKey = null;
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
    render();
    setPlayhead(0);
    onChange();
  }

  function newProject() {
    if (window.Engine && Engine.isPlaying()) Engine.stop();
    E.tracks = [];
    E.projectId = null;
    E.projectName = 'Sin título';
    E.bpm = 120;
    E.masterVolume = 0.9;
    E.pxPerSec = 70;
    E.playhead = 0;
    E.selected = { trackId: null, clipId: null };
    undoStack.length = 0;
    redoStack.length = 0;
    editKey = null;
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
    addTrack({ name: 'Instrumental', color: COLORS[0] }, true);
    addTrack({ name: 'Voz', color: COLORS[3] }, true);
    render();
    setPlayhead(0);
    onChange();
  }

  /* =====================================================
     Init
     ===================================================== */
  function init() {
    lanes = U.$('#lanesCanvas');
    lctx = lanes.getContext('2d');
    ruler = U.$('#rulerCanvas');
    rctx = ruler.getContext('2d');
    content = U.$('#timelineContent');
    scroll = U.$('#timelineScroll');
    playheadEl = U.$('#playhead');
    hintEl = U.$('#emptyHint');
    trackListEl = U.$('#trackList');
    trackScroll = U.$('#trackScroll');

    lanes.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    lanes.addEventListener('wheel', onWheel, { passive: false });
    ruler.addEventListener('pointerdown', onRulerDown);
    window.addEventListener('keydown', onKey);

    scroll.addEventListener('scroll', onScroll, { passive: true });
    if (trackScroll) {
      trackScroll.addEventListener('scroll', () => {
        if (Math.abs(scroll.scrollTop - trackScroll.scrollTop) > 0.5) scroll.scrollTop = trackScroll.scrollTop;
      }, { passive: true });
    }
    if (window.ResizeObserver) new ResizeObserver(() => redraw()).observe(scroll);
    else window.addEventListener('resize', () => redraw());

    bindTrackList();
    addTrack({ name: 'Instrumental', color: COLORS[0] }, true);
    addTrack({ name: 'Voz', color: COLORS[3] }, true);
    render();
    setPlayhead(0);
    onChange();
  }

  Object.assign(E, {
    init, render, redraw, addTrack, removeTrack, toggleTrack, addClip, makeClip,
    select, selectedClip, getTrack, projectEnd, timelineDuration, setPlayhead,
    split, duplicate, deleteSelected, setClipProp, setTrackProp, setTrackFx,
    cutSelected, copySelected, pasteClip, distributeInLines,
    replaceClipAudio, duplicateTrack,
    applyPreset, zoom, undo, redo, serialize, loadProject, newProject,
    beginEdit, endEdit, touch, syncVolumeUI,
    updatePlayheadVisual: updatePlayheadEl,
    LANE_H, COLORS, PRESETS,
  });

  return E;
})();
