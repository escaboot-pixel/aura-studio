/* =========================================================
   AURA Studio · Song Studio (modo Crear)
   Experiencia tipo Suno 100% cliente: describe una idea o escribe
   la letra, elige estilo y voz, y AURA compone, sintetiza, masteriza
   y guarda la canción con portada en la biblioteca del navegador.
   ========================================================= */
window.SongStudio = (() => {
  const $ = U.$;
  const $$ = U.$$;
  const NOTE_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const VOICE_LABEL = { instrumental: 'Instrumental', ai: 'Voz IA', myvoice: 'Mi voz', duet: 'Dúo' };
  const VOICE_HINTS = {
    instrumental: 'Solo la base instrumental y el lead: ideal para practicar o cantar encima.',
    ai: 'Un corista sintético local que "canta" la letra con vocales por formantes. Estilizado: no es una voz humana real.',
    myvoice: 'Tu propia grabación se usa como instrumento principal, afinada a la melodía de la canción (vocal chops).',
    duet: 'Tu voz real como instrumento + un corista sintético local como segunda voz.',
  };
  const SUGGESTIONS = [
    { label: '🔥 Trap nocturno', prompt: 'Trap oscuro sobre una noche en la ciudad, con 808 profundos y un coro pegajoso' },
    { label: '💜 Balada de verano', prompt: 'Balada romántica de piano sobre un amor de verano que no se olvida' },
    { label: '🌴 Reggaetón de playa', prompt: 'Reggaetón de playa para bailar con los amigos hasta el amanecer' },
    { label: '🌆 Synthwave retro', prompt: 'Synthwave retro de neón para conducir de madrugada' },
  ];

  let opts = {};
  let initialized = false;
  let state = { style: 'auto', voiceMode: 'ai', voiceId: null, busy: false };
  let profiles = [];
  let songs = [];
  let rec = null;
  let play = { audio: null, id: null, url: null };

  /* =====================================================
     Plantilla de la vista
     ===================================================== */
  function template() {
    const keyOpts = NOTE_KEYS.map((k) => `<option value="${k}">${k}</option>`).join('');
    return `
    <section class="create-view hidden" id="createView" aria-label="Crear canciones">
      <div class="create-scroll">
        <div class="create-hero">
          <div>
            <span class="create-kicker">✨ Estudio de canciones</span>
            <h2>¿Qué canción quieres crear hoy?</h2>
            <p>Describe tu idea, escribe la letra o deja que la IA local la escriba. AURA compone, sintetiza la voz y masteriza en tu dispositivo.</p>
          </div>
          <span class="create-hero-badge">⚡ 100% local · sin servidores</span>
        </div>

        <div class="create-layout">
          <div class="composer-card">
            <div class="composer-grid">
              <label class="field create-field"><span>Título <em>opcional</em></span>
                <input id="csTitle" type="text" maxlength="60" placeholder="Se inventa uno si lo dejas vacío" />
              </label>
              <label class="field create-field"><span>Duración</span>
                <select id="csDuration">
                  <option value="30">30 s</option>
                  <option value="45">45 s</option>
                  <option value="60" selected>60 s</option>
                  <option value="90">90 s</option>
                  <option value="120">2 min</option>
                </select>
              </label>
            </div>

            <label class="field create-field"><span>Describe tu canción <em>prompt</em></span>
              <textarea id="csPrompt" rows="2" maxlength="400" placeholder="Ej.: trap oscuro sobre una noche en la ciudad, con 808 profundos y un coro pegajoso…"></textarea>
            </label>
            <div class="cs-suggest" id="csSuggest" aria-label="Ideas de ejemplo"></div>

            <div class="field create-field">
              <span>Estilo</span>
              <div class="cs-chips" id="csStyles" role="group" aria-label="Estilo musical"></div>
            </div>

            <div class="field create-field">
              <span>Voz</span>
              <div class="cs-chips" id="csVoiceModes" role="group" aria-label="Tipo de voz">
                <button type="button" class="cs-chip" data-voice="instrumental" aria-pressed="false">🎼 Instrumental</button>
                <button type="button" class="cs-chip active" data-voice="ai" aria-pressed="true">✨ Voz IA</button>
                <button type="button" class="cs-chip" data-voice="myvoice" aria-pressed="false">🎤 Mi voz</button>
                <button type="button" class="cs-chip" data-voice="duet" aria-pressed="false">🎤+✨ Dúo</button>
              </div>
              <p class="cs-hint" id="csVoiceHint"></p>
            </div>

            <div class="voice-panel hidden" id="csVoicePanel">
              <div class="voice-panel-head">
                <b>Mis perfiles de voz</b>
                <div class="voice-actions">
                  <button type="button" class="btn tiny-btn" id="csRecVoice">🎙 Grabar mi voz</button>
                  <button type="button" class="btn tiny-btn" id="csUploadVoice">⬆ Subir audio</button>
                  <input type="file" id="csVoiceFile" accept="audio/*" hidden />
                </div>
              </div>
              <div class="cs-recorder hidden" id="csRecorder" role="status" aria-live="polite">
                <span class="rec-dot" aria-hidden="true"></span>
                <span id="csRecTime">00:00</span>
                <span class="cs-rec-tip">Lee o canta algo con tus palabras (5–15 s)</span>
                <button type="button" class="btn danger tiny-btn" id="csRecStop">■ Detener y guardar</button>
              </div>
              <div id="csVoiceList" class="voice-list"></div>
              <p class="cs-hint">Tu voz se usa como muestra real (vocal chops afinados a la melodía); no se clona ni se envía a ningún servidor. Todo se queda en este navegador.</p>
            </div>

            <div class="field create-field">
              <div class="lyrics-head">
                <span>Letra <em>una línea por verso · etiquetas [Verso], [Coro], [Puente]</em></span>
                <div class="lyrics-actions">
                  <button type="button" class="link-btn" id="csAutoLyrics">✨ Escribir letra por mí</button>
                  <button type="button" class="link-btn" id="csClearLyrics">Limpiar</button>
                </div>
              </div>
              <textarea id="csLyrics" rows="5" spellcheck="false" placeholder="Déjalo vacío y la IA local escribirá una letra a partir de tu descripción…"></textarea>
            </div>

            <details class="cs-advanced">
              <summary>Opciones avanzadas</summary>
              <div class="cs-adv-grid">
                <label class="field create-field"><span>BPM <em>opcional</em></span><input id="csBpm" type="number" min="60" max="180" placeholder="Auto" inputmode="numeric" /></label>
                <label class="field create-field"><span>Tonalidad</span>
                  <select id="csKey"><option value="">Auto</option>${keyOpts}</select>
                </label>
                <label class="field create-field"><span>Escala</span>
                  <select id="csScale"><option value="">Auto</option><option value="minor">Menor</option><option value="major">Mayor</option></select>
                </label>
              </div>
            </details>

            <div class="cs-create-row">
              <button type="button" class="btn accent cs-create-btn" id="csCreateBtn">✨ Crear canción <span id="csQuota" class="quota-pill">3</span></button>
              <span class="cs-create-note" id="csCreateNote">Se renderiza en tu dispositivo. Puede tardar unos segundos.</span>
            </div>
            <div class="cs-progress hidden" id="csProgress" role="status" aria-live="polite">
              <div class="spinner"></div>
              <div class="cs-progress-main">
                <span id="csProgressText">Preparando…</span>
                <div class="cs-progress-bar"><i id="csProgressFill"></i></div>
              </div>
            </div>
          </div>

          <aside class="library-panel" aria-label="Biblioteca de canciones">
            <div class="library-head">
              <div><h3>Tu biblioteca</h3><small id="csLibCount">0 canciones</small></div>
              <button type="button" class="link-btn" id="csRefresh" title="Recargar biblioteca">↻ Recargar</button>
            </div>
            <div id="csLibrary" class="song-grid"></div>
            <div id="csEmpty" class="cs-empty">
              <div class="cs-empty-art" aria-hidden="true">🎵</div>
              <b>Aún no has creado canciones</b>
              <span>Escribe una idea y pulsa «Crear canción». Aparecerán aquí con su portada, listas para escuchar, descargar o abrir en el Estudio.</span>
            </div>
          </aside>
        </div>

        <p class="cs-footnote">Cómo funciona: AURA compone armonía, batería y melodía con síntesis local en tu equipo. «Voz IA» es un corista sintético por formantes (no una voz humana real) y «Mi voz» usa tu propia grabación como instrumento. Sin backend, sin descargas de modelos y sin cuentas externas.</p>
      </div>
    </section>`;
  }

  /* =====================================================
     Estilos y voces (controles del compositor)
     ===================================================== */
  function renderStyles() {
    const box = $('#csStyles');
    if (!box) return;
    const items = [{ id: 'auto', label: 'Auto', emoji: '✨', blurb: 'Detecta el estilo según tu descripción' }]
      .concat(Object.entries(SongGen.STYLES).map(([id, c]) => ({ id, label: c.label, emoji: c.emoji, blurb: c.blurb })));
    box.innerHTML = items.map((it) => `<button type="button" class="cs-chip${state.style === it.id ? ' active' : ''}" data-style="${it.id}" aria-pressed="${state.style === it.id}" title="${U.esc(it.blurb)}"><span aria-hidden="true">${it.emoji}</span> ${U.esc(it.label)}</button>`).join('');
  }

  function renderSuggestions() {
    const box = $('#csSuggest');
    if (!box) return;
    box.innerHTML = SUGGESTIONS.map((s, i) => `<button type="button" class="cs-suggest" data-sg="${i}">${U.esc(s.label)}</button>`).join('');
  }

  function setVoiceMode(mode) {
    if (!VOICE_HINTS[mode]) return;
    state.voiceMode = mode;
    $$('#csVoiceModes [data-voice]').forEach((b) => {
      const on = b.dataset.voice === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const hint = $('#csVoiceHint');
    if (hint) hint.textContent = VOICE_HINTS[mode];
    const panel = $('#csVoicePanel');
    const need = mode === 'myvoice' || mode === 'duet';
    if (panel) panel.classList.toggle('hidden', !need);
    if (need) renderVoices();
  }

  function renderVoices() {
    const list = $('#csVoiceList');
    if (!list) return;
    if (!profiles.length) {
      list.innerHTML = '<div class="voice-empty">Aún no tienes perfiles de voz. Graba con el micrófono o sube un audio corto con tu voz (5–15 s es suficiente).</div>';
      return;
    }
    if (!state.voiceId || !profiles.some((p) => p.id === state.voiceId)) state.voiceId = profiles[0].id;
    list.innerHTML = profiles.map((p) => {
      const on = p.id === state.voiceId;
      const pct = Math.round((Number(p.activeRatio) || 0) * 100);
      return `<div class="voice-item${on ? ' selected' : ''}" data-voice-id="${p.id}" role="button" tabindex="0" aria-pressed="${on}">
        <span class="voice-avatar" aria-hidden="true">🎤</span>
        <div class="voice-info"><b>${U.esc(p.name)}</b><small>~${Math.round(Number(p.f0) || 0)} Hz · ${Number(p.duration || 0).toFixed(1)} s · ${pct}% con voz</small></div>
        <button type="button" class="voice-del" data-del-voice="${p.id}" title="Eliminar perfil" aria-label="Eliminar perfil ${U.esc(p.name)}">✕</button>
      </div>`;
    }).join('');
  }

  async function loadProfiles() {
    try { profiles = await SongGen.listVoiceProfiles(); } catch { profiles = []; }
    if (state.voiceId && !profiles.some((p) => p.id === state.voiceId)) state.voiceId = null;
    if (!state.voiceId && profiles.length) state.voiceId = profiles[0].id;
    renderVoices();
  }

  async function deleteVoice(id) {
    try { await SongGen.deleteVoiceProfile(id); } catch { /* el perfil igual se quita de la lista */ }
    profiles = profiles.filter((p) => p.id !== id);
    if (state.voiceId === id) state.voiceId = profiles.length ? profiles[0].id : null;
    renderVoices();
    U.toast('Perfil de voz eliminado.', 'info', 2200);
  }

  /* =====================================================
     Grabar / subir mi voz
     ===================================================== */
  function stopRecUI() {
    const box = $('#csRecorder');
    if (box) box.classList.add('hidden');
    const btn = $('#csRecVoice');
    if (btn) btn.disabled = false;
  }

  async function startRec() {
    if (rec) return;
    stopPlayback();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      U.toast('Este navegador no permite usar el micrófono.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (typeof window.MediaRecorder === 'undefined') {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('MediaRecorder no está disponible');
      }
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const cur = { mr, stream, chunks, start: performance.now(), timer: 0, auto: 0, stopping: false };
      rec = cur;
      mr.start(100);
      const box = $('#csRecorder');
      if (box) box.classList.remove('hidden');
      const btn = $('#csRecVoice');
      if (btn) btn.disabled = true;
      const timeEl = $('#csRecTime');
      if (timeEl) timeEl.textContent = '00:00';
      cur.timer = setInterval(() => {
        if (rec !== cur) return;
        const s = Math.floor((performance.now() - cur.start) / 1000);
        if (timeEl) timeEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      }, 200);
      cur.auto = setTimeout(() => { stopRec(true); }, 20000);
    } catch (err) {
      rec = null;
      stopRecUI();
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      U.toast(denied ? 'Permiso de micrófono denegado. Actívalo en el navegador para grabar tu voz.' : 'No se pudo iniciar la grabación: ' + ((err && err.message) || err), 'error', 4500);
    }
  }

  async function stopRec(save) {
    if (!rec || rec.stopping) return;
    const cur = rec;
    cur.stopping = true;
    clearInterval(cur.timer);
    clearTimeout(cur.auto);
    let resolveBlob;
    const done = new Promise((resolve) => { resolveBlob = resolve; });
    cur.mr.onstop = () => resolveBlob(new Blob(cur.chunks, { type: cur.mr.mimeType || 'audio/webm' }));
    try { cur.mr.stop(); } catch { resolveBlob(new Blob([], { type: 'audio/webm' })); }
    cur.stream.getTracks().forEach((t) => t.stop());
    const blob = await done;
    if (rec === cur) rec = null;
    stopRecUI();
    if (!save) return;
    if (!blob || blob.size < 1200) {
      U.toast('La grabación quedó vacía. Inténtalo de nuevo.', 'info');
      return;
    }
    try {
      U.toast('Analizando tu voz…', 'info', 1800);
      const buf = await blob.arrayBuffer();
      const audioBuf = await Engine.decode(buf);
      const now = new Date();
      const name = `Mi voz ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const prof = await SongGen.addVoiceProfile(name, audioBuf);
      profiles.unshift(prof);
      state.voiceId = prof.id;
      if (state.voiceMode !== 'myvoice' && state.voiceMode !== 'duet') setVoiceMode('myvoice');
      renderVoices();
      U.toast(`Perfil «${prof.name}» guardado (~${Math.round(prof.f0)} Hz).`, 'success');
    } catch (err) {
      U.toast('No se pudo procesar la grabación: ' + ((err && err.message) || err), 'error', 4500);
    }
  }

  async function onVoiceFile(file) {
    if (!file) return;
    try {
      U.toast('Analizando tu voz…', 'info', 1800);
      const buf = await file.arrayBuffer();
      const audioBuf = await Engine.decode(buf);
      const prof = await SongGen.addVoiceProfile(file.name.replace(/\.[^.]+$/, ''), audioBuf);
      profiles.unshift(prof);
      state.voiceId = prof.id;
      if (state.voiceMode !== 'myvoice' && state.voiceMode !== 'duet') setVoiceMode('myvoice');
      renderVoices();
      U.toast(`Perfil «${prof.name}» creado (~${Math.round(prof.f0)} Hz).`, 'success');
    } catch (err) {
      U.toast('No se pudo usar ese audio: ' + ((err && err.message) || err), 'error', 4800);
    }
  }

  /* =====================================================
     Biblioteca: portadas, reproducción, descarga
     ===================================================== */
  const fmtDur = (sec) => {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const safeName = (s) => String(s || 'aura-cancion').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'aura-cancion';

  function renderLibrary() {
    const box = $('#csLibrary');
    const empty = $('#csEmpty');
    const count = $('#csLibCount');
    if (!box) return;
    if (count) count.textContent = `${songs.length} ${songs.length === 1 ? 'canción' : 'canciones'}`;
    if (!songs.length) {
      box.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');
    box.innerHTML = songs.map((s) => {
      const peaks = Array.isArray(s.peaks) ? s.peaks : [];
      const bars = peaks.length
        ? peaks.slice(0, 44).map((v) => `<i style="height:${Math.max(7, Math.min(100, Math.round((Number(v) || 0) * 100)))}%"></i>`).join('')
        : '';
      return `<article class="song-card" data-song-id="${s.id}">
        <div class="song-art">
          ${s.cover ? `<img src="${s.cover}" alt="Portada de ${U.esc(s.title)}" loading="lazy" />` : '<div class="song-art-fallback" aria-hidden="true">🎵</div>'}
          <button type="button" class="song-play" data-act="play" aria-label="Reproducir ${U.esc(s.title)}">▶</button>
          <span class="song-badge">${U.esc(VOICE_LABEL[s.voiceMode] || 'Canción')}</span>
        </div>
        <div class="song-body">
          <div class="song-top"><b class="song-title" title="${U.esc(s.title)}">${U.esc(s.title)}</b><span class="song-time">${fmtDur(s.duration)}</span></div>
          <small class="song-meta">${U.esc(s.styleLabel)} · ${Number(s.bpm) || 100} BPM · ${U.esc(s.key)} ${s.scale === 'minor' ? 'menor' : 'mayor'}</small>
          <div class="song-wave" aria-hidden="true">${bars}</div>
          <div class="song-progress" aria-hidden="true"><i data-progress></i></div>
          <div class="song-actions">
            <button type="button" class="song-btn" data-act="open" title="Abrir esta canción en el Estudio">🎚 Estudio</button>
            <button type="button" class="song-btn" data-act="download" title="Descargar WAV 16 bits">⬇ WAV</button>
            <button type="button" class="song-btn" data-act="lyrics" title="Ver letra y detalles" aria-label="Ver letra y detalles">📝 Letra</button>
            <button type="button" class="song-btn danger" data-act="delete" title="Eliminar canción" aria-label="Eliminar canción">🗑 Borrar</button>
          </div>
          <div class="song-lyrics hidden" data-lyrics><pre>${U.esc(s.lyrics || '')}</pre>${s.prompt ? `<small>Prompt: ${U.esc(s.prompt)}</small>` : ''}${s.voiceName ? `<small>Voz: ${U.esc(s.voiceName)}</small>` : ''}</div>
        </div>
      </article>`;
    }).join('');
  }

  async function loadSongs() {
    try { songs = await SongGen.listSongs(); } catch { songs = songs || []; }
    renderLibrary();
    updatePlayButtons();
  }

  function updatePlayButtons() {
    $$('#csLibrary .song-card').forEach((card) => {
      const on = !!(play.audio && play.id === card.dataset.songId && !play.audio.paused);
      card.classList.toggle('playing', on);
      const b = card.querySelector('.song-play');
      if (b) {
        b.textContent = on ? '⏸' : '▶';
        const title = card.querySelector('.song-title');
        b.setAttribute('aria-label', `${on ? 'Pausar' : 'Reproducir'} ${title ? title.textContent : 'canción'}`);
      }
    });
  }

  function stopPlayback() {
    const old = play;
    play = { audio: null, id: null, url: null };
    if (old.audio) { try { old.audio.pause(); } catch { /* noop */ } }
    if (old.url) { try { URL.revokeObjectURL(old.url); } catch { /* noop */ } }
    $$('#csLibrary .song-card').forEach((card) => {
      card.classList.remove('playing');
      const b = card.querySelector('.song-play');
      if (b) { b.textContent = '▶'; b.setAttribute('aria-label', `Reproducir ${card.querySelector('.song-title') ? card.querySelector('.song-title').textContent : 'canción'}`); }
      const p = card.querySelector('[data-progress]');
      if (p) p.style.width = '0%';
    });
  }

  function playSong(song) {
    stopPlayback();
    let url;
    try { url = URL.createObjectURL(new Blob([song.wav], { type: 'audio/wav' })); } catch { U.toast('No se pudo preparar el audio.', 'error'); return; }
    const audio = new Audio(url);
    play = { audio, id: song.id, url };
    audio.addEventListener('play', updatePlayButtons);
    audio.addEventListener('pause', updatePlayButtons);
    audio.addEventListener('timeupdate', () => {
      if (play.audio !== audio) return;
      const card = document.querySelector(`.song-card[data-song-id="${song.id}"]`);
      const bar = card && card.querySelector('[data-progress]');
      if (bar) bar.style.width = `${Math.min(100, (audio.currentTime / (song.duration || audio.duration || 1)) * 100)}%`;
    });
    audio.addEventListener('ended', () => { if (play.audio === audio) stopPlayback(); });
    audio.addEventListener('error', () => {
      if (play.audio === audio) { stopPlayback(); U.toast('No se pudo reproducir esta canción.', 'error'); }
    });
    updatePlayButtons();
    const p = audio.play();
    if (p && p.catch) p.catch(() => {
      if (play.audio === audio) { stopPlayback(); U.toast('No se pudo reproducir el audio en este navegador.', 'error', 3000); }
    });
  }

  function togglePlaySong(song) {
    if (play.audio && play.id === song.id) {
      if (play.audio.paused) {
        const p = play.audio.play();
        if (p && p.catch) p.catch(() => {});
      } else play.audio.pause();
      return;
    }
    playSong(song);
  }

  function downloadSong(song) {
    try {
      U.download(new Blob([song.wav], { type: 'audio/wav' }), safeName(song.title) + '.wav');
      U.toast(`Descargando «${song.title}».wav`, 'success', 2200);
    } catch (err) {
      U.toast('No se pudo descargar: ' + ((err && err.message) || err), 'error');
    }
  }

  async function openInStudio(song) {
    if (!opts.onOpenSong) return;
    try {
      stopPlayback();
      const buffer = await Engine.decode(song.wav.slice(0));
      await opts.onOpenSong(song, buffer);
    } catch (err) {
      U.toast('No se pudo abrir la canción en el Estudio: ' + ((err && err.message) || err), 'error', 4500);
    }
  }

  function onLibraryClick(e) {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('.song-card');
    if (!btn || !card) return;
    const song = songs.find((s) => s.id === card.dataset.songId);
    if (!song) return;
    const act = btn.dataset.act;
    if (act === 'play') togglePlaySong(song);
    else if (act === 'download') downloadSong(song);
    else if (act === 'open') openInStudio(song);
    else if (act === 'lyrics') {
      const box = card.querySelector('[data-lyrics]');
      if (box) box.classList.toggle('hidden');
    } else if (act === 'delete') {
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = '¿Seguro?';
        btn.classList.add('confirming');
        setTimeout(() => {
          if (!document.contains(btn)) return;
          btn.dataset.confirm = '';
          btn.textContent = '🗑 Borrar';
          btn.classList.remove('confirming');
        }, 2800);
        return;
      }
      if (play.id === song.id) stopPlayback();
      songs = songs.filter((s) => s.id !== song.id);
      renderLibrary();
      SongGen.deleteSong(song.id).catch(() => {});
      U.toast(`«${song.title}» eliminada de tu biblioteca.`, 'info', 2400);
    }
  }

  /* =====================================================
     Crear canción
     ===================================================== */
  function refreshQuota() {
    const el = $('#csQuota');
    if (!el || !window.Auth) return;
    const q = Auth.getQuota();
    el.textContent = q.premium ? '∞' : String(q.remaining);
    el.classList.toggle('premium', !!q.premium);
    el.classList.toggle('empty', !q.premium && q.remaining === 0);
  }

  function setProgress(p, label) {
    const fill = $('#csProgressFill');
    if (fill) fill.style.width = `${Math.round(U.clamp(Number(p) || 0, 0, 1) * 100)}%`;
    const text = $('#csProgressText');
    if (text) text.textContent = label || 'Procesando…';
  }

  function setBusy(on) {
    state.busy = !!on;
    const btn = $('#csCreateBtn');
    if (btn) btn.disabled = !!on;
    const prog = $('#csProgress');
    if (prog) prog.classList.toggle('hidden', !on);
    const note = $('#csCreateNote');
    if (note) note.textContent = on ? 'No cierres esta pestaña mientras se renderiza tu canción.' : 'Se renderiza en tu dispositivo. Puede tardar unos segundos.';
  }

  async function createSong() {
    if (state.busy) return;
    const quota = Auth.getQuota();
    if (quota.remaining <= 0) {
      U.toast('Límite diario alcanzado: 3 canciones gratis al día. Vuelve mañana o hazte Premium.', 'info', 4200);
      if (opts.onPremium) opts.onPremium();
      return;
    }
    let profile = null;
    if (state.voiceMode === 'myvoice' || state.voiceMode === 'duet') {
      profile = profiles.find((p) => p.id === state.voiceId) || profiles[0] || null;
      if (!profile) {
        U.toast('Primero graba o sube tu voz en «Mis perfiles de voz».', 'info', 3600);
        const panel = $('#csVoicePanel');
        if (panel) { panel.classList.remove('hidden'); panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        return;
      }
      state.voiceId = profile.id;
    }
    const prompt = ($('#csPrompt').value || '').trim();
    const lyrics = ($('#csLyrics').value || '').trim();
    const title = ($('#csTitle').value || '').trim();
    if (!prompt && !lyrics && !title) {
      U.toast('Describe tu canción o escribe una letra para empezar.', 'info', 3200);
      const p = $('#csPrompt');
      if (p) p.focus();
      return;
    }
    const bpmEl = $('#csBpm');
    const bpmVal = bpmEl && bpmEl.value !== '' ? Number(bpmEl.value) : undefined;
    const optsCook = {
      prompt, lyrics, title,
      style: state.style,
      duration: Number($('#csDuration').value) || 60,
      voiceMode: state.voiceMode,
      voiceProfile: profile,
      bpm: Number.isFinite(bpmVal) ? bpmVal : undefined,
      key: ($('#csKey').value || '') || undefined,
      scale: ($('#csScale').value || '') || undefined,
    };
    stopPlayback();
    setBusy(true);
    setProgress(0.03, 'Escribiendo letra y arreglos…');
    try {
      const song = await SongGen.cook(optsCook, { onProgress: (p, label) => setProgress(p, label) });
      try { Auth.registerGeneration(); } catch { /* la cuota no debe bloquear la canción ya creada */ }
      refreshQuota();
      if (opts.onAuthChanged) opts.onAuthChanged();
      songs = [song].concat(songs);
      renderLibrary();
      if (song.persisted === false) U.toast(song.saveError || 'Canción creada, pero no se pudo guardar en la biblioteca.', 'info', 5200);
      else U.toast(`«${song.title}» lista (${song.styleLabel} · ${song.bpm} BPM). Suena en tu biblioteca.`, 'success', 4200);
      playSong(song);
      setTimeout(() => {
        const first = document.querySelector('#csLibrary .song-card');
        if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 80);
    } catch (err) {
      U.toast('No se pudo crear la canción: ' + ((err && err.message) || err), 'error', 5200);
    } finally {
      setBusy(false);
    }
  }

  /* =====================================================
     Eventos
     ===================================================== */
  function bind() {
    $('#csStyles').addEventListener('click', (e) => {
      const b = e.target.closest('[data-style]');
      if (!b) return;
      state.style = b.dataset.style;
      renderStyles();
    });
    $('#csVoiceModes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-voice]');
      if (b) setVoiceMode(b.dataset.voice);
    });
    $('#csSuggest').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sg]');
      if (!b) return;
      const sg = SUGGESTIONS[Number(b.dataset.sg)];
      if (!sg) return;
      $('#csPrompt').value = sg.prompt;
      $('#csPrompt').focus();
    });

    $('#csRecVoice').addEventListener('click', startRec);
    $('#csRecStop').addEventListener('click', () => stopRec(true));
    $('#csUploadVoice').addEventListener('click', () => $('#csVoiceFile').click());
    $('#csVoiceFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) onVoiceFile(f);
    });
    $('#csVoiceList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-voice]');
      if (del) { deleteVoice(del.dataset.delVoice); return; }
      const item = e.target.closest('.voice-item');
      if (!item) return;
      state.voiceId = item.dataset.voiceId;
      renderVoices();
    });
    $('#csVoiceList').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const item = e.target.closest('.voice-item');
      if (!item || e.target.closest('.voice-del')) return;
      e.preventDefault();
      state.voiceId = item.dataset.voiceId;
      renderVoices();
    });

    $('#csAutoLyrics').addEventListener('click', () => {
      const prompt = ($('#csPrompt').value || '').trim();
      let style = state.style;
      if (style === 'auto') style = SongGen.inferFromPrompt(prompt || 'pop', 'auto').style;
      const cfg = SongGen.STYLES[style] || SongGen.STYLES.pop;
      const basis = prompt || `${cfg.label} ${cfg.blurb}`;
      $('#csLyrics').value = SongGen.autoLyrics(basis, style);
      U.toast('Letra borrador lista. Edítala a tu gusto.', 'success', 2400);
    });
    $('#csClearLyrics').addEventListener('click', () => {
      $('#csLyrics').value = '';
      $('#csLyrics').focus();
    });

    $('#csCreateBtn').addEventListener('click', createSong);
    $('#csLibrary').addEventListener('click', onLibraryClick);
    $('#csRefresh').addEventListener('click', () => { loadSongs().then(() => U.toast('Biblioteca actualizada.', 'info', 1600)); });
    window.addEventListener('pagehide', () => { stopPlayback(); if (rec) stopRec(false); });
  }

  /* =====================================================
     API pública
     ===================================================== */
  function init(o = {}) {
    opts = o || {};
    if (initialized) return;
    initialized = true;
    const app = $('.app');
    const footer = app && app.querySelector('.statusbar');
    if (footer) footer.insertAdjacentHTML('beforebegin', template());
    renderStyles();
    renderSuggestions();
    bind();
    setVoiceMode('ai');
    refreshQuota();
    loadProfiles();
    loadSongs();
  }

  function open() {
    refreshQuota();
    loadSongs();
  }

  function leave() {
    stopPlayback();
    if (rec) stopRec(false);
  }

  return { init, open, leave, refreshQuota, refreshLibrary: loadSongs, refreshVoices: loadProfiles };
})();
