/* =========================================================
   AURA Studio · Interfaz y conexión de la aplicación
   ========================================================= */
(() => {
  const $ = U.$;
  const db = new U.DB();

  let genStyle = 'trap';
  let tuneStyle = 'pop';
  let rec = null;
  let recStart = 0;
  let recInterval = 0;
  let exportBusy = false;

  /* =====================================================
     Modales
     ===================================================== */
  function openModal(sel) {
    const m = typeof sel === 'string' ? $(sel) : sel;
    if (m) m.classList.remove('hidden');
  }
  function closeModal(sel) {
    const m = typeof sel === 'string' ? $(sel) : sel;
    if (m) m.classList.add('hidden');
  }
  function bindModals() {
    U.$$('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('pointerdown', (e) => {
        if (e.target !== backdrop) return;
        if (backdrop.id === 'recordModal' && rec) {
          stopRecording();
          return;
        }
        backdrop.classList.add('hidden');
      });
      backdrop.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => backdrop.classList.add('hidden'));
      });
    });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = U.$$('.modal-backdrop:not(.hidden)');
      if (!open.length) return;
      const top = open[open.length - 1];
      if (top.id === 'recordModal' && rec) {
        stopRecording();
        return;
      }
      top.classList.add('hidden');
    });
  }

  /* =====================================================
     Estado / tiempo
     ===================================================== */
  function hasAudio() {
    return Editor.tracks.some((t) => t.clips.length > 0);
  }

  function updateTimecode(pos) {
    $('#timecode').textContent = U.fmtTime(pos);
  }

  function updateStatus() {
    const clips = Editor.tracks.reduce((n, t) => n + t.clips.length, 0);
    $('#statusInfo').textContent = `${Editor.tracks.length} pista${Editor.tracks.length === 1 ? '' : 's'} · ${clips} clip${clips === 1 ? '' : 's'}`;
    const nameInput = $('#projectNameInput');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = Editor.projectName;
  }

  function markDirty() {
    const s = $('#saveState');
    s.textContent = 'sin guardar';
    s.classList.remove('saved');
  }

  /* =====================================================
     Transporte
     ===================================================== */
  function togglePlay() {
    if (Engine.isPlaying()) {
      Engine.stop();
      return;
    }
    if (!hasAudio()) {
      U.toast('Sube una pista o genera una base con IA para reproducir.', 'info');
      return;
    }
    if (Editor.playhead >= Editor.projectEnd() - 0.01) Editor.setPlayhead(0);
    try {
      Engine.play(Editor);
      if (Engine.isPlaying()) {
        $('#btnPlay').classList.add('active');
        $('#btnPlay').textContent = '❚❚';
      }
    } catch (err) {
      U.toast(err.message || 'No se pudo reproducir.', 'error');
    }
  }

  function bindTransport() {
    $('#btnPlay').addEventListener('click', togglePlay);
    $('#btnStop').addEventListener('click', () => Engine.stop());
    $('#btnRewind').addEventListener('click', () => { Engine.stop(); Editor.setPlayhead(0); });
    $('#btnRecord').addEventListener('click', toggleRecord);
    $('#btnRecordTop').addEventListener('click', toggleRecord);
    $('#btnStopRecord').addEventListener('click', () => stopRecording());

    $('#bpmInput').addEventListener('input', (e) => {
      Editor.bpm = U.clamp(Number(e.target.value) || 120, 40, 220);
      Editor.redraw();
    });
    $('#masterVol').addEventListener('input', (e) => {
      Editor.masterVolume = Number(e.target.value);
    });
  }

  /* =====================================================
     Toolbar
     ===================================================== */
  function bindToolbar() {
    $('#btnUpload').addEventListener('click', () => $('#fileInput').click());
    $('#fileInput').addEventListener('change', (e) => handleFiles(e.target.files));
    $('#btnGenerate').addEventListener('click', openGenerate);
    $('#btnAddTrack').addEventListener('click', () => Editor.addTrack());
    $('#btnAddTrack2').addEventListener('click', () => Editor.addTrack());
    $('#btnAddTrack3').addEventListener('click', () => Editor.addTrack());
    $('#btnSplit').addEventListener('click', () => Editor.split());
    $('#btnCut').addEventListener('click', () => Editor.cutSelected());
    $('#btnCopy').addEventListener('click', () => Editor.copySelected());
    $('#btnPaste').addEventListener('click', () => Editor.pasteClip());
    $('#btnThreeLines').addEventListener('click', () => Editor.distributeInLines(3));
    $('#btnDuplicate').addEventListener('click', () => Editor.duplicate());
    $('#btnDelete').addEventListener('click', () => Editor.deleteSelected());
    $('#btnUndo').addEventListener('click', () => Editor.undo());
    $('#btnRedo').addEventListener('click', () => Editor.redo());
    $('#btnZoomIn').addEventListener('click', () => Editor.zoom(1.2));
    $('#btnZoomOut').addEventListener('click', () => Editor.zoom(1 / 1.2));
    $('#snapChk').addEventListener('change', (e) => { Editor.snapping = e.target.checked; });
    $('#btnExport').addEventListener('click', openExport);
    $('#btnSave').addEventListener('click', saveProject);
    $('#btnOpen').addEventListener('click', openProjects);
    $('#btnAccount').addEventListener('click', onAccountClick);

    $('#projectNameInput').addEventListener('input', (e) => {
      Editor.projectName = e.target.value.trim() || 'Sin título';
      markDirty();
    });

    // Arrastrar y soltar archivos de audio para añadir pistas
    const dropZone = $('.workspace');
    let dragDepth = 0;
    dropZone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      dropZone.classList.add('drop-active');
    });
    dropZone.addEventListener('dragover', (e) => e.preventDefault());
    dropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropZone.classList.remove('drop-active');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dropZone.classList.remove('drop-active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleFiles(e.dataTransfer.files);
      }
    });
  }

  /* =====================================================
     Subir pistas
     ===================================================== */
  async function handleFiles(files) {
    if (!files || !files.length) return;
    let ok = 0;
    for (const file of Array.from(files)) {
      try {
        const data = await file.arrayBuffer();
        const buffer = await Engine.decode(data);
        const name = file.name.replace(/\.[^.]+$/, '');
        const track = Editor.addTrack({ name });
        Editor.addClip(track.id, Editor.makeClip(buffer, { name: file.name }));
        ok++;
      } catch (err) {
        U.toast(`No se pudo cargar ${file.name}: ${err.message || 'formato no soportado'}`, 'error');
      }
    }
    if (ok) U.toast(`${ok} pista${ok === 1 ? '' : 's'} cargada${ok === 1 ? '' : 's'}.`, 'success');
    $('#fileInput').value = '';
  }

  /* =====================================================
     Generador IA
     ===================================================== */
  const STYLE_LABEL = { trap: 'Trap', reggaeton: 'Reggaetón', romantica: 'Romántica' };
  const STYLE_BPM = { trap: 140, reggaeton: 96, romantica: 78 };

  function openGenerate() {
    const quota = Auth.getQuota();
    if (quota.remaining <= 0) {
      U.toast('Límite diario alcanzado: 3 generaciones gratis al día.', 'info');
      openPremium();
      return;
    }
    openModal('#generateModal');
    $('#genBpm').value = STYLE_BPM[genStyle];
  }

  function bindGenerator() {
    U.$$('#styleGrid .style-card').forEach((card) => {
      card.addEventListener('click', () => {
        U.$$('#styleGrid .style-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        genStyle = card.dataset.style;
        $('#genBpm').value = STYLE_BPM[genStyle];
      });
    });

    $('#btnDoGenerate').addEventListener('click', async () => {
      const btn = $('#btnDoGenerate');
      const progress = $('#genProgress');
      const opts = {
        style: genStyle,
        bpm: Number($('#genBpm').value) || STYLE_BPM[genStyle],
        bars: Number($('#genBars').value) || 8,
        key: $('#genKey').value,
      };
      btn.disabled = true;
      progress.classList.remove('hidden');
      try {
        const buffer = await Generator.generate(opts);
        const track = Editor.addTrack({ name: `IA · ${STYLE_LABEL[genStyle]}` });
        Editor.addClip(track.id, Editor.makeClip(buffer, {
          name: `${STYLE_LABEL[genStyle]} ${opts.bpm} BPM · ${opts.key}`,
        }));
        Auth.registerGeneration();
        onAuth();
        closeModal('#generateModal');
        U.toast('Base generada. ¡Ahora edítala a tu gusto!', 'success');
      } catch (err) {
        U.toast('Error al generar: ' + (err.message || err), 'error');
      } finally {
        btn.disabled = false;
        progress.classList.add('hidden');
      }
    });
  }

  /* =====================================================
     Autotune
     ===================================================== */
  const TUNE_LABEL = { natural: 'Natural', pop: 'Pop', trap: 'Trap' };

  function openAutotune() {
    const { clip } = Editor.selectedClip();
    if (!clip) {
      U.toast('Selecciona un clip de voz o audio para afinarlo.', 'info');
      return;
    }
    tuneStyle = 'pop';
    U.$$('#tuneStyles .style-card').forEach((c) => c.classList.toggle('active', c.dataset.tune === 'pop'));
    $('#tuneStrength').value = AutoTune.PRESETS.pop.strength;
    openModal('#autotuneModal');
  }

  function bindAutotune() {
    U.$$('#tuneStyles .style-card').forEach((card) => {
      card.addEventListener('click', () => {
        U.$$('#tuneStyles .style-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        tuneStyle = card.dataset.tune;
        $('#tuneStrength').value = AutoTune.PRESETS[tuneStyle].strength;
      });
    });

    $('#btnDoTune').addEventListener('click', async () => {
      const { clip } = Editor.selectedClip();
      if (!clip) {
        U.toast('Selecciona un clip primero.', 'info');
        closeModal('#autotuneModal');
        return;
      }
      const btn = $('#btnDoTune');
      const progress = $('#tuneProgress');
      const text = $('#tuneProgressText');
      btn.disabled = true;
      progress.classList.remove('hidden');
      try {
        const tuned = await AutoTune.process(clip.buffer, {
          preset: tuneStyle,
          key: $('#tuneKey').value,
          scale: $('#tuneScale').value,
          strength: Number($('#tuneStrength').value),
          onProgress: (p) => { text.textContent = `Afinando voz… ${Math.round(p * 100)}%`; },
        });
        Editor.replaceClipAudio(tuned, TUNE_LABEL[tuneStyle]);
        closeModal('#autotuneModal');
        U.toast(`Autotune ${TUNE_LABEL[tuneStyle]} aplicado. Deshaz con Ctrl+Z si quieres el original.`, 'success');
      } catch (err) {
        U.toast('No se pudo aplicar el autotune: ' + (err.message || err), 'error');
      } finally {
        btn.disabled = false;
        progress.classList.add('hidden');
        text.textContent = 'Afinando voz…';
      }
    });
  }

  /* =====================================================
     Grabación de voz
     ===================================================== */
  async function toggleRecord() {
    if (rec) {
      await stopRecording();
      return;
    }
    try {
      rec = await Engine.startRecording();
      recStart = Editor.playhead;
      if (hasAudio() && !Engine.isPlaying()) {
        try {
          Engine.play(Editor);
          $('#btnPlay').classList.add('active');
          $('#btnPlay').textContent = '❚❚';
        } catch { /* noop */ }
      }
      $('#btnRecord').classList.add('recording');
      $('#btnRecordTop').textContent = '■ Detener grabación';
      $('#recTime').textContent = '00:00';
      openModal('#recordModal');
      const t0 = Date.now();
      recInterval = setInterval(() => {
        $('#recTime').textContent = U.fmtClock((Date.now() - t0) / 1000);
      }, 200);
      U.toast('Grabando voz…', 'info', 1800);
    } catch (err) {
      rec = null;
      U.toast('No se pudo acceder al micrófono: ' + (err.message || err), 'error');
    }
  }

  async function stopRecording() {
    if (!rec) return;
    const current = rec;
    rec = null;
    clearInterval(recInterval);
    $('#btnRecord').classList.remove('recording');
    $('#btnRecordTop').textContent = '🎙 Grabar voz';
    closeModal('#recordModal');
    try {
      const blob = await current.stop();
      if (Engine.isPlaying()) Engine.stop();
      const arr = await blob.arrayBuffer();
      const buffer = await Engine.decode(arr);
      const track = Editor.addTrack({ name: 'Voz', color: '#f472b6' });
      Editor.addClip(track.id, Editor.makeClip(buffer, { name: 'Voz grabada', start: recStart }));
      Editor.setPlayhead(Math.min(recStart + buffer.duration, Editor.projectEnd()));
      U.toast('Grabación añadida. Edita la voz en el inspector.', 'success');
    } catch (err) {
      U.toast('No se pudo procesar la grabación: ' + (err.message || err), 'error');
    }
  }

  /* =====================================================
     Inspectores
     ===================================================== */
  function sliderRow(label, attr, key, min, max, step, value, display) {
    return `
      <div class="slider-row">
        <div class="sl-head"><span>${label}</span><b data-val="${key}">${display}</b></div>
        <input type="range" ${attr}="${key}" min="${min}" max="${max}" step="${step}" value="${value}" />
      </div>`;
  }

  const fmtPct = (v) => `${Math.round(v * 100)}%`;
  const fmtSec = (v) => `${Number(v).toFixed(2)}s`;
  const fmtDb = (v) => `${v > 0 ? '+' : ''}${Number(v).toFixed(1)} dB`;

  function emptyInspector() {
    return `<div class="inspector-empty"><b>Nada seleccionado</b>Haz clic en un clip o en una pista para editar propiedades, efectos y fundidos.</div>`;
  }

  function clipInspector(track, clip) {
    return `
      <div class="insp-card">
        <h3>Clip</h3>
        <div class="insp-title"><span class="swatch" style="background:${track.color}"></span><b>${U.esc(clip.name)}</b></div>
        <div class="insp-sub">Pista: ${U.esc(track.name)} · Fuente: ${U.fmtTime(clip.buffer.duration)}</div>
        <label class="field">Nombre<input type="text" data-clip="name" value="${U.esc(clip.name)}" /></label>
        <div class="field-row">
          <label class="field">Inicio (s)<input type="number" step="0.01" min="0" data-clip="start" value="${clip.start.toFixed(2)}" /></label>
          <label class="field">Duración (s)<input type="number" step="0.01" min="0.05" data-clip="duration" value="${clip.duration.toFixed(2)}" /></label>
        </div>
        ${sliderRow('Ganancia', 'data-clip', 'gain', 0, 2, 0.01, clip.gain, fmtPct(clip.gain))}
        ${sliderRow('Fundido de entrada', 'data-clip', 'fadeIn', 0, clip.duration, 0.01, clip.fadeIn, fmtSec(clip.fadeIn))}
        ${sliderRow('Fundido de salida', 'data-clip', 'fadeOut', 0, clip.duration, 0.01, clip.fadeOut, fmtSec(clip.fadeOut))}
        <div class="insp-actions">
          <button class="btn" data-action="split">✂ Dividir</button>
          <button class="btn" data-action="duplicate">⧉ Duplicar</button>
          <button class="btn" data-action="delete">🗑 Eliminar</button>
        </div>
        <button class="btn" data-action="autotune">🎤 Autotune (3 estilos)</button>
        <button class="btn accent" data-action="vocal-chain">🎙 Aplicar cadena vocal</button>
      </div>`;
  }

  function trackInspector(track) {
    const fx = track.fx;
    const end = track.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    return `
      <div class="insp-card">
        <h3>Pista</h3>
        <div class="insp-title"><span class="swatch" style="background:${track.color}"></span><b>${U.esc(track.name)}</b></div>
        <div class="insp-sub">${track.clips.length} clip${track.clips.length === 1 ? '' : 's'} · ${U.fmtTime(end)}</div>
        ${sliderRow('Volumen', 'data-track', 'volume', 0, 1, 0.01, track.volume, fmtPct(track.volume))}
        ${sliderRow('Paneo', 'data-track', 'pan', -1, 1, 0.01, track.pan, Number(track.pan).toFixed(2))}
      </div>

      <div class="insp-card">
        <h3>Ecualizador</h3>
        ${sliderRow('Graves', 'data-fx', 'low', -15, 15, 0.5, fx.low, fmtDb(fx.low))}
        ${sliderRow('Medios', 'data-fx', 'mid', -15, 15, 0.5, fx.mid, fmtDb(fx.mid))}
        ${sliderRow('Agudos', 'data-fx', 'high', -15, 15, 0.5, fx.high, fmtDb(fx.high))}
      </div>

      <div class="insp-card">
        <h3>Efectos</h3>
        ${sliderRow('Reverb', 'data-fx', 'reverb', 0, 0.6, 0.01, fx.reverb, fmtPct(fx.reverb))}
        ${sliderRow('Delay', 'data-fx', 'delay', 0, 0.6, 0.01, fx.delay, fmtPct(fx.delay))}
        ${sliderRow('Saturación', 'data-fx', 'drive', 0, 1, 0.01, fx.drive, fmtPct(fx.drive))}
        ${sliderRow('Compresor', 'data-fx', 'comp', -60, 0, 1, fx.comp, `${Math.round(fx.comp)} dB`)}
        <div class="preset-row">
          <button data-preset="voz">Voz</button>
          <button data-preset="bateria">Batería</button>
          <button data-preset="bajo">Bajo</button>
          <button data-preset="master">Master</button>
          <button data-preset="limpio">Limpiar</button>
        </div>
      </div>

      <div class="insp-card">
        <h3>Acciones</h3>
        <button class="btn" data-action="add-track">＋ Nueva pista</button>
        <button class="btn" data-action="duplicate-track">⧉ Duplicar pista</button>
        <button class="btn" data-action="delete-track">🗑 Eliminar pista</button>
      </div>`;
  }

  function renderInspector() {
    const body = $('#inspectorBody');
    if (!body) return;
    const { track, clip } = Editor.selectedClip();
    if (clip) body.innerHTML = clipInspector(track, clip);
    else if (track) body.innerHTML = trackInspector(track);
    else body.innerHTML = emptyInspector();
    bindInspectorFields();
  }

  function bindInspectorFields() {
    const body = $('#inspectorBody');

    body.querySelectorAll('[data-clip]').forEach((input) => {
      const key = input.dataset.clip;
      input.addEventListener('input', () => {
        const value = input.type === 'text' ? input.value : Number(input.value);
        Editor.setClipProp(key, value);
        const out = body.querySelector(`[data-val="${key}"]`);
        if (out) {
          if (key === 'gain') out.textContent = fmtPct(Number(input.value));
          else if (key === 'fadeIn' || key === 'fadeOut') out.textContent = fmtSec(Number(input.value));
        }
        const fadeIn = body.querySelector('[data-clip="fadeIn"]');
        const fadeOut = body.querySelector('[data-clip="fadeOut"]');
        const duration = body.querySelector('[data-clip="duration"]');
        if (fadeIn && fadeOut && duration) {
          const d = Number(duration.value);
          fadeIn.max = d;
          fadeOut.max = d;
        }
      });
      input.addEventListener('change', () => {
        Editor.render();
        renderInspector();
      });
    });

    body.querySelectorAll('[data-track]').forEach((input) => {
      const key = input.dataset.track;
      input.addEventListener('input', () => {
        Editor.setTrackProp(key, Number(input.value));
        const out = body.querySelector(`[data-val="${key}"]`);
        if (out) out.textContent = key === 'pan' ? Number(input.value).toFixed(2) : fmtPct(Number(input.value));
      });
      input.addEventListener('change', () => Editor.render());
    });

    body.querySelectorAll('[data-fx]').forEach((input) => {
      const key = input.dataset.fx;
      input.addEventListener('input', () => {
        Editor.setTrackFx(key, Number(input.value));
        const out = body.querySelector(`[data-val="${key}"]`);
        if (!out) return;
        const v = Number(input.value);
        if (key === 'low' || key === 'mid' || key === 'high') out.textContent = fmtDb(v);
        else if (key === 'comp') out.textContent = `${Math.round(v)} dB`;
        else out.textContent = fmtPct(v);
      });
      input.addEventListener('change', () => Editor.render());
    });

    body.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Editor.applyPreset(btn.dataset.preset);
        U.toast(`Preset aplicado: ${btn.dataset.preset}.`, 'success', 1800);
      });
    });

    body.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'split') Editor.split();
        else if (action === 'duplicate') Editor.duplicate();
        else if (action === 'delete') Editor.deleteSelected();
        else if (action === 'add-track') Editor.addTrack();
        else if (action === 'duplicate-track') Editor.duplicateTrack();
        else if (action === 'autotune') openAutotune();
        else if (action === 'delete-track') Editor.removeTrack(Editor.selected.trackId);
        else if (action === 'vocal-chain') {
          Editor.applyPreset('voz');
          Editor.setClipProp('gain', 1);
          Editor.setClipProp('fadeIn', 0.02);
          Editor.setClipProp('fadeOut', 0.06);
          renderInspector();
          U.toast('Cadena vocal aplicada: EQ, compresión, reverb y fundidos.', 'success');
        }
      });
    });
  }

  /* =====================================================
     Exportar
     ===================================================== */
  function openExport() {
    if (!hasAudio()) {
      U.toast('Agrega audio antes de exportar.', 'info');
      return;
    }
    const end = Editor.projectEnd();
    $('#exportInfo').innerHTML =
      `Duración: <b>${U.fmtTime(end)}</b><br />Formato: WAV 16-bit · 44.1 kHz · Estéreo<br />Incluye efectos, fundidos, paneo y volumen de cada pista.`;
    openModal('#exportModal');
  }

  function bindExport() {
    $('#btnDoExport').addEventListener('click', async () => {
      if (exportBusy) return;
      exportBusy = true;
      const btn = $('#btnDoExport');
      const old = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Renderizando…';
      try {
        const dur = await Engine.exportMix(Editor, $('#exportName').value || 'aura-mezcla');
        U.toast(`Mezcla exportada (${U.fmtTime(dur)}).`, 'success');
        closeModal('#exportModal');
      } catch (err) {
        U.toast('Error al exportar: ' + (err.message || err), 'error');
      } finally {
        exportBusy = false;
        btn.disabled = false;
        btn.textContent = old;
      }
    });
  }

  /* =====================================================
     Cuentas
     ===================================================== */
  function switchAuthTab(tab) {
    const login = tab === 'login';
    $('#loginForm').classList.toggle('hidden', !login);
    $('#registerForm').classList.toggle('hidden', login);
    U.$$('#authModal .tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  }

  function onAuth() {
    const user = Auth.current;
    const btn = $('#btnAccount');
    if (user) {
      btn.textContent = user.name.split(' ')[0];
      btn.classList.add('logged');
    } else {
      btn.textContent = 'Crear cuenta';
      btn.classList.remove('logged');
    }

    const badge = $('#planBadge');
    if (badge) badge.classList.toggle('hidden', !(user && Auth.isPremium(user)));

    const adminBtn = $('#amAdmin');
    if (adminBtn) {
      const admin = !!user && Auth.isAdmin(user);
      adminBtn.classList.toggle('hidden', !admin);
      if (admin) {
        const n = Auth.pendingRequests().length;
        adminBtn.textContent = n ? `🛠 Panel de administrador (${n})` : '🛠 Panel de administrador';
      }
    }
    updateQuotaUI();
  }

  function updateQuotaUI() {
    const pill = $('#iaQuota');
    if (!pill) return;
    const q = Auth.getQuota();
    pill.textContent = q.premium ? '∞' : q.remaining;
    pill.classList.toggle('premium', q.premium);
    pill.classList.toggle('empty', !q.premium && q.remaining === 0);
    pill.title = q.premium
      ? 'Generaciones ilimitadas con Premium'
      : `${q.remaining} de ${q.limit} generaciones gratis hoy`;
  }

  function onAccountClick(e) {
    e.stopPropagation();
    if (Auth.current) {
      $('#amHead').innerHTML = `<b>${U.esc(Auth.current.name)}</b><small>${U.esc(Auth.current.email)}</small>`;
      $('#accountMenu').classList.toggle('hidden');
    } else {
      switchAuthTab('login');
      openModal('#authModal');
    }
  }

  function bindAuth() {
    U.$$('#authModal .tabs button').forEach((btn) => {
      btn.addEventListener('click', () => switchAuthTab(btn.dataset.tab));
    });

    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const user = await Auth.login(f.email.value, f.pass.value);
        onAuth(user);
        closeModal('#authModal');
        f.reset();
        U.toast(`Hola de nuevo, ${user.name}.`, 'success');
      } catch (err) {
        U.toast(err.message, 'error');
      }
    });

    $('#registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.pass.value !== f.pass2.value) {
        U.toast('Las contraseñas no coinciden.', 'error');
        return;
      }
      try {
        const user = await Auth.register({ name: f.name.value, email: f.email.value, pass: f.pass.value });
        onAuth(user);
        closeModal('#authModal');
        f.reset();
        U.toast(`Cuenta creada. ¡Bienvenido, ${user.name}!`, 'success');
      } catch (err) {
        U.toast(err.message, 'error');
      }
    });

    $('#guestBtn').addEventListener('click', () => closeModal('#authModal'));

    $('#amLogout').addEventListener('click', () => {
      Auth.logout();
      onAuth(null);
      $('#accountMenu').classList.add('hidden');
      U.toast('Sesión cerrada.', 'info');
    });

    $('#amProjects').addEventListener('click', () => {
      $('#accountMenu').classList.add('hidden');
      openProjects();
    });

    $('#amPremium').addEventListener('click', () => {
      $('#accountMenu').classList.add('hidden');
      openPremium();
    });

    $('#amAdmin').addEventListener('click', () => {
      $('#accountMenu').classList.add('hidden');
      openAdmin();
    });

    document.addEventListener('click', (e) => {
      const menu = $('#accountMenu');
      if (!menu.classList.contains('hidden') && !menu.contains(e.target)) menu.classList.add('hidden');
    });

    onAuth(Auth.current);
  }

  /* =====================================================
     Planes Premium y panel de administrador
     ===================================================== */
  function openPremium() {
    closeModal('#adminModal');
    renderPremium();
    openModal('#premiumModal');
  }

  function renderPremium() {
    const user = Auth.current;
    const quota = Auth.getQuota();
    const premium = !!user && Auth.isPremium(user);

    $('#freePlanStatus').textContent = premium
      ? 'Incluido en tu plan Premium'
      : user
        ? `Plan actual · ${quota.remaining}/${quota.limit} generaciones hoy`
        : `Invitado · ${quota.remaining}/${quota.limit} generaciones hoy`;

    $('#premiumPlanStatus').textContent = premium
      ? `Activo${user.premiumUntil ? ' hasta ' + new Date(user.premiumUntil).toLocaleDateString('es') : ''}`
      : 'No activo';

    const btn = $('#btnRequestPremium');
    if (!user) {
      btn.textContent = 'Crear cuenta';
      btn.disabled = false;
      btn.dataset.mode = 'register';
    } else if (premium) {
      btn.textContent = '⭐ Ya eres Premium';
      btn.disabled = true;
      btn.dataset.mode = 'none';
    } else if (user.requests.some((r) => r.status === 'pending')) {
      btn.textContent = 'Solicitud pendiente…';
      btn.disabled = true;
      btn.dataset.mode = 'none';
    } else {
      btn.textContent = 'Solicitar activación';
      btn.disabled = false;
      btn.dataset.mode = 'request';
    }

    const notes = user ? user.notes || [] : [];
    $('#supportMessages').innerHTML = notes.length
      ? '<h3>Mensajes de soporte</h3>' + notes.slice().reverse().map((n) =>
        `<div class="support-msg"><p>${U.esc(n.text)}</p><small>${U.fmtDate(n.at)}</small></div>`).join('')
      : '';

    const ref = $('#premiumRef');
    if (ref) {
      const pending = !!user && user.requests.some((r) => r.status === 'pending');
      ref.classList.toggle('hidden', !user || premium || pending);
      ref.value = '';
    }
  }

  function bindPremium() {
    $('#btnRequestPremium').addEventListener('click', () => {
      const btn = $('#btnRequestPremium');
      if (btn.dataset.mode === 'register') {
        closeModal('#premiumModal');
        switchAuthTab('register');
        openModal('#authModal');
        return;
      }
      if (btn.dataset.mode !== 'request') return;
      try {
        const ref = $('#premiumRef');
        const note = ref && ref.value.trim() ? ` · Ref. pago: ${ref.value.trim()}` : '';
        Auth.requestPremium(`Solicitud de Premium anual (S/ 10)${note}`);
        renderPremium();
        U.toast('Solicitud enviada. El administrador la revisará.', 'success');
      } catch (err) {
        U.toast(err.message, 'error');
      }
    });
  }

  function openAdmin() {
    if (!Auth.isAdmin()) {
      U.toast('Solo el administrador puede acceder al panel.', 'error');
      return;
    }
    closeModal('#premiumModal');
    renderAdmin();
    openModal('#adminModal');
  }

  function renderAdmin() {
    const users = Auth.listUsers();
    const pending = Auth.pendingRequests();
    const today = Auth.todayKey();
    const viewerIsSuper = Auth.isSuperAdmin();

    const title = $('#adminTitle');
    if (title) title.textContent = viewerIsSuper ? 'Panel de super administrador' : 'Panel de administrador';

    $('#adminStats').innerHTML = `
      <div class="stat"><b>${users.length}</b><span>Usuarios</span></div>
      <div class="stat"><b>${users.filter((u) => Auth.isPremium(u)).length}</b><span>Premium</span></div>
      <div class="stat"><b>${users.reduce((n, u) => n + (u.usage && u.usage.date === today ? u.usage.count : 0), 0)}</b><span>Generaciones hoy</span></div>
      <div class="stat"><b>${pending.length}</b><span>Solicitudes</span></div>`;

    $('#adminExtra').innerHTML = viewerIsSuper
      ? `<button class="btn" id="btnResetAll">Reiniciar límites de todos</button>
         <span class="admin-hint">Como super admin puedes nombrar o retirar administradores.</span>`
      : '';
    const resetAll = $('#btnResetAll');
    if (resetAll) {
      resetAll.addEventListener('click', () => {
        Auth.resetAllUsage();
        renderAdmin();
        onAuth();
        U.toast('Límites reiniciados para todos los usuarios.', 'success');
      });
    }

    $('#adminRequests').innerHTML = `
      <h3>Solicitudes de Premium</h3>
      ${pending.length ? pending.map((r) => `
        <div class="admin-request">
          <div>
            <b>${U.esc(r.name)}</b>
            <small>${U.esc(r.email)} · ${U.fmtDate(r.at)}</small>
            <div class="req-msg">${U.esc(r.message || '')}</div>
          </div>
          <div class="req-actions">
            <button class="btn accent" data-approve="${r.email}|${r.id}">Aprobar 1 año</button>
            <button class="btn" data-reject="${r.email}|${r.id}">Rechazar</button>
          </div>
        </div>`).join('') : '<div class="empty-projects">No hay solicitudes pendientes.</div>'}`;

    const search = ($('#adminSearch').value || '').trim().toLowerCase();
    const filtered = users.filter((u) =>
      !search || (u.name || '').toLowerCase().includes(search) || u.email.toLowerCase().includes(search));

    $('#adminUsers').innerHTML = `
      <h3>Usuarios (${filtered.length})</h3>
      ${filtered.length ? filtered.map((u) => {
        const premium = Auth.isPremium(u);
        const used = u.usage && u.usage.date === today ? u.usage.count : 0;
        const targetIsSuper = u.role === 'superadmin';
        const canDelete = !targetIsSuper && (u.role !== 'admin' || viewerIsSuper);
        const tag = targetIsSuper
          ? '<span class="tag super">SUPER ADMIN</span>'
          : u.role === 'admin' ? '<span class="tag admin">ADMIN</span>' : '';
        const actions = targetIsSuper
          ? '<span class="au-protected">🔒 Cuenta protegida</span>'
          : `
            ${viewerIsSuper ? `<button class="btn" data-role="${u.email}" data-next="${u.role === 'admin' ? 'user' : 'admin'}">${u.role === 'admin' ? 'Quitar admin' : 'Hacer admin'}</button>` : ''}
            <button class="btn${premium ? '' : ' accent'}" data-premium="${u.email}" data-days="${premium ? 0 : Auth.PREMIUM_DAYS}">${premium ? 'Quitar Premium' : '+1 año Premium'}</button>
            <button class="btn" data-reset="${u.email}">Reiniciar límite</button>
            <button class="btn" data-note="${u.email}">Mensaje de soporte</button>
            ${canDelete ? `<button class="btn danger" data-del="${u.email}">Eliminar</button>` : ''}`;
        return `
          <div class="admin-user">
            <div class="au-main">
              <div class="au-avatar">${U.esc((u.name || '?').charAt(0).toUpperCase())}</div>
              <div class="au-info">
                <b>${U.esc(u.name)} ${tag} ${premium ? '<span class="tag premium">PREMIUM</span>' : ''}</b>
                <small>${U.esc(u.email)} · alta ${U.fmtDate(u.created)}</small>
                <small>${used} generación(es) hoy${premium && u.premiumUntil ? ' · premium hasta ' + new Date(u.premiumUntil).toLocaleDateString('es') : ''}</small>
              </div>
            </div>
            <div class="au-actions">${actions}</div>
          </div>`;
      }).join('') : '<div class="empty-projects">Sin resultados.</div>'}`;
  }

  function bindAdmin() {
    $('#adminSearch').addEventListener('input', renderAdmin);

    $('#adminUsers').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const d = btn.dataset;
      try {
        if (d.premium) {
          const days = Number(d.days);
          Auth.setPremium(d.premium, days);
          U.toast(days > 0 ? 'Premium activado por 1 año.' : 'Premium retirado.', 'success');
        } else if (d.reset) {
          Auth.resetUsage(d.reset);
          U.toast('Límite diario reiniciado.', 'success');
        } else if (d.note) {
          const text = prompt(`Mensaje de soporte para ${d.note}:`);
          if (text && text.trim()) {
            Auth.addNote(d.note, text.trim());
            U.toast('Mensaje enviado al usuario.', 'success');
          }
        } else if (d.role) {
          Auth.setRole(d.role, d.next);
          U.toast(d.next === 'admin' ? 'Rol de administrador otorgado.' : 'Rol de administrador retirado.', 'success');
        } else if (d.del) {
          if (!confirm(`¿Eliminar la cuenta ${d.del}?`)) return;
          Auth.deleteUser(d.del);
          U.toast('Cuenta eliminada.', 'info');
          if (!Auth.isAdmin()) closeModal('#adminModal');
        }
        renderAdmin();
        onAuth();
      } catch (err) {
        U.toast(err.message, 'error');
      }
    });

    $('#adminRequests').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const raw = btn.dataset.approve || btn.dataset.reject || '';
      const [email, id] = raw.split('|');
      if (!email || !id) return;
      try {
        const approve = !!btn.dataset.approve;
        Auth.resolveRequest(email, id, approve);
        U.toast(approve ? 'Premium aprobado por 1 año.' : 'Solicitud rechazada.', 'success');
        renderAdmin();
        onAuth();
      } catch (err) {
        U.toast(err.message, 'error');
      }
    });
  }

  /* =====================================================
     Proyectos (guardar / abrir)
     ===================================================== */
  async function saveProject() {
    try {
      const id = Editor.projectId || U.uid('prj');
      const record = {
        id,
        name: Editor.projectName,
        owner: Auth.current ? Auth.current.email : 'invitado',
        updated: Date.now(),
        data: Editor.serialize(),
      };
      await db.put(record);
      Editor.projectId = id;
      const s = $('#saveState');
      s.textContent = 'guardado ✓';
      s.classList.add('saved');
      U.toast('Proyecto guardado en este navegador.', 'success');
    } catch (err) {
      U.toast('No se pudo guardar: ' + (err.message || err), 'error');
    }
  }

  async function openProjects() {
    openModal('#projectsModal');
    const list = $('#projectsList');
    list.innerHTML = '<div class="empty-projects">Cargando…</div>';
    try {
      const all = (await db.all()).sort((a, b) => b.updated - a.updated);
      if (!all.length) {
        list.innerHTML = '<div class="empty-projects">Aún no hay proyectos guardados.</div>';
        return;
      }
      list.innerHTML = all.map((p) => `
        <div class="project-item">
          <div class="pi-info"><b>${U.esc(p.name)}</b><small>${U.fmtDate(p.updated)} · ${U.esc(p.owner || 'invitado')}</small></div>
          <button class="btn accent" data-open="${p.id}">Abrir</button>
          <button class="btn" data-del="${p.id}" title="Eliminar">🗑</button>
        </div>`).join('');

      list.querySelectorAll('[data-open]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const record = await db.get(btn.dataset.open);
          if (!record) return;
          try {
            await Editor.loadProject(record.data);
            Editor.projectId = record.id;
            Editor.projectName = record.name;
            $('#projectNameInput').value = record.name;
            closeModal('#projectsModal');
            const s = $('#saveState');
            s.textContent = 'guardado ✓';
            s.classList.add('saved');
            U.toast('Proyecto abierto.', 'success');
          } catch (err) {
            U.toast('No se pudo abrir: ' + (err.message || err), 'error');
          }
        });
      });

      list.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await db.del(btn.dataset.del);
          if (Editor.projectId === btn.dataset.del) Editor.projectId = null;
          U.toast('Proyecto eliminado.', 'info');
          openProjects();
        });
      });
    } catch (err) {
      list.innerHTML = `<div class="empty-projects">No se pudo leer el almacenamiento: ${U.esc(err.message || err)}</div>`;
    }
  }

  /* =====================================================
     Init
     ===================================================== */
  function bindEditor() {
    Editor.onPlayhead = (pos) => {
      updateTimecode(pos);
      Editor.updatePlayheadVisual();
      const sc = $('#timelineScroll');
      const x = pos * Editor.pxPerSec;
      if (x > sc.scrollLeft + sc.clientWidth - 100) sc.scrollLeft = x - 120;
      else if (x < sc.scrollLeft) sc.scrollLeft = Math.max(0, x - 40);
    };
    Editor.onStop = () => {
      const btn = $('#btnPlay');
      btn.classList.remove('active');
      btn.textContent = '▶';
    };
    Editor.onChange = () => {
      updateStatus();
      renderInspector();
      markDirty();
    };
    Editor.onTransport = (action) => {
      if (action === 'toggle') togglePlay();
    };
  }

  function init() {
    Editor.init();
    bindEditor();
    bindModals();
    bindTransport();
    bindToolbar();
    bindGenerator();
    bindAutotune();
    bindExport();
    bindAuth();
    bindPremium();
    bindAdmin();
    renderInspector();
    updateStatus();
    updateTimecode(0);
    U.toast('Bienvenido a AURA Studio. Sube una pista o genera una base con IA.', 'info', 4200);
  }

  init();
})();
