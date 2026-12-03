"use client";
/**
 * /admin/onboarding-creator — Onboarding guidato delle creator (3/12/2026).
 * Al posto del documento da leggere su ClickUp: una scheda per ogni creator in arrivo, con le
 * fasi e le date calcolate dal lancio, l'intervista sui contenuti che scrive da sola perimetro,
 * alternative e richiesta, la scheda rapida che arriva agli operatori nel turno e i controlli
 * che bloccano il lancio. Il modello lo modifica un admin (vista «Modello»); l'AM adatta
 * l'onboarding della sua creator (attività, date, note, categorie, scheda).
 */
import { useEffect, useState } from "react";
import { Plus, ChevronLeft, Settings2 } from "lucide-react";
import { PageHead, EmptyState, Notice, Spiega, BTN, BTN_PRIMARY, BTN_PRIMARY_OFF } from "@/components/ds";
import { Modal } from "@/components/cp-style";
import { CP } from "@/lib/brand";
import { useOnb, post, INPUT, LABEL, PANEL, StatePill, Bar, shortDate, whenLabel } from "@/components/onboarding/shared";
import { OnboardingDetail } from "@/components/onboarding/OnboardingDetail";
import { TemplateEditor } from "@/components/onboarding/TemplateEditor";

const LEVELS = ["Vestita / lingerie", "Vedo-non-vedo", "Topless", "Nudo", "Mi tocco", "Esplicito pieno"];

function setQuery(key, val) {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("id"); u.searchParams.delete("vista");
    if (val) u.searchParams.set(key, val);
    window.history.replaceState(window.history.state, "", u.pathname + u.search);
  } catch {}
}

export default function OnboardingCreatorPage() {
  const [sel, setSel] = useState(null);       // id dell'onboarding aperto
  const [vista, setVista] = useState(null);   // null | "modello"
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("id")) setSel(sp.get("id"));
      if (sp.get("vista") === "modello") setVista("modello");
    } catch {}
  }, []);
  const { data, error, isLoading, mutate } = useOnb(sel || vista ? null : "");
  const open = (id) => { setSel(id); setVista(null); setQuery("id", id); window.scrollTo(0, 0); };
  const back = () => { setSel(null); setVista(null); setQuery(); mutate(); };
  const ro = data?.me?.readOnly;

  if (vista === "modello") {
    return (
      <Wrap>
        <BackLink onClick={back} />
        <PageHead crumbs={[{ label: "Onboarding creator" }, { label: "Modello" }]} title="Modello di onboarding"
          subtitle="Vale per gli onboarding nuovi. Quelli in corso restano come sono finché non applicano le novità." />
        <TemplateEditor levels={LEVELS} />
      </Wrap>
    );
  }
  if (sel) {
    return (
      <Wrap>
        <BackLink onClick={back} />
        <OnboardingDetail key={sel} id={sel} onDeleted={back} />
      </Wrap>
    );
  }

  const items = data?.items || [];
  const active = items.filter((i) => i.status !== "archiviato");
  const archived = items.filter((i) => i.status === "archiviato");
  return (
    <Wrap>
      <PageHead crumbs={[{ label: "Onboarding creator" }]} title="Onboarding creator"
        subtitle="Ogni creator in arrivo: a che punto è, cosa blocca il lancio, chi deve fare cosa."
        actions={<>
          <button type="button" style={{ ...BTN, minHeight: 34, padding: "6px 12px" }} onClick={() => { setVista("modello"); setQuery("vista", "modello"); }}>
            <Settings2 size={14} />Modello{data?.openProposals ? ` · ${data.openProposals} proposte` : ""}
          </button>
          {!ro && <button type="button" style={BTN_PRIMARY} onClick={() => setCreating(true)}><Plus size={14} />Nuovo onboarding</button>}
        </>} />
      {error && <Notice danger>{error.message}</Notice>}
      {isLoading && <div style={{ color: CP.textMuted, fontSize: 14 }}>Caricamento…</div>}
      {data && active.length === 0 && (
        <EmptyState title="Nessun onboarding in corso" action={!ro && <button type="button" style={BTN_PRIMARY} onClick={() => setCreating(true)}><Plus size={14} />Nuovo onboarding</button>}>
          Quando firma una creator nuova, aprile qui il suo onboarding: fasi, intervista sui contenuti e controlli per il lancio partono dal modello.
        </EmptyState>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
        {active.map((s) => <ItemCard key={s.id} s={s} onOpen={() => open(s.id)} />)}
      </div>
      {archived.length > 0 && (
        <details style={{ marginTop: 18 }}>
          <summary style={{ cursor: "pointer", fontSize: 14, color: CP.textMuted, minHeight: 32 }}>Archiviati ({archived.length})</summary>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12, marginTop: 10 }}>
            {archived.map((s) => <ItemCard key={s.id} s={s} onOpen={() => open(s.id)} />)}
          </div>
        </details>
      )}
      <Spiega style={{ marginTop: 18 }}>
        <p style={{ margin: 0 }}>Le fasi e le scadenze vengono dal modello e si calcolano dal giorno di lancio. L&apos;intervista sui contenuti (sì / più avanti / no) scrive da sola il perimetro, le alternative ai «no», la richiesta di contenuti e una proposta di scheda rapida. Le scelte di lancio (tipo di profilo, prezzo, live, canali, link in bio, percorso del fan, hype) vanno decise prima di aprire: quelle che servono agli operatori finiscono nella scheda.</p>
        <p style={{ margin: 0 }}>La scheda rapida compare agli operatori in cima a «Il mio turno» quando lavorano su quella creator (onboarding collegato alla creator, scheda completa). Il lancio si conferma solo con tutti i controlli verdi.</p>
      </Spiega>
      {creating && <CreateModal onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); open(id); }} />}
    </Wrap>
  );
}

