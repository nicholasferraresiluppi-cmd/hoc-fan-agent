"use client";

// Guida foto per la versione AI (03/12/2026) — si modificano qui i testi della pagina che mandiamo
// alle modelle (welcome.houseofcreators.app/guida-foto), nelle tre lingue, con l'anteprima accanto.
// Le foto d'esempio restano quelle: si cambiano solo i testi. Logica in lib/guida-foto(-core).js.

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { ExternalLink, History, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { PageHead, Notice, SectionTitle, Tabs, Spiega, BTN, BTN_PRIMARY_OFF } from "@/components/ds";
import { confirmDialog } from "@/components/AppDialogs";
import { LINGUE, NOMI_LINGUA, FOTO_VOLTO, FOTO_FISICO, PUBLIC_URL, MAX, testoHtml, lingueCambiate } from "@/lib/guida-foto-core";

const API = "/api/admin/guida-foto";
const IMG = (f) => `${PUBLIC_URL}/img/${f}.jpg`;
const fetcher = (url) =>
  fetch(url).then(async (r) => {
    const d = await r.json().catch(() => ({ error: `Risposta non valida (${r.status})` }));
    if (!r.ok) throw new Error(d.error || "Errore di caricamento");
    return d;
  });
async function post(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({ error: `Risposta non valida (${r.status})` }));
  if (!r.ok) { const e = new Error(d.error || "Salvataggio non riuscito"); e.errori = d.errori; throw e; }
  return d;
}
const quando = (iso) => (iso ? new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

const input = { background: CP.bgSunken, border: `1px solid ${CP.border}`, color: CP.textPrimary, borderRadius: 8, padding: "8px 10px", fontSize: 14, fontFamily: FONTS.body, width: "100%", boxSizing: "border-box", lineHeight: 1.45 };
const lab = { display: "block", fontSize: 12, color: CP.textSecondary, margin: "12px 0 4px" };
const box = { background: CP.surface, border: `1px solid ${CP.border}`, borderRadius: 10, padding: "4px 16px 16px" };
const iconBtn = { background: "transparent", border: "none", padding: 4, cursor: "pointer", color: CP.textSecondary, display: "inline-flex" };

function Campo({ label, value, onChange, max, rows, hint }) {
  const over = max && (value || "").length > max;
  return (
    <label style={{ display: "block" }}>
      <span style={lab}>{label}{hint && <span style={{ color: CP.textMuted }}> · {hint}</span>}</span>
      {rows
        ? <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows} style={{ ...input, resize: "vertical" }} />
        : <input value={value} onChange={(e) => onChange(e.target.value)} style={input} />}
      {over && <span style={{ fontSize: 12, color: CP.accentRed }}>Troppo lungo: {value.length}/{max}</span>}
    </label>
  );
}

