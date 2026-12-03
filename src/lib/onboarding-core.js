/**
 * onboarding-core.js — logica pura dell'Onboarding guidato delle creator.
 *
 * Nessun I/O: niente KV, niente fetch, niente Date.now() implicito (il "now"
 * si passa sempre). Così è testabile con node (tests/onboarding.mjs) e la
 * stessa logica gira identica in API e pagina.
 *
 * Due livelli (decisione Nicholas, 3/12/2026):
 *   1. MODELLO — uguale per tutte le creator, lo modifica admin/referente.
 *      Fasi + attività, categorie dell'intervista con le alternative per ogni
 *      «no», controlli per il lancio. Ogni salvataggio è una versione nuova.
 *   2. ONBOARDING DI UNA CREATOR — copia del modello al momento della
 *      creazione: l'AM aggiunge/toglie/rinomina attività, sposta date, scrive
 *      note, aggiunge categorie, riscrive la scheda rapida. Le modifiche al
 *      modello NON cambiano gli onboarding già in corso, salvo «applica anche
 *      a questo» (mergeTemplateIntoItem: aggiunge solo ciò che manca).
 *
 * Unica cosa non modificabile dal singolo: i CONTROLLI BLOCCANTI del lancio
 * (disclaimer, età/documento, verifica di chi compare…). L'AM ne segna lo
 * stato, ma non può toglierli: l'elenco viene solo dal modello.
 */

export const ONBOARDING_VERSION = "onb-1";

export const ANSWERS = ["si", "dopo", "no"];

export const LEVEL_NAMES = [
  "Vestita / lingerie",
  "Vedo-non-vedo",
  "Topless",
  "Nudo",
  "Mi tocco",
  "Esplicito pieno",
];

const DAY = 86400000;
const MAX_TEXT = 600;
const MAX_TITLE = 160;
const MAX_HISTORY = 200;

// ---------------------------------------------------------------- util

export function clean(s, max = MAX_TEXT) {
  return String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, max);
}