function Wrap({ children }) {
  return <div style={{ maxWidth: 1240, margin: "0 auto", padding: "16px 16px 110px" }}>{children}</div>;
}
function BackLink({ onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13.5, color: CP.textSecondary, background: "transparent", border: "none", cursor: "pointer", margin: "0 0 8px -4px", padding: "4px 8px 4px 4px", minHeight: 32 }}>
      <ChevronLeft size={16} />Onboarding creator
    </button>
  );
}

function ItemCard({ s, onOpen }) {
  return (
    <button type="button" onClick={onOpen} style={{ ...PANEL, textAlign: "left", cursor: "pointer", color: CP.textPrimary, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ fontSize: 17, fontWeight: 500 }}>{s.creatorName}</span>
        <span style={{ fontSize: 13, color: CP.textMuted, marginLeft: "auto", whiteSpace: "nowrap" }}>
          {s.status === "attivo" ? whenLabel(s.daysToLaunch) : s.status === "lanciato" ? "lanciata" : "archiviato"}
        </span>
      </div>
      <div style={{ fontSize: 13, color: CP.textMuted }}>Lancio {shortDate(s.launchDate)}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 13.5, color: CP.textSecondary, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.currentPhase}</span>
        {s.status === "attivo" && <StatePill state={s.currentState} />}
      </div>
      <Bar pct={s.progress} done={s.progress === 100} />
      <div style={{ fontSize: 12.5, color: s.blockers ? CP.accentRed : CP.accentGreen }}>
        {s.blockers ? `${s.blockers} cose bloccano il lancio` : "Pronta per il lancio"}
      </div>
    </button>
  );
}

function CreateModal({ onClose, onCreated }) {
  const { data } = useOnb("creators=1");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const creators = data?.creators || [];
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const j = await post({ action: "create", creatorName: name, creatorSlug: slug, launchDate: date });
      onCreated(j.id);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title="Nuovo onboarding" maxWidth={520}>
      <form onSubmit={submit}>
        <label style={LABEL} htmlFor="onb-name">Nome della creator</label>
        <input id="onb-name" value={name} onChange={(e) => setName(e.target.value)} style={INPUT} autoFocus required />
        <label style={{ ...LABEL, marginTop: 12 }} htmlFor="onb-slug">Collegala a una creator già nell&apos;app (facoltativo)</label>
        <select id="onb-slug" value={slug} onChange={(e) => { setSlug(e.target.value); const c = creators.find((x) => x.slug === e.target.value); if (c && !name) setName(c.name); }} style={INPUT}>
          <option value="">Non ancora: è nuova</option>
          {creators.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <div style={{ fontSize: 12.5, color: CP.textMuted, marginTop: 4 }}>Serve per mostrare la scheda rapida agli operatori: se è nuova, la colleghi dopo il lancio.</div>
        <label style={{ ...LABEL, marginTop: 12 }} htmlFor="onb-date">Data di lancio prevista</label>
        <input id="onb-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ ...INPUT, width: "auto" }} required />
        {err && <Notice danger>{err}</Notice>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button type="button" style={BTN} onClick={onClose}>Annulla</button>
          <button type="submit" style={BTN_PRIMARY_OFF(busy || !name || !date)} disabled={busy || !name || !date}>Crea dal modello</button>
        </div>
      </form>
    </Modal>
  );
}
