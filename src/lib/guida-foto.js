// Guida foto per la versione AI — la guida in KV e le foto caricate. Logica pura in guida-foto-core.js.
//
// welcome:guida-foto          → { rev, doc, updatedAt, updatedBy } (assente = guida di partenza;
//                               le versioni del 03/12 avevano `lingue` al posto di `doc`: docDa le converte)
// welcome:guida-foto:storico  → LIST delle versioni PRECEDENTI (la più recente in testa), tetto STORICO,
//                               per tornare indietro se una modifica rompe la pagina che le modelle aprono.
// welcome:guida-foto:rev:{n}  → prenotazione del numero di versione (SET NX, 2 min): due salvataggi
//                               nello stesso istante non si sovrascrivono.
// (fuori produzione le stesse chiavi con «:prova»: vedi IN_PROVA)
// Blob privato guida-foto/foto/{id}.jpg → le foto caricate da HOC Pro (ridotte nel browser prima
//                               dell'invio); le serve /api/public/guida-foto/foto/{id}.
//
// La pagina pubblica legge da /api/public/guida-foto: una lettura KV per richiesta, ma la risposta
// ha s-maxage (CDN Vercel), quindi il KV vede poche letture anche con molte modelle.

import { kv } from "@vercel/kv";
import { docDa, docPartenza, normalizzaDoc, daTradurre, applicaTraduzioni, TRADOTTE } from "@/lib/guida-foto-core";
import { traduci } from "@/lib/guida-foto-traduci";

// Fuori dalla produzione (locale, anteprime Vercel) si lavora su una COPIA DI PROVA: il KV è lo stesso
// della produzione, e provare l'editor non deve cambiare la pagina che le modelle aprono.
export const IN_PROVA = process.env.VERCEL_ENV !== "production";
const KEY = IN_PROVA ? "welcome:guida-foto:prova" : "welcome:guida-foto";
const KEY_STORICO = `${KEY}:storico`;
const STORICO = 15;
export const FOTO_MAX_BYTES = 4 * 1024 * 1024;
export const fotoPath = (id) => `guida-foto/foto/${id}.jpg`;

const partenza = () => ({ rev: 0, doc: docPartenza(), updatedAt: null, updatedBy: null });
const v2 = (g) => ({ rev: Number(g.rev) || 0, doc: docDa(g), updatedAt: g.updatedAt || null, updatedBy: g.updatedBy || null });

export async function getGuida() {
  const g = await kv.get(KEY);
  return g && (g.doc || g.lingue) ? v2(g) : partenza();
}

export async function getStorico() {
  const items = (await kv.lrange(KEY_STORICO, 0, STORICO - 1)) || [];
  return items.filter((x) => x && (x.doc || x.lingue)).map(v2);
}

/**
 * Salva una nuova versione. baseRev = la versione su cui chi salva ha lavorato: se nel frattempo
 * qualcun altro ha salvato, si rifiuta (niente sovrascritture silenziose tra due persone).
 * Prima di scrivere traduce in EN/ES i testi italiani cambiati; se la traduzione non riesce si salva
 * lo stesso e lo si dice (`traduzione`), quelle frasi restano da tradurre al prossimo salvataggio.
 */
export async function saveGuida({ doc, baseRev, by, traduciOra = true }) {
  const n = normalizzaDoc(doc);
  if (!n.ok) return { ok: false, status: 400, error: "Alcuni testi non vanno bene.", errori: n.errori };
  const cur = await getGuida();
  if (Number(baseRev) !== Number(cur.rev)) {
    return { ok: false, status: 409, error: `Nel frattempo ${cur.updatedBy || "qualcuno"} ha salvato un'altra versione.` };
  }
  let finale = n.doc;
  const chiavi = [...new Set(TRADOTTE.flatMap((l) => daTradurre(n.doc, l)))];
  let traduzione = { tradotte: 0, mancano: chiavi.length, errore: null };
  if (traduciOra && chiavi.length) {
    const t = await traduci(n.doc, chiavi);
    if (t.ok) {
      finale = applicaTraduzioni(n.doc, t.trad);
      traduzione = { tradotte: Object.keys(t.trad.en).length, mancano: (t.mancano || 0) + (t.oltre || 0), errore: null };
    } else {
      traduzione = { tradotte: 0, mancano: chiavi.length, errore: t.error };
    }
  } else {
    finale = applicaTraduzioni(n.doc, {});
  }
  const next = { rev: cur.rev + 1, doc: finale, updatedAt: new Date().toISOString(), updatedBy: by || null };
  // ora scrivono in più persone: il controllo sopra non basta se due salvano nello stesso istante
  // (la traduzione dura qualche secondo). Chi prenota per primo il numero della nuova versione vince.
  const preso = await kv.set(`${KEY}:rev:${next.rev}`, by || "1", { nx: true, ex: 120 });
  if (!preso) return { ok: false, status: 409, error: "Qualcun altro ha salvato proprio adesso." };
  await kv.set(KEY, next);
  await kv.lpush(KEY_STORICO, cur);
  await kv.ltrim(KEY_STORICO, 0, STORICO - 1);
  return { ok: true, guida: next, traduzione };
}

/** Rimette una versione precedente (rev) come NUOVA versione: lo storico non si riscrive, niente ritraduzione. */
export async function restoreGuida({ rev, baseRev, by }) {
  const target = Number(rev) === 0 ? partenza() : (await getStorico()).find((v) => Number(v.rev) === Number(rev));
  if (!target) return { ok: false, status: 404, error: "Versione non trovata (lo storico tiene le ultime " + STORICO + ")." };
  return saveGuida({ doc: target.doc, baseRev, by, traduciOra: false });
}
