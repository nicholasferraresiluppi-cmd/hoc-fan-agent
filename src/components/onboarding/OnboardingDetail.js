"use client";
// Scheda di un onboarding: Percorso · Intervista · Scelte di lancio · Scheda rapida · Controllo lancio · Storico.
// L'AM può modificare tutto ciò che è della sua creator; i controlli bloccanti vengono dal modello.
import { useState } from "react";
import { Plus, Pencil, EyeOff, Eye, Trash2, Lightbulb, Rocket, Archive, RotateCcw, Check, ExternalLink } from "lucide-react";
import { Tabs, Segmented, Notice, EmptyState, SectionTitle, BTN, BTN_PRIMARY, BTN_PRIMARY_OFF } from "@/components/ds";
import { confirmDialog, promptDialog, alertDialog } from "@/components/AppDialogs";
import { CP } from "@/lib/brand";
import { useOnb, post, INPUT, PANEL, LABEL, StatePill, Bar, shortDate, whenLabel } from "./shared";

const SMALL = { ...BTN, minHeight: 32, padding: "4px 10px", fontSize: 13 };
const LINK = { background: "transparent", border: "none", padding: "4px 6px", color: CP.textMuted, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5, minHeight: 32 };

export function OnboardingDetail({ id, onDeleted }) {
  const { data, error, isLoading, mutate } = useOnb(`id=${encodeURIComponent(id)}`);
  const [tab, setTab] = useState("percorso");
  const [busy, setBusy] = useState(false);

  if (error) return <Notice danger>{error.message}</Notice>;
  if (isLoading || !data) return <div style={{ color: CP.textMuted, fontSize: 14 }}>Caricamento…</div>;

  const ro = data.me?.readOnly;
  const it = data.item;
  const run = async (op) => {
    if (ro) return;
    setBusy(true);
    try {
      const j = await post({ action: "op", id, op });
      await mutate({ ...data, ...j }, { revalidate: false });
    } catch (e) { alertDialog(e.message); }
    setBusy(false);
  };
  const blockN = data.checks.filter((c) => !c.ok).length;

  return (
    <div style={{ opacity: busy ? 0.7 : 1, transition: "opacity .15s" }}>
      <Header data={data} run={run} ro={ro} onDeleted={onDeleted} />
      {ro && <Notice>Stai guardando come un altro utente: qui si legge e basta.</Notice>}
      <Tabs value={tab} onChange={setTab} items={[
        ["percorso", "Percorso", `${data.phases.filter((p) => p.state === "chiusa").length}/${data.phases.length}`],
        ["intervista", "Intervista contenuti", data.perimeter.complete ? "✓" : ""],
        ["scelte", "Scelte di lancio", data.decisions.complete ? "✓" : `${data.decisions.missing.length}`],
        ["scheda", "Scheda rapida", data.card.ready ? "✓" : ""],
        ["lancio", "Controllo lancio", blockN ? String(blockN) : "✓"],
        ["storico", "Storico"],
      ]} />
      {tab === "percorso" && <Percorso data={data} run={run} ro={ro} id={id} />}
      {tab === "intervista" && <Intervista data={data} run={run} ro={ro} />}
      {tab === "scelte" && <Scelte data={data} run={run} ro={ro} />}
      {tab === "scheda" && <Scheda data={data} run={run} ro={ro} />}
      {tab === "lancio" && <Lancio data={data} run={run} ro={ro} />}
      {tab === "storico" && <Storico it={it} />}
      <style>{`@media (max-width: 860px){ .onb-grid{ grid-template-columns: minmax(0,1fr) !important } }`}</style>
    </div>
  );
}

