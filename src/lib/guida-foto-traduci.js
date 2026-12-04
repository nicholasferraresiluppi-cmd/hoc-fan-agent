/**
 * Guida foto AI — traduzione automatica dall'italiano a inglese e spagnolo (04/12/2026).
 * Nicholas: «se lo modifico nell'italiano, si deve modificare in automatico anche negli altri».
 *
 * Si traducono SOLO i testi italiani cambiati dall'ultima traduzione (lib/guida-foto-core: daTradurre):
 * un salvataggio tipico manda poche frasi, costo nell'ordine del centesimo. Come esempio di tono
 * si passano alcune coppie già tradotte, così il registro resta quello della pagina (lo spagnolo è
 * rioplatense col voseo — «copiá», «tenés» — come la versione spagnola scritta il 03/12).
 * Se l'AI non risponde il salvataggio va avanti lo stesso: quelle frasi restano «da tradurre», la
 * pagina pubblica nel frattempo mostra l'italiano, e il salvataggio dopo ci riprova.
 */
import Anthropic from "@anthropic-ai/sdk";
import { chiaviDoc, TRADOTTE, LINGUA_MADRE } from "@/lib/guida-foto-core";

const MODEL = () => process.env.GUIDA_FOTO_MODEL || "claude-opus-5-5";
const MAX_PER_CHIAMATA = 120;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    voci: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { key: { type: "string" }, en: { type: "string" }, es: { type: "string" } },
        required: ["key", "en", "es"],
      },
    },
  },
  required: ["voci"],
};

const ISTRUZIONI = `Traduci dall'italiano all'inglese e allo spagnolo i testi di una pagina web che un'agenzia manda a una modella: le spiega quali foto di sé mandare per creare la sua versione generata con l'AI.
Regole:
- Tono semplice, diretto, seconda persona, frasi brevi: la modella legge dal telefono.
- Inglese naturale (non letterale).
- Spagnolo RIOPLATENSE con il voseo, come negli esempi («copiá», «tenés», «mandalas», «pileta», «anteojos»).
- Mantieni ESATTAMENTE i segni **grassetto** attorno alle stesse parole tradotte, gli a capo e i numeri.
- Non aggiungere né togliere informazioni. Non tradurre i nomi propri (WhatsApp, Google Drive, AI resta AI).
- Restituisci ogni chiave ricevuta, con la stessa "key".`;

/** Alcune coppie già tradotte (le più lunghe) come esempio di registro. */
function esempi(doc, escluse) {
  const it = doc.testi[LINGUA_MADRE];
  return chiaviDoc(doc)
    .filter((k) => !escluse.has(k) && it[k] && TRADOTTE.every((l) => doc.fonte?.[l]?.[k] === it[k] && doc.testi[l]?.[k]))
    .sort((a, b) => it[b].length - it[a].length)
    .slice(0, 6)
    .map((k) => ({ it: it[k], en: doc.testi.en[k], es: doc.testi.es[k] }));
}

/**
 * Traduce le chiavi indicate. → { ok: true, trad: { en: {k: t}, es: {k: t} } } | { ok: false, error }
 * Non lancia mai: chi salva non deve perdere il lavoro per colpa della traduzione.
 */
export async function traduci(doc, chiavi) {
  if (!chiavi.length) return { ok: true, trad: { en: {}, es: {} } };
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, error: "traduzione automatica non attiva" };
  const it = doc.testi[LINGUA_MADRE];
  const lista = chiavi.slice(0, MAX_PER_CHIAMATA).map((k) => ({ key: k, it: it[k] }));
  const client = new Anthropic();
  let res;
  try {
    res = await client.messages.create(
      {
        model: MODEL(),
        max_tokens: 16000,
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        fallbacks: "default",
        system: ISTRUZIONI,
        messages: [{
          role: "user",
          content: `Esempi già tradotti di questa pagina (registro da seguire):\n${JSON.stringify(esempi(doc, new Set(chiavi)), null, 1)}\n\nDa tradurre:\n${JSON.stringify(lista, null, 1)}`,
        }],
      },
      { headers: { "anthropic-beta": "server-side-fallback-2026-07-01" }, timeout: 50_000, maxRetries: 1 },
    );
  } catch (e) {
    const msg = String(e?.message || "");
    if (/credit balance/i.test(msg)) return { ok: false, error: "credito dell'AI esaurito" };
    return { ok: false, error: "l'AI non ha risposto" };
  }
  if (res.stop_reason === "refusal") return { ok: false, error: "l'AI non ha tradotto" };
  if (res.stop_reason === "max_tokens") return { ok: false, error: "testo troppo lungo da tradurre in una volta" };
  const text = (res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let d;
  try { d = JSON.parse(text); } catch { return { ok: false, error: "risposta dell'AI non leggibile" }; }
  const chieste = new Set(lista.map((x) => x.key));
  const trad = { en: {}, es: {} };
  for (const v of d.voci || []) {
    if (!chieste.has(v.key)) continue;
    // stesso numero di ** dell'italiano, altrimenti il grassetto si romperebbe: quella frase resta da tradurre
    const stelle = (t) => (String(t).match(/\*\*/g) || []).length;
    for (const l of TRADOTTE) if (typeof v[l] === "string" && v[l].trim() && stelle(v[l]) === stelle(it[v.key])) trad[l][v.key] = v[l];
  }
  const mancano = lista.length - Object.keys(trad.en).length;
  return { ok: true, trad, mancano: mancano > 0 ? mancano : 0, oltre: Math.max(0, chiavi.length - lista.length) };
}