function Voci({ titolo, foto, voci, partenza, onChange }) {
  const set = (i, k, v) => onChange(voci.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div style={box}>
      <style>{`.gf-voce{grid-template-columns:minmax(0,1.1fr) minmax(0,1.6fr) minmax(0,.7fr)}@media (max-width:640px){.gf-voce{grid-template-columns:minmax(0,1fr) 96px}.gf-voce>:first-child{grid-column:1/-1}}`}</style>
      <SectionTitle>{titolo}</SectionTitle>
      <div style={{ display: "grid", gap: 10 }}>
        {foto.map((f, i) => (
          <div key={f} style={{ display: "grid", gridTemplateColumns: "56px minmax(0,1fr)", gap: 12, alignItems: "start" }}>
            <img src={IMG(f)} alt="" width={56} height={56} style={{ borderRadius: 8, objectFit: "cover", marginTop: 4 }} />
            <div className="gf-voce" style={{ display: "grid", gap: 8 }}>
              <input aria-label={`${partenza + i} titolo`} placeholder="Titolo" value={voci[i]?.titolo || ""} onChange={(e) => set(i, "titolo", e.target.value)} style={{ ...input, fontWeight: 500 }} />
              <input aria-label={`${partenza + i} dettaglio`} placeholder="Dettaglio" value={voci[i]?.dettaglio || ""} onChange={(e) => set(i, "dettaglio", e.target.value)} style={input} />
              <input aria-label={`${partenza + i} quante`} placeholder="Quante" value={voci[i]?.quante || ""} onChange={(e) => set(i, "quante", e.target.value)} style={input} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Regole({ t, onChange }) {
  const regole = t.regole || [];
  const set = (arr) => onChange({ ...t, regole: arr });
  const move = (i, d) => { const a = [...regole]; [a[i], a[i + d]] = [a[i + d], a[i]]; set(a); };
  return (
    <div style={box}>
      <SectionTitle aside={<button type="button" style={{ ...BTN, minHeight: 30, padding: "4px 10px", fontSize: 13 }} disabled={regole.length >= MAX.regole} onClick={() => set([...regole, ""])}><Plus size={14} /> Regola</button>}>Il riquadro delle regole</SectionTitle>
      <Campo label="Titolo del riquadro" value={t.regole_titolo} max={MAX.corto} onChange={(v) => onChange({ ...t, regole_titolo: v })} />
      <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
        {regole.map((r, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 6, alignItems: "start" }}>
            <textarea aria-label={`Regola ${i + 1}`} rows={2} value={r} onChange={(e) => set(regole.map((x, j) => (j === i ? e.target.value : x)))} style={{ ...input, resize: "vertical" }} />
            <span style={{ display: "inline-flex", flexDirection: "column" }}>
              <span style={{ display: "inline-flex" }}>
                <button type="button" style={iconBtn} title="Sposta su" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" style={iconBtn} title="Sposta giù" disabled={i === regole.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
              </span>
              <button type="button" style={iconBtn} title="Togli la regola" onClick={() => set(regole.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Anteprima: stessa struttura e stessi colori della pagina pubblica (che è chiara, non segue il tema dell'app). */
function Anteprima({ t }) {
  const P = { ink: "#1a1a1a", grey: "#555", soft: "#666" };
  const H = ({ html, as: Tag = "span", style, className }) => <Tag className={className} style={style} dangerouslySetInnerHTML={{ __html: testoHtml(html) }} />;
  const griglia = (foto, voci, da) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
      {foto.map((f, i) => (
        <figure key={f} style={{ margin: 0 }}>
          <img src={IMG(f)} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 8, display: "block" }} />
          <figcaption style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.3 }}>
            <b style={{ display: "block" }}>{da + i} · {voci[i]?.titolo}</b>
            <span style={{ color: P.soft }}>{voci[i]?.dettaglio} <b style={{ whiteSpace: "nowrap", color: P.ink }}>{voci[i]?.quante}</b></span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
  return (
    <div style={{ background: "#faf9f7", color: P.ink, borderRadius: 10, padding: "16px 16px 20px", fontFamily: '-apple-system, "Helvetica Neue", Arial, sans-serif', lineHeight: 1.4, border: `1px solid ${CP.border}` }}>
      <style>{`.gf-tot > b:first-child{display:block;font-size:16px;margin-bottom:2px}`}</style>
      <div style={{ fontSize: 10, letterSpacing: ".12em", textTransform: "uppercase", color: "#888" }}>House of Creators</div>
      <H as="h2" html={t.titolo} style={{ fontSize: 24, letterSpacing: "-.02em", margin: "10px 0 0", fontWeight: 700 }} />
      <H as="p" html={t.sottotitolo} style={{ fontSize: 13, color: P.grey, margin: "6px 0 0" }} />
      <H as="div" html={t.totale} className="gf-tot" style={{ marginTop: 12, background: P.ink, color: "#fff", borderRadius: 10, padding: "12px 14px", fontSize: 12.5 }} />
      <h3 style={{ fontSize: 15, margin: "18px 0 8px", paddingBottom: 4, borderBottom: `2px solid ${P.ink}` }}>{t.sez_volto}</h3>
      {griglia(FOTO_VOLTO, t.volto || [], 1)}
      <h3 style={{ fontSize: 15, margin: "18px 0 8px", paddingBottom: 4, borderBottom: `2px solid ${P.ink}` }}>{t.sez_fisico}</h3>
      {griglia(FOTO_FISICO, t.fisico || [], FOTO_VOLTO.length + 1)}
      <div style={{ marginTop: 18, background: "#f0ede7", borderRadius: 10, padding: "12px 14px" }}>
        <h4 style={{ fontSize: 14, margin: "0 0 6px" }}>{t.regole_titolo}</h4>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>{(t.regole || []).filter((r) => r.trim()).map((r, i) => <H key={i} as="li" html={r} style={{ margin: "3px 0" }} />)}</ul>
      </div>
      {t.piede && <H as="p" html={t.piede} style={{ marginTop: 10, fontSize: 11, color: "#999" }} />}
    </div>
  );
}

export default function GuidaFotoPage() {
  const { data, error, isLoading, mutate } = useSWR(API, fetcher, { revalidateOnFocus: false });
  const [lang, setLang] = useState("it");
  const [bozza, setBozza] = useState(null);
  const [busy, setBusy] = useState(false);
  const [esito, setEsito] = useState(null); // { ok, text, errori }

  const salvato = data?.guida;
  useEffect(() => { if (salvato && !bozza) setBozza(structuredClone(salvato.lingue)); }, [salvato, bozza]);

  const cambiate = useMemo(() => (bozza && salvato ? lingueCambiate(bozza, salvato.lingue) : []), [bozza, salvato]);
  const sporco = cambiate.length > 0;

  useEffect(() => {
    if (!sporco) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sporco]);

  const t = bozza?.[lang];
  const setT = (next) => setBozza((b) => ({ ...b, [lang]: next }));
  const setK = (k) => (v) => setT({ ...t, [k]: v });

  async function salva() {
    setBusy(true); setEsito(null);
    try {
      const d = await post({ action: "save", lingue: bozza, baseRev: salvato.rev });
      await mutate({ ...data, guida: d.guida, storico: [{ rev: salvato.rev, updatedAt: salvato.updatedAt, updatedBy: salvato.updatedBy }, ...(data.storico || [])] }, { revalidate: true });
      setBozza(structuredClone(d.guida.lingue));
      setEsito({ ok: true, text: "Salvato. La pagina online si aggiorna entro un minuto." });
    } catch (e) {
      setEsito({ ok: false, text: e.message, errori: e.errori });
    } finally { setBusy(false); }
  }

  async function ripristina(v) {
    const ok = await confirmDialog({
      title: v.rev === 0 ? "Tornare ai testi di partenza?" : `Tornare alla versione del ${quando(v.updatedAt)}?`,
      message: "I testi di quella versione diventano quelli online. La versione di adesso resta nello storico." + (sporco ? " Le modifiche non salvate si perdono." : ""),
      ok: "Ripristina",
    });
    if (!ok) return;
    setBusy(true); setEsito(null);
    try {
      const d = await post({ action: "restore", rev: v.rev, baseRev: salvato.rev });
      const fresh = await mutate();
      setBozza(structuredClone((fresh?.guida || d.guida).lingue));
      setEsito({ ok: true, text: "Versione ripristinata. La pagina online si aggiorna entro un minuto." });
    } catch (e) {
      setEsito({ ok: false, text: e.message });
    } finally { setBusy(false); }
  }

  const azioni = (
    <>
      <a href={`${PUBLIC_URL}?l=${lang}`} target="_blank" rel="noreferrer" style={BTN}><ExternalLink size={15} /> Apri la pagina</a>
      <button type="button" style={BTN_PRIMARY_OFF(!sporco || busy)} disabled={!sporco || busy} onClick={salva}>{busy ? "Salvo…" : "Salva e pubblica"}</button>
    </>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 18, maxWidth: 1500, margin: "0 auto", padding: "8px 0 40px" }}>
      <PageHead crumbs={[{ label: "Marketing" }, { label: "Modelle salary", href: "/admin/salary-modelle" }]} title="Guida foto AI"
        subtitle="I testi della pagina che mandiamo alla modella per la sua versione AI, nelle tre lingue. Quello che salvi va online subito sullo stesso link: non serve mandarlo di nuovo."
        actions={azioni} />

      {error && <Notice danger>{error.message}</Notice>}
      {isLoading && <p style={{ color: CP.textMuted, fontSize: 14 }}>Carico i testi…</p>}
      {esito && (
        <Notice danger={!esito.ok}>
          {esito.text}
          {esito.errori?.length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{esito.errori.slice(0, 12).map((x) => <li key={x}>{x}</li>)}</ul>}
        </Notice>
      )}

      {t && (
        <>
          <Tabs items={LINGUE.map((l) => [l, NOMI_LINGUA[l], cambiate.includes(l) ? "da salvare" : ""])} value={lang} onChange={setLang}
            aside={<span style={{ fontSize: 12.5, color: CP.textMuted }}>{salvato.updatedAt ? `Ultima modifica ${quando(salvato.updatedAt)}${salvato.updatedBy ? ` · ${salvato.updatedBy}` : ""}` : "Testi di partenza, mai modificati da qui"}</span>} />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 520px), 1fr))", gap: 20, alignItems: "start" }}>
            <div style={{ display: "grid", gap: 16 }}>
              <Spiega label="Come si scrive">
                Per il <b>grassetto</b> metti il testo tra due asterischi: <code>**30-40 foto**</code>. L'a capo nei riquadri resta a capo.
                Le foto non si cambiano da qui: ogni voce resta sotto la sua foto. Ricordati di cambiare la stessa cosa anche nelle altre due lingue
                (le linguette segnano «da salvare» quelle toccate).
              </Spiega>
              <div style={box}>
                <SectionTitle>In alto</SectionTitle>
                <Campo label="Titolo" value={t.titolo} max={MAX.corto} onChange={setK("titolo")} />
                <Campo label="Sottotitolo" value={t.sottotitolo} max={MAX.paragrafo} rows={3} onChange={setK("sottotitolo")} />
                <Campo label="Riquadro nero" hint="la prima frase in grassetto fa da titolo" value={t.totale} max={MAX.paragrafo} rows={4} onChange={setK("totale")} />
              </div>
              <div style={box}>
                <SectionTitle>Titoli delle sezioni</SectionTitle>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Campo label="Volto" value={t.sez_volto} max={MAX.corto} onChange={setK("sez_volto")} />
                  <Campo label="Fisico" value={t.sez_fisico} max={MAX.corto} onChange={setK("sez_fisico")} />
                </div>
              </div>
              <Voci titolo={`${t.sez_volto || "Volto"} · titolo, dettaglio, quante foto`} foto={FOTO_VOLTO} voci={t.volto} partenza={1} onChange={setK("volto")} />
              <Voci titolo={`${t.sez_fisico || "Fisico"} · titolo, dettaglio, quante foto`} foto={FOTO_FISICO} voci={t.fisico} partenza={FOTO_VOLTO.length + 1} onChange={setK("fisico")} />
              <Regole t={t} onChange={setT} />
              <div style={box}>
                <Campo label="Nota in fondo" hint="facoltativa" value={t.piede} max={MAX.paragrafo} onChange={setK("piede")} />
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {sporco && <button type="button" style={BTN} disabled={busy} onClick={() => { setBozza(structuredClone(salvato.lingue)); setEsito(null); }}>Annulla le modifiche</button>}
                <button type="button" style={BTN_PRIMARY_OFF(!sporco || busy)} disabled={!sporco || busy} onClick={salva}>{busy ? "Salvo…" : "Salva e pubblica"}</button>
              </div>
            </div>

            <div style={{ position: "sticky", top: 12, display: "grid", gap: 16 }}>
              <div>
                <SectionTitle aside={<span style={{ fontSize: 12.5, color: CP.textMuted }}>{sporco ? "con le modifiche non salvate" : "come è online"}</span>}>Anteprima · {NOMI_LINGUA[lang]}</SectionTitle>
                <div style={{ maxHeight: "calc(100vh - 140px)", overflowY: "auto", borderRadius: 10 }}><Anteprima t={t} /></div>
              </div>
            </div>
          </div>

          <div style={box}>
            <SectionTitle aside={<History size={15} color={CP.textMuted} />}>Versioni precedenti</SectionTitle>
            {(data.storico || []).length === 0
              ? <p style={{ fontSize: 13.5, color: CP.textMuted, margin: "4px 0 0" }}>Nessuna ancora: ogni salvataggio tiene qui la versione di prima, per tornarci se serve.</p>
              : (
                <div style={{ display: "grid", gap: 6 }}>
                  {data.storico.map((v) => (
                    <div key={`${v.rev}-${v.updatedAt}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 13.5, padding: "6px 0", borderTop: `1px solid ${CP.border}` }}>
                      <span>{v.rev === 0 ? "Testi di partenza" : `Versione ${v.rev} · ${quando(v.updatedAt)}${v.updatedBy ? ` · ${v.updatedBy}` : ""}`}</span>
                      <button type="button" style={{ ...BTN, minHeight: 30, padding: "4px 10px", fontSize: 13 }} disabled={busy} onClick={() => ripristina(v)}>Ripristina</button>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </>
      )}
    </div>
  );
}