function Header({ data, run, ro, onDeleted }) {
  const it = data.item;
  const isAdmin = data.me?.admin;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", margin: "0 0 16px" }}>
      <div style={{ flex: "1 1 260px" }}>
        <div style={{ fontSize: 28, fontWeight: 500, color: CP.textPrimary, lineHeight: 1.15 }}>
          {it.creatorName} <span style={{ color: CP.textMuted, fontWeight: 400 }}>{it.status === "attivo" ? whenLabel(data.daysToLaunch) : it.status === "lanciato" ? "· lanciata" : "· archiviato"}</span>
        </div>
        <div style={{ fontSize: 13, color: CP.textMuted, marginTop: 4 }}>
          Lancio {shortDate(it.launchDate)} · modello v{it.templateVersion}
          {it.templateVersion < data.templateVersion && " (c'è una versione più nuova: vedi Storico)"}
        </div>
        <LinkCreator it={it} run={run} ro={ro} />
      </div>
      {!ro && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: CP.textMuted }}>
            Data di lancio
            <input type="date" value={it.launchDate} onChange={(e) => e.target.value && run({ type: "launch_date", date: e.target.value })} style={{ ...INPUT, width: "auto", minHeight: 36, padding: "5px 10px" }} />
          </label>
          {it.status !== "archiviato" ? (
            <button type="button" style={SMALL} onClick={async () => { if (await confirmDialog(`Archiviare l'onboarding di ${it.creatorName}? Non compare più tra quelli in corso.`, { ok: "Archivia" })) run({ type: "status", status: "archiviato" }); }}><Archive size={14} />Archivia</button>
          ) : (
            <button type="button" style={SMALL} onClick={() => run({ type: "status", status: "attivo" })}><RotateCcw size={14} />Riapri</button>
          )}
          {isAdmin && (
            <button type="button" style={{ ...SMALL, color: CP.accentRed }} onClick={async () => {
              if (!(await confirmDialog(`Cancellare per sempre l'onboarding di ${it.creatorName}? Note e storico vanno persi.`, { ok: "Cancella", danger: true }))) return;
              try { await post({ action: "delete", id: it.id }); onDeleted?.(); } catch (e) { alertDialog(e.message); }
            }}><Trash2 size={14} />Cancella</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Collegamento alla creator «live» dell'app: serve perché la scheda rapida arrivi nel turno. */
function LinkCreator({ it, run, ro }) {
  const [openSel, setOpenSel] = useState(false);
  const { data } = useOnb(openSel || it.creatorSlug ? "creators=1" : null);
  const creators = data?.creators || [];
  const linked = creators.find((c) => c.slug === it.creatorSlug);
  if (it.creatorSlug && !openSel) {
    return (
      <div style={{ fontSize: 12.5, color: CP.textMuted, marginTop: 4 }}>
        Collegata a «{linked?.name || it.creatorSlug}»: la scheda rapida arriva agli operatori nel turno.
        {!ro && <button type="button" style={LINK} onClick={() => setOpenSel(true)}>cambia</button>}
      </div>
    );
  }
  if (!openSel) {
    return (
      <div style={{ fontSize: 12.5, color: CP.attn || CP.accentRed, marginTop: 4 }}>
        Non ancora collegata a una creator dell&apos;app: la scheda rapida non arriva agli operatori.
        {!ro && <button type="button" style={LINK} onClick={() => setOpenSel(true)}>collega</button>}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
      <select defaultValue={it.creatorSlug || ""} aria-label="Creator da collegare" style={{ ...INPUT, width: "auto", minHeight: 34, padding: "4px 10px", fontSize: 14 }}
        onChange={(e) => { run({ type: "link_creator", creatorSlug: e.target.value }); setOpenSel(false); }}>
        <option value="">{data ? "Nessuna" : "Caricamento…"}</option>
        {creators.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
      <button type="button" style={LINK} onClick={() => setOpenSel(false)}>annulla</button>
    </div>
  );
}

// ---------------------------------------------------------------- Percorso

function Percorso({ data, run, ro, id }) {
  const it = data.item;
  const [sel, setSel] = useState(data.currentPhase);
  const ph = it.phases[sel] || it.phases[0];
  const meta = data.phases[sel] || data.phases[0];
  const [newTask, setNewTask] = useState("");
  const [note, setNote] = useState("");

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, margin: "0 0 14px" }}>
        {it.phases.map((p, i) => {
          const m = data.phases[i];
          const on = i === sel;
          return (
            <button key={p.id} type="button" onClick={() => setSel(i)} aria-pressed={on}
              style={{ textAlign: "left", cursor: "pointer", background: CP.surface, color: CP.textPrimary, borderRadius: 10, padding: "10px 12px", border: `1px solid ${on ? CP.accent : CP.border}`, boxShadow: on ? `0 0 0 1px ${CP.accent}` : "none", minHeight: 44 }}>
              <div style={{ fontSize: 12, color: CP.textMuted }}>Fase {i + 1}</div>
              <div style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.3, margin: "2px 0 6px" }}>{p.title}</div>
              <div style={{ fontSize: 12, color: m.state === "in_ritardo" ? (CP.attn || CP.accentRed) : CP.textMuted, marginBottom: 6, whiteSpace: "nowrap" }}>entro {shortDate(m.due)}</div>
              <Bar pct={m.progress.pct} done={m.state === "chiusa"} />
            </button>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1fr)", gap: 14 }} className="onb-grid">
        <section style={PANEL}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <StatePill state={meta.state} />
            <span style={{ fontSize: 13, color: CP.textMuted }}>{meta.progress.done} su {meta.progress.total} fatte</span>
            {!ro && (
              <label style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: CP.textMuted }}>
                Scadenza
                <input type="date" value={meta.due} onChange={(e) => run({ type: "phase_due", phaseId: ph.id, due: e.target.value })} style={{ ...INPUT, width: "auto", minHeight: 32, padding: "3px 8px", fontSize: 14 }} />
                {ph.dueOverride && <button type="button" style={LINK} onClick={() => run({ type: "phase_due", phaseId: ph.id, due: "" })}>dal lancio</button>}
              </label>
            )}
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 500, margin: "10px 0 6px", color: CP.textPrimary }}>{ph.title}</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {ph.tasks.map((t) => <TaskRow key={t.id} t={t} ph={ph} run={run} ro={ro} id={id} />)}
          </ul>
          {!ro && (
            <form onSubmit={(e) => { e.preventDefault(); if (newTask.trim()) { run({ type: "task_add", phaseId: ph.id, title: newTask }); setNewTask(""); } }}
              style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Aggiungi un'attività solo per questa creator" style={INPUT} aria-label="Nuova attività" />
              <button type="submit" style={BTN}><Plus size={14} />Aggiungi</button>
            </form>
          )}

          <SectionTitle aside={ph.notes?.length ? `${ph.notes.length}` : ""}><span style={{ display: "block", marginTop: 18 }}>Note</span></SectionTitle>
          {!ro && (
            <form onSubmit={(e) => { e.preventDefault(); if (note.trim()) { run({ type: "note_add", phaseId: ph.id, text: note }); setNote(""); } }} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cosa si è deciso, cosa ha detto la creator…" style={INPUT} aria-label="Nuova nota" />
              <button type="submit" style={BTN}>Salva</button>
            </form>
          )}
          {(ph.notes || []).map((n) => (
            <div key={n.id} style={{ padding: "8px 0", borderTop: `1px solid ${CP.borderSoft}`, fontSize: 14, color: CP.textSecondary }}>
              {n.text}
              <div style={{ fontSize: 12, color: CP.textMuted }}>{n.by} · {new Date(n.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
            </div>
          ))}
          {!ph.notes?.length && <div style={{ fontSize: 13, color: CP.textMuted }}>Nessuna nota su questa fase.</div>}
        </section>

        <section style={PANEL}>
          <SectionTitle>Cosa blocca il lancio</SectionTitle>
          {data.blockers.filter((b) => b.kind !== "verifica").length === 0 && <div style={{ fontSize: 14, color: CP.accentGreen, marginBottom: 6 }}>Niente: si può lanciare.</div>}
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {data.blockers.map((b, i) => (
              <li key={i} style={{ display: "flex", gap: 10, justifyContent: "space-between", padding: "9px 0", borderTop: i ? `1px solid ${CP.borderSoft}` : "none", fontSize: 14, color: CP.textSecondary }}>
                <span>{b.text}</span>
                <span style={{ fontSize: 12, color: b.kind === "blocca" ? CP.accentRed : b.kind === "verifica" ? CP.textMuted : (CP.attn || CP.accentRed), whiteSpace: "nowrap" }}>{b.kind === "blocca" ? "Blocca" : b.kind === "verifica" ? "Da verificare" : "In ritardo"}</span>
              </li>
            ))}
          </ul>
          <p style={{ fontSize: 12.5, color: CP.textMuted, marginTop: 10 }}>Si aggiorna da solo: quando una cosa si sblocca, sparisce da qui.</p>
        </section>
      </div>
    </>
  );
}

