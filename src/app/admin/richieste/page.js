"use client";

/**
 * /admin/richieste — Richieste alla modella (26/11/2026, permesso social.manage).
 *
 * Il pezzo PRIMA dell'Editing. Ridisegnata il 01/12/2026 (Nicholas: «quando vado a lavorare su Anna devo
 * vedere solo roba di Anna»): si entra in una creator e da lì in poi c'è solo lei. Tre viste, nell'URL:
 *   ?                 le creator, con a chi tocca
 *   ?c=anna-costa     lo spazio di Anna: le sue richieste e la sua pagina
 *   ?c=…&t=<token>    una richiesta (i vecchi link ?t= da soli funzionano: la creator si ricava)
 * Il modulo (RequestForm) tiene insieme esempio, testo e voce. Lo stato non si cambia a mano.
 * Logica in lib/richieste*.js, pagine della modella in app/riprese/[token] e app/richiesta/[token].
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { ChevronLeft, Plus } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { PageHead, Notice, EmptyState, card, BTN, BTN_PRIMARY, ATTN } from "@/components/ds";
import { confirmDialog, promptDialog } from "@/components/AppDialogs";
import { creatorKey, groupByCreator, deadlineText } from "@/lib/richieste-core";
import { API, fetcher, input, small } from "@/components/richieste/shared";
import { micBlocked } from "@/components/richieste/VoiceRecorder";
import CreatorSpace from "@/components/richieste/CreatorSpace";
import RequestDetail from "@/components/richieste/RequestDetail";
import RequestForm from "@/components/richieste/RequestForm";

const BASE = "/admin/richieste";
const urlFor = ({ c, t } = {}) => `${BASE}${c || t ? "?" : ""}${new URLSearchParams({ ...(c ? { c } : {}), ...(t ? { t } : {}) })}`;

export default function RichiestePage() {
  const { data, error, isLoading, mutate } = useSWR(API, fetcher, { revalidateOnFocus: true });
  const sp = useSearchParams();
  const t = sp.get("t");
  const [editor, setEditor] = useState(null); // { initial }
  const [typed, setTyped] = useState({}); // creator scritte a mano, finché non hanno una richiesta
  const dirty = useRef(false);

  // Il microfono è permesso solo entrando da questa pagina: chi arriva da un'altra si ricarica una volta,
  // subito, quando non c'è ancora niente da perdere.
  useEffect(() => {
    try {
      if (!micBlocked()) { sessionStorage.removeItem("ric-mic"); return; }
      if (sessionStorage.getItem("ric-mic")) return;
      sessionStorage.setItem("ric-mic", "1");
      window.location.reload();
    } catch { /* si registra dopo aver ricaricato a mano */ }
  }, []);

  const list = data?.requests || [];
  const groups = groupByCreator(list);
  const c = sp.get("c") || (t ? creatorKey(list.find((r) => r.token === t)?.creator) || null : null);
  const group = groups.find((g) => g.key === c);
  const name = group?.name || (data?.creators || []).find((x) => creatorKey(x) === c)?.name || typed[c] || null;
  const req = list.find((r) => r.token === t);

  // Il modulo non si butta per sbaglio: se ci sono modifiche si chiede, anche col tasto indietro
  const leave = useCallback(async () => !dirty.current || confirmDialog("Ci sono modifiche non salvate: le butto?", { ok: "Butta", danger: true }), []);
  const closeEditor = useCallback(async () => { if (!(await leave())) return false; dirty.current = false; setEditor(null); return true; }, [leave]);
  const go = useCallback(async (next) => { if (!(await closeEditor())) return; window.history.pushState(null, "", urlFor(next)); window.scrollTo(0, 0); }, [closeEditor]);
  useEffect(() => {
    if (!editor) return undefined;
    const here = window.location.href;
    const warn = (e) => { if (dirty.current) { e.preventDefault(); e.returnValue = ""; } };
    const back = () => {
      if (!dirty.current) { setEditor(null); return; }
      window.history.pushState(null, "", here);
      closeEditor();
    };
    window.addEventListener("beforeunload", warn); window.addEventListener("popstate", back);
    return () => { window.removeEventListener("beforeunload", warn); window.removeEventListener("popstate", back); };
  }, [editor, closeEditor]);

  async function pick(v) {
    if (!v) return;
    if (v !== "__altra") { go({ c: v }); return; }
    const n = (await promptDialog("Come si chiama la creator? (lei lo vede nel saluto)") || "").trim();
    if (!creatorKey(n)) return;
    setTyped((x) => ({ ...x, [creatorKey(n)]: n }));
    go({ c: creatorKey(n) });
  }
  const others = (data?.creators || []).filter((x) => creatorKey(x) !== c).sort((a, b) => a.name.localeCompare(b.name, "it"));
  const picker = (label) => (
    <select aria-label={label} style={{ ...input, width: "auto", minHeight: 38, padding: "7px 10px", fontSize: 13.5 }} value="" onChange={(e) => pick(e.target.value)}>
      <option value="">{label}</option>
      {others.map((x) => <option key={x.slug} value={creatorKey(x)}>{x.name}</option>)}
      <option value="__altra">Un&apos;altra (scrivi il nome)</option>
    </select>
  );
  const openForm = (initial) => { dirty.current = false; setEditor({ initial }); window.scrollTo(0, 0); };
  const onDirty = useCallback((v) => { dirty.current = v; }, []);

  const home = { label: "Richieste alla modella", href: BASE };
  const crumbs = [{ label: "Hub", href: "/admin" }, { label: "Editing", href: "/admin/editing" }, c ? home : { label: home.label }];
  const wrap = { padding: "28px 24px 64px", maxWidth: 1240, margin: "0 auto", fontFamily: FONTS.body };
  const backBtn = (label, next) => <button style={BTN} onClick={() => (editor ? closeEditor() : go(next))}><ChevronLeft size={15} />{label}</button>;

  const problems = (
    <>
      {error && <Notice danger={error.status !== 403}>{error.status === 403 ? "Pagina riservata a chi gestisce i social delle creator." : `Non riesco a caricare le richieste: ${error.message}`}</Notice>}
      {data && !data.uploads && <Notice>Il caricamento dei file non è attivo in questo ambiente (manca il collegamento allo spazio privato): le richieste si creano ma nessuno può caricare.</Notice>}
    </>
  );

  // ── Le creator ────────────────────────────────────────────────────────────
  if (!c && !editor) {
    return (
      <div style={wrap}>
        <PageHead crumbs={crumbs} title="Richieste alla modella" subtitle="Scegli una creator: da lì in poi vedi solo le sue riprese." actions={data && picker("Apri un'altra creator…")} />
        {problems}
        {isLoading && <div style={{ color: CP.textMuted, fontSize: 14 }}>Caricamento…</div>}
        {t && data && !req && <Notice danger>Richiesta non trovata (forse cancellata).</Notice>}
        {data && !groups.length && <EmptyState title="Nessuna richiesta ancora" action={picker("Scegli una creator…")}>Scegli una creator e prepara le riprese: per ognuna il video di esempio e cosa deve fare.</EmptyState>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: 14 }}>
          {groups.map((g) => (
            <button key={g.key} onClick={() => go({ c: g.key })} style={{ ...card, padding: "18px 18px 16px", display: "grid", gap: 12, textAlign: "left", cursor: "pointer", font: "inherit", color: CP.textPrimary, border: g.noi ? `1px solid ${CP.accent}` : card.border, alignContent: "start" }}>
              <span style={{ fontSize: 18, fontWeight: 500 }}>{g.name}</span>
              <span style={{ fontSize: 14, color: g.noi ? CP.accentSoftText : CP.textSecondary, fontWeight: g.noi ? 500 : 400 }}>{g.first}</span>
              <span style={{ display: "flex", gap: "2px 14px", flexWrap: "wrap", fontSize: 12.5, color: CP.textMuted }}>
                {g.noi > 0 && <span>tocca a te: {g.noi}</span>}
                {g.lei > 0 && <span>tocca a lei: {g.lei}</span>}
                {g.next && <span style={g.late ? ATTN : undefined}>{deadlineText(g.next).text}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Il modulo ─────────────────────────────────────────────────────────────
  if (editor) {
    return (
      <div style={wrap}>
        <PageHead crumbs={[{ label: home.label }, { label: name }]} title={editor.initial ? `Modifica · ${editor.initial.title}` : `Nuova richiesta per ${name}`} subtitle={editor.initial ? null : "Ogni ripresa è un riquadro: l'esempio e cosa deve fare, insieme."} actions={backBtn("Indietro")} />
        <RequestForm key={editor.initial?.token || "new"} initial={editor.initial} uploads={Boolean(data?.uploads)}
          creator={editor.initial?.creator || { slug: (data?.creators || []).find((x) => creatorKey(x) === c)?.slug, name }}
          onCancel={closeEditor} onDirty={onDirty}
          onSaved={async (token) => { dirty.current = false; await mutate(); setEditor(null); window.history.pushState(null, "", urlFor({ c, t: token })); window.scrollTo(0, 0); }} />
      </div>
    );
  }

  // ── Una richiesta ─────────────────────────────────────────────────────────
  if (t) {
    return (
      <div style={wrap}>
        <PageHead crumbs={[...crumbs, { label: name || "…" }]} title={req?.title || "Richiesta"} subtitle={name} actions={backBtn(`Tutto di ${name || "lei"}`, { c })} />
        {problems}
        <RequestDetail key={t} token={t} onChanged={mutate} onEdit={openForm} onDeleted={async () => { await mutate(); go({ c }); }} />
      </div>
    );
  }

  // ── Lo spazio di una creator ──────────────────────────────────────────────
  return (
    <div style={wrap}>
      <PageHead crumbs={[...crumbs, { label: name || "…" }]} title={name || "Creator"} subtitle="Le sue riprese, e nient'altro."
        actions={name && <>{backBtn("Tutte le creator", {})}{picker("Passa a un'altra…")}<button style={BTN_PRIMARY} onClick={() => openForm(null)}><Plus size={15} />Nuova richiesta</button></>} />
      {problems}
      {data && !name && <Notice>Non trovo questa creator. <a href={BASE} style={{ color: "inherit" }}>Torna all&apos;elenco</a></Notice>}
      {isLoading && <div style={{ color: CP.textMuted, fontSize: 14 }}>Caricamento…</div>}
      {name && data && <CreatorSpace key={c} name={name} requests={group?.requests || []} onOpen={(token) => go({ c, t: token })} onNew={() => openForm(null)} />}
      {name && <p style={{ ...small, marginTop: 18 }}>I file approvati si scaricano dalla richiesta e compaiono nella scrivania di Editing.</p>}
    </div>
  );
}
