// Guida foto per la versione AI (03/12/2026) — logica pura, senza KV: testi di partenza, controllo di
// quello che arriva dall'editor, e il **grassetto** → <b>. La pagina pubblica è
// https://welcome.houseofcreators.app/guida-foto (progetto Vercel hoc-offerte, fuori repo): legge i testi
// da /api/public/guida-foto e, se HOC Pro non risponde, mostra quelli scritti nella pagina.
// Le foto d'esempio NON si cambiano da qui: sono 15 file fissi (6 volto, 9 fisico) di una donna
// inventata, generata con l'AI. Per questo il numero di voci per sezione è fisso.
// Testi di partenza = dizionario T di docs/guida-foto-ai/genera.py al 03/12/2026.

export const LINGUE = ["es", "en", "it"];
export const NOMI_LINGUA = { es: "Español", en: "English", it: "Italiano" };
export const FOTO_VOLTO = ["v1", "v2", "v3", "v4", "v5", "v6"];
export const FOTO_FISICO = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"];
export const PUBLIC_URL = "https://welcome.houseofcreators.app/guida-foto";

// Tetti: la pagina si legge dal telefono, nessun campo deve diventare un muro di testo.
export const MAX = { corto: 120, voce: 200, paragrafo: 800, regola: 400, regole: 20 };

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

const s = (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "");

/**
 * Controlla e ripulisce i testi in arrivo dall'editor. Non inventa niente: un campo vuoto resta
 * un errore, non viene riempito col testo di partenza (chi salva deve vedere cosa manca).
 * → { ok: true, lingue } | { ok: false, errori: ["it · Titolo: vuoto", …] }
 */
export function normalizzaGuida(input) {
  const errori = [];
  const lingue = {};
  if (!input || typeof input !== "object") return { ok: false, errori: ["Testi mancanti."] };
  for (const l of LINGUE) {
    const t = input[l];
    const pre = NOMI_LINGUA[l];
    if (!t || typeof t !== "object") { errori.push(`${pre}: testi mancanti`); continue; }
    const campo = (k, nome, max, obbligatorio = true) => {
      const v = s(t[k]);
      if (obbligatorio && !v) errori.push(`${pre} · ${nome}: vuoto`);
      if (v.length > max) errori.push(`${pre} · ${nome}: troppo lungo (${v.length}/${max})`);
      return v.slice(0, max);
    };
    const voci = (k, nome, foto) => {
      const arr = Array.isArray(t[k]) ? t[k] : [];
      if (arr.length !== foto.length) errori.push(`${pre} · ${nome}: servono ${foto.length} voci, una per foto`);
      return foto.map((_, i) => {
        const v = arr[i] || {};
        const titolo = s(v.titolo), dettaglio = s(v.dettaglio), quante = s(v.quante);
        if (!titolo) errori.push(`${pre} · ${nome} ${i + 1}: titolo vuoto`);
        for (const [x, n] of [[titolo, "titolo"], [dettaglio, "dettaglio"], [quante, "quante"]])
          if (x.length > MAX.voce) errori.push(`${pre} · ${nome} ${i + 1}: ${n} troppo lungo`);
        return { titolo: titolo.slice(0, MAX.voce), dettaglio: dettaglio.slice(0, MAX.voce), quante: quante.slice(0, MAX.voce) };
      });
    };
    const regoleIn = Array.isArray(t.regole) ? t.regole.map(s).filter(Boolean) : [];
    if (!regoleIn.length) errori.push(`${pre} · Regole: almeno una`);
    if (regoleIn.length > MAX.regole) errori.push(`${pre} · Regole: al massimo ${MAX.regole}`);
    regoleIn.forEach((r, i) => { if (r.length > MAX.regola) errori.push(`${pre} · Regola ${i + 1}: troppo lunga (${r.length}/${MAX.regola})`); });
    lingue[l] = {
      titolo: campo("titolo", "Titolo", MAX.corto),
      sottotitolo: campo("sottotitolo", "Sottotitolo", MAX.paragrafo),
      totale: campo("totale", "Riquadro nero", MAX.paragrafo),
      sez_volto: campo("sez_volto", "Titolo sezione volto", MAX.corto),
      sez_fisico: campo("sez_fisico", "Titolo sezione fisico", MAX.corto),
      volto: voci("volto", "Volto", FOTO_VOLTO),
      fisico: voci("fisico", "Fisico", FOTO_FISICO),
      regole_titolo: campo("regole_titolo", "Titolo regole", MAX.corto),
      regole: regoleIn.slice(0, MAX.regole).map((r) => r.slice(0, MAX.regola)),
      piede: campo("piede", "Nota in fondo", MAX.paragrafo, false),
    };
  }
  return errori.length ? { ok: false, errori } : { ok: true, lingue };
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Testo dell'editor → HTML sicuro: si scappa tutto, poi solo **così** diventa grassetto e l'a capo <br>.
 * La stessa funzione (copiata) gira nella pagina pubblica: tenerle uguali. */
export function testoHtml(v) {
  return escapeHtml(v).replace(/\*\*([^*]+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
}

/** Le lingue dove un testo è cambiato rispetto a un'altra versione (per dire «hai toccato solo l'italiano»). */
export function lingueCambiate(a, b) {
  return LINGUE.filter((l) => JSON.stringify(a?.[l] ?? null) !== JSON.stringify(b?.[l] ?? null));
}