function TaskRow({ t, ph, run, ro, id }) {
  const edit = async () => {
    const title = await promptDialog("Testo dell'attività", { defaultValue: t.title });
    if (title == null) return;
    const owner = await promptDialog("Chi la fa (es. AM, Referente)", { defaultValue: t.owner });
    run({ type: "task_edit", phaseId: ph.id, taskId: t.id, title, ...(owner != null ? { owner } : {}) });
  };
  const propose = async () => {
    if (!(await confirmDialog(`Proporre «${t.title}» per il modello? Un admin decide se aggiungerla per tutte le creator.`, { ok: "Proponi" }))) return;
    try { await post({ action: "propose", id, phaseId: ph.id, title: t.title }); alertDialog("Proposta inviata"); } catch (e) { alertDialog(e.message); }
  };
  return (
    <li style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderTop: `1px solid ${CP.borderSoft}`, opacity: t.skipped ? 0.5 : 1 }}>
      <input type="checkbox" checked={!!t.done} disabled={ro || t.skipped} aria-label={t.title}
        onChange={(e) => run({ type: "task_toggle", phaseId: ph.id, taskId: t.id, done: e.target.checked })}
        style={{ width: 20, height: 20, marginTop: 2, accentColor: CP.accent, flex: "none" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, color: CP.textPrimary, textDecoration: t.skipped ? "line-through" : "none" }}>
          {t.title} {t.custom && <span style={{ fontSize: 11.5, color: CP.accentSoftText, marginLeft: 4 }}>solo qui</span>}
        </div>
        {t.hint && <div style={{ fontSize: 12.5, color: CP.textMuted }}>{t.hint}</div>}
        {t.href && <a href={t.href} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: CP.accentSoftText, display: "inline-flex", alignItems: "center", gap: 4, minHeight: 28 }}>Apri nell&apos;app<ExternalLink size={12} /></a>}
        {t.done && t.doneBy && <div style={{ fontSize: 12, color: CP.textMuted }}>Fatto da {t.doneBy}</div>}
        {t.skipped && <div style={{ fontSize: 12, color: CP.textMuted }}>Non serve per questa creator</div>}
      </div>
      <span style={{ fontSize: 12.5, color: CP.textMuted, whiteSpace: "nowrap", marginTop: 2 }}>{t.owner}</span>
      {!ro && (
        <span style={{ display: "flex", flex: "none" }}>
          <button type="button" style={LINK} onClick={edit} aria-label="Modifica"><Pencil size={14} /></button>
          {t.custom ? (
            <>
              <button type="button" style={LINK} onClick={propose} aria-label="Proponi al modello" title="Proponi al modello"><Lightbulb size={14} /></button>
              <button type="button" style={LINK} aria-label="Togli" onClick={async () => { if (await confirmDialog(`Togliere «${t.title}»?`, { ok: "Togli", danger: true })) run({ type: "task_remove", phaseId: ph.id, taskId: t.id }); }}><Trash2 size={14} /></button>
            </>
          ) : (
            <button type="button" style={LINK} aria-label={t.skipped ? "Serve di nuovo" : "Non serve"} title={t.skipped ? "Serve di nuovo" : "Non serve per questa creator"}
              onClick={() => run({ type: "task_skip", phaseId: ph.id, taskId: t.id, skipped: !t.skipped })}>{t.skipped ? <Eye size={14} /> : <EyeOff size={14} />}</button>
          )}
        </span>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- Intervista

function Intervista({ data, run, ro }) {
  const iv = data.item.interview;
  const p = data.perimeter;
  const [f, setF] = useState({ persona: iv.persona, strengths: iv.strengths, excludedTopics: iv.excludedTopics, reviewDate: iv.reviewDate });
  const dirty = ["persona", "strengths", "excludedTopics", "reviewDate"].some((k) => (f[k] || "") !== (iv[k] || ""));
  const addCat = async () => {
    const label = await promptDialog("Nuova categoria (es. Cosplay, Lingerie di pizzo)");
    if (!label) return;
    const lv = await promptDialog(`Livello da 0 a 5 (${data.levels.map((l, i) => `${i} ${l.toLowerCase()}`).join(", ")})`, { defaultValue: "0" });
    const alternative = await promptDialog("Alternativa da proporre se dice no (facoltativa)", { defaultValue: "" });
    run({ type: "category_add", label, level: Number(lv) || 0, alternative: alternative || "" });
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", gap: 14 }} className="onb-grid">
      <section style={PANEL}>
        <SectionTitle aside={`${p.si.length + p.dopo.length + p.no.length} su ${data.categories.length} risposte`}>Cosa fa, cosa no, cosa più avanti</SectionTitle>
        {data.categories.map((c) => (
          <div key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", padding: "8px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
            <span style={{ fontSize: 14.5, color: CP.textPrimary }}>{c.label}{c.custom && <span style={{ fontSize: 11.5, color: CP.accentSoftText, marginLeft: 6 }}>solo qui</span>}</span>
            <Segmented value={iv.answers[c.id] || ""} onChange={(v) => !ro && run({ type: "answer", categoryId: c.id, value: v === iv.answers[c.id] ? "" : v })}
              items={[["si", "Sì"], ["dopo", "Più avanti"], ["no", "No"]]} />
          </div>
        ))}
        {!ro && <button type="button" style={{ ...BTN, marginTop: 12 }} onClick={addCat}><Plus size={14} />Aggiungi una categoria</button>}

        <SectionTitle><span style={{ display: "block", marginTop: 20 }}>Personaggio e regole</span></SectionTitle>
        <label style={LABEL}>Chi è, in poche righe (personaggio e tono)</label>
        <textarea value={f.persona} onChange={(e) => setF({ ...f, persona: e.target.value })} rows={2} style={{ ...INPUT, resize: "vertical" }} disabled={ro} />
        <label style={{ ...LABEL, marginTop: 10 }}>Punti di forza emersi (anche dalla prova)</label>
        <input value={f.strengths} onChange={(e) => setF({ ...f, strengths: e.target.value })} style={INPUT} disabled={ro} />
        <label style={{ ...LABEL, marginTop: 10 }}>Argomenti da non toccare mai</label>
        <input value={f.excludedTopics} onChange={(e) => setF({ ...f, excludedTopics: e.target.value })} style={INPUT} disabled={ro} />
        <label style={{ ...LABEL, marginTop: 10 }}>Data di revisione del perimetro</label>
        <input type="date" value={f.reviewDate} onChange={(e) => setF({ ...f, reviewDate: e.target.value })} style={{ ...INPUT, width: "auto" }} disabled={ro} />
        {!ro && dirty && <div style={{ marginTop: 12 }}><button type="button" style={BTN_PRIMARY} onClick={() => run({ type: "interview_fields", ...f })}>Salva</button></div>}

        {!ro && (
          <label style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 18, padding: "12px", border: `1px solid ${CP.border}`, borderRadius: 10, fontSize: 14.5, color: CP.textPrimary, cursor: "pointer" }}>
            <input type="checkbox" checked={!!iv.confirmedWithCreator} onChange={(e) => run({ type: "interview_fields", confirmedWithCreator: e.target.checked })}
              style={{ width: 20, height: 20, accentColor: CP.accent }} />
            Perimetro riletto con la creator
            <span style={{ fontSize: 12.5, color: CP.textMuted, marginLeft: "auto" }}>{p.complete ? "ogni cambio va riletto" : "prima rispondi a tutto"}</span>
          </label>
        )}
      </section>

      <section style={PANEL}>
        <div style={{ fontSize: 12.5, color: CP.textMuted }}>Livello massimo oggi</div>
        <div style={{ fontSize: 40, fontWeight: 500, color: CP.textPrimary, lineHeight: 1.1 }}>Livello {p.level}</div>
        <div style={{ fontSize: 13.5, color: CP.textMuted, marginBottom: 14 }}>{p.levelName}{p.dopo.length ? " · alcune cose più avanti" : ""}</div>
        <SectionTitle>Al posto dei «no» proponiamo</SectionTitle>
        {p.alternatives.length === 0 && (
          <div style={{ fontSize: 13.5, color: CP.textMuted }}>
            {p.si.length + p.dopo.length + p.no.length === 0
              ? "Rispondi alle categorie: qui compaiono le alternative da proporre al posto dei «no»."
              : p.no.length + p.dopo.length ? "Nessuna alternativa nel modello per queste voci." : "Nessun limite: si usa il catalogo completo, salendo per gradi."}
          </div>
        )}
        {p.alternatives.map((a) => (
          <div key={a.id} style={{ padding: "8px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
            <div style={{ fontSize: 13.5, fontWeight: 500, color: CP.textPrimary }}>{a.label}{a.later ? " (più avanti)" : ""}</div>
            <div style={{ fontSize: 13, color: CP.textSecondary }}>{a.alternative}</div>
          </div>
        ))}
        <SectionTitle><span style={{ display: "block", marginTop: 16 }}>Richiesta di contenuti proposta</span></SectionTitle>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: CP.textSecondary, lineHeight: 1.6 }}>
          {data.request.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
        <p style={{ fontSize: 12.5, color: CP.textMuted, marginTop: 10 }}>Il catalogo completo è nel PLAYBOOK - SALES su ClickUp: «→ MENU CONTENUTI».</p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Scelte di lancio

function Scelte({ data, run, ro }) {
  const ld = data.decisions;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", gap: 14 }} className="onb-grid">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {ld.groups.map((g) => (
          <section key={g.name} style={PANEL}>
            <SectionTitle aside={`${g.items.filter((d) => d.decided).length} su ${g.items.length}`}>{g.name}</SectionTitle>
            {g.items.map((d) => <DecisionRow key={d.id} d={d} run={run} ro={ro} />)}
          </section>
        ))}
        {ld.groups.length === 0 && <EmptyState title="Nessuna scelta nel modello">Le scelte di lancio si aggiungono dal modello.</EmptyState>}
      </div>
      <section style={{ ...PANEL, alignSelf: "start" }}>
        <SectionTitle>{ld.complete ? "Tutto deciso" : `${ld.missing.length} da decidere`}</SectionTitle>
        {ld.missing.map((d) => <div key={d.id} style={{ fontSize: 14, color: CP.textSecondary, padding: "5px 0" }}>{d.label}</div>)}
        {ld.complete && <div style={{ fontSize: 14, color: CP.accentGreen }}>Il controllo «Scelte di lancio decise» è verde.</div>}
        {ld.warnings.length > 0 && (
          <>
            <SectionTitle><span style={{ display: "block", marginTop: 16 }}>Da verificare</span></SectionTitle>
            {ld.warnings.map((w, i) => <div key={i} style={{ fontSize: 13.5, color: CP.attn || CP.textSecondary, padding: "5px 0" }}>{w}</div>)}
          </>
        )}
        <p style={{ fontSize: 12.5, color: CP.textMuted, marginTop: 14 }}>
          Non c&apos;è una risposta giusta per tutte: c&apos;è una risposta decisa per questa creator. Le scelte su profilo, prezzo, live, canali e percorso del fan finiscono nella scheda rapida degli operatori.
        </p>
      </section>
    </div>
  );
}

