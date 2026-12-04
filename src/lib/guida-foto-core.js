// Guida foto per la versione AI — logica pura, senza KV. La pagina pubblica è
// https://welcome.houseofcreators.app/guida-foto (progetto Vercel hoc-offerte, fuori repo): legge la guida
// da /api/public/guida-foto e, se HOC Pro non risponde, mostra quella scritta dentro la pagina.
//
// v2 (04/12/2026, «come un foglio Google» — Nicholas): la guida è un DOCUMENTO LIBERO.
//   doc = { sezioni: [{ id, voci: [{ id, foto }] }], regole: [id…], testi: { it, en, es }, fonte: { en, es } }
//   - la STRUTTURA (sezioni, foto, ordine delle regole) è una sola per tutte le lingue;
//   - i TESTI sono mappe piatte chiave → testo per lingua (chiavi: vedi chiaviDoc);
//   - si scrive in italiano: inglese e spagnolo li traduce l'AI al salvataggio (lib/guida-foto-traduci).
//     fonte[l][chiave] = il testo italiano da cui è stata fatta quella traduzione: se l'italiano cambia,
//     la chiave torna «da tradurre»; una correzione fatta a mano in EN/ES resta finché l'italiano non cambia.
//   - foto: "v1".."c9" = i 15 esempi originali (file statici su welcome), "u_<hex>" = caricate da HOC Pro
//     (Blob privato, servite da /api/public/guida-foto/foto/<id>).
// TESTI_PARTENZA (formato v1, 03/12/2026) resta come origine del documento di partenza: migraV1 lo converte.

export const LINGUE = ["es", "en", "it"];
export const NOMI_LINGUA = { es: "Español", en: "English", it: "Italiano" };
export const FOTO_VOLTO = ["v1", "v2", "v3", "v4", "v5", "v6"];
export const FOTO_FISICO = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"];
export const PUBLIC_URL = "https://welcome.houseofcreators.app/guida-foto";

// Tetti: la pagina si legge dal telefono, nessun campo deve diventare un muro di testo.
export const MAX = { corto: 120, voce: 200, paragrafo: 800, regola: 400, regole: 20, sezioni: 12, voci: 30, fotoTot: 80 };
export const LINGUA_MADRE = "it";
export const TRADOTTE = ["en", "es"];

