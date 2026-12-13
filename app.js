/* BonMot – Karteikarten mit Spaced Repetition (SM-2-Variante) + Formen-Training
 * Daten: words.js (globale LESSONS und WORDS), Fortschritt: localStorage
 */
(() => {
  "use strict";

  // IDs der ersten Testversion (Fortschritt war dort per laufender Nummer gespeichert)
  const LEGACY_IDS = ["v:être","n:temps","o:et","a:grand","v:avoir","n:homme","o:ou","a:petit","v:faire","n:femme","o:mais","a:bon","v:dire","n:jour","o:ne … pas","a:nouveau","v:aller","n:année","o:à","a:vieux","v:voir","n:chose","o:de","a:beau","v:savoir","n:vie","o:dans","a:jeune","v:pouvoir","n:monde","o:avec","a:autre","v:vouloir","n:main","o:pour","a:même","v:venir","n:enfant","o:sur","a:seul","v:prendre","n:fois","o:très","a:premier","v:devoir","n:maison","o:bien","a:dernier","v:parler","n:pays","o:aussi","a:long","v:mettre","n:ville","o:toujours","a:heureux","v:donner","n:travail","o:déjà","v:trouver","n:mot","o:ici","v:passer","n:père","v:aimer","n:mère","v:croire","n:ami","v:penser","n:eau","v:partir","n:nuit","v:comprendre","n:tête","v:connaître","n:œil","v:attendre","n:porte","v:vivre","n:voiture","v:manger","n:livre","v:finir","n:école","v:écrire","n:argent","v:lire","n:heure","v:sortir","n:moment","v:arriver","n:famille","v:rester","n:pain","v:demander","n:soir","n:matin","n:nom","n:cœur","n:question"];

  const STORE_KEY = "vocabulaire.v1";
  const DAY = 24 * 60 * 60 * 1000;
  const MIN_EASE = 1.3;
  const AGAIN_GAP = 3; // "Gar nicht": Karte kommt nach 3 anderen Karten erneut
  const MIXED_ROUND = 20; // Aufgaben pro Formen-Training

  const TYPE_LABEL = {
    verb: "Verb", noun: "Nomen", adj: "Adjektiv", adverb: "Adverb", prep: "Präposition", conj: "Konjunktion",
    pron: "Pronomen", det: "Begleiter", num: "Zahl", expr: "Ausdruck",
  };
  const BUILTIN_COUNT = WORDS.length;
  const byId = new Map(WORDS.map((w) => [w.id, w]));
  const lessonById = new Map(LESSONS.map((l) => [l.id, l]));
  const CUSTOM_THEME = "Eigene Wörter";
  // Themen: Teil-Lektionen (z. B. "Essen & Trinken 1/2") zu einem Thema zusammengefasst
  const themeOf = (w) => (w.custom ? CUSTOM_THEME : (lessonById.get(w.lesson)?.title || "").replace(/ \d+$/, ""));
  const hasForms = (w) => Array.isArray(w.forms) && w.forms.length > 1 && w.type !== "adverb";

  function dayKey(t = Date.now()) {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // ------------------------------------------------------------ Speicher
  const defaults = () => ({
    settings: {
      dir: "de-fr", mode: "cards", showGender: true, newPerDay: 20, learnedStreak: 3,
      dailyGoal: 30, method: "card", autoSpeak: false, speechRate: 0.9, trainType: "forms",
    },
    cards: {}, // id -> Kartenzustand (ein gemeinsamer Fortschritt für beide Lernrichtungen)
    daily: {}, // "YYYY-MM-DD" -> Anzahl neu eingeführter Karten
    mixed: { right: 0, almost: 0, wrong: 0, last: null }, // Formen-Training, unabhängig von den Karten
    train: { conj: { right: 0, almost: 0, wrong: 0, last: null }, cloze: { right: 0, almost: 0, wrong: 0, last: null }, choice: { right: 0, almost: 0, wrong: 0, last: null } },
    history: {}, // "YYYY-MM-DD" -> Anzahl bewerteter Karten/Aufgaben (für Serie, Tagesziel, Kalender)
    custom: [], // eigene Wörter
    favs: {}, // id -> true (Favoriten)
    lastBackup: null,
  });

  // Früher getrennt nach Lernrichtung: zusammenführen, pro Wort gilt der weiter fortgeschrittene Stand
  const better = (a, b) => (!a ? b : !b ? a : (b.reps || 0) > (a.reps || 0) || ((b.reps || 0) === (a.reps || 0) && (b.last || 0) > (a.last || 0)) ? b : a);
  function flattenCards(cards) {
    if (!cards) return {};
    if (!cards["de-fr"] && !cards["fr-de"]) return { ...cards };
    const out = {};
    for (const dir of ["de-fr", "fr-de"]) for (const [id, c] of Object.entries(cards[dir] || {})) out[id] = better(out[id], c);
    return out;
  }
  function flattenDaily(daily) {
    if (!daily) return {};
    if (!daily["de-fr"] && !daily["fr-de"]) return { ...daily };
    const out = {};
    for (const dir of ["de-fr", "fr-de"]) for (const [k, v] of Object.entries(daily[dir] || {})) out[k] = Math.max(out[k] || 0, v);
    return out;
  }

  function load() {
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(STORE_KEY));
    } catch (e) {
      raw = null;
    }
    const d = defaults();
    if (!raw) return d;
    return {
      settings: { ...d.settings, ...raw.settings },
      cards: flattenCards(raw.cards),
      daily: flattenDaily(raw.daily),
      mixed: { ...d.mixed, ...raw.mixed },
      train: { conj: { ...d.train.conj, ...(raw.train || {}).conj }, cloze: { ...d.train.cloze, ...(raw.train || {}).cloze }, choice: { ...d.train.choice, ...(raw.train || {}).choice } },
      history: { ...(raw.history || {}) },
      custom: Array.isArray(raw.custom) ? raw.custom : [],
      favs: raw.favs && typeof raw.favs === "object" ? { ...raw.favs } : {},
      lastBackup: raw.lastBackup || null,
    };
  }
  let state = load();
  const save = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      /* Speicher nicht verfügbar */
    }
  };

  // Migration: laufende Nummern (erste Testversion) -> stabile IDs
  (function migrate() {
    let changed = false;
    {
      const cards = state.cards;
      for (const k of Object.keys(cards)) {
        if (/^\d+$/.test(k)) {
          const id = LEGACY_IDS[Number(k) - 1];
          if (id && !cards[id]) cards[id] = cards[k];
          delete cards[k];
          changed = true;
        }
      }
    }
    // Verlauf für Serie/Kalender aus vorhandenen Karten nachtragen (ungefähr: letzter Lerntag je Karte)
    if (!Object.keys(state.history).length) {
      for (const c of Object.values(state.cards)) {
        if (!c.last) continue;
        const k = dayKey(c.last);
        state.history[k] = (state.history[k] || 0) + 1;
        changed = true;
      }
    }
    // Tipp-Schalter -> Lernmethode; Mixed ist kein eigener Modus mehr
    if ("typing" in state.settings) {
      delete state.settings.typing;
      changed = true;
    }
    if (state.settings.mode === "mixed") {
      state.settings.mode = "cards";
      changed = true;
    }
    if (state.settings.method === "type") {
      state.settings.method = "card";
      changed = true;
    }
    for (const k of ["order", "lesson", "mixedFilter"]) {
      if (k in state.settings) {
        delete state.settings[k]; // Lektionen gibt es nicht mehr
        changed = true;
      }
    }
    if (changed) save();
  })();

  // ------------------------------------------------------------ Eigene Wörter
  const elide = (s) => /^[aeiouyàâäéèêëîïôöûüœh]/i.test(s);
  function customToWord(c) {
    const w = { id: c.id, fr: c.fr, de: c.de, type: c.type, custom: true, fpm: 0 };
    if (c.exFr) w.ex = [c.exFr, c.exDe || ""];
    if (c.type === "noun") {
      w.gender = c.gender === "f" ? "f" : "m";
      w.article = elide(c.fr) ? "l'" : w.gender === "f" ? "la " : "le ";
    }
    return w;
  }
  function syncCustom() {
    // eingebaute Wörter behalten, eigene neu anhängen
    WORDS.length = BUILTIN_COUNT;
    for (const id of [...byId.keys()]) if (id.startsWith("c:")) byId.delete(id);
    for (const c of state.custom) {
      const w = customToWord(c);
      WORDS.push(w);
      byId.set(w.id, w);
    }
  }
  syncCustom();

  // ------------------------------------------------------------ Datum
  const startOfDay = (t = Date.now()) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const todayKey = () => dayKey();
  const endOfToday = () => startOfDay() + DAY - 1;

  // ------------------------------------------------------------ Scheduling (SM-2-Variante wie Anki)
  //  neu          – Karte noch nie bewertet
  //  Lernphase    – interval 0 (nach "Gar nicht" oder "Nicht ganz"), kommt in der Sitzung wieder
  //  Wiederholung – interval >= 1 Tag
  // Regel: "Wusste ich" gibt immer einen längeren Abstand als "Nicht ganz".
  const HARD_MIN = 10; // "Nicht ganz" bei neuer Karte / in der Lernphase: in ca. 10 Minuten nochmal
  const NEW_GOOD_DAYS = 3; // "Wusste ich" bei neuer Karte
  const LEARN_GOOD_DAYS = 1; // "Wusste ich" nach einem Fehler in der Lernphase
  const HARD_FACTOR = 1.2;
  const EASY_DAYS = 30; // "Sehr leicht": mindestens ein Monat
  const EASY_BONUS = 1.3;
  const newCardState = () => ({ reps: 0, streak: 0, ease: 2.5, interval: 0, due: 0, lapses: 0 });

  function schedule(card, rating, now = Date.now()) {
    const isNew = !card;
    const c = { ...(card || newCardState()) };
    const inReview = !isNew && c.interval >= 1;
    let minutes = 0;
    if (rating === "good") {
      if (isNew) c.interval = NEW_GOOD_DAYS;
      else if (!inReview) c.interval = LEARN_GOOD_DAYS;
      else c.interval = Math.max(c.interval + 1, Math.round(c.interval * c.ease));
      if (inReview) c.ease = Math.min(3.0, c.ease + 0.05);
      c.reps += 1;
      c.streak += 1;
    } else if (rating === "easy") {
      const goodIv = inReview ? Math.max(c.interval + 1, Math.round(c.interval * c.ease)) : 0;
      c.interval = Math.max(EASY_DAYS, Math.round(goodIv * EASY_BONUS));
      if (inReview) c.ease = Math.min(3.0, c.ease + 0.15);
      c.reps += 1;
      c.streak += 1;
    } else if (rating === "hard") {
      c.hards = (c.hards || 0) + 1;
      if (inReview) {
        c.interval = Math.max(1, Math.round(c.interval * HARD_FACTOR));
        c.ease = Math.max(MIN_EASE, c.ease - 0.15);
      } else {
        c.interval = 0;
        minutes = HARD_MIN;
      }
      c.streak = 0;
    } else {
      c.fails = (c.fails || 0) + 1;
      if (inReview) {
        c.lapses += 1;
        c.ease = Math.max(MIN_EASE, c.ease - 0.2);
      }
      c.interval = 0;
      c.streak = 0;
    }
    c.due = c.interval === 0 ? now + minutes * 60000 : startOfDay(now) + c.interval * DAY;
    c.last = now;
    c.minutes = minutes;
    return c;
  }

  const fmtInterval = (card, rating) => {
    const r = schedule(card, rating);
    const n = r.interval;
    if (n === 0) return r.minutes ? `${r.minutes} Min.` : "gleich nochmal";
    if (n === 1) return "1 Tag";
    if (n < 30) return `${n} Tage`;
    if (n < 365) return Math.round(n / 30) === 1 ? "1 Monat" : `${Math.round(n / 30)} Mon.`;
    return `${(n / 365).toFixed(1)} J.`;
  };

  // ------------------------------------------------------------ Statistik
  const isLearned = (c) => c && c.streak >= state.settings.learnedStreak;
  const knownOnce = (id) => (state.cards[id]?.reps || 0) >= 1;

  function stats(dir, words = WORDS) {
    const cards = state.cards;
    let learned = 0, learning = 0, due = 0;
    const end = endOfToday();
    for (const w of words) {
      const c = cards[w.id];
      if (!c) continue;
      if (isLearned(c)) learned++;
      else learning++;
      if (c.due <= end) due++;
    }
    return { learned, learning, fresh: words.length - learned - learning, due, total: words.length };
  }

  // Neue Karten nach Themen sortiert (Reihenfolge der Datendateien), innerhalb eines Themas nach Häufigkeit
  function newPool(dir) {
    const cards = state.cards;
    const fresh = WORDS.filter((w) => !cards[w.id]);
    return [...fresh.filter((w) => w.custom), ...fresh.filter((w) => !w.custom)]; // eigene Wörter zuerst
  }

  function newToday(dir) {
    const introduced = state.daily[todayKey()] || 0;
    return Math.min(newPool(dir).length, Math.max(0, state.settings.newPerDay - introduced));
  }

  // ------------------------------------------------------------ Sitzung (Karten)
  let session = null; // { queue: [id], current, revealed, reviewed }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildQueue(extraNew = 0) {
    const dir = state.settings.dir;
    const cards = state.cards;
    const end = endOfToday();
    // Wiederholungen immer global und gemischt
    const due = shuffle(WORDS.filter((w) => cards[w.id] && cards[w.id].due <= end).map((w) => w.id));
    const nNew = extraNew || newToday(dir);
    const fresh = newPool(dir).slice(0, nNew).map((w) => w.id);
    const queue = [];
    const step = fresh.length ? Math.max(1, Math.floor(due.length / fresh.length)) : 0;
    let di = 0;
    for (const id of fresh) {
      for (let k = 0; k < step && di < due.length; k++) queue.push(due[di++]);
      queue.push(id);
    }
    while (di < due.length) queue.push(due[di++]);
    return queue;
  }

  // Problemwörter: oft „Gar nicht“ (zählt voll) oder „Nicht ganz“ (zählt halb)
  const problemScore = (c) => (c ? (c.fails || 0) + 0.5 * (c.hards || 0) + (c.fails ? 0 : c.lapses || 0) : 0);
  function problemWords(dir = state.settings.dir) {
    const cards = state.cards;
    return WORDS.filter((w) => problemScore(cards[w.id]) >= 2)
      .sort((a, b) => problemScore(cards[b.id]) - problemScore(cards[a.id]));
  }
  const favWords = () => WORDS.filter((w) => state.favs[w.id]);
  function startPractice(kind = "problems") {
    const ids = (kind === "favs" ? favWords() : problemWords().slice(0, 30)).map((w) => w.id);
    if (!ids.length) return;
    session = { queue: shuffle(ids), current: null, revealed: false, reviewed: 0, practice: kind, undo: [] };
    showView("learn", true);
    nextCard();
  }

  function startSession(extraNew = 0) {
    session = { queue: buildQueue(extraNew), current: null, revealed: false, reviewed: 0, undo: [] };
    showView("learn", true);
    nextCard();
  }

  // Lernmethode für eine Karte: neue Wörter immer als Karteikarte, FR→DE nur Karteikarte
  const METHOD_DESC = {
    card: "Aufdecken und selbst bewerten.",
    cloze: "Das Wort im Beispielsatz ergänzen, die App prüft und schlägt die Bewertung vor.",
    mix: "Bei jeder Karte zufällig Karteikarte oder Lückentext.",
  };
  function methodFor(w) {
    const dir = state.settings.dir;
    const isNew = !state.cards[w.id];
    let m = state.settings.method || "card";
    if (m === "type") m = "card"; // Tippen gibt es nicht mehr
    if (m === "mix") m = isNew || Math.random() < 0.5 ? "card" : "cloze"; // Gemischt: neue Wörter als Karteikarte
    if (m === "cloze" && !clozeMatch(w)) m = "card";
    return m;
  }

  function nextCard() {
    if (!session) return;
    session.current = session.queue.shift() ?? null;
    session.revealed = false;
    session.typed = null;
    session.cm = session.current == null ? "card" : methodFor(byId.get(session.current));
    renderCard();
  }

  function countActivity() {
    const k = todayKey();
    state.history[k] = (state.history[k] || 0) + 1;
  }

  function rate(rating) {
    if (!session || !session.revealed || session.current == null) return;
    const dir = state.settings.dir;
    const id = session.current;
    const k0 = todayKey();
    session.undo.push({
      id, card: state.cards[id] ? { ...state.cards[id] } : null, daily: state.daily[k0], hist: state.history[k0], day: k0,
      queue: [...session.queue], reviewed: session.reviewed, cm: session.cm, clozeTask: session.clozeTask,
    });
    if (session.undo.length > 30) session.undo.shift();
    if (session.practice) {
      // Extra-Runde: ändert keine Intervalle
      countActivity();
      save();
      session.reviewed++;
      if (rating === "again" || rating === "hard") session.queue.splice(Math.min(AGAIN_GAP, session.queue.length), 0, id);
      nextCard();
      return;
    }
    const prev = state.cards[id];
    if (!prev) {
      const k = todayKey();
      state.daily[k] = (state.daily[k] || 0) + 1;
    }
    const next = schedule(prev, rating);
    state.cards[id] = next;
    countActivity();
    save();
    session.reviewed++;
    if (rating === "again") session.queue.splice(Math.min(AGAIN_GAP, session.queue.length), 0, id);
    else if (next.interval === 0) session.queue.push(id); // "Nicht ganz" in der Lernphase: später nochmal
    nextCard();
  }

  // Zurück: letzte Bewertung zurücknehmen, Karte erscheint wieder verdeckt
  function undo() {
    if (!session || !session.undo || !session.undo.length) return;
    const u = session.undo.pop();
    if (!session.practice) {
      if (u.card) state.cards[u.id] = u.card;
      else delete state.cards[u.id];
      if (u.daily === undefined) delete state.daily[u.day];
      else state.daily[u.day] = u.daily;
    }
    if (u.hist === undefined) delete state.history[u.day];
    else state.history[u.day] = u.hist;
    save();
    session.queue = u.queue;
    session.reviewed = u.reviewed;
    session.current = u.id;
    session.revealed = false;
    session.typed = null;
    session.cm = u.cm;
    session.clozeTask = u.clozeTask;
    renderCard();
    toast("Bewertung zurückgenommen");
  }
  function toggleFav(id) {
    if (state.favs[id]) delete state.favs[id];
    else state.favs[id] = true;
    save();
    return !!state.favs[id];
  }

  // ------------------------------------------------------------ Darstellung: Bausteine
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FLAG = {
    de: '<svg class="flag" viewBox="0 0 5 3" aria-label="Deutsch"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#dd0000"/><rect y="2" width="5" height="1" fill="#ffce00"/></svg>',
    fr: '<svg class="flag" viewBox="0 0 3 2" aria-label="Französisch"><rect width="1" height="2" fill="#002654"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#ce1126"/></svg>',
  };
  const cell = (w, g, n) => (w.forms || []).find((c) => c.g === g && c.n === n && !c.variant);

  // ------------------------------------------------------------ Aussprache (Sprachausgabe des Browsers)
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  let frVoice = null;
  function pickVoice() {
    if (!synth) return;
    const vs = synth.getVoices().filter((v) => /^fr(-|_|$)/i.test(v.lang));
    frVoice = vs.find((v) => /fr[-_]FR/i.test(v.lang) && /google|premium|enhanced|natural|amélie|thomas/i.test(v.name))
      || vs.find((v) => /fr[-_]FR/i.test(v.lang)) || vs[0] || null;
  }
  if (synth) {
    pickVoice();
    synth.addEventListener?.("voiceschanged", pickVoice);
  }
  function speak(text) {
    if (!synth || !text) {
      toast("Sprachausgabe wird von diesem Browser nicht unterstützt");
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    if (frVoice) u.voice = frVoice;
    u.rate = Number(state.settings.speechRate) || 0.9;
    synth.speak(u);
  }
  // Text, der für ein Wort vorgelesen wird (mit Artikel bei Nomen)
  function sayText(w) {
    let t = w.fr;
    if (w.type === "noun") {
      const g = w.gender;
      if (g === "m" || g === "f") t = w.article + w.fr;
      else if (g === "mf") {
        const m = cell(w, "m", "sg"), f = cell(w, "f", "sg");
        t = `${withArt(m)}, ${withArt(f)}`;
      } else if (g === "mpl" || g === "fpl") t = "les " + w.fr;
    } else if (w.type === "adj") {
      const f = cell(w, "f", "sg");
      if (f && f.form !== w.fr) t = `${w.fr}, ${f.form}`;
    }
    return t.replace(/\s*\(.*?\)/g, "").replace(/…/g, " ").replace(/\//g, ", ").replace(/\s+/g, " ").trim();
  }
  const speakBtn = (text) => `<button type="button" class="speak" data-say="${esc(text)}" aria-label="Vorlesen" title="Vorlesen">🔊</button>`;
  const withArt = (c) => (c.art || "") + c.form;
  const artHTML = (art, g) => `<span class="article ${g}">${esc(art.trim())}</span>${art.endsWith("'") ? "" : " "}`;
  const gBadge = (g) => `<span class="gender ${g === "f" ? "f" : "m"}">${g === "e" ? "m/f" : g}</span>`;

  function frenchHTML(w) {
    const show = state.settings.showGender;
    if (w.type === "noun") {
      const g = w.gender;
      if (g === "m" || g === "f") {
        return show ? `${artHTML(w.article, g)}<span class="word">${esc(w.fr)}</span> ${gBadge(g)}` : `<span class="word">${esc(w.fr)}</span>`;
      }
      if (g === "mf") {
        const m = cell(w, "m", "sg"), f = cell(w, "f", "sg");
        if (!show) return `<span class="word">${esc(m.form)} / ${esc(f.form)}</span>`;
        return `${artHTML(m.art, "m")}<span class="word">${esc(m.form)}</span> / ${artHTML(f.art, "f")}<span class="word">${esc(f.form)}</span>`;
      }
      if (g === "e") {
        if (!show) return `<span class="word">${esc(w.fr)}</span>`;
        const m = cell(w, "m", "sg");
        const art = m.art === "l'" ? "l'" : "le/la ";
        return `<span class="article m">${esc(art.trim())}</span>${art.endsWith("'") ? "" : " "}<span class="word">${esc(w.fr)}</span> ${gBadge("e")}`;
      }
      // nur Plural
      return show ? `${artHTML("les ", g[0])}<span class="word">${esc(w.fr)}</span> ${gBadge(g[0])}<span class="muted small"> Pl.</span>` : `<span class="word">${esc(w.fr)}</span>`;
    }
    if (w.type === "adj") {
      const f = cell(w, "f", "sg");
      if (f && f.form !== w.fr) return `<span class="word">${esc(w.fr)}</span><span class="fem">, ${esc(f.form)}</span>`;
    }
    return `<span class="word">${esc(w.fr)}</span>`;
  }
  const germanHTML = (w) => `<span class="word">${esc(w.de)}</span>`;

  function extraHTML(w) {
    let h = "";
    if (w.type === "noun" && (w.gender === "m" || w.gender === "f")) {
      const pl = cell(w, w.gender, "pl");
      if (pl) {
        const same = pl.form === w.fr;
        h += `<div class="plural">Plural: <b>${esc(withArt(pl))}</b>${same ? ' <span class="muted">(unverändert)</span>' : ""}</div>`;
      }
    }
    if (w.ex) h += `<div class="example"><div class="ex-fr">${FLAG.fr} ${esc(w.ex[0])} ${speakBtn(w.ex[0])}</div><div class="ex-de muted">${FLAG.de} ${esc(w.ex[1])}</div></div>`;
    return h;
  }

  // "il/elle est allé(e)" -> "il est allé"; "(tu) va" -> "va"
  const conjSay = (f) => f.replace(/^\((tu|nous|vous)\)\s*/, "").replace(/\b(ils?)\/elles?\b/, "$1").replace(/\((e|s)\)/g, "");
  function conjHTML(w) {
    const c = w.conj;
    const head = `<p class="muted small">Hilfsverb: <b>${esc(c.aux)}</b> · Partizip: <b>${esc(c.pp)}</b></p>`;
    const tables = c.tenses
      .map((t) => `<div class="tense"><h4>${esc(t.name)}</h4><ul>${t.forms.map((f) => `<li>${esc(f)}${f.startsWith("–") ? "" : ` ${speakBtn(conjSay(f))}`}</li>`).join("")}</ul></div>`)
      .join("");
    return head + `<div class="tenses">${tables}</div>`;
  }

  // Formentabelle für Nomen / Adjektive / Begleiter (Abschnitt 5)
  function formsHTML(w, highlight) {
    const forms = w.forms || [];
    const gs = ["m", "f"].filter((g) => forms.some((c) => c.g === g));
    const ns = ["sg", "pl"].filter((n) => forms.some((c) => c.n === n));
    const isNoun = w.type === "noun";
    const txt = (c) => (isNoun ? withArt(c) : c.form);
    const hl = (g, n) => highlight && highlight.some((h) => h.g === g && h.n === n);
    const G = { m: "maskulin", f: "feminin" }, N = { sg: "Singular", pl: "Plural" };
    let rows = "";
    for (const g of gs) {
      rows += `<tr><th scope="row">${G[g]}</th>`;
      for (const n of ns) {
        const c = cell(w, g, n);
        rows += `<td class="${hl(g, n) ? "hl" : ""}">${c ? `${esc(txt(c))} ${speakBtn(txt(c))}` : "–"}</td>`;
      }
      rows += "</tr>";
    }
    const head = `<tr><th></th>${ns.map((n) => `<th scope="col">${N[n]}</th>`).join("")}</tr>`;
    // gleiche Formen kennzeichnen
    const notes = [];
    const get = (g, n) => cell(w, g, n)?.form;
    if (gs.length === 2) {
      const same = ns.filter((n) => get("m", n) && get("m", n) === get("f", n));
      if (same.length === ns.length) notes.push("m und f gleich");
      else same.forEach((n) => notes.push(`m und f im ${N[n]} gleich`));
    }
    if (ns.length === 2) {
      const same = gs.filter((g) => get(g, "sg") && get(g, "sg") === get(g, "pl"));
      if (same.length === gs.length && gs.length) notes.push("Singular und Plural gleich");
      else same.forEach((g) => notes.push(`Singular und Plural gleich (${g})`));
    }
    const variants = forms.filter((c) => c.variant).map((c) => c.form);
    if (variants.length && !w.formsNote) notes.push(`Sonderform: ${[...new Set(variants)].join(", ")}`);
    if (w.formsNote) notes.push(w.formsNote);
    return `<table class="forms-table">${head}${rows}</table>${notes.length ? `<p class="muted small forms-note">${notes.map(esc).join(" · ")}</p>` : ""}`;
  }

  // ------------------------------------------------------------ Karte rendern
  function renderCard() {
    const has = session && session.current != null;
    $("#undoBtn").classList.toggle("hidden", !(session && session.undo && session.undo.length));
    $("#flashcard").classList.toggle("hidden", !has);
    $("#doneBox").classList.toggle("hidden", has);
    $("#rateBar").classList.add("hidden");
    $("#conjBox").classList.add("hidden");
    $("#formsBox").classList.add("hidden");
    if (!has) {
      $("#sessionInfo").textContent = session && session.reviewed ? `${session.reviewed} Karten wiederholt` : "";
      $("#doneBox h2").textContent = session && session.practice ? (session.practice === "favs" ? "Favoriten geübt!" : "Extra-Runde geschafft!") : "Für heute geschafft!";
      $("#doneBox p").textContent = session && session.practice ? "Die Wiederholungs-Intervalle bleiben unverändert." : "Alle fälligen Karten sind wiederholt.";
      $("#moreNewBtn").classList.toggle("hidden", newPool(state.settings.dir).length === 0 || !!(session && session.practice));
      return;
    }
    const w = byId.get(session.current);
    const dir = state.settings.dir;
    const card = state.cards[w.id];
    $("#favBtn").textContent = state.favs[w.id] ? "★" : "☆";
    $("#favBtn").classList.toggle("on", !!state.favs[w.id]);
    $("#sessionInfo").textContent = session.practice
      ? `${session.practice === "favs" ? "Favoriten" : "Extra-Runde Problemwörter"} · ${session.queue.length + 1} übrig · ändert keine Intervalle`
      : `${session.queue.length + 1} übrig · ${card ? "Wiederholung" : "neu"} · ${themeOf(w)}`;
    $("#cardType").textContent = (TYPE_LABEL[w.type] || "") + (session.cm === "cloze" ? " · Lückentext" : session.cm === "type" ? " · Tippen" : "");
    const [fromLang, toLang] = dir === "de-fr" ? ["de", "fr"] : ["fr", "de"];
    $("#cardFlag").innerHTML = FLAG[fromLang];
    const say = speakBtn(sayText(w));
    $("#cardFront").innerHTML = session.cm === "cloze"
      ? (() => {
        const t = (session.clozeTask = session.clozeTask && session.clozeTask.w === w ? session.clozeTask : makeClozeTask(w));
        return `<span class="cloze">${esc(t.before)}<span class="gap">______</span>${esc(t.after)}</span><div class="cloze-hint muted">${FLAG.de} ${esc(w.ex[1])}</div><div class="cloze-word muted small">${esc(w.de)}${card ? "" : ` · neues Wort, beginnt mit „${esc(t.shown.slice(0, 1))}…“`}</div>`;
      })()
      : dir === "de-fr" ? germanHTML(w) : `${frenchHTML(w)} ${say}`;
    $("#flashcard").classList.toggle("is-cloze", session.cm === "cloze");
    $("#cardBack").innerHTML = `${FLAG[toLang]} ${dir === "de-fr" ? `${frenchHTML(w)} ${say}` : germanHTML(w)}`;
    const typing = typingActive();
    $("#typeForm").classList.toggle("hidden", !typing || session.revealed);
    $("#typeFeedback").classList.toggle("hidden", !session.typed);
    if (typing && !session.revealed) {
      $("#typeInput").placeholder = session.cm === "cloze" ? "Fehlendes Wort eintippen …" : "Auf Französisch eintippen …";
      $("#typeInput").value = "";
      $("#typeInput").className = "answer";
      $("#typeInput").disabled = false;
      setTimeout(() => $("#typeInput").focus({ preventScroll: true }), 0);
    }
    document.querySelectorAll("#rateBar .btn").forEach((b) => b.classList.toggle("suggest", !!session.typed && b.dataset.rate === session.typed.suggest));
    $("#cardBack").classList.toggle("hidden", !session.revealed);
    $("#cardExtra").innerHTML = extraHTML(w);
    $("#cardExtra").classList.toggle("hidden", !session.revealed || !$("#cardExtra").innerHTML);
    $("#revealHint").classList.toggle("hidden", session.revealed || typing);
    $("#flashcard").classList.toggle("revealed", session.revealed);
    if (session.revealed) {
      $("#ivAgain").textContent = fmtInterval(card, "again");
      $("#ivHard").textContent = fmtInterval(card, "hard");
      $("#ivGood").textContent = fmtInterval(card, "good");
      $("#ivEasy").textContent = fmtInterval(card, "easy");
      if (session.practice) {
        $("#ivAgain").textContent = "nochmal";
        $("#ivHard").textContent = "nochmal";
        $("#ivGood").textContent = "fertig";
        $("#ivEasy").textContent = "fertig";
      }
      $("#rateBar").classList.remove("hidden");
      if (w.type === "verb" && w.conj) {
        $("#conjContent").innerHTML = conjHTML(w);
        $("#conjBox").open = false;
        $("#conjBox").classList.remove("hidden");
      } else if (hasForms(w)) {
        $("#formsContent").innerHTML = formsHTML(w);
        $("#formsBox").open = false;
        $("#formsBox").classList.remove("hidden");
      }
    }
  }

  function reveal() {
    if (!session || session.current == null || session.revealed) return;
    session.revealed = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // Tasten 1–4 sofort nutzbar
    renderCard();
    if (state.settings.autoSpeak) speak(sayText(byId.get(session.current)));
  }

  // ------------------------------------------------------------ Tippmodus (Deutsch -> Französisch)
  const typingActive = () => !!session && (session.cm === "type" || session.cm === "cloze");
  const looseNorm = (s) => normalize(s.replace(/[.!?¿¡…,;:«»"]/g, " "));
  // akzeptierte Antworten für ein Wort; die erste wird als Lösung angezeigt
  function typedAccept(w) {
    const clean = (s) => s.replace(/\s*\(.*?\)/g, "").trim();
    if (w.type === "noun") {
      const g = w.gender;
      if (g === "m" || g === "f") return { accept: [w.article + w.fr], bare: [w.fr] };
      if (g === "mf") {
        const m = cell(w, "m", "sg"), f = cell(w, "f", "sg");
        return { accept: [withArt(m), withArt(f)], bare: [m.form, f.form] };
      }
      if (g === "e") {
        const arts = elide(w.fr) ? ["l'"] : ["le ", "la "];
        return { accept: arts.map((a) => a + w.fr), bare: [w.fr] };
      }
      return { accept: ["les " + w.fr], bare: [w.fr] };
    }
    if (w.type === "adj") {
      const f = cell(w, "f", "sg");
      return { accept: [w.fr, ...(f ? [f.form, `${w.fr}, ${f.form}`] : [])], bare: [] };
    }
    const parts = clean(w.fr).split(/\s*\/\s*/);
    const variants = [clean(w.fr), ...parts, clean(w.fr).replace(/…/g, " ")];
    return { accept: variants, bare: [] };
  }

  function gradeTyped(w, raw) {
    const { accept, bare } = typedAccept(w);
    const typed = looseNorm(raw);
    const shown = accept[0];
    if (accept.some((a) => looseNorm(a) === typed)) return { result: "right", suggest: "good", msg: `✓ Richtig: <b>${esc(shown)}</b>` };
    if (accept.some((a) => stripAccents(looseNorm(a)) === stripAccents(typed))) {
      return { result: "almost", suggest: "hard", msg: `≈ Fast richtig – Akzent prüfen: <b>${diffHTML(shown, raw)}</b>` };
    }
    if (bare.some((b) => stripAccents(looseNorm(b)) === stripAccents(typed))) {
      return { result: "almost", suggest: "hard", msg: `≈ Fast richtig – der Artikel fehlt: <b>${esc(shown)}</b>` };
    }
    // falscher Artikel (le statt la), Wort richtig
    if (w.type === "noun" && bare.some((b) => stripAccents(typed).endsWith(stripAccents(looseNorm(b))))) {
      return { result: "almost", suggest: "hard", msg: `≈ Wort richtig, aber falscher Artikel: <b>${esc(shown)}</b>` };
    }
    return { result: "wrong", suggest: "again", msg: `✗ Richtig wäre: <b>${esc(shown)}</b>` };
  }

  function checkTyped(e) {
    e.preventDefault();
    if (!session || session.current == null || session.revealed) return;
    const raw = $("#typeInput").value;
    if (!raw.trim()) {
      reveal(); // leer abschicken = aufdecken
      return;
    }
    const w = byId.get(session.current);
    let g;
    if (session.cm === "cloze") {
      const r = gradeAnswer(session.clozeTask || makeClozeTask(w), raw);
      g = { ...r, suggest: r.result === "right" ? "good" : r.result === "almost" ? "hard" : "again" };
    } else g = gradeTyped(w, raw);
    session.typed = g;
    const fb = $("#typeFeedback");
    fb.className = `feedback ${g.result === "right" ? "ok" : g.result === "almost" ? "almost" : "bad"}`;
    fb.innerHTML = `${g.msg}<div class="muted small fb-typed">Deine Eingabe: ${esc(raw)} · Enter übernimmt den markierten Button</div>`;
    reveal();
  }

  function setBar(el, s) {
    const segs = el.querySelectorAll(".seg");
    const pct = (n) => (s.total ? (n / s.total) * 100 : 0) + "%";
    segs[0].style.width = pct(s.learned);
    segs[1].style.width = pct(s.learning);
    segs[2].style.width = pct(s.fresh);
  }

  const DIR_NAME = { "de-fr": "Deutsch → Französisch", "fr-de": "Französisch → Deutsch" };

  // ------------------------------------------------------------ Übersicht
  function renderOverview() {
    const dir = state.settings.dir;
    const s = stats(dir);
    const nNew = newToday(dir);
    $("#dueCount").textContent = s.due;
    $("#newCount").textContent = nNew;
    $("#cLearned").textContent = s.learned;
    $("#cLearning").textContent = s.learning;
    $("#cNew").textContent = s.fresh;
    $("#dirLabel").textContent = "";
    document.querySelectorAll(".streakN").forEach((e) => (e.textContent = state.settings.learnedStreak));
    setBar($("#progressBar"), s);
    const next = newPool(dir)[0];
    $("#newSource").textContent = next ? `Neue Wörter nach Themen · aktuell: ${themeOf(next)}` : "Alle Wörter sind eingeführt";
    renderStreak();
    renderProblems();
    renderFavPanel();
    renderExtraPanel();
    const m = state.settings.method || "card";

    document.querySelectorAll("#methodSel button").forEach((b) => b.classList.toggle("active", b.dataset.m === m));
    $("#methodDesc").textContent = METHOD_DESC[m] + (m === "mix" ? " Neue Wörter kommen zuerst als Karteikarte." : m === "cloze" ? " Bei neuen Wörtern hilft dir der Anfangsbuchstabe." : "");
    const nothing = s.due + nNew === 0;
    $("#startBtn").textContent = nothing ? "Nichts fällig – trotzdem neue Karten lernen" : `Lernen starten (${s.due + nNew})`;
  }

  // ------------------------------------------------------------ Serie, Tagesziel, Kalender
  function streakInfo() {
    const h = state.history;
    let n = 0;
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    const todayDone = (h[dayKey(d)] || 0) > 0;
    if (!todayDone) d.setDate(d.getDate() - 1); // heute noch nicht gelernt: Serie zählt bis gestern
    while ((h[dayKey(d)] || 0) > 0) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    let best = 0, run = 0;
    const keys = Object.keys(h).filter((k) => h[k] > 0).sort();
    let prev = null;
    for (const k of keys) {
      const t = new Date(k + "T12:00:00").getTime();
      run = prev && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = t;
    }
    return { n, todayDone, best };
  }

  function renderStreak() {
    const goal = state.settings.dailyGoal;
    const done = state.history[todayKey()] || 0;
    $("#goalDone").textContent = done;
    $("#goalTarget").textContent = goal;
    $("#goalBar").style.width = Math.min(100, (done / goal) * 100) + "%";
    const days = Object.values(state.history).filter((v) => v > 0).length;
    $("#goalNote").textContent = done >= goal ? "Tagesziel erreicht 🎉" : `Noch ${goal - done} bis zum Tagesziel · ${days} ${days === 1 ? "Lerntag" : "Lerntage"} insgesamt`;
    // Kalender: letzte 18 Wochen, Spalten = Wochen (Mo–So)
    const WEEKS = 18;
    const end = new Date();
    end.setHours(12, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - ((end.getDay() + 6) % 7) - (WEEKS - 1) * 7);
    let html = "";
    const months = [];
    for (let i = 0; i < WEEKS * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const k = dayKey(d);
      if (d.getDate() === 1 || i === 0) months.push({ col: Math.floor(i / 7), name: d.toLocaleDateString("de-DE", { month: "short" }) });
      if (d > end) {
        html += `<i class="hm future"></i>`;
        continue;
      }
      const c = state.history[k] || 0;
      const lvl = c === 0 ? 0 : c < goal * 0.34 ? 1 : c < goal * 0.67 ? 2 : c < goal ? 3 : 4;
      const label = `${d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" })}: ${c} Karten`;
      html += `<i class="hm l${lvl}${c >= goal ? " goal-hit" : ""}${k === todayKey() ? " today" : ""}" title="${label}"></i>`;
    }
    const mrow = months.filter((m, i, a) => !i || m.col - a[i - 1].col >= 3)
      .map((m) => `<span style="grid-column:${m.col + 1}">${esc(m.name)}</span>`).join("");
    $("#heatmap").innerHTML = `<div class="hm-months" style="--weeks:${WEEKS}">${mrow}</div><div class="hm-grid" style="--weeks:${WEEKS}">${html}</div>`;
  }

  function renderFavPanel() {
    const n = favWords().length;
    $("#favLabel").textContent = n ? `· ${n}` : "";
    $("#favInfo").textContent = n
      ? "Deine markierten Wörter. Die Übungsrunde ändert keine Intervalle."
      : "Noch keine. Tippe beim Lernen oder in der Wortliste auf den Stern ☆, um ein Wort zu merken.";
    $("#favBtnPractice").classList.toggle("hidden", !n);
    $("#favBtnPractice").textContent = `Favoriten üben (${n})`;
  }

  function renderProblems() {
    const dir = state.settings.dir;
    const list = problemWords(dir);
    $("#problemLabel").textContent = list.length ? `· ${list.length}` : "";
    $("#problemInfo").textContent = list.length
      ? "Wörter, die du oft vergisst. Die Extra-Runde übt sie zusätzlich und ändert keine Intervalle."
      : "Noch keine. Hier erscheinen Wörter, bei denen du öfter „Gar nicht“ oder „Nicht ganz“ drückst.";
    $("#problemList").innerHTML = list.slice(0, 8).map((w) => {
      const c = state.cards[w.id];
      return `<li><span class="pw-fr">${frenchHTML(w)}</span><span class="muted small pw-de">${esc(w.de)}</span><span class="pw-n" title="Gar nicht / Nicht ganz">${c.fails || 0}× ✗ · ${c.hards || 0}× ≈</span></li>`;
    }).join("") + (list.length > 8 ? `<li class="muted small">… und ${list.length - 8} weitere</li>` : "");
    $("#problemBtn").classList.toggle("hidden", !list.length);
    $("#problemBtn").textContent = `Extra-Runde (${Math.min(30, list.length)} Wörter)`;
  }

  // ------------------------------------------------------------ Wortliste
  let listLimit = 60;
  let favOnly = false;
  function renderList() {
    const q = $("#searchInput").value.trim().toLowerCase();
    const dir = state.settings.dir;
    const ordered = [...WORDS.filter((w) => w.custom), ...WORDS.filter((w) => !w.custom)].filter((w) => !favOnly || state.favs[w.id]);
    const all = ordered.filter((w) => !q || w.fr.toLowerCase().includes(q) || w.de.toLowerCase().includes(q));
    const items = all.slice(0, listLimit);
    $("#listInfo").textContent = `${all.length} Wörter${all.length > items.length ? ` · ${items.length} angezeigt` : ""}`;
    let lastTheme = "";
    $("#wordList").innerHTML = items.map((w) => {
      const th = themeOf(w);
      const head = !q && th !== lastTheme ? `<li class="theme-head">${esc(th)}</li>` : "";
      lastTheme = th;
      const c = state.cards[w.id];
      const st = !c ? "new" : isLearned(c) ? "learned" : "learning";
      const more = w.type === "verb" ? `<details class="conj inline" data-kind="conj" data-id="${esc(w.id)}"><summary>Konjugation</summary></details>`
        : hasForms(w) ? `<details class="conj inline" data-kind="forms" data-id="${esc(w.id)}"><summary>Formen</summary></details>` : "";
      const ex = w.ex ? `<div class="wl-ex small">${esc(w.ex[0])} <span class="muted">– ${esc(w.ex[1])}</span></div>` : "";
      const del = w.custom ? `<button class="btn small-btn danger-text" data-del="${esc(w.id)}">Löschen</button>` : "";
      const star = `<button class="fav-btn small${state.favs[w.id] ? " on" : ""}" data-fav="${esc(w.id)}" aria-label="Favorit">${state.favs[w.id] ? "★" : "☆"}</button>`;
      return `${head}<li><i class="dot ${st}"></i>${star}<div class="wl-main"><div class="wl-fr">${frenchHTML(w)} ${speakBtn(sayText(w))}</div><div class="wl-de muted">${esc(w.de)}</div>${ex}${more}${del}</div><span class="tag">${esc(TYPE_LABEL[w.type] || "")}</span></li>`;
    }).join("") + (all.length > items.length ? `<li class="more"><button class="btn wide" id="listMore">Mehr anzeigen</button></li>` : "");
  }

  function renderSettings() {
    $("#newPerDay").value = state.settings.newPerDay;
    $("#learnedStreak").value = state.settings.learnedStreak;
    $("#dailyGoal").value = state.settings.dailyGoal;
    $("#autoSpeak").checked = state.settings.autoSpeak;
    $("#speechRate").value = String(state.settings.speechRate);
    $("#voiceInfo").textContent = !synth ? "Dieser Browser hat keine Sprachausgabe." : frVoice ? `Stimme: ${frVoice.name}` : "Keine französische Stimme gefunden – ggf. in den Systemeinstellungen eine französische Stimme installieren.";
    $("#lastBackup").textContent = state.lastBackup ? `Letzter Export: ${new Date(state.lastBackup).toLocaleDateString("de-DE")}` : "Noch kein Export.";
    const hosted = location.protocol === "https:";
    $("#installInfo").innerHTML = hosted
      ? "Öffne diese Seite am Handy im Browser und wähle <b>Zum Home-Bildschirm</b> (iPhone: Teilen-Menü in Safari, Android: Chrome-Menü ⋮ → <b>App installieren</b>). Die App funktioniert danach auch offline. Den Fortschritt überträgst du mit Export/Import unten."
      : "Die App läuft gerade als lokale Datei. Für das Handy muss sie unter einer Webadresse liegen (z. B. GitHub Pages, siehe README). Dann kannst du sie zum Home-Bildschirm hinzufügen und offline nutzen. Den Fortschritt überträgst du mit Export/Import unten.";
    const own = WORDS.length - BUILTIN_COUNT;
    $("#versionInfo").textContent = `${BUILTIN_COUNT} Wörter in ${new Set(WORDS.slice(0, BUILTIN_COUNT).map(themeOf)).size} Themen${own ? ` + ${own} eigene` : ""} · Häufigkeiten: Lexique 3.83`;
  }

  function renderChrome() {
    const mode = state.settings.dir;
    document.querySelectorAll("#modeToggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    $("#genderToggle").checked = state.settings.showGender;

  }

  let currentView = "overview";
  function showView(name, keepSession = false) {
    currentView = name;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
    if (name === "overview") renderOverview();
    if (name === "list") renderList();
    if (name === "settings") renderSettings();
    if (name === "learn") {
      const mixed = state.settings.mode === "mixed";
      $("#cardsBox").classList.toggle("hidden", mixed);
      $("#mixedBox").classList.toggle("hidden", !mixed);
      if (mixed) {
        if (!mx) startMixed();
        else renderMixed();
      } else if (!session || !keepSession) {
        if (!session) startSession();
        else renderCard();
      } else renderCard();
    }
  }

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.add("hidden"), 2200);
  }

  // ======================================================================== Mixed-Modus (Abschnitt 6)
  let mx = null; // { tasks: [], i, task, answered, right, wrong, almost }

  const trainType = () => state.settings.trainType || "forms";
  const trainStats = (t = trainType()) => (t === "forms" ? state.mixed : state.train[t]);

  function mixedPool(t = trainType()) {
    if (t === "conj") return WORDS.filter((w) => w.conj && knownOnce(w.id) && conjItems(w).length);
    if (t === "cloze") return WORDS.filter((w) => knownOnce(w.id) && clozeMatch(w));
    if (t === "choice") return WORDS.filter((w) => knownOnce(w.id) && choiceOptions(w).length >= 2);
    return WORDS.filter((w) => hasForms(w) && knownOnce(w.id));
  }

  function renderExtraPanel() {
    for (const [t, id] of [["forms", "#trainInfoForms"], ["conj", "#trainInfoConj"], ["choice", "#trainInfoChoice"]]) {
      const n = mixedPool(t).length;
      const m = trainStats(t);
      const total = m.right + m.almost + m.wrong;
      const rate = total ? ` · ${Math.round(((m.right + m.almost * 0.5) / total) * 100)} % richtig` : "";
      $(id).textContent = n ? `${n} Wörter${rate}` : t === "conj" ? "erst Verben lernen" : "erst Wörter lernen";
      $(id).closest("button").disabled = n === 0;
    }
  }
  function startTraining(t) {
    state.settings.trainType = t;
    state.settings.mode = "mixed";
    save();
    mx = null;
    startMixed();
  }
  function endTraining() {
    mx = null;
    state.settings.mode = "cards";
    save();
    showView("overview");
  }

  const normalize = (s) => s.toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, "");
  const stripAccents = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae");

  function makeTask(w) {
    const cells = w.forms;
    const isNoun = w.type === "noun";
    if (Math.random() < 0.5) {
      // a) Form bestimmen: angezeigte Form -> alle passenden (g, n)
      const c = cells[Math.floor(Math.random() * cells.length)];
      const shown = c.form;
      const ok = cells.filter((x) => x.form === shown).map((x) => ({ g: x.g, n: x.n }));
      return { type: "identify", w, shown, ok };
    }
    // b) Form bilden: deutsches Wort + Genus/Numerus -> Eingabe
    const base = cells.filter((x) => !x.variant);
    const c = base[Math.floor(Math.random() * base.length)];
    const accept = cells.filter((x) => x.g === c.g && x.n === c.n).map((x) => (isNoun ? withArt(x) : x.form));
    const fixedGender = isNoun && (w.gender === "m" || w.gender === "f" || w.gender === "mpl" || w.gender === "fpl");
    return { type: "build", w, target: c, accept, fixedGender, isNoun };
  }

  // ---------- Konjugation
  // "il/elle va" -> ["il va", "elle va"]; "allé(e)(s)" -> Varianten mit/ohne e/s
  function expandForm(f) {
    let base = [f];
    const pr = f.match(/\b(ils?)\/(elles?)\b/);
    if (pr) base = [f.replace(pr[0], pr[1]), f.replace(pr[0], pr[2])];
    const out = new Set();
    for (const b of base) {
      if (!/\(/.test(b)) {
        out.add(b);
        continue;
      }
      for (const e of ["", "e"]) for (const sfx of ["", "s"]) out.add(b.replace(/\(e\)/g, e).replace(/\(s\)/g, sfx));
    }
    return [...out];
  }
  const SUBJ = /^(que |qu')?(j'|je |tu |il |elle |on |nous |vous |ils |elles )/i;
  const stripSubject = (f) => f.replace(/^\((tu|nous|vous)\)\s*/, "").replace(SUBJ, "");
  function personOf(form) {
    const imp = form.match(/^\((tu|nous|vous)\)/);
    if (imp) return `(${imp[1]})`;
    const m = form.replace(/^(que |qu')/, "").match(/^(j'|je |tu |il\/elle |ils\/elles |il |nous |vous )/);
    if (!m) return "";
    return m[1] === "j'" ? "je" : m[1].trim();
  }
  function conjItems(w) {
    const items = [];
    for (const t of w.conj.tenses) {
      t.forms.forEach((f, i) => {
        if (f.startsWith("–")) return;
        items.push({ tense: t.name, form: f, idx: i, person: personOf(f) });
      });
    }
    return items;
  }
  function makeConjTask(w) {
    const items = conjItems(w);
    const it = items[Math.floor(Math.random() * items.length)];
    const full = expandForm(it.form.replace(/^\((tu|nous|vous)\)\s*/, ""));
    const accept = [...new Set([...full, ...full.map(stripSubject)])];
    const subj = it.form.startsWith("que ") || it.form.startsWith("qu'") ? `que ${it.person}` : it.person;
    return { type: "conj", w, tense: it.tense, idx: it.idx, person: subj, accept, shown: it.form, isNoun: false, alt: [] };
  }

  // ---------- Lückentext
  const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const clozeCache = new Map();
  function clozeMatch(w) {
    if (clozeCache.has(w.id)) return clozeCache.get(w.id);
    let res = null;
    if (w.ex && w.ex[0] && !/…/.test(w.fr)) {
      const cands = new Set();
      const base = w.fr.replace(/\s*\(.*?\)/g, "").trim();
      base.split(/\s*\/\s*/).forEach((b) => {
        cands.add(b);
        cands.add(b.replace(/^(se |s')/, ""));
      });
      (w.forms || []).forEach((c) => cands.add(c.form));
      if (w.conj) for (const t of w.conj.tenses) for (const f of t.forms) expandForm(f).forEach((x) => {
        const v = stripSubject(x).replace(/^(me |te |se |nous |vous |m'|t'|s')/, "");
        if (v && !v.startsWith("–")) cands.add(v);
      });
      const sentence = w.ex[0];
      for (const c of [...cands].filter((c) => c.length >= 2).sort((a, b) => b.length - a.length)) {
        const re = new RegExp(`(^|[^\\p{L}])(${escRe(c)})(?![\\p{L}])`, "iu");
        const m = sentence.match(re);
        if (m) {
          const start = m.index + m[1].length;
          res = { start, text: m[2] };
          break;
        }
      }
    }
    clozeCache.set(w.id, res);
    return res;
  }
  function makeClozeTask(w) {
    const m = clozeMatch(w);
    const s = w.ex[0];
    const base = w.fr.replace(/\s*\(.*?\)/g, "").trim();
    return {
      type: "cloze", w, before: s.slice(0, m.start), after: s.slice(m.start + m.text.length),
      accept: [m.text], shown: m.text, isNoun: false,
      alt: normalize(base) !== normalize(m.text) ? [base] : [],
    };
  }

  // ---------- Wortwahl im Satz: Lücke + ähnliche Wörter zur Auswahl
  // Klassische Verwechslungen (ähnliche Bedeutung), zusätzlich zu Wörtern aus demselben Thema
  const CONFUSE = [
    "v:savoir v:connaître", "n:an n:année", "n:jour n:journée", "n:soir n:soirée",
    "v:apporter v:amener v:emmener", "v:regarder v:voir", "v:entendre v:écouter", "v:partir v:quitter v:sortir",
    "v:demander v:poser", "v:rendre v:rentrer v:retourner v:revenir", "v:dire v:parler v:raconter",
    "v:penser v:croire v:trouver", "v:habiter v:vivre", "v:mettre v:poser v:porter", "n:temps n:fois n:heure n:moment",
    "o:très o:beaucoup o:trop", "n:magasin n:boutique", "o:toujours o:souvent o:encore o:déjà",
  ].map((g) => g.split(" "));
  const confuseOf = (id) => CONFUSE.filter((g) => g.includes(id)).flat().filter((x) => x !== id && byId.has(x));
  const baseFr = (w) => w.fr.replace(/\s*\(.*?\)/g, "").split(/\s*\/\s*/)[0].trim();
  const lc = (x) => x.toLowerCase();
  const noRefl = (v) => v.replace(/^(me |te |se |nous |vous |m'|t'|s')/, "");
  // Wie ist das Wort im Satz gebeugt? -> gleiche Form beim Ablenkwort bilden
  function formSlot(w, text, before) {
    const t = lc(text);
    const sent = lc(w.ex[0]);
    const b = baseFr(w);
    if (lc(b) === t) return { kind: "base", refl: true };
    if (lc(noRefl(b)) === t) return { kind: "base", refl: false };
    const cells = (w.forms || []).filter((c) => lc(c.form) === t);
    if (cells.length) {
      const fem = /\b(elle|elles|une|la|cette|ma|ta|sa|mère|femme|fille|sœur)\b/i.test(before);
      const cell = cells.find((c) => c.g === (fem ? "f" : "m")) || cells[0];
      return { kind: "cell", g: cell.g, n: cell.n };
    }
    const hits = [];
    if (w.conj) for (const tn of w.conj.tenses) for (let i = 0; i < tn.forms.length; i++) {
      expandForm(tn.forms[i]).forEach((x, j) => {
        if (lc(noRefl(stripSubject(x))) === t) hits.push({ kind: "conj", tense: tn.name, idx: i, j, full: sent.includes(lc(x)) });
      });
    }
    return hits.find((h) => h.full) || hits[0] || null;
  }
  function inflectLike(d, slot) {
    if (slot.kind === "base") return slot.refl ? baseFr(d) : noRefl(baseFr(d));
    if (slot.kind === "cell") {
      if (!d.forms) return d.type === "adverb" ? baseFr(d) : null;
      const c = d.forms.find((x) => x.g === slot.g && x.n === slot.n && !x.variant) || d.forms.find((x) => x.n === slot.n && !x.variant);
      return c ? c.form : null;
    }
    if (!d.conj) return null;
    const tn = d.conj.tenses.find((x) => x.name === slot.tense);
    const f = tn && tn.forms[slot.idx];
    if (!f || f.startsWith("–")) return null;
    const vars = expandForm(f);
    return noRefl(stripSubject(vars[slot.j] || vars[0]));
  }
  const choiceCache = new Map();
  function choiceOptions(w) {
    if (choiceCache.has(w.id)) return choiceCache.get(w.id);
    let out = [];
    const m = clozeMatch(w);
    const slot = m && formSlot(w, m.text, w.ex[0].slice(0, m.start));
    const words = (x) => x.trim().split(/\s+/).length;
    if (slot) {
      const theme = themeOf(w);
      const curated = confuseOf(w.id).map((id) => byId.get(id));
      let same = WORDS.filter((d) => d.id !== w.id && d.type === w.type && themeOf(d) === theme && !d.custom);
      if (w.type === "noun") {
        const sg = same.filter((d) => d.gender === w.gender);
        if (sg.length >= 3) same = sg;
      }
      const seen = new Set([lc(m.text)]);
      for (const d of [...curated, ...same]) {
        const f = inflectLike(d, slot);
        if (!f || /…|\s{2}/.test(f) || seen.has(lc(f))) continue;
        if (w.type === "verb" && words(f) !== words(m.text)) continue;
        seen.add(lc(f));
        out.push({ w: d, form: f, curated: curated.includes(d) });
      }
    }
    choiceCache.set(w.id, out);
    return out;
  }
  function makeChoiceTask(w) {
    const m = clozeMatch(w);
    const s = w.ex[0];
    const all = choiceOptions(w);
    const cur = all.filter((o) => o.curated);
    const pick = [...cur, ...shuffle(all.filter((o) => !o.curated))].slice(0, 3);
    const cap = m.start === 0 || /[.!?]\s*$/.test(s.slice(0, m.start));
    const fix = (x) => (cap ? x.charAt(0).toUpperCase() + x.slice(1) : x);
    const opts = shuffle([{ w, form: m.text, ok: true }, ...pick.map((o) => ({ ...o, form: fix(o.form), ok: false }))]);
    return { type: "choice", w, before: s.slice(0, m.start), after: s.slice(m.start + m.text.length), shown: m.text, opts, isNoun: false };
  }
  function checkChoice(i) {
    const t = mx.tasks[mx.i];
    if (mx.answered || !t.opts[i]) return;
    const ok = t.opts[i].ok;
    document.querySelectorAll("#mxChoices .choice").forEach((b, k) => {
      b.disabled = true;
      if (t.opts[k].ok) b.classList.add("right");
      else if (k === i) b.classList.add("wrong");
    });
    finishTask(ok ? "right" : "wrong", ok ? `✓ Richtig: <b>${esc(t.shown)}</b>` : `✗ Richtig wäre: <b>${esc(t.shown)}</b>`);
  }

  // Bewertung für Konjugation und Lückentext (gleiche Regeln wie beim Formen bilden)
  function gradeAnswer(t, raw) {
    const typed = normalize(raw.replace(/[.!?]/g, ""));
    if (t.accept.some((a) => normalize(a) === typed)) return { result: "right", msg: `✓ Richtig: <b>${esc(t.shown)}</b>` };
    if (t.accept.some((a) => stripAccents(normalize(a)) === stripAccents(typed))) {
      return { result: "almost", msg: `≈ Fast richtig – Akzent prüfen: <b>${diffHTML(t.accept.find((a) => stripAccents(normalize(a)) === stripAccents(typed)), raw)}</b>` };
    }
    if (t.alt.some((a) => stripAccents(normalize(a)) === stripAccents(typed))) {
      return { result: "almost", msg: `≈ Fast – das ist die Grundform. Im Satz steht: <b>${esc(t.shown)}</b>` };
    }
    return { result: "wrong", msg: `✗ Richtig wäre: <b>${esc(t.shown)}</b>` };
  }

  function startMixed() {
    const pool = shuffle(mixedPool());
    if (!pool.length) {
      mx = null;
      state.settings.mode = "cards";
      showView("overview");
      toast("Noch keine passenden Wörter gelernt");
      return;
    }
    const tasks = [];
    const type = trainType();
    const make = type === "conj" ? makeConjTask : type === "cloze" ? makeClozeTask : type === "choice" ? makeChoiceTask : makeTask;
    for (let i = 0; i < MIXED_ROUND; i++) tasks.push(make(pool[i % pool.length]));
    mx = { type, tasks, i: 0, right: 0, wrong: 0, almost: 0, sel: {}, answered: false, done: false };
    showView("learn", true);
    renderMixed();
  }

  const G_LABEL = { m: "maskulin", f: "feminin" };
  const N_LABEL = { sg: "Singular", pl: "Plural" };

  function renderMixed() {
    if (!mx) return;
    $("#mxSessRight").textContent = mx.right + mx.almost;
    $("#mxSessWrong").textContent = mx.wrong;
    const done = mx.i >= mx.tasks.length;
    $("#mxCard").classList.toggle("hidden", done);
    $("#mxDone").classList.toggle("hidden", !done);
    if (done) {
      $("#mxTable").classList.add("hidden");
      $("#mxNext").classList.add("hidden");
      $("#mxInfo").textContent = "";
      $("#mxSummary").textContent = `${mx.right} richtig, ${mx.almost} fast richtig, ${mx.wrong} falsch von ${mx.tasks.length} Aufgaben.`;
      return;
    }
    const t = mx.tasks[mx.i];
    const w = t.w;
    $("#mxInfo").textContent = `Aufgabe ${mx.i + 1}/${mx.tasks.length} · ${themeOf(w)}`;
    $("#mxType").textContent = TYPE_LABEL[w.type];
    $("#mxIdentify").classList.toggle("hidden", t.type !== "identify");
    $("#mxBuild").classList.toggle("hidden", t.type === "identify" || t.type === "choice");
    $("#mxChoice").classList.toggle("hidden", t.type !== "choice");
    $("#mxInput").placeholder = t.type === "cloze" ? "Fehlendes Wort eintippen …" : t.type === "conj" ? "Verbform eintippen …" : "Französische Form eingeben …";
    if (!mx.answered) {
      $("#mxFeedback").classList.add("hidden");
      $("#mxTable").classList.add("hidden");
      $("#mxNext").classList.add("hidden");
      document.querySelectorAll("#mxIdentify .choice").forEach((b) => {
        b.classList.remove("sel", "right", "wrong");
        b.disabled = false;
      });
    }
    if (t.type === "choice") {
      $("#mxTask").textContent = "Wortwahl: Welches Wort passt in den Satz?";
      $("#mxPrompt").innerHTML = `<span class="cloze">${esc(t.before)}<span class="gap">______</span>${esc(t.after)}</span>`;
      if (!mx.answered) {
        $("#mxSub").innerHTML = `${FLAG.de} ${esc(t.w.ex[1])}`;
        $("#mxChoices").innerHTML = t.opts.map((o, i) => `<button class="btn choice" data-i="${i}"><span class="key">${i + 1}</span> ${esc(o.form)}</button>`).join("");
      }
    } else if (t.type === "conj" || t.type === "cloze") {
      if (t.type === "conj") {
        $("#mxTask").textContent = `Konjugieren · ${t.tense}`;
        $("#mxPrompt").innerHTML = `${FLAG.fr} <span class="word">${esc(t.person)} …</span>`;
        $("#mxSub").innerHTML = `<b class="ask">${esc(t.w.fr)}</b> · ${esc(t.w.de)}`;
      } else {
        $("#mxTask").textContent = "Lückentext: fehlendes Wort eintippen";
        $("#mxPrompt").innerHTML = `<span class="cloze">${esc(t.before)}<span class="gap">______</span>${esc(t.after)}</span>`;
        $("#mxSub").innerHTML = `${FLAG.de} ${esc(t.w.ex[1])}`;
      }
      if (!mx.answered) {
        $("#mxInput").value = "";
        $("#mxInput").disabled = false;
        $("#mxInput").classList.remove("right", "wrong", "almost");
        setTimeout(() => $("#mxInput").focus(), 0);
      }
    } else if (t.type === "identify") {
      $("#mxTask").textContent = "Form bestimmen: Genus und Numerus wählen";
      $("#mxPrompt").innerHTML = `${FLAG.fr} <span class="word">${esc(t.shown)}</span>`;
      $("#mxSub").textContent = w.de;
    } else {
      $("#mxTask").textContent = "Form bilden: französische Form eintippen";
      $("#mxPrompt").innerHTML = `${FLAG.de} <span class="word">${esc(w.de)}</span>`;
      const parts = [];
      if (!t.fixedGender) parts.push(G_LABEL[t.target.g]);
      parts.push(N_LABEL[t.target.n]);
      $("#mxSub").innerHTML = `<b class="ask">${esc(parts.join(", "))}</b>${t.isNoun ? " · mit Artikel" : ""}`;
      if (!mx.answered) {
        $("#mxInput").value = "";
        $("#mxInput").disabled = false;
        $("#mxInput").classList.remove("right", "wrong", "almost");
        setTimeout(() => $("#mxInput").focus(), 0);
      }
    }
  }

  function finishTask(result, html, highlight) {
    const t = mx.tasks[mx.i];
    mx.answered = true;
    mx[result]++;
    trainStats(mx.type)[result]++;
    countActivity();
    save();
    const fb = $("#mxFeedback");
    fb.className = `feedback ${result === "right" ? "ok" : result === "almost" ? "almost" : "bad"}`;
    fb.innerHTML = html;
    const head = `<h2>${frenchHTML(t.w)} ${speakBtn(sayText(t.w))} <span class="muted small">${esc(t.w.de)}</span></h2>`;
    let body;
    if (t.type === "conj") {
      const tense = t.w.conj.tenses.find((x) => x.name === t.tense);
      body = `<div class="tense"><h4>${esc(t.tense)}</h4><ul>${tense.forms.map((f, i) => `<li class="${i === t.idx ? "hl" : ""}">${esc(f)}</li>`).join("")}</ul></div>`
        + `<p class="muted small">Hilfsverb: <b>${esc(t.w.conj.aux)}</b> · Partizip: <b>${esc(t.w.conj.pp)}</b></p>`;
    } else if (t.type === "choice") {
      body = `<p class="cloze-full">${esc(t.before)}<mark>${esc(t.shown)}</mark>${esc(t.after)} ${speakBtn(t.w.ex[0])}</p><p class="muted small">${esc(t.w.ex[1])}</p>`
        + `<ul class="choice-meanings">${t.opts.map((o) => `<li class="${o.ok ? "ok" : ""}"><b>${esc(o.form)}</b> ${speakBtn(o.form)} <span class="muted">${o.form.toLowerCase() === baseFr(o.w).toLowerCase() ? "" : `(${esc(o.w.fr)}) `}= ${esc(o.w.de)}</span></li>`).join("")}</ul>`;
    } else if (t.type === "cloze") {
      body = `<p class="cloze-full">${esc(t.before)}<mark>${esc(t.shown)}</mark>${esc(t.after)} ${speakBtn(t.w.ex[0])}</p><p class="muted small">${esc(t.w.ex[1])}</p>`;
    } else body = formsHTML(t.w, highlight);
    $("#mxTable").innerHTML = `<div class="card-panel">${head}${body}</div>`;
    $("#mxTable").classList.remove("hidden");
    $("#mxNext").classList.remove("hidden");
    $("#mxSessRight").textContent = mx.right + mx.almost;
    $("#mxSessWrong").textContent = mx.wrong;
  }

  function checkIdentify() {
    const t = mx.tasks[mx.i];
    if (mx.answered || !mx.sel.g || !mx.sel.n) return;
    const ok = t.ok.some((c) => c.g === mx.sel.g && c.n === mx.sel.n);
    const combos = t.ok.map((c) => `${G_LABEL[c.g]} ${N_LABEL[c.n]}`).join(" oder ");
    document.querySelectorAll("#mxIdentify .choice").forEach((b) => (b.disabled = true));
    const mark = (attr, val) => document.querySelector(`#mxIdentify [data-${attr}="${val}"]`).classList.add(ok ? "right" : "wrong");
    mark("g", mx.sel.g);
    mark("n", mx.sel.n);
    if (!ok && t.ok.length === 1) {
      for (const [k, v] of [["g", t.ok[0].g], ["n", t.ok[0].n]]) {
        const btn = document.querySelector(`#mxIdentify [data-${k}="${v}"]`);
        btn.classList.remove("wrong");
        btn.classList.add("right");
      }
    }
    finishTask(ok ? "right" : "wrong", ok
      ? `✓ Richtig! ${t.ok.length > 1 ? `Passt zu: ${esc(combos)}.` : ""}`
      : `✗ Leider falsch. „${esc(t.shown)}“ ist ${esc(combos)}.`, t.ok);
  }

  // markiert Zeichen, in denen sich die Eingabe von der richtigen Schreibweise unterscheidet
  function diffHTML(correct, typed) {
    const a = [...correct];
    const b = [...typed.replace(/\s+/g, " ").trim()];
    return a.map((ch, i) => (b[i] && b[i].toLowerCase() === ch.toLowerCase() ? esc(ch) : `<mark>${esc(ch)}</mark>`)).join("");
  }

  function gradeBuild(t, raw) {
    const typed = normalize(raw);
    const correct = t.accept[0];
    if (t.accept.some((a) => normalize(a) === typed)) return { result: "right", msg: `✓ Richtig: <b>${esc(correct)}</b>` };
    if (t.accept.some((a) => stripAccents(normalize(a)) === stripAccents(typed))) {
      return { result: "almost", msg: `≈ Fast richtig – nur ein Akzent fehlt oder ist falsch: <b>${diffHTML(correct, raw)}</b>` };
    }
    if (t.isNoun && stripAccents(normalize(t.target.form)) === stripAccents(typed)) {
      return { result: "almost", msg: `≈ Fast richtig – der Artikel fehlt: <b>${esc(correct)}</b>` };
    }
    return { result: "wrong", msg: `✗ Richtig wäre: <b>${esc(correct)}</b>` };
  }

  function checkBuild(e) {
    e.preventDefault();
    const t = mx.tasks[mx.i];
    if (mx.answered) return nextMixed();
    const raw = $("#mxInput").value;
    if (!raw.trim()) return;
    const { result, msg } = t.type === "build" ? gradeBuild(t, raw) : gradeAnswer(t, raw);
    $("#mxInput").classList.add(result === "right" ? "right" : result === "almost" ? "almost" : "wrong");
    $("#mxInput").disabled = true;
    finishTask(result, msg, t.target ? [{ g: t.target.g, n: t.target.n }] : null);
  }

  function nextMixed() {
    if (!mx || !mx.answered) return;
    mx.i++;
    mx.answered = false;
    mx.sel = {};
    if (mx.i >= mx.tasks.length) {
      trainStats(mx.type).last = `${mx.right} richtig, ${mx.almost} fast, ${mx.wrong} falsch (${new Date().toLocaleDateString("de-DE")})`;
      save();
    }
    renderMixed();
  }

  // ======================================================================== Ereignisse
  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      if (state.settings.mode === "mixed") {
        state.settings.mode = "cards";
        mx = null;
        save();
      }
      if (t.dataset.view === "learn") {
        session = null;
        mx = null;
      }
      showView(t.dataset.view);
    })
  );

  document.querySelectorAll("#modeToggle button").forEach((b) =>
    b.addEventListener("click", () => {
      const m = b.dataset.mode;
      state.settings.mode = "cards";
      state.settings.dir = m;
      save();
      renderChrome();
      session = null;
      mx = null;
      showView(currentView === "learn" ? "overview" : currentView);
      toast(DIR_NAME[m]);
    })
  );

  $("#genderToggle").addEventListener("change", (e) => {
    state.settings.showGender = e.target.checked;
    save();
    if (currentView === "learn") renderCard();
    if (currentView === "list") renderList();
  });

  $("#startBtn").addEventListener("click", () => {
    const s = stats(state.settings.dir);
    startSession(s.due + newToday(state.settings.dir) === 0 ? 10 : 0);
  });
  $("#moreNewBtn").addEventListener("click", () => startSession(10));
  $("#backOverviewBtn").addEventListener("click", () => showView("overview"));
  $("#flashcard").addEventListener("click", (e) => {
    if (e.target.closest(".speak, form, .feedback, .fav-btn")) return;
    if (typingActive() && !session?.revealed) return; // im Tippmodus über das Eingabefeld aufdecken
    reveal();
  });
  // Lautsprecher-Buttons überall
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".speak");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    speak(b.dataset.say);
  }, true);
  $("#typeForm").addEventListener("submit", checkTyped);
  const ACCENTS = ["é", "è", "ê", "à", "â", "ç", "ù", "û", "î", "ï", "ô", "œ", "ë"];
  $("#accentRow").innerHTML = ACCENTS.map((a) => `<button type="button" class="accent" data-ch="${a}">${a}</button>`).join("");
  $("#mxAccentRow").innerHTML = $("#accentRow").innerHTML;
  const accentClick = (inpSel) => (e) => {
    const b = e.target.closest(".accent");
    if (!b) return;
    const inp = $(inpSel);
    const [a, z] = [inp.selectionStart ?? inp.value.length, inp.selectionEnd ?? inp.value.length];
    inp.value = inp.value.slice(0, a) + b.dataset.ch + inp.value.slice(z);
    inp.focus();
    inp.setSelectionRange(a + 1, a + 1);
  };
  $("#accentRow").addEventListener("click", accentClick("#typeInput"));
  $("#mxAccentRow").addEventListener("click", accentClick("#mxInput"));
  $("#methodSel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-m]");
    if (!b) return;
    state.settings.method = b.dataset.m;
    save();
    session = null;
    renderOverview();
  });
  $("#rateBar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rate]");
    if (b) rate(b.dataset.rate);
  });

  $("#extraPanel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-train]");
    if (b && !b.disabled) startTraining(b.dataset.train);
  });
  $("#problemBtn").addEventListener("click", () => startPractice("problems"));
  $("#favBtnPractice").addEventListener("click", () => startPractice("favs"));
  $("#undoBtn").addEventListener("click", undo);
  $("#favBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (!session || session.current == null) return;
    const on = toggleFav(session.current);
    renderCard();
    toast(on ? "Zu Favoriten hinzugefügt" : "Aus Favoriten entfernt");
  });
  $("#favFilter").addEventListener("click", () => {
    favOnly = !favOnly;
    $("#favFilter").setAttribute("aria-pressed", String(favOnly));
    $("#favFilter").classList.toggle("active", favOnly);
    $("#favFilter").textContent = favOnly ? "★ Nur Favoriten" : "☆ Nur Favoriten";
    listLimit = 60;
    renderList();
  });
  $("#mxAgain").addEventListener("click", startMixed);
  $("#mxBack").addEventListener("click", endTraining);
  $("#mxNext").addEventListener("click", nextMixed);
  $("#mxBuild").addEventListener("submit", checkBuild);
  $("#mxChoices").addEventListener("click", (e) => {
    const b = e.target.closest(".choice");
    if (b) checkChoice(+b.dataset.i);
  });

  $("#mxIdentify").addEventListener("click", (e) => {
    const b = e.target.closest(".choice");
    if (!b || mx.answered) return;
    const key = b.dataset.g ? "g" : "n";
    mx.sel[key] = b.dataset[key];
    b.parentElement.querySelectorAll(".choice").forEach((x) => x.classList.toggle("sel", x === b));
    checkIdentify();
  });

  // Ausklappmenüs in der Wortliste erst beim Öffnen füllen
  $("#wordList").addEventListener("toggle", (e) => {
    const d = e.target;
    if (!d.open || d.dataset.filled) return;
    const w = byId.get(d.dataset.id);
    d.insertAdjacentHTML("beforeend", d.dataset.kind === "conj" ? conjHTML(w) : formsHTML(w));
    d.dataset.filled = "1";
  }, true);
  $("#wordList").addEventListener("click", (e) => {
    if (e.target.id === "listMore") {
      listLimit += 100;
      renderList();
    }
  });
  $("#searchInput").addEventListener("input", () => {
    listLimit = 60;
    renderList();
  });

  document.addEventListener("keydown", (e) => {
    if (currentView !== "learn") return;
    if (state.settings.mode === "mixed") {
      if (mx && !mx.answered && mx.tasks[mx.i] && mx.tasks[mx.i].type === "choice" && /^[1-4]$/.test(e.key)) {
        checkChoice(+e.key - 1);
        return;
      }
      if (e.key === "Enter" && mx && mx.answered && !e.target.matches("input:not([disabled])")) {
        e.preventDefault();
        nextMixed();
      }
      return;
    }
    if (e.target.matches("input, textarea, select")) return;
    if (e.key === "z" || e.key === "Z" || e.key === "Backspace") {
      e.preventDefault();
      undo();
      return;
    }
    if ((e.key === "f" || e.key === "F") && session && session.current != null) {
      toggleFav(session.current);
      renderCard();
      return;
    }
    if (e.key === "Enter" && session && session.revealed && session.typed) {
      e.preventDefault();
      rate(session.typed.suggest);
    } else if (e.code === "Space" || e.key === "Enter") {
      if (typingActive() && session && !session.revealed) return;
      e.preventDefault();
      reveal();
    } else if (session && session.revealed) {
      if (e.key === "1") rate("again");
      if (e.key === "2") rate("hard");
      if (e.key === "3") rate("good");
      if (e.key === "4") rate("easy");
    }
  });

  $("#newPerDay").addEventListener("change", (e) => {
    state.settings.newPerDay = Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0));
    save();
    toast("Gespeichert");
  });
  $("#learnedStreak").addEventListener("change", (e) => {
    state.settings.learnedStreak = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 3));
    save();
    toast("Gespeichert");
  });

  $("#dailyGoal").addEventListener("change", (e) => {
    state.settings.dailyGoal = Math.max(5, Math.min(500, parseInt(e.target.value, 10) || 30));
    save();
    toast("Gespeichert");
  });
  $("#autoSpeak").addEventListener("change", (e) => {
    state.settings.autoSpeak = e.target.checked;
    save();
  });
  $("#speechRate").addEventListener("change", (e) => {
    state.settings.speechRate = Number(e.target.value);
    save();
  });
  $("#testSpeak").addEventListener("click", () => speak("Bonjour, je m'appelle Paul."));

  // eigene Wörter
  const awGender = () => $("#awGenderField").classList.toggle("hidden", $("#awType").value !== "noun");
  $("#awType").addEventListener("change", awGender);
  $("#addWordBtn").addEventListener("click", () => {
    $("#addWordForm").classList.toggle("hidden");
    awGender();
    if (!$("#addWordForm").classList.contains("hidden")) $("#awFr").focus();
  });
  $("#awCancel").addEventListener("click", () => $("#addWordForm").classList.add("hidden"));
  $("#addWordForm").addEventListener("submit", (e) => {
    e.preventDefault();
    let fr = $("#awFr").value.trim().replace(/’/g, "'");
    const de = $("#awDe").value.trim();
    const type = $("#awType").value;
    let gender = $("#awGender").value;
    if (!fr || !de) return;
    if (type === "noun") {
      // Artikel aus der Eingabe übernehmen ("la comptabilité" -> f)
      const m = fr.match(/^(le|la|l')\s*(.+)$/i);
      if (m) {
        if (/^la$/i.test(m[1])) gender = "f";
        if (/^le$/i.test(m[1])) gender = "m";
        fr = m[2];
      }
    }
    const c = { id: `c:${Date.now().toString(36)}`, fr, de, type, exFr: $("#awExFr").value.trim(), exDe: $("#awExDe").value.trim() };
    if (type === "noun") c.gender = gender;
    state.custom.push(c);
    save();
    syncCustom();
    e.target.reset();
    awGender();
    $("#addWordForm").classList.add("hidden");
    $("#searchInput").value = "";
    renderList();
    toast(`„${fr}“ hinzugefügt`);
  });
  $("#wordList").addEventListener("click", (e) => {
    const f = e.target.closest("[data-fav]");
    if (f) {
      const on = toggleFav(f.dataset.fav);
      f.textContent = on ? "★" : "☆";
      f.classList.toggle("on", on);
      if (favOnly && !on) renderList();
      return;
    }
    const b = e.target.closest("[data-del]");
    if (!b) return;
    if (!b.dataset.armed) {
      b.dataset.armed = "1";
      b.textContent = "Wirklich löschen?";
      setTimeout(() => {
        delete b.dataset.armed;
        b.textContent = "Löschen";
      }, 3000);
      return;
    }
    const id = b.dataset.del;
    state.custom = state.custom.filter((c) => c.id !== id);
    delete state.cards[id];
    delete state.favs[id];
    save();
    syncCustom();
    renderList();
    toast("Gelöscht");
  });

  $("#exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bonmot-fortschritt-${todayKey()}.json`;
    a.click();
    state.lastBackup = Date.now();
    save();
    renderSettings();
    URL.revokeObjectURL(a.href);
  });
  $("#copyBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(state));
      toast("In die Zwischenablage kopiert");
    } catch (err) {
      toast("Kopieren nicht möglich");
    }
  });
  $("#importInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.cards || !data.settings) throw new Error("format");
      mergeState(data);
      save();
      syncCustom();
      session = null;
      mx = null;
      renderChrome();
      showView("overview");
      toast("Fortschritt zusammengeführt");
    } catch (err) {
      toast("Datei konnte nicht gelesen werden");
    }
    e.target.value = "";
  });
  $("#resetBtn").addEventListener("click", () => {
    const btn = $("#resetBtn");
    if (!btn.dataset.armed) {
      btn.dataset.armed = "1";
      btn.textContent = "Wirklich löschen? Nochmal tippen";
      setTimeout(() => {
        delete btn.dataset.armed;
        btn.textContent = "Fortschritt zurücksetzen";
      }, 4000);
      return;
    }
    delete btn.dataset.armed;
    btn.textContent = "Fortschritt zurücksetzen";
    const s = state.settings, own = state.custom, favs = state.favs;
    state = defaults();
    state.settings = s;
    state.custom = own; // eigene Wörter und Favoriten bleiben erhalten
    state.favs = favs;
    save();
    session = null;
    mx = null;
    showView("overview");
    toast("Fortschritt zurückgesetzt");
  });

  // Import: pro Karte gilt der zuletzt gelernte Stand, Verlauf und eigene Wörter werden vereinigt
  function mergeState(data) {
    const theirs = flattenCards(data.cards);
    for (const [id, c] of Object.entries(theirs)) {
      if (!state.cards[id] || (c.last || 0) > (state.cards[id].last || 0)) state.cards[id] = c;
    }
    for (const [k, v] of Object.entries(flattenDaily(data.daily))) state.daily[k] = Math.max(state.daily[k] || 0, v);
    for (const [k, v] of Object.entries(data.history || {})) state.history[k] = Math.max(state.history[k] || 0, v);
    Object.assign(state.favs, data.favs || {});
    const ids = new Set(state.custom.map((c) => c.id));
    for (const c of data.custom || []) if (!ids.has(c.id)) state.custom.push(c);
    const tot = (m) => (m ? m.right + m.almost + m.wrong : 0);
    if (tot(data.mixed) > tot(state.mixed)) state.mixed = { ...state.mixed, ...data.mixed };
    for (const k of ["conj", "cloze", "choice"]) {
      const theirs = (data.train || {})[k];
      if (tot(theirs) > tot(state.train[k])) state.train[k] = { ...state.train[k], ...theirs };
    }
  }

  // Offline-Nutzung, wenn die App unter einer Webadresse läuft (GitHub Pages o. Ä.)
  if ("serviceWorker" in navigator && location.protocol === "https:" && window.self === window.top) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Für automatische Tests
  window.__vocab = { choiceOptions, makeChoiceTask, makeConjTask, makeClozeTask, gradeAnswer, clozeMatch, problemWords, expandForm, schedule, fmtInterval, gradeBuild, makeTask, gradeTyped, sayText, streakInfo, mergeState, byId };

  // ------------------------------------------------------------ Start
  renderChrome();
  showView("overview");
})();