export function slug(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** id corto e stabile dentro un insieme (evita collisioni con un suffisso). */
export function uniqueId(base, taken) {
  const root = slug(base) || "voce";
  let id = root;
  let n = 2;
  const set = taken instanceof Set ? taken : new Set(taken || []);
  while (set.has(id)) id = `${root}-${n++}`;
  return id;
}

/** "YYYY-MM-DD" valido? */
export function isISODate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Somma giorni a una data ISO, restando in UTC (niente sorprese con l'ora legale). */
export function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  return new Date(d.getTime() + days * DAY).toISOString().slice(0, 10);
}

/** Giorni da `fromIso` a `toIso` (positivo se toIso è dopo). */
export function daysBetween(fromIso, toIso) {
  const a = new Date(fromIso + "T00:00:00Z").getTime();
  const b = new Date(toIso + "T00:00:00Z").getTime();
  return Math.round((b - a) / DAY);
}

// ---------------------------------------------------------------- modello di partenza

/**
 * Il modello iniziale ricalca il «Template Onboarding Creator – HOC» di
 * ClickUp (PLAYBOOK - SALES) come rivisto il 3/12/2026: fasi, intervista sui
 * contenuti, menu delle alternative, controlli go/no-go.
 * offsetDays = scadenza della fase rispetto al giorno di lancio.
 */
export function defaultTemplate() {
  const t = (title, owner, hint = "") => ({ title, owner, hint });
  const phases = [
    {
      title: "Impostazione e prima chiamata",
      offsetDays: -24,
      tasks: [
        t("Accordo economico e contratto firmato", "Referente"),
        t("Se c'è un'agenzia esterna: chi fa cosa, chi paga cosa, dove stanno contenuti e accessi", "Referente"),
        t("Verifica età e documento della creator", "Referente"),
        t("Chiamata conoscitiva con la creator (team, up & down, strumenti, spese)", "Referente", "Si annuncia la chiamata dedicata sui contenuti"),
        t("Gruppi WhatsApp: progetto interno, House of, Finance", "Referente"),
        t("Profili social inseriti in Social Metrics", "AM"),
      ],
    },
    {
      title: "Intervista sui contenuti",
      offsetDays: -20,
      tasks: [
        t("Chiamata dedicata sui contenuti fissata", "AM", "30–40 minuti, anche un momento solo con lei"),
        t("Tabella sì / più avanti / no compilata", "AM"),
        t("Personaggio, punti di forza e argomenti vietati annotati", "AM"),
        t("Data di revisione del perimetro fissata", "AM"),
        t("Perimetro riletto con la creator", "AM"),
        t("Disclaimer raccolto", "Referente"),
      ],
    },
    {
      title: "Prova pratica",
      offsetDays: -17,
      tasks: [
        t("Chiesti 3–5 contenuti di prova dentro il perimetro", "AM"),
        t("Ritorno alla creator entro 24–48 ore (luce, audio, dove rende)", "AM"),
        t("Riferimenti di stile mandati (mai contenuti di altre creator)", "AM"),
      ],
    },
    {
      title: "Richiesta di contenuti",
      offsetDays: -14,
      tasks: [
        t("Richiesta costruita sul perimetro, con le alternative per ogni «no»", "AM"),
        t("Content App spiegata alla creator", "AM"),
        t("Data esatta di lancio comunicata (contenuti 10 giorni prima)", "AM"),
        t("Canale Telegram aperto (se previsto)", "AM"),
      ],
    },
    {
      title: "Team e playbook chatter",
      offsetDays: -7,
      tasks: [
        t("Scheda rapida e playbook chatter compilati", "AM"),
        t("Operatori e turni extra confermati (panchina ≥ 2)", "AM"),
        t("Formazione chatter + simulazione di chat", "AM"),
        t("Gruppo «Chatting Team» creato", "AM"),
      ],
    },
    {
      title: "Lancio",
      offsetDays: 0,
      tasks: [
        t("Contenuti controllati (qualità e perimetro)", "AM"),
        t("Chiamata di conferma strategia (5 giorni prima)", "AM"),
        t("Profilo su Infloww, ruoli assegnati, liste HOC avviate", "AM"),
        t("Doppio operatore la prima settimana", "AM"),
      ],
    },
    {
      title: "Dopo il lancio",
      offsetDays: 30,
      tasks: [
        t("Punto a 7–10 giorni con creator e team", "AM"),
        t("A 30 giorni: cosa vende davvero → aggiornare richiesta, prezzi, playbook", "AM"),
        t("Revisione del perimetro alla data fissata", "AM"),
      ],
    },
  ];

  const c = (label, level, alternative = "") => ({ label, level, alternative });
  const categories = [
    c("Vestita / lingerie / costume", 0),
    c("Piedi", 0),
    c("Vedo-non-vedo", 1, "Intimo trasparente, maglietta bagnata, controluce, lenzuolo"),
    c("Topless", 2, "Copricapezzoli, mani a coprire, maglietta bagnata, controluce, schiuma"),
    c("Nudo integrale", 3, "Nudo implicito: lenzuolo, asciugamano, silhouette, vasca con schiuma"),
    c("Mi tocco / masturbazione", 4, "Mani sopra l'intimo, solo viso e respiro, doccia col vapore + sexting raccontato"),
    c("Giocattoli", 5, "Allusivi: lecca-lecca, frutta, dita in bocca, primo piano su labbra"),
    c("Viso nei contenuti spinti", 3, "Viso nei soft, corpo senza viso negli spinti"),
    c("Voce / vocali", 0, "Video muti con testo a schermo, gesti, sguardi"),
    c("Personalizzati su richiesta", 0, "Personalizzati soft: nome scritto, dedica, outfit scelto dal fan"),
    c("Videochiamate / live", 5, "Vocali personalizzati e video «in tempo reale» registrati"),
    c("Contenuti con altre persone", 5, "Punto di vista «fidanzata»: lei guarda in camera come se lui fosse lì"),
  ];

  // Controlli bloccanti: `auto` li calcola l'app, gli altri li spunta l'AM.
  const checks = [
    { label: "Perimetro riletto con la creator", auto: "perimetro" },
    { label: "Disclaimer raccolto", auto: "" },
    { label: "Età e documento verificati", auto: "" },
    { label: "Chi compare nei contenuti è verificato su OnlyFans", auto: "altre_persone" },
    { label: "Contenuti di lancio consegnati 10 giorni prima", auto: "" },
    { label: "Scheda rapida per gli operatori compilata", auto: "scheda" },
    { label: "Operatori confermati, panchina ≥ 2", auto: "" },
  ];

  return normalizeTemplate({ version: 1, phases, categories, checks }).template;
}

// ---------------------------------------------------------------- validazione del modello

/**
 * Normalizza un modello arrivato dall'editor: ripulisce i testi, assegna id
 * stabili a ciò che non ce l'ha, scarta voci vuote. Non lancia: restituisce
 * sempre un modello valido + l'elenco dei problemi trovati.
 */
export function normalizeTemplate(raw) {
  const problems = [];
  const src = raw && typeof raw === "object" ? raw : {};

  const phaseIds = new Set();
  const phases = (Array.isArray(src.phases) ? src.phases : [])
    .map((p) => {
      const title = clean(p?.title, MAX_TITLE);
      if (!title) return null;
      const id = p?.id && !phaseIds.has(p.id) ? String(p.id).slice(0, 60) : uniqueId(title, phaseIds);
      phaseIds.add(id);
      const off = Number(p?.offsetDays);
      const taskIds = new Set();
      const tasks = (Array.isArray(p?.tasks) ? p.tasks : [])
        .map((t) => {
          const tt = clean(t?.title, MAX_TITLE);
          if (!tt) return null;
          const tid = t?.id && !taskIds.has(t.id) ? String(t.id).slice(0, 60) : uniqueId(tt, taskIds);
          taskIds.add(tid);
          return { id: tid, title: tt, owner: clean(t?.owner, 40) || "AM", hint: clean(t?.hint, 300) };
        })
        .filter(Boolean);
      return { id, title, offsetDays: Number.isFinite(off) ? Math.max(-365, Math.min(365, Math.round(off))) : 0, tasks };
    })
    .filter(Boolean);
  if (!phases.length) problems.push("Il modello deve avere almeno una fase.");

  const catIds = new Set();
  const categories = (Array.isArray(src.categories) ? src.categories : [])
    .map((c) => {
      const label = clean(c?.label, MAX_TITLE);
      if (!label) return null;
      const id = c?.id && !catIds.has(c.id) ? String(c.id).slice(0, 60) : uniqueId(label, catIds);
      catIds.add(id);
      const lv = Number(c?.level);
      return {
        id,
        label,
        level: Number.isFinite(lv) ? Math.max(0, Math.min(LEVEL_NAMES.length - 1, Math.round(lv))) : 0,
        alternative: clean(c?.alternative, 300),
      };
    })
    .filter(Boolean);

  const checkIds = new Set();
  const AUTO = new Set(["", "perimetro", "scheda", "altre_persone"]);
  const checks = (Array.isArray(src.checks) ? src.checks : [])
    .map((k) => {
      const label = clean(k?.label, MAX_TITLE);
      if (!label) return null;
      const id = k?.id && !checkIds.has(k.id) ? String(k.id).slice(0, 60) : uniqueId(label, checkIds);
      checkIds.add(id);
      return { id, label, auto: AUTO.has(k?.auto) ? k.auto : "" };
    })
    .filter(Boolean);

  const version = Number.isFinite(Number(src.version)) ? Math.max(1, Math.round(Number(src.version))) : 1;
  return { template: { version, phases, categories, checks }, problems };
}

// ---------------------------------------------------------------- istanza per una creator

/**
 * Crea l'onboarding di una creator copiando il modello.
 * @param {object} template  modello normalizzato
 * @param {{creatorName:string, launchDate:string, by:string, nowIso:string, id?:string}} opts
 */
export function instantiate(template, { creatorName, launchDate, by, nowIso, id }) {
  const name = clean(creatorName, 80);
  if (!name) throw new Error("Nome della creator mancante");
  if (!isISODate(launchDate)) throw new Error("Data di lancio non valida");
  const item = {
    id: id || `${slug(name) || "creator"}-${String(nowIso).slice(0, 10)}`,
    version: ONBOARDING_VERSION,
    creatorName: name,
    launchDate,
    status: "attivo",
    templateVersion: template.version,
    createdAt: nowIso,
    createdBy: clean(by, 80),
    phases: template.phases.map((p) => ({
      id: p.id,
      title: p.title,
      offsetDays: p.offsetDays,
      dueOverride: "",
      notes: [],
      tasks: p.tasks.map((t) => ({ ...t, done: false, doneBy: "", doneAt: "", skipped: false, custom: false })),
    })),
    interview: {
      answers: {},
      extraCategories: [],
      persona: "",
      strengths: "",
      excludedTopics: "",
      reviewDate: "",
      confirmedWithCreator: false,
      conductedAt: "",
    },
    checks: Object.fromEntries(template.checks.filter((k) => !k.auto).map((k) => [k.id, false])),
    scheda: { chiE: "", vendere: "", maiPromettere: "", priorita: "", prezzi: "", aiuto: "" },
    history: [],
  };
  return logEvent(item, { at: nowIso, by, action: "creato", detail: `dal modello v${template.version}` });
}

export function logEvent(item, { at, by, action, detail = "" }) {
  const h = [{ at, by: clean(by, 80), action: clean(action, 60), detail: clean(detail, 200) }, ...(item.history || [])];
  return { ...item, history: h.slice(0, MAX_HISTORY) };
}

// ---------------------------------------------------------------- fasi e scadenze

export function phaseDue(item, phase) {
  if (phase.dueOverride && isISODate(phase.dueOverride)) return phase.dueOverride;
  return addDays(item.launchDate, phase.offsetDays || 0);
}

export function phaseProgress(phase) {
  const live = (phase.tasks || []).filter((t) => !t.skipped);
  const done = live.filter((t) => t.done).length;
  return { done, total: live.length, pct: live.length ? Math.round((done / live.length) * 100) : 100 };
}

/** La prima fase non completata è quella «in corso». */
export function currentPhaseIndex(item) {
  const i = (item.phases || []).findIndex((p) => phaseProgress(p).pct < 100);
  return i === -1 ? Math.max(0, (item.phases || []).length - 1) : i;
}

export function phaseState(item, phase, todayIso) {
  const pr = phaseProgress(phase);
  if (pr.pct === 100) return "chiusa";
  const due = phaseDue(item, phase);
  if (daysBetween(todayIso, due) < 0) return "in_ritardo";
  return pr.done > 0 ? "in_corso" : "da_iniziare";
}

// ---------------------------------------------------------------- intervista → perimetro

export function allCategories(template, item) {
  return [...(template?.categories || []), ...((item?.interview?.extraCategories) || [])];
}

/**
 * Dal questionario sì / più avanti / no ricava il perimetro:
 * livello massimo di oggi, cosa arriverà, cosa è escluso e le alternative.
 */
export function perimeter(template, item) {
  const cats = allCategories(template, item);
  const ans = item?.interview?.answers || {};
  const si = [];
  const dopo = [];
  const no = [];
  const nonRisposte = [];
  for (const c of cats) {
    const a = ans[c.id];
    if (a === "si") si.push(c);
    else if (a === "dopo") dopo.push(c);
    else if (a === "no") no.push(c);
    else nonRisposte.push(c);
  }
  const level = si.length ? Math.max(...si.map((c) => c.level)) : 0;
  const alternatives = [...dopo, ...no]
    .filter((c) => c.alternative)
    .map((c) => ({ id: c.id, label: c.label, alternative: c.alternative, later: ans[c.id] === "dopo" }));
  return {
    level,
    levelName: LEVEL_NAMES[level] || "",
    si,
    dopo,
    no,
    nonRisposte,
    alternatives,
    complete: cats.length > 0 && nonRisposte.length === 0,
  };
}

/** Richiesta di contenuti di partenza, costruita sul perimetro. */
export function contentRequest(template, item) {
  const p = perimeter(template, item);
  const has = (re) => p.si.some((c) => re.test(c.label));
  const out = [
    `5 sexting set fino al livello ${p.level} (${p.levelName.toLowerCase()}): 1 mattina, 2 pomeriggio, 2 sera-notte`,
    "35–50 foto e video per la home (selfie, specchio, outfit, vita quotidiana)",
    "Contenuti per il messaggio di benvenuto",
    "Foto profilo e copertina",
  ];
  if (has(/voce|vocal/i)) out.push("10 vocali: buongiorno, buonanotte, sussurrati, col nome del fan");
  if (has(/piedi/i)) out.push("Un set piedi (calze, collant, tacchi)");
  if (p.alternatives.length) {
    out.push(
      "Un set di alternative ai «no»: " +
        p.alternatives
          .slice(0, 3)
          .map((a) => a.alternative.split(/[,:]/)[0].trim().toLowerCase())
          .join("; ")
    );
  }
  return out;
}

// ---------------------------------------------------------------- scheda rapida per l'operatore

/**
 * Scheda rapida: ogni campo è quello scritto dall'AM se c'è, altrimenti la
 * proposta ricavata dall'intervista. `generated` dice quali campi sono proposti.
 */
export function quickCard(template, item) {
  const p = perimeter(template, item);
  const s = item?.scheda || {};
  const iv = item?.interview || {};
  const proposal = {
    chiE: iv.persona || "",
    vendere: p.si.length
      ? `Livello ${p.level} — ${p.levelName.toLowerCase()}.` + (iv.strengths ? ` Punti di forza: ${iv.strengths}` : "")
      : "",
    maiPromettere: [
      ...p.no.map((c) => c.label.toLowerCase()),
      ...p.dopo.map((c) => `${c.label.toLowerCase()} (non ancora)`),
      "incontri dal vivo, numero di telefono, social personali",
    ].join("; ") + (iv.excludedTopics ? `. Argomenti vietati: ${iv.excludedTopics}` : ""),
    priorita: "",
    prezzi: "",
    aiuto: "",
  };
  const out = {};
  const generated = {};
  for (const k of Object.keys(proposal)) {
    const own = clean(s[k], 1200);
    out[k] = own || proposal[k];
    generated[k] = !own && !!proposal[k];
  }
  out.ready = !!(out.chiE && out.vendere && out.maiPromettere);
  return { ...out, generated };
}

// ---------------------------------------------------------------- controlli per il lancio

export function launchChecks(template, item) {
  const p = perimeter(template, item);
  const card = quickCard(template, item);
  const altrePersone = allCategories(template, item).find((c) => /altre persone/i.test(c.label));
  const altreSi = altrePersone && ["si", "dopo"].includes(item?.interview?.answers?.[altrePersone.id]);
  return (template.checks || []).map((k) => {
    if (k.auto === "perimetro") {
      return { ...k, ok: !!item?.interview?.confirmedWithCreator && p.complete, applies: true, how: "dall'intervista" };
    }
    if (k.auto === "scheda") return { ...k, ok: card.ready, applies: true, how: "dalla scheda rapida" };
    if (k.auto === "altre_persone") {
      if (!altreSi) return { ...k, ok: true, applies: false, how: "non serve: nessun'altra persona nei contenuti" };
      return { ...k, ok: !!item?.checks?.[k.id], applies: true, how: "da spuntare" };
    }
    return { ...k, ok: !!item?.checks?.[k.id], applies: true, how: "da spuntare" };
  });
}

export function launchReady(template, item) {
  return launchChecks(template, item).every((c) => c.ok);
}

/** Cosa blocca il lancio, in parole, ordinato per gravità. */
export function blockers(template, item, todayIso) {
  const out = [];
  for (const c of launchChecks(template, item)) {
    if (!c.ok) out.push({ kind: "blocca", text: c.label });
  }
  for (const ph of item.phases || []) {
    if (phaseState(item, ph, todayIso) === "in_ritardo") {
      out.push({ kind: "ritardo", text: `${ph.title}: scaduta il ${phaseDue(item, ph)}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------- modifiche dell'AM sull'istanza

/**
 * Applica una modifica all'onboarding di una creator. `op` arriva dall'API.
 * Restituisce { item, error }. Non tocca mai l'elenco dei controlli bloccanti.
 */
export function applyOp(template, item, op, { by, nowIso }) {
  const o = op || {};
  const next = structuredClone(item);
  const findPhase = (id) => next.phases.find((p) => p.id === id);
  const log = (action, detail) => logEvent(next, { at: nowIso, by, action, detail });

  switch (o.type) {
    case "task_toggle": {
      const ph = findPhase(o.phaseId);
      const t = ph?.tasks.find((x) => x.id === o.taskId);
      if (!t) return { error: "Attività non trovata" };
      t.done = !!o.done;
      t.doneBy = t.done ? clean(by, 80) : "";
      t.doneAt = t.done ? nowIso : "";
      return { item: log(t.done ? "fatto" : "riaperto", t.title) };
    }
    case "task_add": {
      const ph = findPhase(o.phaseId);
      const title = clean(o.title, MAX_TITLE);
      if (!ph || !title) return { error: "Fase o titolo mancante" };
      const id = uniqueId(title, ph.tasks.map((t) => t.id));
      ph.tasks.push({ id, title, owner: clean(o.owner, 40) || "AM", hint: clean(o.hint, 300), done: false, doneBy: "", doneAt: "", skipped: false, custom: true });
      return { item: log("attività aggiunta", `${ph.title} → ${title}`) };
    }
    case "task_edit": {
      const ph = findPhase(o.phaseId);
      const t = ph?.tasks.find((x) => x.id === o.taskId);
      if (!t) return { error: "Attività non trovata" };
      if (o.title !== undefined) {
        const title = clean(o.title, MAX_TITLE);
        if (!title) return { error: "Il titolo non può essere vuoto" };
        t.title = title;
      }
      if (o.owner !== undefined) t.owner = clean(o.owner, 40) || "AM";
      if (o.hint !== undefined) t.hint = clean(o.hint, 300);
      return { item: log("attività modificata", t.title) };
    }
    case "task_skip": {
      const ph = findPhase(o.phaseId);
      const t = ph?.tasks.find((x) => x.id === o.taskId);
      if (!t) return { error: "Attività non trovata" };
      t.skipped = !!o.skipped;
      return { item: log(t.skipped ? "attività non necessaria" : "attività ripristinata", t.title) };
    }
    case "task_remove": {
      const ph = findPhase(o.phaseId);
      const t = ph?.tasks.find((x) => x.id === o.taskId);
      if (!t) return { error: "Attività non trovata" };
      if (!t.custom) return { error: "Le attività del modello non si cancellano: segnale «non serve»" };
      ph.tasks = ph.tasks.filter((x) => x.id !== o.taskId);
      return { item: log("attività tolta", t.title) };
    }
    case "phase_due": {
      const ph = findPhase(o.phaseId);
      if (!ph) return { error: "Fase non trovata" };
      if (o.due && !isISODate(o.due)) return { error: "Data non valida" };
      ph.dueOverride = o.due || "";
      return { item: log("scadenza spostata", `${ph.title} → ${o.due || "dal lancio"}`) };
    }
    case "note_add": {
      const ph = findPhase(o.phaseId);
      const text = clean(o.text);
      if (!ph || !text) return { error: "Nota vuota" };
      ph.notes = [{ id: `n${Date.parse(nowIso) || Math.random()}`, text, by: clean(by, 80), at: nowIso }, ...(ph.notes || [])].slice(0, 100);
      return { item: log("nota", `${ph.title}: ${text.slice(0, 80)}`) };
    }
    case "launch_date": {
      if (!isISODate(o.date)) return { error: "Data di lancio non valida" };
      next.launchDate = o.date;
      return { item: log("data di lancio", o.date) };
    }
    case "status": {
      if (!["attivo", "lanciato", "archiviato"].includes(o.status)) return { error: "Stato non valido" };
      if (o.status === "lanciato" && !launchReady(template, next)) return { error: "Mancano controlli bloccanti: il lancio non si può confermare" };
      next.status = o.status;
      return { item: log("stato", o.status) };
    }
    case "answer": {
      const cat = allCategories(template, next).find((c) => c.id === o.categoryId);
      if (!cat) return { error: "Categoria non trovata" };
      if (o.value && !ANSWERS.includes(o.value)) return { error: "Risposta non valida" };
      if (o.value) next.interview.answers[o.categoryId] = o.value;
      else delete next.interview.answers[o.categoryId];
      next.interview.confirmedWithCreator = false; // ogni cambio va riletto con lei
      if (!next.interview.conductedAt) next.interview.conductedAt = nowIso;
      return { item: log("intervista", `${cat.label}: ${o.value || "—"}`) };
    }
    case "category_add": {
      const label = clean(o.label, MAX_TITLE);
      if (!label) return { error: "Nome della categoria mancante" };
      const ids = allCategories(template, next).map((c) => c.id);
      const lv = Number(o.level);
      next.interview.extraCategories.push({
        id: uniqueId(label, ids),
        label,
        level: Number.isFinite(lv) ? Math.max(0, Math.min(LEVEL_NAMES.length - 1, Math.round(lv))) : 0,
        alternative: clean(o.alternative, 300),
        custom: true,
      });
      return { item: log("categoria aggiunta", label) };
    }
    case "interview_fields": {
      for (const k of ["persona", "strengths", "excludedTopics"]) {
        if (o[k] !== undefined) next.interview[k] = clean(o[k], 600);
      }
      if (o.reviewDate !== undefined) {
        if (o.reviewDate && !isISODate(o.reviewDate)) return { error: "Data di revisione non valida" };
        next.interview.reviewDate = o.reviewDate || "";
      }
      if (o.confirmedWithCreator !== undefined) {
        if (o.confirmedWithCreator && !perimeter(template, next).complete) {
          return { error: "Prima rispondi a tutte le categorie dell'intervista" };
        }
        next.interview.confirmedWithCreator = !!o.confirmedWithCreator;
      }
      return { item: log("intervista aggiornata", "") };
    }
    case "check": {
      const k = (template.checks || []).find((c) => c.id === o.checkId);
      if (!k) return { error: "Controllo non trovato" };
      if (k.auto && k.auto !== "altre_persone") return { error: "Questo controllo lo calcola l'app" };
      next.checks = { ...(next.checks || {}), [k.id]: !!o.ok };
      return { item: log(o.ok ? "controllo ok" : "controllo tolto", k.label) };
    }
    case "scheda": {
      for (const k of ["chiE", "vendere", "maiPromettere", "priorita", "prezzi", "aiuto"]) {
        if (o[k] !== undefined) next.scheda[k] = clean(o[k], 1200);
      }
      return { item: log("scheda rapida", "") };
    }
    default:
      return { error: "Operazione sconosciuta" };
  }
}

/**
 * «Applica anche a questo»: porta in un onboarding in corso le fasi, attività,
 * categorie e controlli del modello che mancano. Non cancella e non rinomina
 * niente di ciò che l'AM ha già (le sue modifiche restano sue).
 */
export function mergeTemplateIntoItem(template, item, { by, nowIso }) {
  const next = structuredClone(item);
  let added = 0;
  for (const tp of template.phases) {
    let ph = next.phases.find((p) => p.id === tp.id);
    if (!ph) {
      ph = { id: tp.id, title: tp.title, offsetDays: tp.offsetDays, dueOverride: "", notes: [], tasks: [] };
      next.phases.push(ph);
      added++;
    }
    for (const tt of tp.tasks) {
      if (!ph.tasks.some((t) => t.id === tt.id)) {
        ph.tasks.push({ ...tt, done: false, doneBy: "", doneAt: "", skipped: false, custom: false });
        added++;
      }
    }
  }
  const order = new Map(template.phases.map((p, i) => [p.id, i]));
  next.phases.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
  for (const k of template.checks) {
    if (!k.auto && !(k.id in (next.checks || {}))) {
      next.checks = { ...(next.checks || {}), [k.id]: false };
      added++;
    }
  }
  next.templateVersion = template.version;
  return { item: logEvent(next, { at: nowIso, by, action: "modello applicato", detail: `v${template.version}, ${added} voci nuove` }), added };
}

/** Riepilogo leggero per l'elenco degli onboarding. */
export function summarize(template, item, todayIso) {
  const idx = currentPhaseIndex(item);
  const ph = item.phases[idx];
  const all = item.phases.flatMap((p) => p.tasks.filter((t) => !t.skipped));
  const done = all.filter((t) => t.done).length;
  return {
    id: item.id,
    creatorName: item.creatorName,
    launchDate: item.launchDate,
    status: item.status,
    daysToLaunch: daysBetween(todayIso, item.launchDate),
    currentPhase: ph ? ph.title : "",
    currentState: ph ? phaseState(item, ph, todayIso) : "",
    progress: all.length ? Math.round((done / all.length) * 100) : 0,
    blockers: blockers(template, item, todayIso).length,
    ready: launchReady(template, item),
  };
}
