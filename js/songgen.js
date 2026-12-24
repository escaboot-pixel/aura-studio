/* =========================================================
   AURA Studio · SongGen
   Compositor y sintetizador local de canciones completas:
   letra -> forma (intro/verso/coro/puente/outro), arreglos por
   estilo, voz sintética por formantes ("Voz IA") o tu propia
   grabación usada como instrumento granular ("Mi voz").
   Todo se renderiza con Web Audio en tu dispositivo.
   ========================================================= */
window.SongGen = (() => {
  const SR = 44100;
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] };
  const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const STYLES = {
    trap: { label: 'Trap', emoji: '🔥', bpm: 140, scale: 'minor', prog: [0, 5, 2, 6], drums: 'trap', bass: '808', chords: 'dark', lead: 'bell', colors: ['#ff6a3d', '#7c5cff'], blurb: '808, hats rápidos, oscuro' },
    reggaeton: { label: 'Reggaetón', emoji: '🌴', bpm: 96, scale: 'minor', prog: [0, 3, 5, 4], drums: 'dembow', bass: 'dembow', chords: 'pluck', lead: 'pluck', colors: ['#ff8a3d', '#0fb9a5'], blurb: 'Dembow, perreo, cálido' },
    romantica: { label: 'Romántica', emoji: '💜', bpm: 78, scale: 'major', prog: [0, 4, 5, 3], drums: 'ballad', bass: 'sub', chords: 'piano', lead: 'piano', colors: ['#c084fc', '#fb7185'], blurb: 'Piano suave, balada' },
    pop: { label: 'Pop', emoji: '✨', bpm: 112, scale: 'major', prog: [0, 5, 3, 4], drums: 'pop', bass: 'synth', chords: 'keys', lead: 'synth', colors: ['#38bdf8', '#f472b6'], blurb: 'Pegajoso, luminoso' },
    rock: { label: 'Rock', emoji: '🎸', bpm: 132, scale: 'minor', prog: [0, 5, 2, 6], drums: 'rock', bass: 'pick', chords: 'drive', lead: 'leadguitar', colors: ['#ef4444', '#f59e0b'], blurb: 'Guitarras y batería enérgica' },
    synthwave: { label: 'Synthwave', emoji: '🌆', bpm: 104, scale: 'minor', prog: [0, 5, 2, 6], drums: 'gated', bass: 'arpbass', chords: 'arp', lead: 'synthlead', colors: ['#7c3aed', '#06b6d4'], blurb: 'Neón retro de los 80' },
    lofi: { label: 'Lo-fi', emoji: '☕', bpm: 82, scale: 'major', prog: [0, 3, 5, 4], drums: 'boombap', bass: 'sub', chords: 'rhodes', lead: 'rhodes', colors: ['#84cc16', '#f59e0b'], blurb: 'Chill, cálido, para estudiar' },
    cumbia: { label: 'Cumbia', emoji: '💃', bpm: 94, scale: 'minor', prog: [0, 3, 4, 3], drums: 'cumbia', bass: 'pick', chords: 'guitar', lead: 'organ', colors: ['#f97316', '#facc15'], blurb: 'Tropical, baile, guitarra' },
    electronica: { label: 'Electrónica', emoji: '⚡', bpm: 126, scale: 'minor', prog: [0, 5, 2, 6], drums: 'four', bass: 'arpbass', chords: 'supersaw', lead: 'acid', colors: ['#22d3ee', '#a78bfa'], blurb: 'Club, cuatro por cuatro' },
    hiphop: { label: 'Hip-Hop', emoji: '🎧', bpm: 90, scale: 'minor', prog: [0, 5, 3, 4], drums: 'boombap', bass: 'upright', chords: 'rhodes', lead: 'flute', colors: ['#f59e0b', '#8b5cf6'], blurb: 'Boom-bap, jazz, flow' },
  };

  const STYLE_KEYWORDS = [
    ['trap', /trap|drill|808|\brap\b|trapero/],
    ['reggaeton', /reggaet|perreo|dembow|urbano|regueton|playero/],
    ['romantica', /rom[aá]ntic|balada|amor|piano|lenta|bolero|ac[uú]stic/],
    ['rock', /rock|metal|punk|guitarra|el[eé]ctric/],
    ['synthwave', /synthwave|retro|ochenter|80s|ne[oó]n|vaporwave/],
    ['lofi', /lo-?fi|chill|relajad|estudiar|dormir|lluvia/],
    ['cumbia', /cumbia|tropical|chicha|baile/],
    ['electronica', /electr[oó]nic|techno|house|\bedm\b|rave|club|trance/],
    ['hiphop', /hip-?hop|boom-?bap|jazz\s*hop|rap\s*cl[aá]sic/],
    ['pop', /pop|pegajos|radio|comercial|verano/],
  ];

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function makeRng(seed) {
    let a = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* =====================================================
     Inferencia desde el texto (estilo, BPM, tonalidad)
     ===================================================== */
  function inferFromPrompt(prompt, style = 'auto', bpm, key) {
    const p = String(prompt || '').toLowerCase();
    let st = style && STYLES[style] ? style : 'auto';
    let matched = null;
    if (st === 'auto') {
      for (const [id, re] of STYLE_KEYWORDS) { if (re.test(p)) { matched = id; break; } }
      st = matched || 'pop';
    }
    const cfg = STYLES[st];
    let outBpm = Number(bpm) || cfg.bpm;
    const m = p.match(/(\d{2,3})\s*(?:bpm|ppm|pulsos)/);
    if (m) outBpm = Number(m[1]);
    else if (/\b(r[aá]pid[oa]|acelerad[oa]|energ[eé]tic[oa]|veloz)\b/.test(p)) outBpm = cfg.bpm * 1.15;
    else if (/\b(lent[oa]|suave|tranquil[oa]|melanc[oó]lic[oa]|relajad[oa])\b/.test(p)) outBpm = cfg.bpm * 0.86;
    if (!Number(bpm) || !Number.isFinite(Number(bpm))) {
      // el usuario no forzó BPM: acotamos el inferido a un rango razonable
      outBpm = Math.round(Math.min(180, Math.max(60, outBpm)));
    } else outBpm = Math.round(outBpm);
    let outKey = key || 'A';
    if (!key) {
      const km = p.match(/(?:en|tonalidad(?:\s+de)?)\s+(do|re|mi|fa|sol|la|si|[a-g][#b]?)(?:\s+(mayor|menor))?/);
      const map = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
      if (km) {
        const raw = map[km[1]] || km[1].toUpperCase();
        outKey = raw.length === 2 && raw[1] === 'B' ? raw[0] + '#' : raw;
        if (NOTE[outKey] === undefined) outKey = 'A';
      }
    }
    const tags = [];
    const moods = [[/melanc|triste|nostal|lluvia|soledad/, 'melancólica'], [/feliz|alegr|fiesta|verano|baile|brill/, 'alegre'], [/oscuro|noche|misterio|intens/, 'oscura'], [/amor|románt|coraz|beso/, 'romántica'], [/épic|epic|poder|fuego|energ/, 'épica']];
    moods.forEach(([re, tag]) => { if (re.test(p)) tags.push(tag); });
    return { style: st, styleAuto: matched || (!style || style === 'auto'), bpm: outBpm, key: outKey, tags };
  }

  /* =====================================================
     Letra: parseo, silabeo y borrador automático
     ===================================================== */
  const isVowel = (ch) => 'aeiouáéíóúü'.includes(ch);
  const VOWEL_MAP = { a: 'a', á: 'a', e: 'e', é: 'e', i: 'i', í: 'i', o: 'o', ó: 'o', u: 'u', ú: 'u', ü: 'u' };
  const INSEP = ['pr', 'br', 'tr', 'dr', 'cr', 'gr', 'fr', 'pl', 'bl', 'kl', 'gl', 'fl', 'cl'];

  function syllabifyWord(word) {
    const w = String(word || '').toLowerCase().replace(/[^a-záéíóúüñ]/g, '');
    if (!w) return [];
    const groups = [];
    for (let i = 0; i < w.length; i++) {
      if (isVowel(w[i])) {
        let j = i + 1;
        while (j < w.length && isVowel(w[j])) j++;
        groups.push([i, j]);
        i = j - 1;
      }
    }
    if (!groups.length) return [{ text: w, vowel: 'a', onset: 'h' }];
    const bounds = [0];
    for (let g = 0; g < groups.length - 1; g++) {
      const endV = groups[g][1];
      const nextStart = groups[g + 1][0];
      const cluster = nextStart - endV;
      let cut;
      if (cluster <= 1) cut = nextStart;
      else if (cluster === 2) {
        const pair = w.slice(endV, nextStart);
        const sep = INSEP.includes(pair) || ((pair[1] === 'l' || pair[1] === 'r') && pair[0] !== pair[1]);
        cut = sep ? nextStart : nextStart - 1;
      } else cut = nextStart - 1;
      bounds.push(cut);
    }
    bounds.push(w.length);
    const out = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const text = w.slice(bounds[i], bounds[i + 1]);
      if (!text) continue;
      const vm = text.match(/[aeiouáéíóúü]/);
      const vowel = vm ? VOWEL_MAP[vm[0]] : 'a';
      const first = text.match(/[a-záéíóúüñ]/);
      let onset = 'h';
      if (!vm || first.index === vm.index) onset = 'h';
      else {
        const cons = text.slice(0, vm.index);
        if (/^(ch|ll|rr)/.test(cons)) onset = 'h';
        else if (/^[szcxfj]/.test(cons)) onset = 'f';
        else if (/^[ptkbdgq]/.test(cons)) onset = 'p';
        else if (/^[mnñ]/.test(cons)) onset = 'n';
        else onset = 'l';
      }
      out.push({ text, vowel, onset });
    }
    return out;
  }

  function syllabifyLine(line) {
    const out = [];
    String(line || '').split(/\s+/).forEach((word) => {
      syllabifyWord(word).forEach((s) => out.push(s));
    });
    return out;
  }

  const SECTION_LABELS = {
    verse: 'Verso', chorus: 'Coro', prechorus: 'Precoro', bridge: 'Puente', intro: 'Intro', outro: 'Outro',
  };
  const LABEL_PATTERNS = [
    ['prechorus', /^(pre-?coro|pre-?chorus|preestribillo)$/i],
    ['chorus', /^(coro|chorus|estribillo|hook|refr[aá]n)$/i],
    ['bridge', /^(puente|bridge)$/i],
    ['intro', /^(intro|entrada)$/i],
    ['outro', /^(outro|final|salida)$/i],
    ['verse', /^(verso|verse|estrofa|v\d*)$/i],
  ];

  function parseLyrics(text) {
    const clean = String(text || '').replace(/\r/g, '').trim();
    if (!clean) return [];
    const blocks = [];
    let cur = null;
    let autoCount = 0;
    const push = () => { if (cur && cur.lines.length) { blocks.push(cur); } cur = null; };
    clean.split('\n').forEach((raw) => {
      const line = raw.trim();
      const m = line.match(/^\[([^\]]+)\]$/);
      if (m) {
        push();
        const key = m[1].trim().toLowerCase().replace(/[\s\d]+$/g, '');
        let type = 'verse';
        for (const [t, re] of LABEL_PATTERNS) if (re.test(key)) { type = t; break; }
        cur = { type, lines: [], labeled: true };
        return;
      }
      if (!line) { push(); return; }
      if (!cur) {
        cur = { type: autoCount % 2 === 0 ? 'verse' : 'chorus', lines: [], labeled: false };
        autoCount++;
      }
      cur.lines.push(line);
    });
    push();
    return blocks.filter((b) => b.lines.length && b.type !== 'intro' && b.type !== 'outro');
  }

  const STOP = new Set(['una', 'uno', 'unos', 'unas', 'con', 'para', 'sobre', 'como', 'pero', 'porque', 'esta', 'este', 'esto', 'esos', 'esas', 'del', 'las', 'los', 'que', 'por', 'más', 'mas', 'muy', 'sin', 'sus', 'sino', 'cuando', 'donde', 'desde', 'hasta', 'entre', 'tipo', 'haz', 'hazme', 'crea', 'crear', 'genera', 'canción', 'cancion', 'tema', 'pista', 'rola', 'song', 'make', 'about', 'with', 'that', 'this', 'the', 'and', 'una', 'canción', 'estilo', 'bpm', 'año', 'años']);
  const STYLE_WORDS = /^(trap|reggaet[oó]n|regueton|romantica|romántica|pop|rock|synthwave|lofi|lo-fi|cumbia|electronica|electrónica|hip-?hop|balada|perreo|dembow|urbano|indie|acustico|acústico|alegre|triste|melancolica|melancólica|melancolico|melancólico|oscura|oscuro|romantica|épica|epica|energetica|energética|lenta|lento|rapida|rápida|suave|chill|retro|ochentera|ochentero)$/i;

  function themeFromPrompt(prompt, fallback = 'esta noche') {
    let p = String(prompt || '').toLowerCase().normalize('NFC');
    if (!p.trim()) return fallback;
    // "sobre X" / "acerca de X" / "que trata de X" → esa es la idea central
    const m = p.match(/(?:sobre|acerca de|trata de|habla de|dedicad[oa] a|para)\s+([^.,;!?]+)/);
    let phrase = m ? m[1] : p;
    phrase = phrase.replace(/\b\d{2,3}\s*(?:bpm|ppm|pulsos)\b/g, ' ');
    phrase = phrase.replace(/\b(en|de)\s+(do|re|mi|fa|sol|la|si|[a-g][#b]?)\s+(mayor|menor)\b/g, ' ');
    const words = phrase.split(/[^a-záéíóúüñ0-9]+/).filter((w) => w && !STOP.has(w) && !STYLE_WORDS.test(w) && w.length > 1);
    const picked = [];
    for (const w of words) { if (!picked.includes(w)) picked.push(w); if (picked.length >= 4) break; }
    return picked.length ? picked.join(' ') : fallback;
  }

  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const TITLE_DROP = new Set(['una', 'uno', 'unos', 'unas', 'muy', 'más', 'mas', 'todo', 'toda', 'todos', 'todas', 'propio', 'propia', 'mio', 'mío', 'mia', 'mía', 'tuyo', 'tuya', 'suyo', 'suya', 'nuestro', 'nuestra', 'instrumental', 'instrumentales', 'voz', 'voces', 'vocal', 'coro', 'coros', 'canción', 'cancion', 'tema', 'pista', 'rola', 'song', 'track', 'crea', 'crear', 'genera', 'generar', 'haz', 'hazme', 'hacer', 'quiero', 'dame', 'ponme', 'algo', 'algun', 'algún', 'alguna', 'alguno', 'tipo', 'estilo', 'letra', 'ritmo', 'ritmos', 'melodía', 'melodia', 'base', 'fondo', 'sonido', 'sonidos', 'música', 'musica', 'suena', 'suene', 'gustaría', 'favor', 'porfa', 'with', 'that', 'this', 'the', 'and', 'about', 'make', 'about']);
  const THEMES = ['esta noche', 'tu recuerdo', 'la ciudad', 'lo que perdimos', 'el último verano', 'la luz de casa', 'un amor de verano', 'todo lo que callamos', 'la madrugada', 'nuestra canción'];

  function autoLyrics(prompt, style = 'pop', rng = makeRng('letra:' + prompt + style)) {
    const tema = themeFromPrompt(prompt, THEMES[Math.floor(rng() * THEMES.length)]);
    const Tema = cap(tema);
    const cfg = STYLES[style] || STYLES.pop;
    const soft = cfg.scale === 'major' && (style === 'romantica' || style === 'lofi' || style === 'pop');
    const verses = soft
      ? [
          [`Se enciende la ciudad y todo suena a ${tema},`, 'la noche me devuelve lo que no te di,', 'hay luces en el techo de mi habitación,', 'y un ritmo que no deja de decir que sí.'],
          ['Conté todas las horas que no estaban,', 'guardé tu nombre dentro de esta canción,', 'si el mundo se me apaga de repente,', 'lo enciendo con el golpe del tambor.'],
        ]
      : [
          [`Se enciende la ciudad y todo suena a ${tema},`, 'la noche me devuelve lo que no te di,', 'hay luces en el techo de mi habitación,', 'y un ritmo que no deja de decir que sí.'],
          ['Conté todas las horas que no estaban,', 'guardé tu nombre dentro de esta canción,', 'si el mundo se me apaga de repente,', 'lo enciendo con el golpe del tambor.'],
        ];
    const coro = [
      `${Tema} en la cabeza, una y otra vez,`,
      'dame una señal y lo vuelvo a intentar,',
      'bailamos con los ojos en la oscuridad,',
      'hasta que el día nos venga a buscar.',
    ];
    const puente = [
      'Y si todo se derrumba, no importa,',
      `porque ${tema} siempre vuelve a sonar.`,
    ];
    const pick = rng() < 0.5 ? [0, 1] : [1, 0];
    return [
      '[Verso]', ...verses[pick[0]],
      '', '[Coro]', ...coro,
      '', '[Verso]', ...verses[pick[1]],
      '', '[Coro]', ...coro,
      '', '[Puente]', ...puente,
      '', '[Coro]', ...coro,
    ].join('\n');
  }

  function suggestedTitle(prompt, style = 'pop', rng = makeRng('titulo:' + prompt + style)) {
    let p = String(prompt || '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
    if (p) {
      const m = p.match(/(?:sobre|acerca de|trata de|habla de|dedicad[oa] a|para)\s+([^.,;!?]+)/);
      let phrase = m ? m[1] : p;
      phrase = phrase.replace(/\b\d{2,3}\s*(?:bpm|ppm|pulsos)\b/g, ' ')
        .replace(/\b(en|de)\s+(do|re|mi|fa|sol|la|si|[a-g][#b]?)\s+(mayor|menor)\b/g, ' ')
        .replace(/\b(que|porque|cuando|donde|mientras|aunque|sino)\b.*$/, ' ');
      const cfg = STYLES[style] || STYLES.pop;
      const drop = new Set(TITLE_DROP);
      cfg.label.toLowerCase().split(/[^a-záéíóúüñ]+/).forEach((w) => { if (w) drop.add(w); });
      const kept = phrase.split(/[^a-záéíóúüñ0-9]+/).filter((w) => w.length > 1 && !drop.has(w) && !STYLE_WORDS.test(w));
      const CON = new Set(['de', 'del', 'en', 'con', 'y', 'o', 'a', 'al', 'mi', 'tu', 'su', 'un', 'una', 'unos', 'unas', 'el', 'la', 'los', 'las', 'por', 'para', 'entre', 'sin', 'e', 'u', 'lo', 'le', 'les', 'nos', 'me', 'te', 'se']);
      while (kept.length && CON.has(kept[0])) kept.shift();
      while (kept.length && CON.has(kept[kept.length - 1])) kept.pop();
      const picked = kept.slice(0, 4);
      while (picked.length > 1 && CON.has(picked[picked.length - 1])) picked.pop();
      if (picked.length >= 2) return cap(picked.join(' '));
      if (picked.length === 1 && picked[0].length >= 4) return cap(picked[0]);
    }
    const cfg = STYLES[style] || STYLES.pop;
    const banks = {
      trap: ['Luces de neón', 'Sin frenos', 'Nocturno', 'Calle fría', 'Otra vez'],
      reggaeton: ['Baila sola', 'Caliente', 'Sin filtro', 'Toda la noche', 'Perreo eterno'],
      romantica: ['Si te vuelvo a ver', 'Cartas de abril', 'Tu nombre en la lluvia', 'Siempre tú', 'A media luz'],
      pop: ['Brillar', 'Hoy es nuestro día', 'Fuegos artificiales', 'Sin mirar atrás', 'Mil veranos'],
      rock: ['Rompe el silencio', 'Fuego y ruido', 'Sin bandera', 'Calle adentro', 'Grito'],
      synthwave: ['Neón 1986', 'Dietro le luci', 'Viaje nocturno', 'Frecuencia 80', 'Estrella digital'],
      lofi: ['Té de las tres', 'Ventana abierta', 'Nubes lentas', 'Domingo', 'Cinta vieja'],
      cumbia: ['Cumbia del alma', 'Baila mi gente', 'Noche tropical', 'Corazón de barrio', 'Fiesta en el barrio'],
      electronica: ['Pulso', 'Cero gravedad', 'Circuito abierto', 'Frecuencia', 'Club infinito'],
      hiphop: ['Boombap azul', 'Barrio alto', 'Versos al alba', 'Cinta 90', 'Calle y jazz'],
    };
    const bank = banks[style] || banks.pop;
    return `${bank[Math.floor(rng() * bank.length)]} ${cfg.emoji}`;
  }

  /* =====================================================
     Forma de la canción
     ===================================================== */
  function ensureBlocks(blocks) {
    const list = blocks.map((b) => ({ type: b.type, lines: b.lines.slice(), virtual: false }));
    if (!list.length) return [];
    const hasChorus = list.some((b) => b.type === 'chorus');
    if (!hasChorus) {
      const src = list.find((b) => b.type === 'verse') || list[0];
      list.splice(Math.min(1, list.length), 0, {
        type: 'chorus',
        lines: src.lines.slice(0, Math.min(2, src.lines.length)),
        virtual: true,
      });
    }
    return list;
  }

  function buildPlan(blocks, targetBars) {
    if (!blocks.length) return { sections: [], totalBars: 0 };
    const info = blocks.map((b) => {
      let maxSyll = 1;
      b.lines.forEach((ln) => { maxSyll = Math.max(maxSyll, syllabifyLine(ln).length); });
      const bpl = Math.max(1, Math.ceil(maxSyll / 10));
      const bars = Math.max(2, b.lines.length * bpl);
      return { ...b, bpl, bars };
    });
    const bridgeIdx = info.findIndex((b) => b.type === 'bridge');
    const bridge = bridgeIdx >= 0 ? info[bridgeIdx] : null;
    const cycle = info.filter((b) => b.type !== 'bridge');
    const cycleBars = cycle.reduce((n, b) => n + b.bars, 0) || 4;
    const target = U.clamp(Math.round(Number(targetBars) || 24), 8, 140);
    let n = Math.max(1, Math.round((target - 4) / cycleBars));
    n = Math.min(n, 8);
    const sections = [];
    let bar = 0;
    const add = (type, label, lines, bars, bpl = 1) => {
      const sec = { type, label, lines: lines.slice(), bars, bpl, startBar: bar, start: 0, dur: 0 };
      sections.push(sec);
      bar += bars;
    };
    add('intro', 'Intro', [], 2);
    const counts = {};
    for (let k = 0; k < n; k++) {
      cycle.forEach((b, bi) => {
        if (bridge && k === n - 1 && b.type === 'chorus' && !cycle.slice(bi + 1).some((x) => x.type === 'chorus')) {
          add('bridge', 'Puente', bridge.lines, bridge.bars, bridge.bpl);
        }
        const num = b.type === 'verse' || b.type === 'chorus' ? (counts[b.type] = (counts[b.type] || 0) + 1) : 0;
        const base = SECTION_LABELS[b.type] || 'Sección';
        add(b.type, num ? `${base} ${num}` : base, b.lines, b.bars, b.bpl);
      });
    }
    const outroBars = U.clamp(target - bar, 2, 8);
    add('outro', 'Outro', [], outroBars);
    return { sections, totalBars: bar };
  }

  /* =====================================================
     Primitivas de síntesis (Web Audio offline)
     ===================================================== */
  function driveCurve(amount = 2) {
    const n = 512;
    const curve = new Float32Array(n);
    const k = Math.max(0.0001, amount);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * k) / Math.tanh(k);
    }
    return curve;
  }

  function noiseBuf(ctx) {
    if (!ctx._sgNoise) {
      const len = Math.floor(ctx.sampleRate * 2);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      ctx._sgNoise = b;
    }
    return ctx._sgNoise;
  }

  function impulse(ctx, seconds = 2.4, decay = 2.6) {
    if (ctx._sgImpulse) return ctx._sgImpulse;
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    ctx._sgImpulse = b;
    return b;
  }

  function noiseSrc(ctx, out, t, dur, { type = 'highpass', freq = 3000, q = 0.7, gain = 0.1, sweepTo = 0, attack = 0.005, curve = 'exp' } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(attack, dur * 0.5));
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.03);
  }

  function kick(ctx, out, t, { gain = 0.85, dur = 0.42, f0 = 150, f1 = 44, click = 0 } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.03);
    if (click) noiseSrc(ctx, out, t, 0.012, { type: 'highpass', freq: 2500, gain: click, attack: 0.001 });
  }

  function snare(ctx, out, t, { gain = 0.3, tone = 1850, dur = 0.17, send = null } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = tone;
    bp.Q.value = 0.65;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(out);
    if (send) g.connect(send);
    src.start(t, Math.random());
    src.stop(t + dur + 0.03);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(205, t);
    o.frequency.exponentialRampToValueAtTime(125, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.85, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.75);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function clap(ctx, out, t, gain = 0.26) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    [0, 0.011, 0.023].forEach((d) => {
      g.gain.setValueAtTime(gain, t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.033);
    });
    src.connect(bp).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + 0.16);
  }

  function hat(ctx, out, t, { gain = 0.09, open = false } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6500 : 8200;
    const g = ctx.createGain();
    const dur = open ? 0.2 : 0.045;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(g).connect(out);
    src.start(t, Math.random() * 1.4);
    src.stop(t + dur + 0.02);
  }

  function rim(ctx, out, t, gain = 0.13) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1750, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.03);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.06);
  }

  function tom(ctx, out, t, freq = 130, gain = 0.3) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.4, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.25);
  }

  function crash(ctx, out, t, gain = 0.22) {
    noiseSrc(ctx, out, t, 1.5, { type: 'highpass', freq: 5200, gain, attack: 0.004 });
  }

  function riser(ctx, out, t, dur, gain = 0.18) {
    noiseSrc(ctx, out, t, dur, { type: 'bandpass', freq: 350, sweepTo: 5200, q: 1.4, gain, attack: dur * 0.92, curve: 'lin' });
  }

  function impact(ctx, out, t, gain = 0.4) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(75, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.9);
    noiseSrc(ctx, out, t, 0.35, { type: 'lowpass', freq: 500, gain: gain * 0.35, attack: 0.003 });
  }

  function bass808(ctx, out, t, freq, dur, gain = 0.5, { slideTo = 0, drive = 1.6 } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    if (slideTo) {
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), t + Math.min(0.18, dur * 0.5));
    } else {
      o.frequency.setValueAtTime(freq * 2, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.04);
    }
    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve(drive);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.setValueAtTime(gain, t + Math.max(0.02, dur * 0.55));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(shaper).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  function subBass(ctx, out, t, freq, dur, gain = 0.3) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = Math.max(220, freq * 4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.025);
    g.gain.setValueAtTime(gain, t + Math.max(0.03, dur - 0.08));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(f);
    o2.connect(g2).connect(f);
    f.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.03);
    o2.start(t); o2.stop(t + dur + 0.03);
  }

  function synthBass(ctx, out, t, freq, dur, gain = 0.22, { cutoff = 620, type = 'sawtooth', send = null } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(Math.min(6000, cutoff * 2.4), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.6), t + Math.min(0.28, dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.setValueAtTime(gain, t + Math.max(0.02, dur - 0.05));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(out);
    if (send) g.connect(send);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function pickBass(ctx, out, t, freq, dur, gain = 0.26) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.min(5000, freq * 8), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(100, freq * 2), t + Math.min(0.3, dur));
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(gain * 0.35, t + Math.min(0.22, dur * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    o.connect(f);
    o2.connect(g2).connect(f);
    f.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.03);
    o2.start(t); o2.stop(t + dur + 0.03);
  }

  function pluck(ctx, out, t, freq, dur, gain = 0.07, { type = 'triangle', cutoff = 0, send = null, drive = 0, detune = 0 } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(Math.min(12000, cutoff || freq * 7), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.5), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g);
    if (drive) {
      const sh = ctx.createWaveShaper();
      sh.curve = driveCurve(drive);
      g.connect(sh).connect(out);
    } else g.connect(out);
    if (send) g.connect(send);
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  function pad(ctx, out, t, freqs, dur, gain = 0.04, { type = 'sawtooth', cutoff = 1300, attack = 0.35, release = 0.45, send = null, detune = 7, q = 1 } = {}) {
    freqs.forEach((fr, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = fr;
      o.detune.value = (i % 2 ? 1 : -1) * detune;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      f.Q.value = q;
      const g = ctx.createGain();
      const a = Math.min(attack, dur * 0.45);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + a);
      g.gain.setValueAtTime(gain, t + Math.max(a + 0.01, dur - release));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(out);
      if (send) g.connect(send);
      o.start(t);
      o.stop(t + dur + 0.04);
    });
  }

  function supersaw(ctx, out, t, freqs, dur, gain = 0.035, { send = null } = {}) {
    freqs.forEach((fr, i) => {
      [-9, 0, 9].forEach((det, j) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fr;
        o.detune.value = det + (i % 2 ? 3 : -3);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(1100, t);
        f.frequency.linearRampToValueAtTime(2600, t + Math.min(0.6, dur * 0.4));
        f.frequency.linearRampToValueAtTime(1500, t + dur);
        const g = ctx.createGain();
        const a = Math.min(0.08, dur * 0.2);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain * (j === 1 ? 1 : 0.8), t + a);
        g.gain.setValueAtTime(gain * (j === 1 ? 1 : 0.8), t + Math.max(a + 0.01, dur - 0.18));
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f).connect(g).connect(out);
        if (send) g.connect(send);
        o.start(t);
        o.stop(t + dur + 0.03);
      });
    });
  }

  function keys(ctx, out, t, freqs, dur, gain = 0.07, { send = null, bright = 1, strum = 0.012, soft = false } = {}) {
    freqs.forEach((fr, i) => {
      const tt = t + i * strum;
      const o = ctx.createOscillator();
      o.type = soft ? 'sine' : 'triangle';
      o.frequency.value = fr;
      const o2 = ctx.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.value = fr;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(Math.min(9000, fr * 6 * bright), tt);
      f.frequency.exponentialRampToValueAtTime(Math.max(280, fr * 2), tt + Math.min(0.5, dur));
      const g = ctx.createGain();
      const hold = Math.min(dur * 0.55, 0.5);
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.linearRampToValueAtTime(gain, tt + 0.006);
      g.gain.exponentialRampToValueAtTime(gain * 0.42, tt + hold);
      g.gain.setValueAtTime(gain * 0.42, tt + Math.max(hold + 0.01, dur * 0.85));
      g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      const g2 = ctx.createGain();
      g2.gain.value = soft ? 0.08 : 0.28;
      o.connect(f);
      o2.connect(g2).connect(f);
      f.connect(g).connect(out);
      if (send) g.connect(send);
      o.start(tt); o.stop(tt + dur + 0.03);
      o2.start(tt); o2.stop(tt + dur + 0.03);
    });
  }

  function rhodes(ctx, out, t, freqs, dur, gain = 0.06, { send = null } = {}) {
    freqs.forEach((fr, i) => {
      const tt = t + i * 0.018;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = fr * 2.01;
      const o3 = ctx.createOscillator();
      o3.type = 'triangle';
      o3.frequency.value = fr;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1700;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.linearRampToValueAtTime(gain, tt + 0.008);
      g.gain.exponentialRampToValueAtTime(gain * 0.55, tt + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      const g2 = ctx.createGain(); g2.gain.value = 0.18;
      const g3 = ctx.createGain(); g3.gain.value = 0.22;
      o.connect(g);
      o2.connect(g2).connect(g);
      o3.connect(f).connect(g3).connect(g);
      g.connect(out);
      if (send) g.connect(send);
      [o, o2, o3].forEach((n) => { n.start(tt); n.stop(tt + dur + 0.03); });
    });
  }

  function driveGuitar(ctx, out, t, freqs, dur, gain = 0.06, { send = null, drive = 4 } = {}) {
    const sh = ctx.createWaveShaper();
    sh.curve = driveCurve(drive);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2800;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    const a = 0.008;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.setValueAtTime(gain, t + Math.max(a + 0.01, dur - 0.04));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    sh.connect(f).connect(g).connect(out);
    if (send) g.connect(send);
    freqs.forEach((fr, i) => {
      [-5, 6].forEach((det) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fr;
        o.detune.value = det + (i === 0 ? 0 : 3);
        const og = ctx.createGain();
        og.gain.value = 0.5;
        o.connect(og).connect(sh);
        o.start(t);
        o.stop(t + dur + 0.03);
      });
    });
  }

  function bell(ctx, out, t, freq, dur, gain = 0.07, { send = null } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.76;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(gain * 0.22, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.35));
    o.connect(g).connect(out);
    o2.connect(g2).connect(out);
    if (send) { g.connect(send); g2.connect(send); }
    o.start(t); o.stop(t + dur + 0.03);
    o2.start(t); o2.stop(t + Math.min(dur, 0.35) + 0.03);
  }

  function acid(ctx, out, t, freq, dur, gain = 0.06, { send = null } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 9;
    f.frequency.setValueAtTime(Math.min(8000, freq * 8), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.4), t + dur * 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.007);
    g.gain.setValueAtTime(gain, t + Math.max(0.01, dur - 0.04));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(out);
    if (send) g.connect(send);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function flute(ctx, out, t, freq, dur, gain = 0.07, { send = null } = {}) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.04);
    g.gain.setValueAtTime(gain, t + Math.max(0.05, dur - 0.09));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.14;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(out);
    if (send) g.connect(send);
    o.start(t); o.stop(t + dur + 0.03);
    o2.start(t); o2.stop(t + dur + 0.03);
    noiseSrc(ctx, out, t, dur, { type: 'bandpass', freq: freq * 3, q: 1.6, gain: gain * 0.12, attack: 0.03, curve: 'lin' });
  }

  function organ(ctx, out, t, freq, dur, gain = 0.06, { send = null } = {}) {
    [1, 2, 3, 4].forEach((h, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * h;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain / (i + 1.4), t + 0.012);
      g.gain.setValueAtTime(gain / (i + 1.4), t + Math.max(0.02, dur - 0.04));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      if (send) g.connect(send);
      o.start(t);
      o.stop(t + dur + 0.02);
    });
  }

  /* =====================================================
     Notas: melodía vocal (una nota por sílaba) y lead
     ===================================================== */
  function degMidi(deg, base, keyOffset, scale) {
    const oct = Math.floor(deg / 7);
    const idx = ((deg % 7) + 7) % 7;
    return base + keyOffset + scale[idx] + 12 * oct;
  }

  function pickDegree(rng, strong, chordDeg, prev, lo, hi) {
    if (strong) {
      const cands = [];
      [0, 2, 4, 6, 7, 9].forEach((d) => {
        let x = chordDeg + d;
        while (x < lo) x += 7;
        while (x > hi) x -= 7;
        if (x >= lo && x <= hi && !cands.includes(x)) cands.push(x);
      });
      if (!cands.length) return U.clamp(chordDeg, lo, hi);
      cands.sort((a, b) => Math.abs(a - (prev ?? chordDeg)) - Math.abs(b - (prev ?? chordDeg)));
      if (rng() < 0.5) return cands[0];
      return cands[Math.floor(rng() * cands.length)];
    }
    const step = [-2, -1, -1, 1, 1, 2, 0][Math.floor(rng() * 7)];
    let d = (prev ?? chordDeg) + step;
    if (d < lo) d = lo + Math.abs(d - lo);
    if (d > hi) d = hi - Math.abs(d - hi);
    return U.clamp(d, lo, hi);
  }

  function generateVocalNotes(sections, ctxInfo) {
    const { bpm, barDur, keyOffset, scale, prog, seed } = ctxInfo;
    const notes = [];
    sections.forEach((sec) => {
      if (!['verse', 'prechorus', 'chorus', 'bridge'].includes(sec.type) || !sec.lines.length) return;
      const rng = makeRng(`${seed}:voz:${sec.type}:${sec.lines.join('|')}`);
      const lo = sec.type === 'verse' ? -2 : sec.type === 'chorus' ? 1 : sec.type === 'bridge' ? -1 : -1;
      const hi = sec.type === 'verse' ? 5 : sec.type === 'chorus' ? 8 : sec.type === 'bridge' ? 4 : 6;
      sec.lines.forEach((line, li) => {
        const sylls = syllabifyLine(line);
        if (!sylls.length) return;
        const stepsPerBar = 16;
        const totalSteps = Math.max(1, Math.round((sec.bpl || 1) * stepsPerBar));
        const stepDur = barDur / 16;
        const lineStart = sec.start + li * (sec.bpl || 1) * barDur;
        const N = sylls.length;
        const starts = [];
        for (let i = 0; i < N; i++) starts.push(Math.min(totalSteps - 1, Math.round((i * totalSteps) / N)));
        let prev = null;
        for (let i = 0; i < N; i++) {
          const absStep = starts[i];
          const t = lineStart + absStep * stepDur;
          const next = i + 1 < N ? starts[i + 1] : totalSteps;
          const gapSteps = Math.max(1, next - absStep);
          const dur = Math.max(0.085, gapSteps * stepDur * 0.9);
          const barIndex = Math.max(0, Math.round(t / barDur));
          const chordDeg = prog[barIndex % prog.length];
          const stepInBar = absStep % 16;
          const strong = i === 0 || stepInBar === 0 || stepInBar === 8;
          const deg = pickDegree(rng, strong, chordDeg, prev, lo, hi);
          prev = deg;
          notes.push({
            t, dur, midi: degMidi(deg, 48, keyOffset, scale),
            vowel: sylls[i].vowel, onset: sylls[i].onset, type: sec.type, barIndex,
          });
        }
      });
    });
    return notes;
  }

  const LEAD_PATTERNS = {
    trap: [0, 3, 6, 10, 12], dembow: [0, 2, 6, 8, 10, 14], ballad: [0, 2, 4, 6, 8, 10, 12, 14],
    pop: [0, 2, 4, 8, 10, 12], rock: [0, 2, 4, 6, 8, 10, 12, 14], gated: [0, 2, 4, 6, 8, 10, 12, 14],
    boombap: [0, 3, 6, 8, 10, 14], cumbia: [0, 2, 4, 6, 8, 10, 12, 14], four: [0, 2, 4, 6, 8, 10, 12, 14],
  };
  const LEAD_RESTS = { trap: 0.22, dembow: 0.12, ballad: 0.04, pop: 0.1, rock: 0.05, gated: 0.02, boombap: 0.25, cumbia: 0.05, four: 0.02 };

  function generateLeadNotes(sections, ctxInfo) {
    const { barDur, keyOffset, scale, prog, seed, drums, mode } = ctxInfo;
    const notes = [];
    const steps = LEAD_PATTERNS[drums] || LEAD_PATTERNS.pop;
    const restProb = LEAD_RESTS[drums] ?? 0.1;
    sections.forEach((sec) => {
      const want = mode === 'all' ? true : (sec.type === 'intro' || sec.type === 'outro');
      if (!want) return;
      const rng = makeRng(`${seed}:lead:${sec.type}`);
      const isChorus = sec.type === 'chorus';
      const lo = sec.type === 'verse' ? 2 : isChorus ? 5 : 3;
      const hi = sec.type === 'verse' ? 9 : isChorus ? 12 : 10;
      const stepDur = barDur / 16;
      let prev = null;
      for (let b = 0; b < sec.bars; b++) {
        const barIdx = sec.startBar + b;
        const chordDeg = prog[barIdx % prog.length];
        steps.forEach((s, si) => {
          if (restProb && rng() < restProb) return;
          const deg = pickDegree(rng, si === 0 || s === 8, chordDeg, prev, lo, hi);
          prev = deg;
          notes.push({
            t: sec.start + b * barDur + s * stepDur,
            dur: Math.max(0.1, stepDur * 2.1),
            midi: degMidi(deg, 48, keyOffset, scale),
            type: sec.type,
          });
        });
      }
    });
    return notes;
  }

  /* =====================================================
     Voz IA: corista de formantes (vocal sintética)
     ===================================================== */
  const FORMANT = {
    a: { F: [800, 1150, 2900], Q: [6, 9, 11], A: [1, 0.55, 0.3] },
    e: { F: [420, 1750, 2600], Q: [5, 10, 12], A: [1, 0.5, 0.28] },
    i: { F: [300, 2150, 3000], Q: [5, 12, 13], A: [1, 0.45, 0.28] },
    o: { F: [460, 840, 2830], Q: [5, 8, 11], A: [1, 0.5, 0.26] },
    u: { F: [330, 720, 2500], Q: [5, 8, 11], A: [1, 0.42, 0.22] },
  };

  function scheduleFormantVoice(ctx, notes, opts) {
    const { bus, vibrato, transpose = 0, gain = 0.36, pan = 0, rng, gainAt = null } = opts;
    let prevFreq = null;
    notes.forEach((n) => {
      if (gainAt && !gainAt(n)) return;
      const f = mf(n.midi + transpose);
      const dur = Math.max(0.07, Math.min(n.dur, 2.4));
      const t = n.t;
      const mul = (0.9 + rng() * 0.2) * (gainAt ? gainAt(n) : 1);
      const fr = FORMANT[n.vowel] || FORMANT.a;

      const env = ctx.createGain();
      const a = Math.min(0.024, dur * 0.32);
      const r = Math.min(0.05, dur * 0.32);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain * mul, t + a);
      env.gain.setValueAtTime(gain * mul, t + Math.max(a + 0.001, dur - r));
      env.gain.linearRampToValueAtTime(0.0001, t + dur);
      if (pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        env.connect(p).connect(bus);
      } else env.connect(bus);

      const oscs = [];
      [['sawtooth', 0, 0], ['sawtooth', 7, 0.012]].forEach(([type, det, delay]) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.detune.value = det;
        const from = prevFreq || f;
        o.frequency.setValueAtTime(from, t);
        o.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.05, dur * 0.45));
        if (vibrato) vibrato.connect(o.detune);
        const og = ctx.createGain();
        og.gain.value = delay ? 0.55 : 0.8;
        o.connect(og);
        oscs.push(og);
        o.start(t + delay);
        o.stop(t + dur + 0.03);
      });
      // cuerpo (armónicos bajos)
      const body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = 900;
      body.Q.value = 0.6;
      const bodyG = ctx.createGain();
      bodyG.gain.value = 0.34;
      oscs.forEach((og) => og.connect(body));
      body.connect(bodyG).connect(env);
      // formantes (3 resonadores en paralelo)
      for (let k = 0; k < 3; k++) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = fr.F[k] * (0.95 + rng() * 0.1);
        bp.Q.value = fr.Q[k];
        const fg = ctx.createGain();
        fg.gain.value = fr.A[k];
        oscs.forEach((og) => og.connect(bp));
        bp.connect(fg).connect(env);
      }
      // consonante aproximada al inicio de la sílaba
      if (n.onset === 'f') {
        noiseSrc(ctx, bus, Math.max(0, t - 0.004), 0.05, { type: 'highpass', freq: 3600 + rng() * 1600, gain: gain * 0.22 * mul, attack: 0.005 });
      } else if (n.onset === 'p') {
        noiseSrc(ctx, bus, Math.max(0, t - 0.002), 0.026, { type: 'bandpass', freq: 2200 + rng() * 600, q: 1.3, gain: gain * 0.28 * mul, attack: 0.001 });
      }
      prevFreq = f;
    });
  }

  /* =====================================================
     Voz IA: síntesis directa por formantes (Float32Array)
     Sintetiza cada nota (sílabas con su vocal) con dos dientes de sierra
     desafinados, un cuerpo grave y tres resonadores de formantes, más
     un pequeño ruido consonántico. Mucho más rápido que crear miles de
     nodos de Web Audio y suena igual de "corista sintético".
     ===================================================== */
  function polyBlep(t, dt) {
    if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
    if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
    return 0;
  }

  function renderFormantLayer(notes, { seconds, transpose = 0, gain = 0.4, rng = Math.random, vibratoRate = 5.1, vibratoDepth = 7 } = {}) {
    const outLen = Math.ceil((Number(seconds) || 1) * SR) + 2;
    const out = new Float32Array(outLen);
    const TWO_PI = Math.PI * 2;
    const bodyAlpha = 1 - Math.exp(-TWO_PI * 900 / SR);
    const st = [{ x1: 0, x2: 0, y1: 0, y2: 0 }, { x1: 0, x2: 0, y1: 0, y2: 0 }, { x1: 0, x2: 0, y1: 0, y2: 0 }];
    let body = 0;
    let prevFreq = null;
    let nseed = 0x2545f491;
    const noise = () => { nseed = (Math.imul(nseed, 1664525) + 1013904223) | 0; return nseed / 2147483648; };
    notes.forEach((n) => {
      const f = mf(n.midi + transpose);
      const dur = Math.max(0.07, Math.min(n.dur, 2.4));
      const start = Math.floor(n.t * SR);
      const N = Math.floor(dur * SR);
      if (start + N >= outLen || N <= 0) return;
      const mul = (0.9 + rng() * 0.2) * gain;
      const a = Math.max(1, Math.min(0.024, dur * 0.32) * SR);
      const r = Math.max(1, Math.min(0.05, dur * 0.32) * SR);
      const fr = FORMANT[n.vowel] || FORMANT.a;
      const coef = [];
      for (let k = 0; k < 3; k++) {
        const Fk = fr.F[k] * (0.95 + rng() * 0.1);
        const w0 = TWO_PI * Math.min(Fk, SR * 0.45) / SR;
        const alpha = Math.sin(w0) / (2 * fr.Q[k]);
        const a0 = 1 + alpha;
        coef.push({ b0: alpha / a0, b2: -alpha / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - alpha) / a0, A: fr.A[k] });
        const s = st[k]; s.x1 = 0; s.x2 = 0; s.y1 = 0; s.y2 = 0;
      }
      const fromFreq = prevFreq || f;
      const glide = Math.max(1, Math.round(Math.min(0.05, dur * 0.45) * SR));
      const c1 = coef[0], c2 = coef[1], c3 = coef[2];
      const S = st;
      let phase = 0, phase2 = 0;
      const vibPhase = rng() * TWO_PI;
      const onset = n.onset;
      const hasCons = onset !== 'h';
      let noiseState = 0, noiseHp = 0;
      const consLen = Math.min(N, Math.floor(0.055 * SR));
      for (let i = 0; i < N; i++) {
        const cur = i < glide && fromFreq !== f ? fromFreq * Math.pow(f / fromFreq, i / glide) : f;
        const vib = 1 + (vibratoDepth / 1200) * Math.sin(TWO_PI * vibratoRate * i / SR + vibPhase);
        const dt = (cur / SR) * vib;
        phase += dt; if (phase >= 1) phase -= 1;
        const dt2 = dt * 1.004;
        phase2 += dt2; if (phase2 >= 1) phase2 -= 1;
        const srcSig = (2 * phase - 1 - polyBlep(phase, dt)) * 0.8 + (2 * phase2 - 1 - polyBlep(phase2, dt2)) * 0.42;
        body += (srcSig - body) * bodyAlpha;
        let acc = body * 0.34;
        let y = c1.b0 * srcSig + c1.b2 * S[0].x2 - c1.a1 * S[0].y1 - c1.a2 * S[0].y2;
        S[0].x2 = S[0].x1; S[0].x1 = srcSig; S[0].y2 = S[0].y1; S[0].y1 = y;
        acc += y * c1.A;
        y = c2.b0 * srcSig + c2.b2 * S[1].x2 - c2.a1 * S[1].y1 - c2.a2 * S[1].y2;
        S[1].x2 = S[1].x1; S[1].x1 = srcSig; S[1].y2 = S[1].y1; S[1].y1 = y;
        acc += y * c2.A;
        y = c3.b0 * srcSig + c3.b2 * S[2].x2 - c3.a1 * S[2].y1 - c3.a2 * S[2].y2;
        S[2].x2 = S[2].x1; S[2].x1 = srcSig; S[2].y2 = S[2].y1; S[2].y1 = y;
        acc += y * c3.A;
        if (hasCons && i < consLen) {
          const rnd = noise();
          noiseState = noiseState * 0.25 + rnd * 0.75;
          const decay = Math.exp(-i / (0.011 * SR));
          if (onset === 'f') { const hp = noiseState - noiseHp; noiseHp = noiseState; acc += hp * 0.34 * decay; }
          else acc += noiseState * 0.42 * decay;
        }
        let env;
        if (i < a) env = i / a;
        else if (i >= N - r) env = (N - i) / r;
        else env = 1;
        out[start + i] += acc * env * mul;
      }
      prevFreq = f;
    });
    return out;
  }

  /* =====================================================
     Mi voz: análisis y reproducción granular de la muestra
     ===================================================== */
  function resampleMono(buffer, targetSr) {
    const chs = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
    const len = buffer.length;
    const mono = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let c = 0; c < chs.length; c++) s += chs[c][i];
      mono[i] = s / chs.length;
    }
    if (buffer.sampleRate === targetSr) return mono;
    const ratio = buffer.sampleRate / targetSr;
    const outLen = Math.floor(len / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const p = i * ratio;
      const i0 = Math.floor(p);
      const frac = p - i0;
      out[i] = (mono[i0] || 0) * (1 - frac) + (mono[i0 + 1] || 0) * frac;
    }
    return out;
  }

  /** Analiza una grabación de voz: energía por tramos y tono fundamental (f0) aproximado. */
  function analyzeVoice(buffer) {
    const data = resampleMono(buffer, SR);
    const hop = 441, win = 1102;
    const frames = [];
    let maxRms = 0;
    for (let s = 0; s + win <= data.length; s += hop) {
      let sum = 0;
      for (let i = 0; i < win; i++) { const v = data[s + i]; sum += v * v; }
      const rms = Math.sqrt(sum / win);
      frames.push({ s, rms });
      if (rms > maxRms) maxRms = rms;
    }
    if (!frames.length || maxRms < 0.004) {
      return { data, sr: SR, activeStarts: [], activeRatio: 0, f0: 180, duration: data.length / SR, rms: maxRms, ok: false };
    }
    const thr = Math.max(0.006, maxRms * 0.2);
    const active = frames.filter((f) => f.rms >= thr);
    // f0 por autocorrelación en los tramos más fuertes
    const top = active.slice().sort((a, b) => b.rms - a.rms).slice(0, 18);
    const minLag = Math.floor(SR / 480), maxLag = Math.floor(SR / 70);
    const f0s = [];
    top.forEach((fr) => {
      const n = Math.min(2048, data.length - fr.s);
      if (n < 1024) return;
      let e0 = 0;
      for (let i = 0; i < n; i++) e0 += data[fr.s + i] * data[fr.s + i];
      if (e0 < 1e-6) return;
      let best = -1, bestLag = 0;
      const corr = new Float32Array(maxLag + 2);
      for (let lag = minLag; lag <= maxLag; lag++) {
        let s = 0;
        const cnt = n - lag;
        for (let i = 0; i < cnt; i++) s += data[fr.s + i] * data[fr.s + i + lag];
        const c = s / e0;
        corr[lag] = c;
        if (c > best) { best = c; bestLag = lag; }
      }
      if (best < 0.3) return;
      // evitar subarmónicos: primer pico local suficientemente alto
      for (let lag = minLag + 1; lag < maxLag; lag++) {
        if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] > best * 0.82) { bestLag = lag; break; }
      }
      if (bestLag > 0) f0s.push(SR / bestLag);
    });
    f0s.sort((a, b) => a - b);
    const f0 = f0s.length ? U.clamp(f0s[Math.floor(f0s.length / 2)], 70, 480) : 180;
    // inicios activos (con margen para leer la muestra)
    const activeStarts = [];
    active.forEach((f) => { if (!activeStarts.length || f.s - activeStarts[activeStarts.length - 1] >= hop * 2) activeStarts.push(f.s); });
    return {
      data, sr: SR, activeStarts: activeStarts.length ? activeStarts : [0],
      activeRatio: active.length / frames.length, f0,
      duration: data.length / SR, rms: maxRms, ok: active.length > 0,
    };
  }

  const GRAIN = 2048, GRAIN_HOP = 1024;
  const hannWindow = (() => {
    const w = new Float32Array(GRAIN);
    for (let j = 0; j < GRAIN; j++) w[j] = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / GRAIN);
    return w;
  })();

  /** Hace "cantar" la muestra de voz: granos afinados a cada nota de la melodía. */
  function renderVoiceLayer(notes, src, { transpose = 0, gain = 0.82, seconds, rng, onlyChorus = false, maxOut = 0 } = {}) {
    const outLen = Math.ceil(seconds * SR) + 2;
    const out = new Float32Array(outLen);
    const data = src.data;
    const n = data.length;
    const cands = src.activeStarts.length ? src.activeStarts : [0];
    let cursor = 0;
    notes.forEach((note) => {
      if (onlyChorus && note.type !== 'chorus') return;
      const f = mf(note.midi + transpose);
      const ratio = U.clamp(f / src.f0, 0.55, 2.3);
      if (maxOut && ratio > maxOut) return;
      const dur = Math.max(0.06, Math.min(note.dur, 2.4));
      const outSamples = Math.floor(dur * SR);
      const start = Math.floor(note.t * SR);
      if (start + outSamples >= outLen) return;
      const readSpan = outSamples + Math.ceil(GRAIN * ratio) + 16;
      let p0 = -1;
      for (let tries = 0; tries < 14; tries++) {
        const idx = (cursor + Math.floor(rng() * 3)) % cands.length;
        cursor = (cursor + 2 + Math.floor(rng() * 4)) % cands.length;
        const c = cands[idx];
        if (c + readSpan < n - 2) { p0 = c; break; }
      }
      if (p0 < 0) {
        p0 = Math.max(0, Math.min(cands[0], n - readSpan - 2));
        if (p0 < 0) p0 = 0;
      }
      const att = Math.max(1, Math.min(Math.floor(0.012 * SR), outSamples >> 1));
      const rel = Math.max(1, Math.min(Math.floor(0.035 * SR), outSamples >> 1));
      const ng = gain * (0.85 + rng() * 0.2);
      for (let og = 0; og * GRAIN_HOP < outSamples + GRAIN; og++) {
        const oBase = og * GRAIN_HOP;
        const sBase = p0 + og * GRAIN_HOP;
        const jEnd = Math.min(GRAIN, outSamples - oBase);
        for (let j = 0; j < jEnd; j++) {
          const sp = sBase + j * ratio;
          if (sp >= n - 1) break;
          const i0 = sp | 0;
          const frac = sp - i0;
          const v = data[i0] * (1 - frac) + data[i0 + 1] * frac;
          const oi = oBase + j;
          let env = 1;
          if (oi < att) env = oi / att;
          else if (oi >= outSamples - rel) env = Math.max(0, (outSamples - 1 - oi) / rel);
          out[start + oi] += v * hannWindow[j] * env * ng;
        }
      }
    });
    return out;
  }

  function chordMidis(chordDeg, base, keyOffset, scale, count = 4) {
    const steps = [0, 2, 4, 6];
    const out = [];
    for (let i = 0; i < count; i++) out.push(degMidi(chordDeg + steps[i], base, keyOffset, scale));
    return out;
  }

  /* =====================================================
     Arreglos: batería, bajo, armonía y lead
     ===================================================== */
  function scheduleDrums(ctx, out, t, sd, barIdx, b, barDur, cfg, sec, rng, isLast, nextType) {
    const at = (s) => t + s * sd;
    const type = sec.type;
    const intro = type === 'intro', outro = type === 'outro', bridge = type === 'bridge', chorus = type === 'chorus';
    const level = intro ? 0.55 : outro ? 0.5 : bridge ? 0.68 : chorus ? 1 : (type === 'prechorus' ? 0.9 : 0.8);
    const g = level;
    switch (cfg.drums) {
      case 'trap': {
        const kicks = barIdx % 2 ? [0, 3, 6, 10, 14] : [0, 3, 6, 10];
        if (!(intro && b === 0) && !outro) kicks.forEach((s) => kick(ctx, out, at(s), { gain: 0.85 * g, dur: 0.42, f0: 150, f1: 42, click: 0.03 }));
        if (!intro && !outro) {
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.32 * g }));
          if (chorus) clap(ctx, out, at(12), 0.18 * g);
        }
        for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: (s % 4 === 0 ? 0.1 : 0.075) * g, open: chorus && s === 14 });
        if (chorus || barIdx % 2 === 1) for (let s = 1; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.04 * g });
        if (isLast && nextType !== type) for (let s = 10; s < 16; s++) snare(ctx, out, at(s), { gain: 0.05 + (s - 10) * 0.03, tone: 2000, dur: 0.09 });
        break;
      }
      case 'dembow': {
        if (!outro) [0, 3, 8, 11].forEach((s) => kick(ctx, out, at(s), { gain: 0.82 * g, dur: 0.34, f0: 140, f1: 46 }));
        if (!intro && !outro) {
          [3, 7, 11, 15].forEach((s) => snare(ctx, out, at(s), { gain: 0.25 * g, tone: 2300, dur: 0.12 }));
          if (chorus) [7, 15].forEach((s) => clap(ctx, out, at(s), 0.15 * g));
        }
        for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: (s % 4 === 2 ? 0.07 : 0.05) * g });
        if (isLast && nextType !== type) [12, 13, 14, 15].forEach((s, i) => tom(ctx, out, at(s), 150 - i * 18, 0.14 + i * 0.03));
        break;
      }
      case 'pop': {
        if (!intro && !outro) {
          [0, 8].forEach((s) => kick(ctx, out, at(s), { gain: 0.8 * g, dur: 0.36, f0: 150, f1: 46 }));
          if (barIdx % 2) kick(ctx, out, at(6), { gain: 0.6 * g, dur: 0.3, f0: 140, f1: 46 });
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.3 * g }));
          if (chorus) [4, 12].forEach((s) => clap(ctx, out, at(s), 0.16 * g));
        } else if (b % 2 === 0) kick(ctx, out, at(0), { gain: 0.42 * g, dur: 0.32, f0: 130, f1: 44 });
        for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: (s % 4 === 0 ? 0.095 : 0.07) * g, open: chorus && s === 14 });
        if (chorus) for (let s = 1; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.035 * g });
        if (isLast && nextType !== type) for (let s = 12; s < 16; s++) snare(ctx, out, at(s), { gain: 0.08 + (s - 12) * 0.035, tone: 1900, dur: 0.1 });
        break;
      }
      case 'ballad': {
        if (!intro && !outro) {
          [0, 8].forEach((s) => kick(ctx, out, at(s), { gain: 0.42 * g, dur: 0.5, f0: 120, f1: 44 }));
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.12 * g, tone: 2500, dur: 0.14 }));
          if (chorus) { kick(ctx, out, at(4), { gain: 0.32 * g, dur: 0.4, f0: 115, f1: 44 }); rim(ctx, out, at(12), 0.07 * g); }
        }
        [2, 6, 10, 14].forEach((s) => hat(ctx, out, at(s), { gain: 0.045 * g }));
        for (let s = 0; s < 16; s++) hat(ctx, out, at(s), { gain: 0.018 * g });
        if (isLast && nextType === 'chorus') riser(ctx, out, t, barDur, 0.12);
        break;
      }
      case 'rock': {
        if (!intro && !outro) {
          [0, 6, 8].forEach((s) => kick(ctx, out, at(s), { gain: 0.8 * g, dur: 0.3, f0: 160, f1: 52 }));
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.35 * g, tone: 1700, dur: 0.18 }));
        } else if (b % 2 === 0) [0, 8].forEach((s) => kick(ctx, out, at(s), { gain: 0.45 * g, dur: 0.3, f0: 150, f1: 50 }));
        for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.085 * g, open: (chorus || barIdx % 2 === 1) && s === 14 });
        if (isLast && nextType !== type) [8, 10, 11, 12, 13, 14, 15].forEach((s, i) => tom(ctx, out, at(s), 170 - i * 14, 0.18 + i * 0.03));
        break;
      }
      case 'gated': {
        if (!intro && !outro) {
          [0, 8].forEach((s) => kick(ctx, out, at(s), { gain: 0.82 * g, dur: 0.36, f0: 150, f1: 46 }));
          if (barIdx % 2) kick(ctx, out, at(14), { gain: 0.55 * g, dur: 0.28, f0: 140, f1: 46 });
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.34 * g, tone: 1600, dur: 0.22 }));
        } else if (b % 2 === 0) kick(ctx, out, at(0), { gain: 0.45 * g, dur: 0.34, f0: 145, f1: 46 });
        [2, 6, 10, 14].forEach((s) => hat(ctx, out, at(s), { gain: 0.07 * g }));
        if (chorus) for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.04 * g });
        if (isLast && nextType !== type) for (let s = 12; s < 16; s++) snare(ctx, out, at(s), { gain: 0.1 + (s - 12) * 0.04, tone: 1800, dur: 0.14 });
        break;
      }
      case 'boombap': {
        const swing = (s) => (s % 4 === 2 ? sd * 0.14 : 0);
        if (!intro && !outro) {
          (barIdx % 2 ? [0, 3, 10] : [0, 7, 10]).forEach((s) => kick(ctx, out, at(s) + (s === 7 ? sd * 0.1 : 0), { gain: 0.82 * g, dur: 0.3, f0: 145, f1: 48 }));
          [4, 12].forEach((s) => snare(ctx, out, at(s), { gain: 0.34 * g, tone: 1700, dur: 0.18 }));
          if (barIdx % 2) rim(ctx, out, at(6), 0.06 * g);
        } else if (b % 2 === 0) kick(ctx, out, at(0), { gain: 0.42 * g, dur: 0.3, f0: 130, f1: 44 });
        for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s) + swing(s), { gain: (s % 4 === 0 ? 0.085 : 0.06) * g });
        if (chorus || barIdx % 2 === 1) for (let s = 1; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.032 * g });
        break;
      }
      case 'cumbia': {
        if (!outro) [0, 4, 8, 12].forEach((s) => kick(ctx, out, at(s), { gain: 0.6 * g, dur: 0.3, f0: 125, f1: 46 }));
        if (!intro && !outro) [2, 6, 10, 14].forEach((s) => { rim(ctx, out, at(s), 0.09 * g); hat(ctx, out, at(s), { gain: 0.07 * g }); });
        for (let s = 0; s < 16; s++) hat(ctx, out, at(s), { gain: 0.022 * g });
        if (chorus) [4, 12].forEach((s) => clap(ctx, out, at(s), 0.13 * g));
        break;
      }
      case 'four': {
        if (!(intro && b === 0)) [0, 4, 8, 12].forEach((s) => kick(ctx, out, at(s), { gain: 0.88 * g, dur: 0.36, f0: 150, f1: 46, click: 0.05 }));
        if (!intro && !outro) {
          [4, 12].forEach((s) => { clap(ctx, out, at(s), 0.2 * g); snare(ctx, out, at(s), { gain: 0.14 * g, tone: 2100 }); });
        }
        [2, 6, 10, 14].forEach((s) => hat(ctx, out, at(s), { gain: 0.075 * g, open: true }));
        if (chorus) for (let s = 0; s < 16; s += 2) hat(ctx, out, at(s), { gain: 0.035 * g });
        if (isLast && nextType !== type) for (let s = 8; s < 16; s++) snare(ctx, out, at(s), { gain: 0.06 + (s - 8) * 0.025, tone: 2000, dur: 0.09 });
        break;
      }
      default: break;
    }
  }

  function scheduleBass(ctx, out, t, sd, barDur, barIdx, b, cfg, rootMidi, sec, rng, isLast) {
    const at = (s) => t + s * sd;
    const type = sec.type;
    const intro = type === 'intro', outro = type === 'outro', bridge = type === 'bridge', chorus = type === 'chorus';
    const g = intro ? 0.62 : outro ? 0.6 : bridge ? 0.72 : chorus ? 1 : 0.86;
    const root = rootMidi;
    switch (cfg.bass) {
      case '808': {
        if (intro || outro) {
          if (b % 2 === 0) bass808(ctx, out, at(0), mf(root), barDur * 0.72, 0.34 * g);
          return;
        }
        const pat = barIdx % 2 ? [[0, 4, 0], [6, 2, 0], [8, 4, 0], [14, 1.7, 12]] : [[0, 6, 0], [6, 4, 0], [10, 5, 0]];
        pat.forEach(([s, steps, alt]) => {
          const f = mf(root + alt);
          bass808(ctx, out, at(s), f, Math.min(barDur, steps * sd * 0.95), 0.48 * g, { slideTo: alt ? f * 0.944 : 0 });
        });
        if (isLast) bass808(ctx, out, at(14), mf(root + 7), sd * 1.7, 0.36 * g);
        return;
      }
      case 'dembow': {
        if (intro || outro) { if (b % 2 === 0) bass808(ctx, out, at(0), mf(root), barDur * 0.55, 0.3 * g); return; }
        [0, 3, 8, 11].forEach((s) => bass808(ctx, out, at(s), mf(root), sd * 1.75, 0.42 * g, { drive: 1.5 }));
        if (barIdx % 4 === 3) bass808(ctx, out, at(14), mf(root + 7), sd * 1.6, 0.34 * g);
        return;
      }
      case 'sub': {
        const base = root + 12;
        subBass(ctx, out, at(0), mf(base), barDur * 0.92, (intro || outro ? 0.22 : 0.3) * g);
        if (!intro && !outro) subBass(ctx, out, at(8), mf(base + 7), barDur * 0.42, 0.2 * g);
        return;
      }
      case 'synth': {
        if (intro || outro) { subBass(ctx, out, at(0), mf(root + 12), barDur * 0.9, 0.24 * g); return; }
        for (let s = 0; s < 16; s += 2) {
          synthBass(ctx, out, at(s), mf(root + 12 + (s === 14 && barIdx % 2 ? 12 : 0)), sd * 1.55, (s % 4 === 0 ? 0.22 : 0.17) * g, { cutoff: 540, type: 'sawtooth' });
        }
        return;
      }
      case 'pick': {
        if (cfg.drums === 'cumbia') {
          const pat = intro || outro ? [0, 8] : [0, 4, 8, 12];
          pat.forEach((s, i) => pickBass(ctx, out, at(s), mf(root + 12 + (i % 2 ? 7 : 0)), sd * 3.2, 0.25 * g));
        } else {
          const pat = intro || outro ? [0, 8] : [0, 2, 4, 6, 8, 10, 12, 14];
          pat.forEach((s, i) => pickBass(ctx, out, at(s), mf(root + 12 + (i % 4 === 2 ? 7 : 0)), sd * (intro || outro ? 6 : 1.6), (intro || outro ? 0.22 : 0.27) * g));
        }
        return;
      }
      case 'arpbass': {
        const pat = intro || outro ? [0, 4, 8, 12] : [0, 2, 4, 6, 8, 10, 12, 14];
        pat.forEach((s, i) => {
          const oct = i % 4 === 2 ? 12 : 0;
          synthBass(ctx, out, at(s), mf(root + 12 + oct), sd * 1.7, (i % 4 === 0 ? 0.2 : 0.16) * g, { cutoff: 620, type: 'sawtooth' });
        });
        return;
      }
      case 'upright': {
        const pat = intro || outro ? [0] : (barIdx % 2 ? [0, 6, 10] : [0, 8, 11]);
        pat.forEach((s, i) => pickBass(ctx, out, at(s), mf(root + 12 + (i === 2 ? 7 : 0)), sd * (i === 0 ? 5.6 : 2.6), 0.28 * g));
        return;
      }
      default: return;
    }
  }

  function scheduleChords(ctx, out, t, sd, barDur, barIdx, cfg, chordDeg, keyOffset, scale, sec, verbIn, rng, isLast) {
    const type = sec.type;
    const intro = type === 'intro', outro = type === 'outro', bridge = type === 'bridge', chorus = type === 'chorus';
    const g = intro ? 0.82 : outro ? 0.72 : bridge ? 0.82 : chorus ? 1 : 0.88;
    switch (cfg.chords) {
      case 'dark': {
        const chord = chordMidis(chordDeg, 48, keyOffset, scale, 4);
        pad(ctx, out, t, chord, barDur, 0.032 * g, { type: 'sawtooth', cutoff: 1100, attack: 0.25, release: 0.35, send: verbIn, detune: 8 });
        if (!intro || barIdx % 2 === 0) {
          bell(ctx, out, t, mf(chord[2] + 12), 0.9, 0.036 * g, { send: verbIn });
          if (chorus) bell(ctx, out, t + sd * 8, mf(chord[1] + 12), 0.8, 0.03 * g, { send: verbIn });
        }
        break;
      }
      case 'pluck': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 3);
        [0, 2, 6, 8, 10, 14].forEach((s) => chord.forEach((m) => pluck(ctx, out, t + s * sd, mf(m), sd * 2.4, 0.024 * g, { type: 'sawtooth', cutoff: 2400, send: verbIn })));
        if (chorus || intro) pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.026 * g, { type: 'triangle', cutoff: 1500, send: verbIn });
        break;
      }
      case 'piano': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 4);
        const seq = [0, 1, 2, 3, 2, 1, 2, 3];
        [0, 2, 4, 6, 8, 10, 12, 14].forEach((s, i) => keys(ctx, out, t + s * sd, [mf(chord[seq[i]])], sd * 3.6, 0.056 * g, { send: verbIn, bright: 1.15, soft: !chorus && !intro }));
        if (barIdx % 2 === 0 || chorus) keys(ctx, out, t, [mf(degMidi(chordDeg, 36, keyOffset, scale))], barDur * 0.9, 0.06 * g, { send: verbIn, bright: 0.8 });
        if (chorus || bridge || intro) pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.022 * g, { type: 'triangle', cutoff: 1600, send: verbIn, attack: 0.3 });
        break;
      }
      case 'keys': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 4);
        const steps = intro || outro ? [0, 8] : [0, 6, 8, 14];
        steps.forEach((s, i) => keys(ctx, out, t + s * sd, chord, sd * 2.2, (i < 2 ? 0.05 : 0.04) * g, { send: verbIn, bright: 1.1 }));
        pad(ctx, out, t, chord, barDur, 0.028 * g, { type: 'sawtooth', cutoff: 1700, attack: 0.12, release: 0.3, send: verbIn });
        break;
      }
      case 'drive': {
        const r = degMidi(chordDeg, 36, keyOffset, scale);
        const freqs = [mf(r), mf(r + 7), mf(r + 12)];
        const steps = intro || outro ? [0, 8] : [0, 2, 4, 6, 8, 10, 12, 14];
        steps.forEach((s) => driveGuitar(ctx, out, t + s * sd, freqs, sd * 1.7, (s % 8 === 0 ? 0.034 : 0.028) * g, { send: verbIn, drive: 4 }));
        break;
      }
      case 'arp': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 4);
        pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.028 * g, { type: 'sawtooth', cutoff: 1400, attack: 0.18, release: 0.3, send: verbIn, detune: 10 });
        if (!(intro && barIdx % 2 === 1)) {
          const seq = [0, 1, 2, 3, 2, 1, 2, 3];
          for (let s = 0; s < 16; s++) {
            pluck(ctx, out, t + s * sd, mf(chord[seq[s % 8]] + 12), sd * 1.6, (0.024 + (s % 4 === 0 ? 0.008 : 0)) * g, { type: 'sawtooth', cutoff: 2600, send: verbIn, detune: s % 2 ? 5 : -5 });
          }
        }
        break;
      }
      case 'rhodes': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 4);
        const steps = intro || outro ? [0, 8] : [0, 6, 10];
        steps.forEach((s, i) => rhodes(ctx, out, t + s * sd + (s % 4 === 2 ? sd * 0.15 : 0), chord, sd * 3.3, (i === 0 ? 0.055 : 0.045) * g, { send: verbIn }));
        pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.018 * g, { type: 'triangle', cutoff: 1200, send: verbIn, attack: 0.4 });
        break;
      }
      case 'guitar': {
        const chord = chordMidis(chordDeg, 60, keyOffset, scale, 3);
        (intro || outro ? [2, 10] : [2, 6, 10, 14]).forEach((s) => chord.forEach((m) => pluck(ctx, out, t + s * sd, mf(m), sd * 1.9, 0.032 * g, { type: 'sawtooth', cutoff: 2000, send: verbIn, drive: 1.3 })));
        if (chorus) [0, 4, 8, 12].forEach((s) => chord.forEach((m) => pluck(ctx, out, t + s * sd, mf(m), sd * 1.2, 0.022 * g, { type: 'triangle', cutoff: 1800, send: verbIn })));
        pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.022 * g, { type: 'triangle', cutoff: 1300, send: verbIn, attack: 0.2 });
        break;
      }
      case 'supersaw': {
        const chord = chordMidis(chordDeg, 48, keyOffset, scale, 4);
        supersaw(ctx, out, t, chord, barDur, (intro || outro ? 0.02 : 0.026) * g, { send: verbIn });
        if (!intro && !outro) [2, 6, 10, 14].forEach((s) => keys(ctx, out, t + s * sd, chordMidis(chordDeg, 60, keyOffset, scale, 3), sd * 1.6, 0.035 * g, { send: verbIn, bright: 1.3 }));
        break;
      }
      default: {
        pad(ctx, out, t, chordMidis(chordDeg, 48, keyOffset, scale, 4), barDur, 0.03 * g, { send: verbIn });
        break;
      }
    }
  }

  function scheduleLead(ctx, out, t, freq, dur, cfg, g, verbIn) {
    const d = Math.max(0.18, dur);
    switch (cfg.lead) {
      case 'bell': bell(ctx, out, t, freq, Math.max(0.5, d * 1.6), 0.07 * g, { send: verbIn }); break;
      case 'pluck': pluck(ctx, out, t, freq, 0.38, 0.075 * g, { type: 'triangle', cutoff: 2800, send: verbIn }); break;
      case 'piano': keys(ctx, out, t, [freq], Math.max(0.45, d * 1.5), 0.075 * g, { send: verbIn, bright: 1.25 }); break;
      case 'synth': pluck(ctx, out, t, freq, 0.32, 0.07 * g, { type: 'square', cutoff: Math.min(9000, freq * 5), send: verbIn }); break;
      case 'leadguitar': pluck(ctx, out, t, freq, 0.34, 0.085 * g, { type: 'sawtooth', cutoff: 2600, send: verbIn, drive: 3.5 }); break;
      case 'synthlead': pluck(ctx, out, t, freq, 0.36, 0.07 * g, { type: 'sawtooth', cutoff: 3000, send: verbIn, detune: 7 }); break;
      case 'rhodes': rhodes(ctx, out, t, [freq], Math.max(0.5, d * 1.6), 0.085 * g, { send: verbIn }); break;
      case 'organ': organ(ctx, out, t, freq, 0.34, 0.085 * g, { send: verbIn }); break;
      case 'acid': acid(ctx, out, t, freq, 0.26, 0.075 * g, { send: verbIn }); break;
      case 'flute': flute(ctx, out, t, freq, Math.max(0.3, d * 1.5), 0.08 * g, { send: verbIn }); break;
      default: pluck(ctx, out, t, freq, 0.35, 0.07 * g, { send: verbIn }); break;
    }
  }

  function arrange(ctx, o) {
    const { cfg, barDur, stepDur, keyOffset, scale, prog, sections, master, verbIn, seed } = o;
    const drumsBus = ctx.createGain(); drumsBus.gain.value = 1; drumsBus.connect(master);
    const bassBus = ctx.createGain(); bassBus.gain.value = 0.95; bassBus.connect(master);
    const musicBus = ctx.createGain(); musicBus.gain.value = 1; musicBus.connect(master);
    const rng = makeRng(`${seed}:arr`);
    sections.forEach((sec, si) => {
      const next = sections[si + 1];
      for (let b = 0; b < sec.bars; b++) {
        const barIdx = sec.startBar + b;
        const t = sec.start + b * barDur;
        const isLast = b === sec.bars - 1;
        const chordDeg = prog[barIdx % prog.length];
        const rootMidi = degMidi(chordDeg, 24, keyOffset, scale);
        scheduleDrums(ctx, drumsBus, t, stepDur, barIdx, b, barDur, cfg, sec, rng, isLast, next ? next.type : 'outro');
        scheduleBass(ctx, bassBus, t, stepDur, barDur, barIdx, b, cfg, rootMidi, sec, rng, isLast);
        scheduleChords(ctx, musicBus, t, stepDur, barDur, barIdx, cfg, chordDeg, keyOffset, scale, sec, verbIn, rng, isLast);
      }
      if (sec.type === 'chorus') { crash(ctx, drumsBus, sec.start, 0.2); impact(ctx, drumsBus, sec.start, 0.28); }
      if (sec.type === 'intro') crash(ctx, drumsBus, sec.start, 0.07);
      if (sec.type === 'bridge') impact(ctx, drumsBus, sec.start, 0.2);
      if (sec.type === 'outro') {
        const r = degMidi(prog[sec.startBar % prog.length], 24, keyOffset, scale);
        bass808(ctx, bassBus, sec.start, mf(r), barDur * 2.2, 0.3);
      }
      if (next && next.type === 'chorus' && sec.type !== 'chorus') riser(ctx, musicBus, sec.start + sec.dur - barDur, barDur, 0.13);
    });
  }

  /* =====================================================
     Portada procedural (canvas, sin recursos externos)
     ===================================================== */
  function hexRgb(hex) {
    const h = String(hex || '#ffffff').replace('#', '');
    const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }
  function shade(hex, amt) {
    const [r, g, b] = hexRgb(hex);
    const t = amt < 0 ? 0 : 255;
    const k = Math.abs(amt);
    const f = (v) => Math.round(v + (t - v) * k);
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }

  function makeCover(seed, styleId, title) {
    const cfg = STYLES[styleId] || STYLES.pop;
    const S = 512;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const c = cv.getContext('2d');
    if (!c) return '';
    const rng = makeRng('cover:' + seed + ':' + styleId);
    const [col1, col2] = cfg.colors;
    const W = S, H = S;
    // Cielo
    const sky = c.createLinearGradient(0, 0, S * 0.4, S);
    sky.addColorStop(0, shade(col2, -0.72));
    sky.addColorStop(0.48, shade(col1, -0.5));
    sky.addColorStop(0.72, shade(col1, -0.12));
    sky.addColorStop(1, '#07070b');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // Resplandor
    const sunX = W * (0.36 + rng() * 0.28), sunY = H * 0.44, sunR = 86 + rng() * 34;
    const glow = c.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 3.1);
    glow.addColorStop(0, rgba(col1, 0.7));
    glow.addColorStop(0.35, rgba(col1, 0.26));
    glow.addColorStop(0.7, rgba(col2, 0.12));
    glow.addColorStop(1, rgba(col2, 0));
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    // Polvo estelar
    for (let i = 0; i < 90; i++) {
      const x = rng() * W, y = rng() * H * 0.62, r = rng() * 1.6 + 0.4;
      c.fillStyle = `rgba(255,255,255,${0.12 + rng() * 0.5})`;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    // Bokeh
    for (let i = 0; i < 8; i++) {
      const x = rng() * W, y = rng() * H * 0.6, r = 18 + rng() * 52;
      c.fillStyle = rgba(i % 2 ? col1 : col2, 0.05 + rng() * 0.07);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    // Sol / disco
    c.save();
    c.beginPath(); c.arc(sunX, sunY, sunR, 0, Math.PI * 2); c.clip();
    const sunGrad = c.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunGrad.addColorStop(0, shade(col2, 0.42));
    sunGrad.addColorStop(0.5, shade(col1, 0.2));
    sunGrad.addColorStop(1, '#ffd9a0');
    c.fillStyle = sunGrad; c.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);
    for (let i = 0; i < 7; i++) {
      const yy = sunY + sunR * (0.06 + i * 0.14);
      c.fillStyle = 'rgba(7,7,11,0.9)';
      c.fillRect(sunX - sunR, yy, sunR * 2, 2 + i * 1.55);
    }
    c.restore();
    c.strokeStyle = rgba(col1, 0.4); c.lineWidth = 2;
    c.beginPath(); c.arc(sunX, sunY, sunR + 16, 0, Math.PI * 2); c.stroke();

    // Horizonte y montañas
    const horizon = H * 0.68;
    for (let layer = 0; layer < 3; layer++) {
      const baseY = horizon + layer * 26;
      c.beginPath();
      c.moveTo(0, H); c.lineTo(0, baseY + 30);
      let x = 0;
      while (x < W) {
        const step = 42 + rng() * 58;
        const peak = baseY - (18 + rng() * (72 - layer * 12));
        c.lineTo(x + step * 0.5, peak);
        c.lineTo(x + step, baseY + 20 + rng() * 12);
        x += step;
      }
      c.lineTo(W, H); c.closePath();
      c.fillStyle = layer === 0 ? shade(col2, -0.62) : layer === 1 ? shade(col1, -0.72) : 'rgba(7,7,12,0.94)';
      c.fill();
    }
    // Rejilla en el suelo
    c.save();
    c.strokeStyle = rgba(col1, 0.28); c.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * W;
      c.beginPath(); c.moveTo(W / 2 + (x - W / 2) * 0.24, horizon + 46); c.lineTo(x * 2 - W / 2, H); c.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const y = horizon + 52 + Math.pow(i / 4, 1.8) * (H - horizon - 52);
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
    }
    c.restore();

    // Ecualizador decorativo sobre el horizonte
    for (let i = 0; i < 26; i++) {
      const h = 6 + Math.abs(Math.sin((i / 26) * Math.PI * (2 + rng() * 1.5))) * 46;
      c.fillStyle = rgba(col2, 0.5);
      c.fillRect(28 + i * 8, horizon - 10 - h, 4, h);
    }

    // Etiqueta superior
    c.fillStyle = 'rgba(255,255,255,0.78)';
    c.font = '700 11px "Segoe UI", system-ui, sans-serif';
    c.textBaseline = 'top';
    if ('letterSpacing' in c) c.letterSpacing = '3px';
    c.fillText('AURA STUDIO', 30, 28);
    if ('letterSpacing' in c) c.letterSpacing = '1px';
    c.fillStyle = rgba(col1, 0.95);
    c.fillRect(30, 46, 34, 2);
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.font = '600 10px "Segoe UI", system-ui, sans-serif';
    c.fillText(`${cfg.label.toUpperCase()} · ${cfg.bpm} BPM`, 30, 54);

    // Título
    const words = String(title || 'Sin título').trim().split(/\s+/);
    const lines = [];
    let cur = '';
    words.forEach((w) => {
      if ((cur + ' ' + w).trim().length > 17 && cur) { lines.push(cur); cur = w; }
      else cur = (cur + ' ' + w).trim();
    });
    if (cur) lines.push(cur);
    if (lines.length > 2) { lines[0] = lines[0].slice(0, 17) + '…'; lines.length = 2; }
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#ffffff';
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 14; c.shadowOffsetY = 3;
    c.font = `800 ${lines.some((l) => l.length > 13) ? 34 : 42}px "Segoe UI", system-ui, sans-serif`;
    lines.forEach((ln, i) => {
      const y = H - 38 - (lines.length - 1 - i) * 44;
      c.fillText(ln, 30, y);
    });
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;

    // Viñeta y grano
    const vg = c.createRadialGradient(W / 2, H / 2, S * 0.34, W / 2, H / 2, S * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 1600; i++) {
      c.fillStyle = `rgba(255,255,255,${rng() * 0.05})`;
      c.fillRect(rng() * W, rng() * H, 1, 1);
    }
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2;
    c.strokeRect(1, 1, W - 2, H - 2);
    try { return cv.toDataURL('image/jpeg', 0.86); } catch { return ''; }
  }

  /* =====================================================
     Preparación: prompt + letra → plan de canción
     ===================================================== */
  const tick = () => new Promise((r) => setTimeout(r, 24));

  function resolveScale(scale, prompt, cfg) {
    if (scale === 'major' || scale === 'minor') return scale;
    const p = String(prompt || '').toLowerCase();
    if (/\b(menor|triste|melanc[oó]lic|oscuro|nocturn)/.test(p)) return 'minor';
    if (/\b(mayor|alegre|feliz|luminos|verano|brill)/.test(p)) return 'major';
    return cfg.scale;
  }

  /* Ajusta la forma de la canción a la duración pedida: reparte los compases
     entre intro, secciones vocales y outro, recortando bloques si la letra es
     demasiado larga para el tiempo elegido. */
  const TYPE_LABEL = { verse: 'Verso', chorus: 'Coro', prechorus: 'Precoro', bridge: 'Puente' };

  function fitPlan(blocks, targetBars) {
    const target = U.clamp(Math.round(Number(targetBars) || 16), 6, 96);
    const introBars = target >= 14 ? 2 : 1;
    const outroBars = target >= 14 ? 2 : 1;
    const budget = Math.max(2, target - introBars - outroBars);
    const minBarsFor = (b) => Math.max(1, Math.ceil(b.lines.length / 2));
    const maxBarsFor = (b) => Math.max(2, b.lines.length * 2);
    let list = blocks.map((b) => ({ type: b.type, lines: b.lines.slice() }));
    const totalLines = () => list.reduce((n, b) => n + b.lines.length, 0);
    const minSum = () => list.reduce((n, b) => n + minBarsFor(b), 0);

    // Recorta el plan si la letra es demasiado larga para la duración pedida
    let guard = 0;
    while (list.length > 2 && guard++ < 60) {
      const tooMany = totalLines() > Math.max(4, Math.floor(budget / 0.85));
      const tooMin = minSum() > budget;
      if (!tooMany && !tooMin) break;
      let idx = -1;
      for (let i = list.length - 1; i >= 1; i--) {
        if (list[i].type === 'bridge') { idx = i; break; }
      }
      if (idx < 0) {
        for (let i = list.length - 2; i >= 1; i--) {
          if (list[i].type === 'chorus' && list[i + 1].type === 'chorus') { idx = i; break; }
        }
      }
      if (idx < 0) idx = list.length - 2;
      if (idx < 1) break;
      list.splice(idx, 1);
    }
    if (!list.length && blocks.length) list = [{ type: blocks[0].type, lines: blocks[0].lines.slice() }];

    const bars = list.map(minBarsFor);
    let total = bars.reduce((a, b) => a + b, 0);
    if (total > budget) {
      let g = 0;
      while (total > budget && g++ < 80) {
        let best = -1, bestScore = -1;
        bars.forEach((v, i) => { if (v > 1 && v > bestScore) { bestScore = v; best = i; } });
        if (best < 0) break;
        bars[best]--; total--;
      }
    } else {
      const weights = list.map((b) => b.lines.length + (b.type === 'chorus' ? 1.2 : 0));
      const maxBars = list.map(maxBarsFor);
      let extra = budget - total;
      let safe = 0;
      while (extra > 0 && safe++ < 400) {
        let best = -1, bestScore = -1;
        for (let i = 0; i < list.length; i++) {
          if (bars[i] >= maxBars[i]) continue;
          const score = weights[i] / (bars[i] + 0.6);
          if (score > bestScore) { bestScore = score; best = i; }
        }
        if (best < 0) {
          // todas las secciones llegaron a su máximo: seguimos repartiendo
          for (let i = 0; i < list.length; i++) {
            const score = weights[i] / (bars[i] + 0.6);
            if (score > bestScore) { bestScore = score; best = i; }
          }
        }
        if (best < 0) break;
        bars[best]++; extra--;
      }
    }

    const sections = [];
    let bar = 0;
    const add = (type, label, lines, nBars, bpl = 1) => {
      sections.push({ type, label, lines: lines.slice(), bars: nBars, bpl, startBar: bar, start: 0, dur: 0 });
      bar += nBars;
    };
    add('intro', 'Intro', [], introBars);
    const counts = {};
    list.forEach((b, i) => {
      const base = TYPE_LABEL[b.type] || 'Sección';
      const n = (counts[b.type] = (counts[b.type] || 0) + 1);
      const label = b.type === 'bridge' ? base : `${base} ${n}`;
      const nb = Math.max(1, bars[i] || 1);
      add(b.type, label, b.lines, nb, nb / Math.max(1, b.lines.length));
    });
    add('outro', 'Outro', [], outroBars);
    return { sections, totalBars: bar };
  }

  function prepare(opts = {}) {
    const prompt = String(opts.prompt || '').trim();
    const inf = inferFromPrompt(prompt, opts.style || 'auto', opts.bpm, opts.key);
    const cfg = STYLES[inf.style];
    const scaleName = resolveScale(opts.scale, prompt, cfg);
    const scale = SCALES[scaleName];
    const bpm = U.clamp(Math.round(Number(inf.bpm) || cfg.bpm), 60, 180);
    const key = NOTE[inf.key] !== undefined ? inf.key : 'A';
    const keyOffset = NOTE[key];
    const barDur = (60 / bpm) * 4;
    const wantDur = U.clamp(Number(opts.duration) || 60, 24, 160);
    const targetBars = U.clamp(Math.round(wantDur / barDur), 8, 84);

    let lyrics = String(opts.lyrics || '').trim();
    const auto = !lyrics;
    if (auto) lyrics = autoLyrics(prompt || `${cfg.label} ${cfg.blurb}`, inf.style);
    let blocks = parseLyrics(lyrics);
    if (!blocks.length) {
      lyrics = autoLyrics(prompt || cfg.label, inf.style);
      blocks = parseLyrics(lyrics);
    }
    blocks = ensureBlocks(blocks);
    const plan = fitPlan(blocks, targetBars);
    const sections = plan.sections.map((s) => ({
      ...s, start: s.startBar * barDur, dur: s.bars * barDur,
    }));
    const totalBars = plan.totalBars;
    const duration = totalBars * barDur;
    const title = String(opts.title || '').trim().slice(0, 60) || suggestedTitle(prompt, inf.style);
    const voiceMode = ['instrumental', 'ai', 'myvoice', 'duet'].includes(opts.voiceMode) ? opts.voiceMode : 'ai';
    const seed = `${title}|${prompt}|${inf.style}|${bpm}|${key}|${scaleName}|${voiceMode}|${lyrics}`;

    return {
      prompt, style: inf.style, styleLabel: cfg.label, cfg, tags: inf.tags,
      scale: scaleName, scaleArr: scale, bpm, key, keyOffset, barDur, stepDur: barDur / 16,
      targetBars, sections, totalBars, duration,
      lyrics, autoLyrics: auto, title, voiceMode, prog: cfg.prog, seed,
    };
  }

  function medianMidi(notes) {
    const arr = notes.map((n) => n.midi).sort((a, b) => a - b);
    return arr.length ? arr[Math.floor(arr.length / 2)] : 64;
  }

  function normalizeBuffer(buf, target = 0.9) {
    let peak = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    }
    if (peak < 1e-4) return;
    const g = target / peak;
    if (g > 0.96 && g < 1.04) return;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] *= g;
    }
  }

  /* =====================================================
     Render offline de la canción completa
     ===================================================== */
  async function renderSong(prep, profile, onProgress) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) throw new Error('Tu navegador no permite renderizar audio offline.');
    const report = (p, label) => { if (onProgress) onProgress(p, label); };
    const needVoice = prep.voiceMode === 'myvoice' || prep.voiceMode === 'duet';
    if (needVoice && (!profile || !profile.data || !profile.f0)) {
      throw new Error('Elige o graba un perfil de "Mi voz" para este modo.');
    }
    report(0.12, 'Montando pistas…');
    await tick();

    const { cfg, bpm, barDur, stepDur, keyOffset, scaleArr, prog, sections, duration, seed } = prep;
    const length = Math.ceil(duration * SR);
    const oc = new OAC(2, length, SR);

    // Cadena master: bus → compresor → ganancia → destino, con fundidos
    const master = oc.createGain();
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(1, Math.min(0.05, duration * 0.03));
    master.gain.setValueAtTime(1, Math.max(0.1, duration - 1.6));
    master.gain.linearRampToValueAtTime(0.0001, duration - 0.02);
    const comp = oc.createDynamicsCompressor();
    comp.threshold.value = -15; comp.knee.value = 18; comp.ratio.value = 3.2;
    comp.attack.value = 0.005; comp.release.value = 0.18;
    const outGain = oc.createGain();
    outGain.gain.value = 0.92;
    master.connect(comp).connect(outGain).connect(oc.destination);

    // Envíos: reverb por convolución + delay ping-pong sencillo
    const verb = oc.createConvolver();
    verb.buffer = impulse(oc, 2.6, 2.8);
    const verbGain = oc.createGain(); verbGain.gain.value = 0.5;
    verb.connect(verbGain).connect(master);
    const verbIn = oc.createGain(); verbIn.gain.value = 1; verbIn.connect(verb);
    const delay = oc.createDelay(2);
    delay.delayTime.value = Math.min(1.4, stepDur * 3);
    const fb = oc.createGain(); fb.gain.value = 0.28;
    const delayWet = oc.createGain(); delayWet.gain.value = 0.24;
    const delayIn = oc.createGain();
    delayIn.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(delayWet).connect(master);

    // Arreglo instrumental
    arrange(oc, { cfg, barDur, stepDur, keyOffset, scale: scaleArr, prog, sections, master, verbIn, seed });

    // Lead: melodía en intro/outro (o en toda la canción si es instrumental)
    const leadNotes = generateLeadNotes(sections, {
      barDur, keyOffset, scale: scaleArr, prog, seed, drums: cfg.drums,
      mode: prep.voiceMode === 'instrumental' ? 'all' : 'intro',
    });
    const leadBus = oc.createGain(); leadBus.gain.value = 0.85;
    leadBus.connect(master); leadBus.connect(verbIn); leadBus.connect(delayIn);
    leadNotes.forEach((n) => scheduleLead(oc, leadBus, n.t, mf(n.midi), n.dur, cfg, 1, verbIn));

    // Voz
    const voxNotes = prep.voiceMode === 'instrumental' ? [] : generateVocalNotes(sections, {
      bpm, barDur, keyOffset, scale: scaleArr, prog, seed,
    });
    let voiceTranspose = 0;
    if (prep.voiceMode === 'ai' || prep.voiceMode === 'duet') {
      report(0.3, 'Sintetizando voz IA…');
      await tick();
      const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140;
      hp.connect(master);
      const layer = renderFormantLayer(voxNotes, { seconds: duration, gain: 0.58, rng: makeRng(`${seed}:vox`) });
      const vbuf = oc.createBuffer(1, layer.length, SR);
      vbuf.getChannelData(0).set(layer);
      const vsrc = oc.createBufferSource(); vsrc.buffer = vbuf;
      const vg = oc.createGain(); vg.gain.value = 1;
      vsrc.connect(vg);
      vg.connect(hp); vg.connect(verbIn); vg.connect(delayIn);
      vsrc.start(0);
      // coro: segunda voz una tercera menor abajo en coros y puente
      const harm = voxNotes.filter((n) => n.type === 'chorus' || n.type === 'bridge');
      if (harm.length) {
        const hl = renderFormantLayer(harm, { seconds: duration, gain: 0.36, transpose: -3, rng: makeRng(`${seed}:harm`), vibratoRate: 5.4 });
        const hbuf = oc.createBuffer(1, hl.length, SR);
        hbuf.getChannelData(0).set(hl);
        const hsrc = oc.createBufferSource(); hsrc.buffer = hbuf;
        const hg = oc.createGain(); hg.gain.value = 1;
        const pan = oc.createStereoPanner ? oc.createStereoPanner() : null;
        hsrc.connect(hg);
        if (pan) { pan.pan.value = 0.35; hg.connect(pan); pan.connect(hp); pan.connect(verbIn); }
        else { hg.connect(hp); hg.connect(verbIn); }
        hsrc.start(0);
      }
    }
    if (needVoice) {
      report(0.42, 'Haciendo cantar tu voz…');
      await tick();
      voiceTranspose = U.clamp(Math.round(12 * Math.log2(profile.f0 / mf(medianMidi(voxNotes)))), -12, 12);
      const layer = renderVoiceLayer(voxNotes, profile, {
        transpose: voiceTranspose,
        gain: prep.voiceMode === 'duet' ? 0.52 : 0.8,
        seconds: duration,
        rng: makeRng(`${seed}:myvoice`),
        maxOut: 2.2,
      });
      const vbuf = oc.createBuffer(1, layer.length, SR);
      vbuf.getChannelData(0).set(layer);
      const src = oc.createBufferSource(); src.buffer = vbuf;
      const vg = oc.createGain(); vg.gain.value = 1;
      const vhp = oc.createBiquadFilter(); vhp.type = 'highpass'; vhp.frequency.value = 95;
      src.connect(vhp).connect(vg).connect(master);
      vg.connect(verbIn); vg.connect(delayIn);
      src.start(0);
    }

    report(0.62, 'Renderizando mezcla…');
    await tick();
    const rendered = await oc.startRendering();
    normalizeBuffer(rendered, 0.9);
    report(0.9, 'Mezcla lista');
    return { buffer: rendered, voiceTranspose, voxNotes };
  }

  /* =====================================================
     Perfiles de voz, biblioteca de canciones (IndexedDB)
     ===================================================== */
  let songsDb = null, voicesDb = null;
  const songs = () => songsDb || (songsDb = new U.DB('aura-studio-songs', 'songs'));
  const voices = () => voicesDb || (voicesDb = new U.DB('aura-studio-voices', 'voices'));

  async function saveSong(song) { await songs().put(song); return song; }
  async function listSongs() {
    const all = await songs().all();
    return (all || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async function deleteSong(id) { await songs().del(id); }

  async function addVoiceProfile(name, buffer) {
    const an = analyzeVoice(buffer);
    if (!an.ok) throw new Error('No se detectó voz en el audio. Prueba con una grabación más clara y sin música de fondo.');
    const maxLen = 30 * SR;
    const data = an.data.length > maxLen ? an.data.slice(0, maxLen) : an.data;
    const profile = {
      id: U.uid('voice'),
      name: String(name || '').trim().slice(0, 40) || 'Mi voz',
      f0: Math.round(an.f0 * 10) / 10,
      duration: data.length / SR,
      sr: SR,
      data,
      activeStarts: an.activeStarts,
      activeRatio: an.activeRatio,
      rms: an.rms,
      createdAt: Date.now(),
    };
    await voices().put(profile);
    return profile;
  }
  async function listVoiceProfiles() {
    const all = await voices().all();
    return (all || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async function deleteVoiceProfile(id) { await voices().del(id); }

  /** Crea una canción completa: prepara, renderiza, genera portada y guarda en la biblioteca. */
  async function cook(opts = {}, hooks = {}) {
    const report = (p, label) => { if (hooks.onProgress) hooks.onProgress(p, label); };
    report(0.05, 'Escribiendo letra y arreglos…');
    await tick();
    const prep = prepare(opts);
    const { buffer, voiceTranspose } = await renderSong(prep, opts.voiceProfile, hooks.onProgress);
    report(0.93, 'Creando portada…');
    await tick();
    const cover = makeCover(prep.seed, prep.style, prep.title);
    const wav = U.audioBufferToWav(buffer, 16);
    const peaks = U.computePeaks(buffer, 180);
    const song = {
      id: U.uid('song'),
      title: prep.title,
      prompt: prep.prompt,
      lyrics: prep.lyrics,
      autoLyrics: prep.autoLyrics,
      style: prep.style,
      styleLabel: prep.styleLabel,
      bpm: prep.bpm,
      key: prep.key,
      scale: prep.scale,
      bars: prep.totalBars,
      duration: Math.round(buffer.duration * 100) / 100,
      voiceMode: prep.voiceMode,
      voiceName: opts.voiceProfile ? (opts.voiceProfile.name || 'Mi voz') : '',
      voiceTranspose,
      cover,
      peaks: Array.from(peaks),
      wav,
      createdAt: Date.now(),
    };
    let saved = true;
    try {
      await saveSong(song);
    } catch (err) {
      saved = false;
      song.saveError = err && err.name === 'QuotaExceededError'
        ? 'Sin espacio en el navegador: la canción no se guardó en la biblioteca.'
        : 'No se pudo guardar en la biblioteca de este navegador.';
    }
    song.persisted = saved;
    report(1, '¡Listo!');
    return song;
  }

  return { STYLES, SCALES, NOTE, SR, inferFromPrompt, parseLyrics, syllabifyLine, syllabifyWord, autoLyrics, suggestedTitle, themeFromPrompt, buildPlan, ensureBlocks, makeRng, hashStr, mf,
    generateVocalNotes, generateLeadNotes, scheduleFormantVoice, renderFormantLayer, analyzeVoice, renderVoiceLayer, degMidi, chordMidis,
    makeCover, prepare, renderSong, cook, fitPlan, saveSong, listSongs, deleteSong,
    addVoiceProfile, listVoiceProfiles, deleteVoiceProfile };
})();