export const TESTI_PARTENZA = {
  "it": {
    "titolo": "Foto per la tua versione AI",
    "sottotitolo": "Ci servono **30-40 tue foto**, varie: volto e fisico. Queste sono d'esempio (una modella generata con l'AI): copia il tipo di foto, non la posa esatta.",
    "totale": "**In tutto: 30-40 foto.** Qui sotto ci sono 15 tipi di foto: per ognuno ne servono 2-3 diverse (il numero è scritto sotto ogni esempio). Se ne hai di più, mandale pure fino a 50: scegliamo noi le migliori.",
    "sez_volto": "Volto",
    "sez_fisico": "Fisico · figura intera",
    "volto": [
      {
        "titolo": "Di fronte",
        "dettaglio": "luce naturale, senza filtri",
        "quante": "5-6 foto"
      },
      {
        "titolo": "Tre quarti",
        "dettaglio": "girata a destra e a sinistra",
        "quante": "4-6"
      },
      {
        "titolo": "Di profilo",
        "dettaglio": "tutti e due i lati",
        "quante": "2-4"
      },
      {
        "titolo": "Sorriso",
        "dettaglio": "sorriso aperto e sorriso leggero",
        "quante": "3-4"
      },
      {
        "titolo": "Sera / luce calda",
        "dettaglio": "in casa, con una lampada",
        "quante": "2-3"
      },
      {
        "titolo": "Fuori, di giorno",
        "dettaglio": "strada, parco, balcone",
        "quante": "2-3"
      }
    ],
    "fisico": [
      {
        "titolo": "Di fronte",
        "dettaglio": "vestiti aderenti, braccia lungo i fianchi",
        "quante": "3-4"
      },
      {
        "titolo": "Di profilo",
        "dettaglio": "in piedi, tutto il corpo",
        "quante": "2-3"
      },
      {
        "titolo": "Di schiena",
        "dettaglio": "in piedi, tutto il corpo",
        "quante": "2"
      },
      {
        "titolo": "Con un vestito",
        "dettaglio": "aderente, figura intera",
        "quante": "2-3"
      },
      {
        "titolo": "Selfie allo specchio",
        "dettaglio": "figura intera, abbigliamento sportivo",
        "quante": "2-3"
      },
      {
        "titolo": "Costume da bagno",
        "dettaglio": "piscina, mare o in casa",
        "quante": "2-3"
      },
      {
        "titolo": "Seduta",
        "dettaglio": "divano o sedia, corpo intero",
        "quante": "2"
      },
      {
        "titolo": "Mentre cammini",
        "dettaglio": "fuori, di giorno",
        "quante": "1-2"
      },
      {
        "titolo": "Tre quarti",
        "dettaglio": "mano sul fianco, jeans",
        "quante": "2"
      }
    ],
    "regole_titolo": "Importante",
    "regole": [
      "Da sola nella foto: niente altre persone.",
      "Sfondo il più semplice e in ordine possibile (un muro, una stanza sistemata): niente confusione dietro di te, così l'AI legge bene le forme del viso e del corpo.",
      "Per le foto del fisico vestiti aderenti, non larghi: si devono vedere le forme.",
      "Niente filtri, niente occhiali da sole, niente che copra il viso.",
      "Foto recenti (ultimo anno) e ben nitide.",
      "Capelli in modi diversi: sciolti, raccolti, coda.",
      "Mandale **come documento** su WhatsApp o via Google Drive, non come foto (WhatsApp le comprime)."
    ],
    "piede": "Le foto d'esempio non sono di una persona reale."
  },
  "en": {
    "titolo": "Photos for your AI version",
    "sottotitolo": "We need **30-40 photos of you**, varied: face and body. These are examples (an AI-generated model): copy the type of photo, not the exact pose.",
    "totale": "**In total: 30-40 photos.** Below are 15 types of photo: for each one we need 2-3 different shots (the number is under each example). If you have more, send up to 50: we'll pick the best.",
    "sez_volto": "Face",
    "sez_fisico": "Body · full figure",
    "volto": [
      {
        "titolo": "Straight on",
        "dettaglio": "natural light, no filters",
        "quante": "5-6 photos"
      },
      {
        "titolo": "Three-quarter",
        "dettaglio": "turned right and left",
        "quante": "4-6"
      },
      {
        "titolo": "Profile",
        "dettaglio": "both sides",
        "quante": "2-4"
      },
      {
        "titolo": "Smiling",
        "dettaglio": "big smile and soft smile",
        "quante": "3-4"
      },
      {
        "titolo": "Evening / warm light",
        "dettaglio": "indoors, with a lamp",
        "quante": "2-3"
      },
      {
        "titolo": "Outside, daytime",
        "dettaglio": "street, park, balcony",
        "quante": "2-3"
      }
    ],
    "fisico": [
      {
        "titolo": "Front",
        "dettaglio": "fitted clothes, arms by your sides",
        "quante": "3-4"
      },
      {
        "titolo": "Side",
        "dettaglio": "standing, whole body",
        "quante": "2-3"
      },
      {
        "titolo": "Back",
        "dettaglio": "standing, whole body",
        "quante": "2"
      },
      {
        "titolo": "In a dress",
        "dettaglio": "fitted, full figure",
        "quante": "2-3"
      },
      {
        "titolo": "Mirror selfie",
        "dettaglio": "full figure, sportswear",
        "quante": "2-3"
      },
      {
        "titolo": "Swimsuit",
        "dettaglio": "pool, beach or at home",
        "quante": "2-3"
      },
      {
        "titolo": "Sitting",
        "dettaglio": "sofa or chair, whole body",
        "quante": "2"
      },
      {
        "titolo": "Walking",
        "dettaglio": "outside, daytime",
        "quante": "1-2"
      },
      {
        "titolo": "Three-quarter",
        "dettaglio": "hand on hip, jeans",
        "quante": "2"
      }
    ],
    "regole_titolo": "Important",
    "regole": [
      "Only you in the photo: no other people.",
      "Keep the background as simple and tidy as you can (a wall, a neat room): nothing busy behind you, so the AI can read the shape of your face and body.",
      "For body photos wear fitted clothes, not baggy ones: your shape has to show.",
      "No filters, no sunglasses, nothing covering your face.",
      "Recent photos (last year), nice and sharp.",
      "Hair in different ways: down, up, ponytail.",
      "Send them **as a document** on WhatsApp or via Google Drive, not as a photo (WhatsApp compresses them)."
    ],
    "piede": "The example photos are not of a real person."
  },
  "es": {
    "titolo": "Fotos para tu versión AI",
    "sottotitolo": "Necesitamos **30-40 fotos tuyas**, variadas: cara y cuerpo. Estas son de ejemplo (una modelo generada con AI): copiá el tipo de foto, no la pose exacta.",
    "totale": "**En total: 30-40 fotos.** Abajo hay 15 tipos de foto: de cada uno necesitamos 2-3 distintas (el número está debajo de cada ejemplo). Si tenés más, mandalas hasta 50: nosotros elegimos las mejores.",
    "sez_volto": "Cara",
    "sez_fisico": "Cuerpo · figura entera",
    "volto": [
      {
        "titolo": "De frente",
        "dettaglio": "luz natural, sin filtros",
        "quante": "5-6 fotos"
      },
      {
        "titolo": "Tres cuartos",
        "dettaglio": "girada a la derecha y a la izquierda",
        "quante": "4-6"
      },
      {
        "titolo": "De perfil",
        "dettaglio": "los dos lados",
        "quante": "2-4"
      },
      {
        "titolo": "Sonriendo",
        "dettaglio": "sonrisa grande y sonrisa suave",
        "quante": "3-4"
      },
      {
        "titolo": "De noche / luz cálida",
        "dettaglio": "adentro, con una lámpara",
        "quante": "2-3"
      },
      {
        "titolo": "Afuera, de día",
        "dettaglio": "calle, parque, balcón",
        "quante": "2-3"
      }
    ],
    "fisico": [
      {
        "titolo": "De frente",
        "dettaglio": "ropa ajustada, brazos al costado",
        "quante": "3-4"
      },
      {
        "titolo": "De perfil",
        "dettaglio": "parada, cuerpo entero",
        "quante": "2-3"
      },
      {
        "titolo": "De espaldas",
        "dettaglio": "parada, cuerpo entero",
        "quante": "2"
      },
      {
        "titolo": "Con vestido",
        "dettaglio": "ajustado, figura entera",
        "quante": "2-3"
      },
      {
        "titolo": "Selfie al espejo",
        "dettaglio": "figura entera, ropa deportiva",
        "quante": "2-3"
      },
      {
        "titolo": "Traje de baño",
        "dettaglio": "pileta, playa o en casa",
        "quante": "2-3"
      },
      {
        "titolo": "Sentada",
        "dettaglio": "sillón o silla, cuerpo entero",
        "quante": "2"
      },
      {
        "titolo": "Caminando",
        "dettaglio": "afuera, de día",
        "quante": "1-2"
      },
      {
        "titolo": "Tres cuartos",
        "dettaglio": "mano en la cintura, jeans",
        "quante": "2"
      }
    ],
    "regole_titolo": "Importante",
    "regole": [
      "Sola en la foto: sin otras personas.",
      "Fondo lo más simple y ordenado posible (una pared, un cuarto prolijo): nada desordenado atrás tuyo, así la AI lee bien las formas de tu cara y tu cuerpo.",
      "Para las fotos de cuerpo, ropa ajustada, no holgada: se tienen que ver tus formas.",
      "Sin filtros, sin anteojos de sol, sin nada que tape la cara.",
      "Fotos recientes (último año) y bien nítidas.",
      "Pelo de distintas formas: suelto, recogido, colita.",
      "Mandalas **como documento** en WhatsApp o por Google Drive, no como foto (WhatsApp las comprime)."
    ],
    "piede": "Las fotos de ejemplo no son de una persona real."
  }
};

