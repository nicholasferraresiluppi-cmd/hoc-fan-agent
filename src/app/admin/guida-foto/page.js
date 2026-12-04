"use client";

// Guida foto per la versione AI — i testi della pagina che mandiamo alle modelle
// (welcome.houseofcreators.app/guida-foto), nelle tre lingue. Logica in lib/guida-foto(-core).js.
//
// 04/12/2026 — «come un Google Doc» (Nicholas): la pagina È la guida, e si scrive direttamente sopra.
// Si clicca su una frase e la si cambia; grassetto con ⌘B o col pulsante. Non c'è più il modulo a
// caselle con l'anteprima accanto: quello che vedi è quello che vede la modella. La scrive il team
// (permesso guide.edit), non solo l'admin. Dal Doc prendiamo anche la cronologia (Versioni precedenti,
// col nome di chi ha salvato) e la bozza che non si perde se chiudi la scheda (localStorage).
// Le foto e la struttura restano fisse: una voce per foto, così nessuno può rompere la pagina.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Bold, ExternalLink, History, Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { CP, FONTS } from "@/lib/brand";
import { PageHead, Notice, SectionTitle, Tabs, Spiega, BTN, BTN_PRIMARY_OFF } from "@/components/ds";
import { confirmDialog } from "@/components/AppDialogs";
import { LINGUE, NOMI_LINGUA, FOTO_VOLTO, FOTO_FISICO, PUBLIC_URL, MAX, testoHtml, escapeHtml, lingueCambiate } from "@/lib/guida-foto-core";

const API = "/api/admin/guida-foto";
const BOZZA_KEY = "guida-foto:bozza";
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
  if (!r.ok) { const e = new Error(d.error || "Salvataggio non riuscito"); e.errori = d.errori; e.status = r.status; throw e; }
  return d;
}
const quando = (iso) => (iso ? new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const box = { background: CP.surface, border: `1px solid ${CP.border}`, borderRadius: 10, padding: "4px 16px 16px" };
const iconBtn = { background: "#fff", border: "1px solid #ddd", borderRadius: 6, padding: 3, cursor: "pointer", color: "#555", display: "inline-flex" };

/** Il DOM di un campo modificabile → testo della guida: <b> diventa **grassetto**, gli a capo \n. */
function leggi(el, rich) {
  const walk = (node) => {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeType !== 1) return "";
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    const inner = [...node.childNodes].map(walk).join("");
    const w = node.style?.fontWeight;
    const bold = tag === "B" || tag === "STRONG" || w === "bold" || Number(w) >= 600;
    if (bold && rich && inner.trim()) return `**${inner}**`;
    if ((tag === "DIV" || tag === "P") && node.previousSibling) return "\n" + inner;
    return inner;
  };
  return [...el.childNodes].map(walk).join("")
    .replace(/ /g, " ")
    .replace(/\*\*\*\*/g, "") // due grassetti attaccati → uno solo
    .replace(/\n+$/, "");     // il <br> finale che il browser lascia nei campi
}

/**
 * Un pezzo di testo della guida che si modifica dove sta (contentEditable).
 * rich: ammette il grassetto. multiline: Invio va a capo (altrimenti non fa niente).
 * Il DOM si riscrive solo quando il valore cambia da fuori (lingua, annulla, ripristino):
 * mentre scrivi non si tocca, così il cursore non salta.
 */
