/**
 * Stessa persona, nome scritto diverso (02/12/2026, Nicholas: «qui correggi pure» sull'incrocio col
 * CRM): cambia il nome di una persona OVUNQUE nella Contabilità — righe dei compensi di tutti i
 * mesi, dati di pagamento (IBAN restano suoi: cambia solo la chiave), accordi dello split — e
 * scrive ogni cambio nel registro modifiche.
 */
import { kv } from "@vercel/kv";
import { sealJson } from "@/lib/compensi-crypto";
import { listMonths, getMonth, saveMonth, getPayees } from "@/lib/compensi";
import { getSplitConfig, saveSplitConfig } from "@/lib/split";
import { personKey } from "@/lib/compensi-core";
import { logChanges } from "@/lib/acct-changes";
import { diffCompensiMonth, diffSplitConfig } from "@/lib/acct-changes-core";

const P = process.env.ACCOUNTING_KV_PREFIX || "acct";

export async function renamePerson(from, to, { by, owner = false }) {
  const a = personKey(from), b = personKey(to);
  const name = String(to || "").trim().slice(0, 120);
  if (!a || !b || !name) throw new Error("nomi mancanti");
  const done = { months: 0, lines: 0, payee: false, split: 0 };
  // compensi: tutti i mesi
  for (const m of await listMonths()) {
    const prev = await getMonth(m);
    if (!prev?.lines?.some((l) => personKey(l.person) === a)) continue;
    const next = { ...prev, lines: prev.lines.map((l) => (personKey(l.person) === a ? { ...l, person: name } : l)) };
    done.lines += prev.lines.filter((l) => personKey(l.person) === a).length;
    const doc = await saveMonth(m, next, { by });
    await logChanges(diffCompensiMonth(prev, doc), by);
    done.months += 1;
  }
  // dati di pagamento: la scheda passa sotto il nome nuovo
  const all = await getPayees();
  if (a !== b && all.byKey[a]) {
    if (all.byKey[b]) throw new Error(`Ci sono già dati di pagamento per «${name}»: unirli a mano.`);
    all.byKey[b] = { ...all.byKey[a], person: name, updatedAt: Date.now(), updatedBy: by };
    delete all.byKey[a];
    await kv.set(`${P}:payees`, sealJson(all, `${P}:payees`));
    await logChanges([{ area: "Dati di pagamento", ref: "", person: name, personKey: b, kind: "modificata", what: "Nome della scheda (IBAN invariati)", changes: [{ label: "Persona", from: String(from), to: name }] }], by);
    done.payee = true;
  } else if (all.byKey[a] && all.byKey[a].person !== name) {
    all.byKey[a] = { ...all.byKey[a], person: name };
    await kv.set(`${P}:payees`, sealJson(all, `${P}:payees`));
    done.payee = true;
  }
  // accordi dello split (li cambia solo il titolare, come nel Conto dello split)
  const cfg = await getSplitConfig();
  if (owner && cfg.people?.some((x) => personKey(x.person) === a)) {
    const next = { ...cfg, people: cfg.people.map((x) => (personKey(x.person) === a ? { ...x, person: name } : x)) };
    done.split = cfg.people.filter((x) => personKey(x.person) === a).length;
    const saved = await saveSplitConfig(next, { by });
    await logChanges(diffSplitConfig(cfg, saved), by);
  }
  return done;
}
