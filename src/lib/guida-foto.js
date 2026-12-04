// Guida foto per la versione AI — i testi in KV (03/12/2026). Logica pura in guida-foto-core.js.
//
// welcome:guida-foto          → { rev, lingue, updatedAt, updatedBy } (assente = testi di partenza)
// welcome:guida-foto:storico  → LIST delle versioni PRECEDENTI (la più recente in testa), tetto STORICO,
//                               per tornare indietro se una modifica rompe la pagina che le modelle aprono.
//
// La pagina pubblica legge da /api/public/guida-foto: una lettura KV per richiesta, ma la risposta
// ha s-maxage (CDN Vercel), quindi il KV vede poche letture anche con molte modelle.

import { kv } from "@vercel/kv";
import { TESTI_PARTENZA, normalizzaGuida } from "@/lib/guida-foto-core";

const KEY = "welcome:guida-foto";
const KEY_STORICO = "welcome:guida-foto:storico";
const STORICO = 15;

const partenza = () => ({ rev: 0, lingue: TESTI_PARTENZA, updatedAt: null, updatedBy: null });

export async function getGuida() {
  const g = await kv.get(KEY);
  return g && g.lingue ? g : partenza();
}

export async function getStorico() {
  const items = (await kv.lrange(KEY_STORICO, 0, STORICO - 1)) || [];
  return items.filter((x) => x && x.lingue);
}

/** Salva una nuova versione. baseRev = la versione su cui chi salva ha lavorato: se nel frattempo
 *  qualcun altro ha salvato, si rifiuta (niente sovrascritture silenziose tra due persone). */
export async function saveGuida({ lingue, baseRev, by }) {
  const n = normalizzaGuida(lingue);
  if (!n.ok) return { ok: false, status: 400, error: "Alcuni campi non vanno bene.", errori: n.errori };
  const cur = await getGuida();
  if (Number(baseRev) !== Number(cur.rev)) {
    return { ok: false, status: 409, error: `Nel frattempo ${cur.updatedBy || "qualcuno"} ha salvato un'altra versione. Ricarica la pagina: le tue modifiche non sono state salvate.` };
  }
  const next = { rev: cur.rev + 1, lingue: n.lingue, updatedAt: new Date().toISOString(), updatedBy: by || null };
  // 04/12/2026: ora scrivono in più persone → il controllo sopra non basta se due salvano nello stesso
  // istante (leggono entrambe la stessa rev). Chi prenota per primo il numero della nuova versione vince.
  const preso = await kv.set(`${KEY}:rev:${next.rev}`, by || "1", { nx: true, ex: 120 });
  if (!preso) return { ok: false, status: 409, error: "Qualcun altro ha salvato proprio adesso. Ricarica la pagina: le tue modifiche non sono state salvate." };
  await kv.set(KEY, next);
  await kv.lpush(KEY_STORICO, cur);
  await kv.ltrim(KEY_STORICO, 0, STORICO - 1);
  return { ok: true, guida: next };
}

/** Rimette i testi di una versione precedente (rev) come NUOVA versione: lo storico non si riscrive. */
export async function restoreGuida({ rev, baseRev, by }) {
  const target = Number(rev) === 0 ? partenza() : (await getStorico()).find((v) => Number(v.rev) === Number(rev));
  if (!target) return { ok: false, status: 404, error: "Versione non trovata (lo storico tiene le ultime " + STORICO + ")." };
  return saveGuida({ lingue: target.lingue, baseRev, by });
}