function Editabile({ value, onChange, as: Tag = "span", rich = false, multiline = false, max, placeholder, label, className = "", style }) {
  const ref = useRef(null);
  const ultimo = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === ultimo.current) return;
    el.innerHTML = rich ? testoHtml(value || "") : escapeHtml(value || "");
    ultimo.current = value;
  }, [value, rich]);
  const emetti = () => {
    const v = leggi(ref.current, rich);
    ultimo.current = v;
    onChange(v);
  };
  const over = max && (value || "").length > max;
  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={multiline || undefined}
      aria-label={label}
      data-ph={placeholder || ""}
      data-rich={rich ? "1" : undefined}
      title={over ? `Troppo lungo: ${(value || "").length}/${max}` : undefined}
      className={`gf-ed${over ? " gf-over" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      onInput={emetti}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (multiline) document.execCommand("insertLineBreak");
          else e.currentTarget.blur();
        }
        if ((e.metaKey || e.ctrlKey) && ["b", "i", "u"].includes(e.key.toLowerCase()) && (!rich || e.key.toLowerCase() !== "b")) e.preventDefault();
      }}
      onPaste={(e) => {
        // si incolla solo il testo: niente caratteri, colori o link presi da WhatsApp o da un Doc
        e.preventDefault();
        let txt = e.clipboardData.getData("text/plain");
        if (!multiline) txt = txt.replace(/\s*\n\s*/g, " ");
        document.execCommand("insertText", false, txt);
      }}
      onDrop={(e) => e.preventDefault()}
    />
  );
}

/** La guida come la vede la modella, con ogni testo modificabile al suo posto. Stessi stili della pagina pubblica. */
function Documento({ t, onChange }) {
  const setK = (k) => (v) => onChange({ ...t, [k]: v });
  const setVoce = (sez, i, k) => (v) => onChange({ ...t, [sez]: t[sez].map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
  const regole = t.regole || [];
  const setRegole = (arr) => onChange({ ...t, regole: arr });
  const sposta = (i, d) => { const a = [...regole]; [a[i], a[i + d]] = [a[i + d], a[i]]; setRegole(a); };

  const griglia = (sez, foto, da) => (
    <div className="gf-grid">
      {foto.map((f, i) => (
        <figure key={f}>
          <img src={IMG(f)} alt="" />
          <figcaption>
            <b>
              <span className="gf-num">{da + i} · </span>
              <Editabile value={t[sez][i]?.titolo} onChange={setVoce(sez, i, "titolo")} max={MAX.voce} placeholder="Titolo" label={`Foto ${da + i}: titolo`} />
            </b>
            <small>
              <Editabile value={t[sez][i]?.dettaglio} onChange={setVoce(sez, i, "dettaglio")} max={MAX.voce} placeholder="dettaglio" label={`Foto ${da + i}: dettaglio`} />
              <em><Editabile value={t[sez][i]?.quante} onChange={setVoce(sez, i, "quante")} max={MAX.voce} placeholder="quante" label={`Foto ${da + i}: quante foto`} /></em>
            </small>
          </figcaption>
        </figure>
      ))}
    </div>
  );

  return (
    <div className="gf-doc">
      <div className="gf-brand">House of Creators</div>
      <Editabile as="h1" value={t.titolo} onChange={setK("titolo")} rich max={MAX.corto} placeholder="Titolo" label="Titolo" />
      <Editabile as="p" className="gf-sub" value={t.sottotitolo} onChange={setK("sottotitolo")} rich multiline max={MAX.paragrafo} placeholder="Sottotitolo" label="Sottotitolo" />
      <Editabile as="div" className="gf-tot" value={t.totale} onChange={setK("totale")} rich multiline max={MAX.paragrafo} placeholder="Riquadro nero: la prima frase in grassetto fa da titolo" label="Riquadro nero" />
      <Editabile as="h2" value={t.sez_volto} onChange={setK("sez_volto")} max={MAX.corto} placeholder="Titolo della sezione volto" label="Titolo sezione volto" />
      {griglia("volto", FOTO_VOLTO, 1)}
      <Editabile as="h2" value={t.sez_fisico} onChange={setK("sez_fisico")} max={MAX.corto} placeholder="Titolo della sezione fisico" label="Titolo sezione fisico" />
      {griglia("fisico", FOTO_FISICO, FOTO_VOLTO.length + 1)}
      <div className="gf-rules">
        <Editabile as="h3" value={t.regole_titolo} onChange={setK("regole_titolo")} max={MAX.corto} placeholder="Titolo del riquadro" label="Titolo del riquadro regole" />
        <ul>
          {regole.map((r, i) => (
            <li key={i} className="gf-rule">
              <Editabile value={r} onChange={(v) => setRegole(regole.map((x, j) => (j === i ? v : x)))} rich multiline max={MAX.regola} placeholder="Scrivi la regola" label={`Regola ${i + 1}`} />
              <span className="gf-rule-ctl">
                <button type="button" style={iconBtn} title="Sposta su" aria-label={`Sposta su la regola ${i + 1}`} disabled={i === 0} onClick={() => sposta(i, -1)}><ArrowUp size={13} /></button>
                <button type="button" style={iconBtn} title="Sposta giù" aria-label={`Sposta giù la regola ${i + 1}`} disabled={i === regole.length - 1} onClick={() => sposta(i, 1)}><ArrowDown size={13} /></button>
                <button type="button" style={iconBtn} title="Togli la regola" aria-label={`Togli la regola ${i + 1}`} onClick={() => setRegole(regole.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
              </span>
            </li>
          ))}
        </ul>
        {regole.length < MAX.regole && (
          <button type="button" className="gf-add" onClick={() => { setRegole([...regole, ""]); setTimeout(() => document.querySelector(".gf-rule:last-child .gf-ed")?.focus(), 0); }}><Plus size={14} /> Aggiungi una regola</button>
        )}
      </div>
      <Editabile as="p" className="gf-foot" value={t.piede} onChange={setK("piede")} rich max={MAX.paragrafo} placeholder="Nota in fondo (facoltativa)" label="Nota in fondo" />
    </div>
  );
}

const DOC_CSS = `
.gf-doc{font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#1a1a1a;background:#faf9f7;line-height:1.4;border-radius:12px;border:1px solid ${CP.border};padding:22px 22px 40px;max-width:980px;margin:0 auto;width:100%;box-sizing:border-box}
.gf-doc *{box-sizing:border-box}
@media(max-width:640px){.gf-doc{padding:16px 14px 28px;border-radius:10px}.gf-sub{font-size:16px}}
.gf-brand{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#888}
.gf-doc h1{font-size:clamp(28px,5vw,42px);letter-spacing:-.02em;margin:22px 0 0;font-weight:700;line-height:1.15}
.gf-sub{font-size:17px;color:#555;margin:8px 0 0}
.gf-tot{margin-top:18px;background:#1a1a1a;color:#fff;border-radius:16px;padding:18px 20px;font-size:16px}
.gf-tot b:first-child{display:block;font-size:22px;margin-bottom:4px}
.gf-doc h2{font-size:22px;margin:32px 0 14px;padding-bottom:6px;border-bottom:2px solid #1a1a1a;font-weight:700}
.gf-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}
@media(min-width:720px){.gf-grid{grid-template-columns:repeat(3,1fr);gap:20px}}
.gf-doc figure{margin:0}
.gf-doc figure img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px;display:block;background:#eee}
.gf-doc figcaption{margin-top:7px;font-size:15px}
.gf-doc figcaption > b{display:block}
.gf-doc figcaption small{display:block;color:#666;font-size:14px}
.gf-doc figcaption em{font-style:normal;white-space:nowrap;font-weight:600;color:#1a1a1a;margin-left:4px}
.gf-rules{margin-top:32px;background:#f0ede7;border-radius:16px;padding:20px 22px}
.gf-rules h3{font-size:20px;margin:0 0 8px;font-weight:700}
.gf-rules ul{margin:0;padding:0;list-style:disc}
.gf-rule{margin:4px 0 4px 20px;font-size:16px;position:relative}
.gf-rule-ctl{position:absolute;right:-6px;top:-4px;display:none;gap:3px}
.gf-rule:hover .gf-rule-ctl,.gf-rule:focus-within .gf-rule-ctl{display:inline-flex}
.gf-rule:hover,.gf-rule:focus-within{padding-right:96px}
@media(hover:none){.gf-rule-ctl{display:inline-flex;position:static;margin-left:6px;vertical-align:middle}.gf-rule:hover,.gf-rule:focus-within{padding-right:0}}
.gf-add{margin-top:10px;display:inline-flex;align-items:center;gap:6px;background:transparent;border:1px dashed #b9b2a6;color:#555;border-radius:8px;padding:6px 10px;font:inherit;font-size:14px;cursor:pointer}
.gf-add:hover{border-color:#1a1a1a;color:#1a1a1a}
.gf-foot{margin-top:16px;font-size:13px;color:#999}
.gf-ed{outline:1px dashed transparent;outline-offset:2px;border-radius:4px;cursor:text;transition:outline-color .12s;min-width:1ch}
.gf-ed:hover{outline-color:#c9c2b5}
.gf-tot.gf-ed:hover{outline-color:#888}
.gf-ed:focus{outline:2px solid ${CP.accent};outline-offset:3px}
.gf-ed:empty::before{content:attr(data-ph);color:#aaa;font-weight:400}
.gf-ed.gf-over,.gf-ed.gf-over:focus{outline:2px solid #d33}
`;

function caricaBozza() {
  try { return JSON.parse(localStorage.getItem(BOZZA_KEY) || "null"); } catch { return null; }
}

export default function GuidaFotoPage() {
  const { data, error, isLoading, mutate } = useSWR(API, fetcher, { revalidateOnFocus: false });
  const { data: me } = useSWR("/api/whoami", fetcher, { revalidateOnFocus: false });
  const [lang, setLang] = useState("it");
  const [bozza, setBozza] = useState(null);
  const [busy, setBusy] = useState(false);
  const [esito, setEsito] = useState(null); // { ok, text, errori }
  const [ripresa, setRipresa] = useState(null); // bozza trovata nel browser, da riprendere o buttare

  const salvato = data?.guida;
  useEffect(() => {
    if (!salvato || bozza) return;
    setBozza(structuredClone(salvato.lingue));
    const b = caricaBozza();
    if (b?.lingue && lingueCambiate(b.lingue, salvato.lingue).length) setRipresa(b);
  }, [salvato, bozza]);

  const cambiate = useMemo(() => (bozza && salvato ? lingueCambiate(bozza, salvato.lingue) : []), [bozza, salvato]);
  const sporco = cambiate.length > 0;

  // la bozza resta nel browser mentre scrivi: chiudere la scheda per sbaglio non fa perdere niente
  useEffect(() => {
    if (!bozza || !salvato || ripresa) return;
    const id = setTimeout(() => {
      try {
        if (sporco) localStorage.setItem(BOZZA_KEY, JSON.stringify({ lingue: bozza, baseRev: salvato.rev, at: new Date().toISOString() }));
        else localStorage.removeItem(BOZZA_KEY);
      } catch { /* spazio pieno o modalità privata: niente bozza, si salva comunque */ }
    }, 400);
    return () => clearTimeout(id);
  }, [bozza, salvato, sporco, ripresa]);

  useEffect(() => {
    if (!sporco) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sporco]);

  const t = bozza?.[lang];
  const setT = (next) => setBozza((b) => ({ ...b, [lang]: next }));

  async function salva() {
    setBusy(true); setEsito(null);
    try {
      const d = await post({ action: "save", lingue: bozza, baseRev: salvato.rev });
      await mutate();
      setBozza(structuredClone(d.guida.lingue));
      try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ }
      const solo = cambiate.length < LINGUE.length ? ` Hai cambiato solo ${cambiate.map((l) => NOMI_LINGUA[l]).join(" e ")}: ricordati delle altre lingue.` : "";
      setEsito({ ok: true, text: `Salvato. La pagina online si aggiorna entro un minuto.${solo}` });
    } catch (e) {
      if (e.status === 409) {
        // qualcun altro ha salvato mentre scrivevi: le tue modifiche restano qui, si riparte dalla sua versione
        await mutate();
        setEsito({ ok: false, text: "Mentre scrivevi qualcun altro ha salvato una versione nuova. Le tue modifiche sono ancora qui: se salvi adesso prendono il posto della sua, che resta tra le versioni precedenti." });
      } else {
        setEsito({ ok: false, text: e.message, errori: e.errori });
      }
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
      try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ }
      setEsito({ ok: true, text: "Versione ripristinata. La pagina online si aggiorna entro un minuto." });
    } catch (e) {
      setEsito({ ok: false, text: e.message });
    } finally { setBusy(false); }
  }

  async function annulla() {
    const ok = await confirmDialog({ title: "Buttare le modifiche non salvate?", message: `Tornano i testi che sono online adesso (${cambiate.map((l) => NOMI_LINGUA[l]).join(", ")}).`, ok: "Butta le modifiche", danger: true });
    if (!ok) return;
    setBozza(structuredClone(salvato.lingue)); setEsito(null);
  }

  // onMouseDown: la selezione resta dov'è. Solo nei testi che ammettono il grassetto (non titoli né voci delle foto).
  const grassetto = (e) => { e.preventDefault(); if (document.activeElement?.dataset?.rich) document.execCommand("bold"); };

  const crumbs = [{ label: "Marketing" }, me?.admin ? { label: "Modelle salary", href: "/admin/salary-modelle" } : { label: "Modelle salary" }];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 18, maxWidth: 1500, margin: "0 auto", padding: "8px 0 40px" }}>
      <style>{DOC_CSS}</style>
      <PageHead crumbs={crumbs} title="Guida foto AI"
        subtitle="La pagina che mandiamo alla modella per la sua versione AI. Clicca su un testo e scrivi, come in un documento: quello che salvi va online sullo stesso link, non serve rimandarlo."
        actions={<a href={`${PUBLIC_URL}?l=${lang}`} target="_blank" rel="noreferrer" style={BTN}><ExternalLink size={15} /> Apri la pagina</a>} />

      {error && <Notice danger>{error.message}</Notice>}
      {isLoading && <p style={{ color: CP.textMuted, fontSize: 14 }}>Carico i testi…</p>}

      {ripresa && (
        <Notice>
          Hai delle modifiche non salvate in questo browser, del {quando(ripresa.at)} ({lingueCambiate(ripresa.lingue, salvato.lingue).map((l) => NOMI_LINGUA[l]).join(", ")}).
          {Number(ripresa.baseRev) !== Number(salvato.rev) && " Nel frattempo qualcuno ha salvato una versione nuova: riprendendole, le tue prendono il posto della sua (che resta tra le versioni precedenti)."}
          <span style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button type="button" style={BTN_PRIMARY_OFF(false)} onClick={() => { setBozza(structuredClone(ripresa.lingue)); setRipresa(null); }}>Riprendi le modifiche</button>
            <button type="button" style={BTN} onClick={() => { try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ } setRipresa(null); }}>Buttale</button>
          </span>
        </Notice>
      )}

      {t && (
        <>
          {/* barra fissa in alto, come quella di un documento: lingua, grassetto, salva */}
          <div style={{ position: "sticky", top: 0, zIndex: 5, background: CP.panel, margin: "0 -12px", padding: "6px 12px 0", display: "grid", gap: 10 }}>
            <Tabs items={LINGUE.map((l) => [l, NOMI_LINGUA[l], cambiate.includes(l) ? "da salvare" : ""])} value={lang} onChange={setLang}
              aside={<span style={{ fontSize: 12.5, color: CP.textMuted }}>{salvato.updatedAt ? `Ultima modifica ${quando(salvato.updatedAt)}${salvato.updatedBy ? ` · ${salvato.updatedBy}` : ""}` : "Testi di partenza, mai modificati"}</span>} />
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", paddingBottom: 10, borderBottom: `1px solid ${CP.border}` }}>
              <button type="button" style={{ ...BTN, minHeight: 34, padding: "4px 10px" }} onMouseDown={grassetto} title="Grassetto (⌘B): seleziona il testo e premi" aria-label="Grassetto"><Bold size={15} /></button>
              <span style={{ fontSize: 12.5, color: CP.textMuted, flex: "1 1 220px" }}>
                {sporco ? `Modifiche non salvate: ${cambiate.map((l) => NOMI_LINGUA[l]).join(", ")}` : "Tutto salvato · clicca su un testo per cambiarlo"}
              </span>
              {sporco && <button type="button" style={BTN} disabled={busy} onClick={annulla}>Annulla le modifiche</button>}
              <button type="button" style={BTN_PRIMARY_OFF(!sporco || busy)} disabled={!sporco || busy} onClick={salva}>{busy ? "Salvo…" : "Salva e pubblica"}</button>
            </div>
            {esito && (
              <Notice danger={!esito.ok}>
                {esito.text}
                {esito.errori?.length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{esito.errori.slice(0, 12).map((x) => <li key={x}>{x}</li>)}</ul>}
              </Notice>
            )}
          </div>

          <Documento t={t} onChange={setT} />

          <Spiega label="Come si scrive" style={{ maxWidth: 980, margin: "0 auto", width: "100%" }}>
            Clicca su qualsiasi testo e scrivi. Per il <b>grassetto</b> seleziona e premi ⌘B (o il pulsante B in alto); nel riquadro nero
            la prima frase in grassetto fa da titolo. Invio va a capo nei paragrafi e nelle regole. Quello che incolli entra come testo semplice.
            Le foto non si cambiano: ogni voce resta sotto la sua. Se cambi una cosa in una lingua, cambiala anche nelle altre due
            (le linguette segnano «da salvare» quelle toccate). Le modifiche restano in questo browser finché non salvi.
          </Spiega>

          <div style={{ ...box, maxWidth: 980, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
            <SectionTitle aside={<History size={15} color={CP.textMuted} />}>Versioni precedenti</SectionTitle>
            {(data.storico || []).length === 0
              ? <p style={{ fontSize: 13.5, color: CP.textMuted, margin: "4px 0 0" }}>Nessuna ancora: ogni salvataggio tiene qui la versione di prima, con il nome di chi l'aveva scritta, per tornarci se serve.</p>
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
