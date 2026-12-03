"use client";
// Editor del MODELLO di onboarding (solo admin): fasi e attività, categorie dell'intervista con
// le alternative, scelte di lancio, controlli bloccanti. Ogni salvataggio è una versione nuova; gli onboarding già
// in corso non cambiano finché l'AM non applica le novità.
import { useState } from "react";
import { Plus, Trash2, ChevronUp, ChevronDown, Check, X } from "lucide-react";
import { Tabs, Notice, SectionTitle, BTN, BTN_PRIMARY_OFF } from "@/components/ds";
import { confirmDialog, alertDialog } from "@/components/AppDialogs";
import { CP } from "@/lib/brand";
import { useOnb, post, INPUT, PANEL, LABEL } from "./shared";

const ICON = { background: "transparent", border: "none", color: CP.textMuted, cursor: "pointer", padding: 6, minWidth: 32, minHeight: 32, display: "inline-flex", alignItems: "center", justifyContent: "center" };
const move = (arr, i, d) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

export function TemplateEditor({ levels }) {
  const { data, error, isLoading, mutate } = useOnb("template=1");
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState("fasi");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  if (error) return <Notice danger>{error.message}</Notice>;
  if (isLoading || !data) return <div style={{ color: CP.textMuted, fontSize: 14 }}>Caricamento…</div>;
  const admin = data.me?.admin && !data.me?.readOnly;
  const t = draft || data.template;
  const set = (patch) => setDraft({ ...t, ...patch });
  const dirty = !!draft;
  const open = (data.proposals || []).filter((p) => p.status === "aperta");

  const save = async () => {
    setSaving(true);
    try {
      await post({ action: "template_save", template: t, note });
      setDraft(null); setNote("");
      await mutate();
      alertDialog("Modello salvato: vale per gli onboarding nuovi. Quelli in corso possono applicare le novità dallo Storico.");
    } catch (e) { alertDialog(e.message); }
    setSaving(false);
  };
  const resolve = async (p, accept) => {
    try { await post({ action: "proposal", proposalId: p.id, accept }); await mutate(); } catch (e) { alertDialog(e.message); }
  };

  return (
    <div>
      {!admin && <Notice>Il modello lo modifica un amministratore. Qui puoi leggerlo.</Notice>}
      {open.length > 0 && admin && (
        <section style={{ ...PANEL, marginBottom: 14 }}>
          <SectionTitle aside={`${open.length}`}>Proposte dagli onboarding</SectionTitle>
          {open.map((p) => (
            <div key={p.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
              <div style={{ flex: "1 1 240px" }}>
                <div style={{ fontSize: 14.5, color: CP.textPrimary }}>{p.title}</div>
                <div style={{ fontSize: 12.5, color: CP.textMuted }}>Fase «{p.phaseTitle || "—"}» · da {p.by} per {p.creatorName}</div>
              </div>
              <button type="button" style={BTN} onClick={() => resolve(p, true)}><Check size={14} />Aggiungi al modello</button>
              <button type="button" style={{ ...BTN, color: CP.textMuted }} onClick={() => resolve(p, false)}><X size={14} />Scarta</button>
            </div>
          ))}
        </section>
      )}

      <Tabs value={tab} onChange={setTab} small items={[["fasi", "Fasi e attività", t.phases.length], ["categorie", "Intervista", t.categories.length], ["scelte", "Scelte di lancio", (t.decisions || []).length], ["controlli", "Controlli bloccanti", t.checks.length], ["versioni", "Versioni", `v${data.template.version}`]]} />

      {tab === "fasi" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {t.phases.map((p, i) => (
            <section key={p.id || i} style={PANEL}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 240px" }}>
                  <label style={LABEL}>Fase {i + 1}</label>
                  <input value={p.title} disabled={!admin} onChange={(e) => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} style={INPUT} />
                </div>
                <div style={{ width: 170 }}>
                  <label style={LABEL}>Scadenza (giorni dal lancio)</label>
                  <input type="number" value={p.offsetDays} disabled={!admin} onChange={(e) => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, offsetDays: Number(e.target.value) } : x)) })} style={INPUT} />
                </div>
                {admin && (
                  <span style={{ display: "flex" }}>
                    <button type="button" style={ICON} aria-label="Su" onClick={() => set({ phases: move(t.phases, i, -1) })}><ChevronUp size={16} /></button>
                    <button type="button" style={ICON} aria-label="Giù" onClick={() => set({ phases: move(t.phases, i, 1) })}><ChevronDown size={16} /></button>
                    <button type="button" style={ICON} aria-label="Togli la fase" onClick={async () => { if (await confirmDialog(`Togliere la fase «${p.title}» dal modello?`, { ok: "Togli", danger: true })) set({ phases: t.phases.filter((_, j) => j !== i) }); }}><Trash2 size={16} /></button>
                  </span>
                )}
              </div>
              <div style={{ marginTop: 10 }}>
                {p.tasks.map((k, ti) => (
                  <div key={k.id || ti} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 120px auto", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
                    <input value={k.title} disabled={!admin} aria-label="Attività" onChange={(e) => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, tasks: x.tasks.map((y, z) => (z === ti ? { ...y, title: e.target.value } : y)) } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
                    <input value={k.owner} disabled={!admin} aria-label="Chi" onChange={(e) => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, tasks: x.tasks.map((y, z) => (z === ti ? { ...y, owner: e.target.value } : y)) } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
                    {admin ? (
                      <span style={{ display: "flex" }}>
                        <button type="button" style={ICON} aria-label="Su" onClick={() => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, tasks: move(x.tasks, ti, -1) } : x)) })}><ChevronUp size={15} /></button>
                        <button type="button" style={ICON} aria-label="Togli" onClick={() => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, tasks: x.tasks.filter((_, z) => z !== ti) } : x)) })}><Trash2 size={15} /></button>
                      </span>
                    ) : <span />}
                  </div>
                ))}
                {admin && <button type="button" style={{ ...BTN, marginTop: 8 }} onClick={() => set({ phases: t.phases.map((x, j) => (j === i ? { ...x, tasks: [...x.tasks, { title: "Nuova attività", owner: "AM", hint: "" }] } : x)) })}><Plus size={14} />Attività</button>}
              </div>
            </section>
          ))}
          {admin && <button type="button" style={BTN} onClick={() => set({ phases: [...t.phases, { title: "Nuova fase", offsetDays: 0, tasks: [] }] })}><Plus size={14} />Aggiungi una fase</button>}
        </div>
      )}

      {tab === "categorie" && (
        <section style={PANEL}>
          <SectionTitle aside="Livello 0–5 e alternativa da proporre se la creator dice no">Categorie dell&apos;intervista</SectionTitle>
          {t.categories.map((c, i) => (
            <div key={c.id || i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 150px minmax(0,1.4fr) auto", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}` }} className="onb-cat">
              <input value={c.label} disabled={!admin} aria-label="Categoria" onChange={(e) => set({ categories: t.categories.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
              <select value={c.level} disabled={!admin} aria-label="Livello" onChange={(e) => set({ categories: t.categories.map((x, j) => (j === i ? { ...x, level: Number(e.target.value) } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }}>
                {levels.map((l, n) => <option key={n} value={n}>{n} · {l}</option>)}
              </select>
              <input value={c.alternative} disabled={!admin} placeholder="Alternativa se dice no" aria-label="Alternativa" onChange={(e) => set({ categories: t.categories.map((x, j) => (j === i ? { ...x, alternative: e.target.value } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
              {admin ? <button type="button" style={ICON} aria-label="Togli" onClick={() => set({ categories: t.categories.filter((_, j) => j !== i) })}><Trash2 size={15} /></button> : <span />}
            </div>
          ))}
          {admin && <button type="button" style={{ ...BTN, marginTop: 8 }} onClick={() => set({ categories: [...t.categories, { label: "Nuova categoria", level: 0, alternative: "" }] })}><Plus size={14} />Categoria</button>}
          <style>{`@media (max-width: 760px){ .onb-cat{ grid-template-columns: minmax(0,1fr) auto !important } }`}</style>
        </section>
      )}

      {tab === "scelte" && (
        <section style={PANEL}>
          <SectionTitle aside="Le domande da farsi prima di aprire il profilo">Scelte di lancio</SectionTitle>
          {(t.decisions || []).map((d, i) => {
            const upd = (patch) => set({ decisions: t.decisions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            const flag = (k, label) => (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: CP.textSecondary, minHeight: 32 }}>
                <input type="checkbox" checked={!!d[k]} disabled={!admin} onChange={(e) => upd({ [k]: e.target.checked })} style={{ width: 18, height: 18, accentColor: CP.accent }} />{label}
              </label>
            );
            return (
              <div key={d.id || i} style={{ padding: "10px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
                <div style={{ display: "grid", gridTemplateColumns: "140px minmax(0,1fr) auto", gap: 8, alignItems: "center" }} className="onb-dec">
                  <input value={d.group} disabled={!admin} aria-label="Gruppo" placeholder="Gruppo" onChange={(e) => upd({ group: e.target.value })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
                  <input value={d.label} disabled={!admin} aria-label="Domanda" onChange={(e) => upd({ label: e.target.value })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
                  {admin ? <button type="button" style={ICON} aria-label="Togli" onClick={() => set({ decisions: t.decisions.filter((_, j) => j !== i) })}><Trash2 size={15} /></button> : <span />}
                </div>
                <input value={(d.options || []).join(", ")} disabled={!admin} aria-label="Opzioni" placeholder="Opzioni separate da virgola (vuoto = risposta libera)"
                  onChange={(e) => upd({ options: e.target.value.split(",").map((x) => x.trimStart()) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px", marginTop: 6 }} />
                <input value={d.hint || ""} disabled={!admin} aria-label="Spiegazione" placeholder="Spiegazione per chi decide (facoltativa)" onChange={(e) => upd({ hint: e.target.value })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px", marginTop: 6 }} />
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 4 }}>
                  {flag("required", "Blocca il lancio se manca")}
                  {flag("multi", "Più opzioni insieme")}
                  {flag("toCard", "Va nella scheda degli operatori")}
                </div>
              </div>
            );
          })}
          {admin && <button type="button" style={{ ...BTN, marginTop: 8 }} onClick={() => set({ decisions: [...(t.decisions || []), { group: "Altro", label: "Nuova scelta", options: [], hint: "", required: true, toCard: false, multi: false }] })}><Plus size={14} />Scelta</button>}
          <style>{`@media (max-width: 760px){ .onb-dec{ grid-template-columns: minmax(0,1fr) auto !important } .onb-dec > :first-child{ grid-column: 1 / -1 } }`}</style>
        </section>
      )}

      {tab === "controlli" && (
        <section style={PANEL}>
          <SectionTitle aside="Bloccano il lancio. Il singolo onboarding non li può togliere">Controlli bloccanti</SectionTitle>
          {t.checks.map((k, i) => (
            <div key={k.id || i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
              <input value={k.label} disabled={!admin} aria-label="Controllo" onChange={(e) => set({ checks: t.checks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={{ ...INPUT, minHeight: 36, padding: "6px 10px" }} />
              <span style={{ fontSize: 12.5, color: CP.textMuted, whiteSpace: "nowrap" }}>{k.auto ? "lo calcola l'app" : "si spunta"}</span>
              {admin && !k.auto ? <button type="button" style={ICON} aria-label="Togli" onClick={() => set({ checks: t.checks.filter((_, j) => j !== i) })}><Trash2 size={15} /></button> : <span style={{ width: 32 }} />}
            </div>
          ))}
          {admin && <button type="button" style={{ ...BTN, marginTop: 8 }} onClick={() => set({ checks: [...t.checks, { label: "Nuovo controllo", auto: "" }] })}><Plus size={14} />Controllo</button>}
        </section>
      )}

      {tab === "versioni" && (
        <section style={PANEL}>
          <SectionTitle>Versioni del modello</SectionTitle>
          {(data.log || []).length === 0 && <div style={{ fontSize: 13.5, color: CP.textMuted }}>Il modello non è ancora stato modificato: è quello di partenza (v1), ricavato dal template di ClickUp.</div>}
          {(data.log || []).map((l) => (
            <div key={l.version} style={{ display: "flex", gap: 10, padding: "7px 0", borderTop: `1px solid ${CP.borderSoft}`, fontSize: 13.5 }}>
              <span style={{ color: CP.textPrimary, minWidth: 34 }}>v{l.version}</span>
              <span style={{ color: CP.textSecondary, flex: 1 }}>{l.note || "—"}</span>
              <span style={{ color: CP.textMuted, whiteSpace: "nowrap" }}>{l.by} · {new Date(l.at).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}</span>
            </div>
          ))}
        </section>
      )}

      {admin && dirty && (
        <div className="hoc-dock" style={{ position: "sticky", bottom: 12, marginTop: 14, ...PANEL, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cosa hai cambiato (facoltativo)" style={{ ...INPUT, flex: "1 1 220px", width: "auto" }} aria-label="Nota della versione" />
          <button type="button" style={BTN} onClick={() => setDraft(null)}>Annulla</button>
          <button type="button" style={BTN_PRIMARY_OFF(saving)} disabled={saving} onClick={save}>Salva come v{data.template.version + 1}</button>
        </div>
      )}
    </div>
  );
}