function DecisionRow({ d, run, ro }) {
  const [note, setNote] = useState(d.answer.note);
  const dirty = (note || "") !== (d.answer.note || "");
  const pick = (opt) => {
    if (ro) return;
    const cur = d.answer.choice;
    const choice = d.multi ? (cur.includes(opt) ? cur.filter((c) => c !== opt) : [...cur, opt]) : (cur[0] === opt ? [] : [opt]);
    run({ type: "decision", decisionId: d.id, choice });
  };
  return (
    <div style={{ padding: "12px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: CP.textPrimary }}>{d.label}</span>
        {!d.required && <span style={{ fontSize: 12, color: CP.textMuted }}>facoltativa</span>}
        {d.multi && <span style={{ fontSize: 12, color: CP.textMuted }}>anche più di una</span>}
        {d.toCard && <span style={{ fontSize: 12, color: CP.accentSoftText }}>va agli operatori</span>}
        <span style={{ marginLeft: "auto", fontSize: 12, color: d.decided ? CP.accentGreen : CP.textMuted }}>{d.decided ? "decisa" : "da decidere"}</span>
      </div>
      {d.hint && <div style={{ fontSize: 13, color: CP.textMuted, margin: "3px 0 0" }}>{d.hint}</div>}
      {d.options.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }} role={d.multi ? "group" : "radiogroup"} aria-label={d.label}>
          {d.options.map((o) => {
            const on = d.answer.choice.includes(o);
            return (
              <button key={o} type="button" disabled={ro} aria-pressed={on} onClick={() => pick(o)}
                style={{ display: "inline-flex", alignItems: "center", gap: 4, textAlign: "left", maxWidth: "100%", minHeight: 36, padding: "6px 12px", borderRadius: 999, fontSize: 13.5, cursor: ro ? "default" : "pointer", background: on ? CP.accentSoft || CP.surface : CP.surface, color: on ? CP.textPrimary : CP.textSecondary, border: `1px solid ${on ? CP.accent : CP.border}` }}>
                {on && <Check size={13} />}{o}
              </button>
            );
          })}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (dirty) run({ type: "decision", decisionId: d.id, note }); }} style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input value={note} onChange={(e) => setNote(e.target.value)} disabled={ro} aria-label={`Nota: ${d.label}`}
          placeholder={d.options.length ? "Nota (facoltativa): indirizzo, dettagli, perché" : "Scrivi la decisione"} style={{ ...INPUT, minHeight: 38, padding: "6px 10px" }} />
        {!ro && dirty && <button type="submit" style={BTN}>Salva</button>}
      </form>
      {d.answer.by && <div style={{ fontSize: 12, color: CP.textMuted, marginTop: 4 }}>Ultima modifica: {d.answer.by}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Scheda rapida

const FIELDS = [
  ["chiE", "Chi è, in 3 righe", 3],
  ["profilo", "Profilo e da dove arrivano i fan", 4],
  ["vendere", "Cosa vendere (livello, cosa spingere)", 3],
  ["maiPromettere", "Mai dire, mai promettere", 3],
  ["priorita", "Priorità del turno (una per riga)", 3],
  ["prezzi", "Prezzi chiave", 2],
  ["aiuto", "Se c'è un dubbio: a chi chiedere", 2],
];

function Scheda({ data, run, ro }) {
  const own = data.item.scheda || {};
  const [f, setF] = useState(Object.fromEntries(FIELDS.map(([k]) => [k, own[k] || ""])));
  const dirty = FIELDS.some(([k]) => (f[k] || "") !== (own[k] || ""));
  const card = data.card;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", gap: 14 }} className="onb-grid">
      <section style={PANEL}>
        <SectionTitle aside="Vuoto = usa la proposta dall'intervista e dalle scelte di lancio">Cosa vede l'operatore</SectionTitle>
        {FIELDS.map(([k, label, rows]) => (
          <div key={k} style={{ marginBottom: 12 }}>
            <label style={LABEL}>{label}{card.generated?.[k] && !f[k] ? (k === "profilo" ? " · proposta dalle scelte di lancio" : " · proposta dall'intervista") : ""}</label>
            <textarea rows={rows} value={f[k]} placeholder={card.generated?.[k] ? card[k] : ""} onChange={(e) => setF({ ...f, [k]: e.target.value })}
              style={{ ...INPUT, resize: "vertical" }} disabled={ro} />
          </div>
        ))}
        {!ro && <button type="button" style={BTN_PRIMARY_OFF(!dirty)} disabled={!dirty} onClick={() => run({ type: "scheda", ...f })}>Salva la scheda</button>}
      </section>
      <section style={{ ...PANEL, alignSelf: "start" }}>
        <SectionTitle aside={card.ready ? "pronta" : "incompleta: non viene mostrata"}>Anteprima nel turno</SectionTitle>
        <QuickCardBody card={card} />
      </section>
    </div>
  );
}

export function QuickCardBody({ card }) {
  const rows = [["Chi è", card.chiE], ["Profilo e fan", card.profilo], ["Cosa vendere", card.vendere], ["Mai promettere", card.maiPromettere], ["Priorità", card.priorita], ["Prezzi chiave", card.prezzi], ["Se c'è un dubbio", card.aiuto]];
  return (
    <div>
      {rows.filter(([, v]) => v).map(([l, v]) => (
        <div key={l} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12.5, color: CP.textMuted }}>{l}</div>
          <div style={{ fontSize: 14, color: CP.textPrimary, whiteSpace: "pre-line", lineHeight: 1.5 }}>{v}</div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Controllo lancio

function Lancio({ data, run, ro }) {
  const it = data.item;
  return (
    <section style={PANEL}>
      <SectionTitle aside="I controlli vengono dal modello: qui se ne segna lo stato">{data.ready ? "Pronto per il lancio" : `${data.checks.filter((c) => !c.ok).length} cose mancano`}</SectionTitle>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {data.checks.map((c) => {
          const manual = !c.auto || (c.auto === "altre_persone" && c.applies);
          return (
            <li key={c.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0", borderTop: `1px solid ${CP.borderSoft}` }}>
              <input type="checkbox" checked={!!c.ok} disabled={ro || !manual} aria-label={c.label}
                onChange={(e) => run({ type: "check", checkId: c.id, ok: e.target.checked })}
                style={{ width: 20, height: 20, accentColor: CP.accent, flex: "none" }} />
              <span style={{ flex: 1, fontSize: 14.5, color: c.applies ? CP.textPrimary : CP.textMuted }}>{c.label}</span>
              <span style={{ fontSize: 12.5, color: CP.textMuted, whiteSpace: "nowrap" }}>{c.how}</span>
              <span style={{ fontSize: 12, fontWeight: 500, color: c.ok ? CP.accentGreen : CP.accentRed, width: 28, textAlign: "right" }}>{c.ok ? "Sì" : "No"}</span>
            </li>
          );
        })}
      </ul>
      {!ro && it.status === "attivo" && (
        <button type="button" style={{ ...BTN_PRIMARY_OFF(!data.ready), marginTop: 16 }} disabled={!data.ready}
          onClick={async () => { if (await confirmDialog(`Confermi il lancio di ${it.creatorName}?`, { ok: "Conferma" })) run({ type: "status", status: "lanciato" }); }}>
          <Rocket size={15} />{data.ready ? "Conferma il lancio" : "Lancio bloccato"}
        </button>
      )}
      {it.status === "lanciato" && <Notice><Check size={14} /> Lancio confermato. La scheda rapida resta agli operatori finché l'onboarding non viene archiviato.</Notice>}
    </section>
  );
}

// ---------------------------------------------------------------- Storico

function Storico({ it }) {
  const { data } = useOnb("template=1");
  const latest = data?.template?.version;
  const [busy, setBusy] = useState(false);
  const { mutate } = useOnb(`id=${encodeURIComponent(it.id)}`);
  const apply = async () => {
    if (!(await confirmDialog(`Portare in questo onboarding le novità del modello v${latest}? Si aggiungono solo le voci che mancano: niente di ciò che hai cambiato viene toccato.`, { ok: "Applica" }))) return;
    setBusy(true);
    try { await post({ action: "op", id: it.id, op: { type: "apply_template" } }); await mutate(); } catch (e) { alertDialog(e.message); }
    setBusy(false);
  };
  return (
    <section style={PANEL}>
      {latest && latest > it.templateVersion && (
        <Notice>
          Questo onboarding usa il modello v{it.templateVersion}; quello attuale è il v{latest}.{" "}
          <button type="button" style={{ ...SMALL, marginLeft: 6 }} onClick={apply} disabled={busy}>Applica le novità</button>
        </Notice>
      )}
      <SectionTitle>Storico delle modifiche</SectionTitle>
      {(it.history || []).length === 0 && <EmptyState title="Ancora niente">Ogni spunta, nota e modifica finisce qui con chi l&apos;ha fatta.</EmptyState>}
      {(it.history || []).map((h, i) => (
        <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderTop: i ? `1px solid ${CP.borderSoft}` : "none", fontSize: 13.5 }}>
          <span style={{ color: CP.textMuted, whiteSpace: "nowrap", minWidth: 110 }}>{new Date(h.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          <span style={{ color: CP.textPrimary }}>{h.action}{h.detail ? <span style={{ color: CP.textSecondary }}> — {h.detail}</span> : null}</span>
          <span style={{ marginLeft: "auto", color: CP.textMuted, whiteSpace: "nowrap" }}>{h.by}</span>
        </div>
      ))}
    </section>
  );
}