const s = (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/ /g, " ").trim() : "");
const ID_RE = /^[a-z0-9_-]{1,40}$/i;
export const FOTO_RE = /^(?:[vc][1-9]|u_[a-f0-9]{16,40})$/;
export const nuovoId = (pre = "x") => `${pre}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

/** Indirizzo dell'immagine. `hoc` = origine di HOC Pro (vuota = stesso sito, per l'editor). */
export function fotoSrc(foto, hoc = "") {
  if (/^[vc][1-9]$/.test(foto || "")) return `${PUBLIC_URL}/img/${foto}.jpg`;
  return `${hoc}/api/public/guida-foto/foto/${foto}`;
}

/** Tutte le chiavi di testo del documento, nell'ordine in cui si leggono. */
export function chiaviDoc(doc) {
  const k = ["titolo", "sottotitolo", "totale"];
  for (const sz of doc?.sezioni || []) {
    k.push(`sez.${sz.id}`, `sezt.${sz.id}`);
    for (const v of sz.voci || []) k.push(`voce.${v.id}.titolo`, `voce.${v.id}.dettaglio`, `voce.${v.id}.quante`);
  }
  k.push("regole_titolo");
  for (const r of doc?.regole || []) k.push(`regola.${r}`);
  k.push("piede");
  return k;
}

/** Quanto può essere lungo un testo, e se può restare vuoto. */
export function regolaChiave(k) {
  if (k === "titolo" || k === "regole_titolo") return { max: MAX.corto, obbligatorio: true, nome: k === "titolo" ? "Titolo" : "Titolo delle regole" };
  if (k === "sottotitolo") return { max: MAX.paragrafo, obbligatorio: true, nome: "Sottotitolo" };
  if (k === "totale") return { max: MAX.paragrafo, obbligatorio: true, nome: "Riquadro nero" };
  if (k === "piede") return { max: MAX.paragrafo, obbligatorio: false, nome: "Nota in fondo" };
  if (k.startsWith("sez.")) return { max: MAX.corto, obbligatorio: true, nome: "Titolo di una sezione" };
  if (k.startsWith("sezt.")) return { max: MAX.paragrafo, obbligatorio: false, nome: "Testo di una sezione" };
  if (k.startsWith("regola.")) return { max: MAX.regola, obbligatorio: true, nome: "Una regola" };
  if (k.endsWith(".titolo")) return { max: MAX.voce, obbligatorio: true, nome: "Titolo di una foto" };
  return { max: MAX.voce, obbligatorio: false, nome: k.endsWith(".quante") ? "Quante foto" : "Dettaglio di una foto" };
}

/** Documento v1 (testi a voci fisse, 03/12) → documento v2. Le traduzioni esistenti valgono come fatte. */
export function migraV1(lingue) {
  const L = lingue || TESTI_PARTENZA;
  const sezioni = [
    { id: "volto", voci: FOTO_VOLTO.map((f) => ({ id: f, foto: f })) },
    { id: "fisico", voci: FOTO_FISICO.map((f) => ({ id: f, foto: f })) },
  ];
  const nRegole = Math.max(...LINGUE.map((l) => (L[l]?.regole || []).length), 0);
  const regole = Array.from({ length: nRegole }, (_, i) => `r${i + 1}`);
  const testi = {};
  for (const l of LINGUE) {
    const t = L[l] || {};
    const m = { titolo: s(t.titolo), sottotitolo: s(t.sottotitolo), totale: s(t.totale), regole_titolo: s(t.regole_titolo), piede: s(t.piede) };
    m["sez.volto"] = s(t.sez_volto); m["sez.fisico"] = s(t.sez_fisico); m["sezt.volto"] = ""; m["sezt.fisico"] = "";
    FOTO_VOLTO.forEach((f, i) => { const v = (t.volto || [])[i] || {}; m[`voce.${f}.titolo`] = s(v.titolo); m[`voce.${f}.dettaglio`] = s(v.dettaglio); m[`voce.${f}.quante`] = s(v.quante); });
    FOTO_FISICO.forEach((f, i) => { const v = (t.fisico || [])[i] || {}; m[`voce.${f}.titolo`] = s(v.titolo); m[`voce.${f}.dettaglio`] = s(v.dettaglio); m[`voce.${f}.quante`] = s(v.quante); });
    regole.forEach((r, i) => { m[`regola.${r}`] = s((t.regole || [])[i]); });
    testi[l] = m;
  }
  const fonte = {};
  for (const l of TRADOTTE) fonte[l] = { ...testi.it };
  return { sezioni, regole, testi, fonte };
}

/** Qualsiasi versione salvata (v1 o v2) → documento v2. */
export function docDa(g) {
  if (g?.doc?.sezioni) return g.doc;
  if (g?.lingue) return migraV1(g.lingue);
  return migraV1(TESTI_PARTENZA);
}
export const docPartenza = () => migraV1(TESTI_PARTENZA);

/**
 * Controlla e ripulisce il documento in arrivo dall'editor. Non inventa niente: un testo obbligatorio
 * vuoto in italiano è un errore (chi salva deve vedere cosa manca). In EN/ES un vuoto è ammesso: lo
 * riempie la traduzione, e la pagina pubblica nel frattempo mostra l'italiano.
 * → { ok: true, doc } | { ok: false, errori: [...] }
 */
export function normalizzaDoc(input) {
  const errori = [];
  if (!input || typeof input !== "object" || !Array.isArray(input.sezioni)) return { ok: false, errori: ["Documento mancante."] };
  const visti = new Set();
  const idOk = (id) => { const x = String(id || ""); if (!ID_RE.test(x) || visti.has(x)) return null; visti.add(x); return x; };
  if (input.sezioni.length > MAX.sezioni) errori.push(`Al massimo ${MAX.sezioni} sezioni.`);
  let nFoto = 0;
  const sezioni = [];
  for (const sz of input.sezioni.slice(0, MAX.sezioni)) {
    const id = idOk(sz?.id);
    if (!id) { errori.push("Una sezione ha un identificativo non valido."); continue; }
    const voci = [];
    const arr = Array.isArray(sz.voci) ? sz.voci : [];
    if (arr.length > MAX.voci) errori.push(`Al massimo ${MAX.voci} foto per sezione.`);
    for (const v of arr.slice(0, MAX.voci)) {
      const vid = idOk(v?.id);
      if (!vid || !FOTO_RE.test(String(v?.foto || ""))) { errori.push("Una foto non è valida: ricaricala."); continue; }
      voci.push({ id: vid, foto: String(v.foto) });
      nFoto++;
    }
    sezioni.push({ id, voci });
  }
  if (nFoto > MAX.fotoTot) errori.push(`Al massimo ${MAX.fotoTot} foto in tutto.`);
  const regIn = Array.isArray(input.regole) ? input.regole : [];
  if (regIn.length > MAX.regole) errori.push(`Al massimo ${MAX.regole} regole.`);
  // una regola vuota in italiano si toglie da sola (succede premendo «Aggiungi» e poi non scrivendo)
  const regole = regIn.slice(0, MAX.regole).map(idOk).filter(Boolean).filter((r) => s(input.testi?.it?.[`regola.${r}`]));
  const doc = { sezioni, regole, testi: {}, fonte: {} };
  const chiavi = chiaviDoc(doc);
  for (const l of LINGUE) {
    const src = input.testi?.[l] || {};
    const m = {};
    for (const k of chiavi) {
      const v = s(src[k]);
      const r = regolaChiave(k);
      if (v.length > r.max) errori.push(`${NOMI_LINGUA[l]} · ${r.nome}: troppo lungo (${v.length}/${r.max})`);
      if (l === LINGUA_MADRE && r.obbligatorio && !v) errori.push(`${r.nome}: vuoto`);
      m[k] = v.slice(0, r.max);
    }
    doc.testi[l] = m;
  }
  for (const l of TRADOTTE) {
    const f = input.fonte?.[l] || {};
    doc.fonte[l] = Object.fromEntries(chiavi.filter((k) => typeof f[k] === "string").map((k) => [k, s(f[k])]));
  }
  return errori.length ? { ok: false, errori: [...new Set(errori)] } : { ok: true, doc };
}

/** Le chiavi che in `lingua` vanno (ri)tradotte: italiano presente e diverso da quello già tradotto. */
export function daTradurre(doc, lingua) {
  const it = doc?.testi?.[LINGUA_MADRE] || {};
  const f = doc?.fonte?.[lingua] || {};
  return chiaviDoc(doc).filter((k) => it[k] && f[k] !== it[k]);
}

/** Applica le traduzioni { en: {k: t}, es: {k: t} } e segna da quale italiano vengono. */
export function applicaTraduzioni(doc, trad) {
  const out = structuredClone(doc);
  for (const l of TRADOTTE) {
    for (const [k, t] of Object.entries(trad?.[l] || {})) {
      if (!(k in out.testi[LINGUA_MADRE])) continue;
      const r = regolaChiave(k);
      out.testi[l][k] = s(t).slice(0, r.max);
      out.fonte[l][k] = out.testi[LINGUA_MADRE][k];
    }
  }
  // un testo vuoto in italiano è vuoto anche nelle altre lingue (nota in fondo tolta, ecc.)
  for (const k of chiaviDoc(out)) if (!out.testi[LINGUA_MADRE][k]) for (const l of TRADOTTE) { out.testi[l][k] = ""; delete out.fonte[l][k]; }
  return out;
}

/** Quello che esce sulla pagina pubblica: foto con l'indirizzo pieno, testi mancanti → italiano. */
export function docPubblico(doc, hoc) {
  const testi = {};
  for (const l of LINGUE) testi[l] = Object.fromEntries(chiaviDoc(doc).map((k) => [k, doc.testi?.[l]?.[k] || doc.testi?.[LINGUA_MADRE]?.[k] || ""]));
  return {
    sezioni: doc.sezioni.map((sz) => ({ id: sz.id, voci: sz.voci.map((v) => ({ id: v.id, src: fotoSrc(v.foto, hoc) })) })),
    regole: doc.regole,
    testi,
  };
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Testo dell'editor → HTML sicuro: si scappa tutto, poi solo **così** diventa grassetto e l'a capo <br>. */
export function testoHtml(v) {
  return escapeHtml(v).replace(/\*\*([^*]+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
}

/** Le lingue dove qualcosa è cambiato rispetto a un altro documento (struttura = tutte). */
export function lingueCambiate(a, b) {
  if (!a || !b) return [];
  const strutt = JSON.stringify([a.sezioni, a.regole]) !== JSON.stringify([b.sezioni, b.regole]);
  return LINGUE.filter((l) => strutt || JSON.stringify(a.testi?.[l] ?? null) !== JSON.stringify(b.testi?.[l] ?? null));
}
