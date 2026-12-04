"use client";

// Guida foto per la versione AI — la pagina che mandiamo alle modelle (welcome.houseofcreators.app/guida-foto).
// Logica in lib/guida-foto(-core).js, traduzione in lib/guida-foto-traduci.js.
//
// 04/12/2026 — «come un foglio Google» (Nicholas): la pagina È la guida e si modifica tutta, senza
// chiedere a nessuno. In italiano si scrive e si cambia la struttura: sezioni (aggiungi, togli, sposta),
// foto (carica, cambia, togli, sposta), regole. Inglese e spagnolo li traduce l'AI quando salvi; nelle
// loro linguette si possono correggere le frasi, e la correzione resta finché non cambia l'italiano.
// La scrive il team (permesso guide.edit). Dal Doc anche: cronologia con nome e ripristino, bozza che non
// si perde se chiudi la scheda.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Bold, ExternalLink, History, Plus, Trash2, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ImagePlus, RefreshCw } from "lucide-react";
import { CP } from "@/lib/brand";
import { PageHead, Notice, SectionTitle, Tabs, Spiega, BTN, BTN_PRIMARY_OFF } from "@/components/ds";
import { confirmDialog } from "@/components/AppDialogs";
import { LINGUE, NOMI_LINGUA, PUBLIC_URL, MAX, LINGUA_MADRE, TRADOTTE, testoHtml, escapeHtml, lingueCambiate, chiaviDoc, regolaChiave, daTradurre, fotoSrc, nuovoId } from "@/lib/guida-foto-core";

const API = "/api/admin/guida-foto";
const BOZZA_KEY = "guida-foto:bozza:v2";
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
const ctl = { background: "#fff", border: "1px solid #ddd", borderRadius: 8, padding: 6, minWidth: 30, minHeight: 30, justifyContent: "center", cursor: "pointer", color: "#333", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontFamily: "inherit", boxShadow: "0 1px 3px rgba(0,0,0,.15)" };

/** Solo i testi che il documento usa, nell'ordine delle chiavi: così «aggiungi e togli» torna identico. */
function ripulisci(doc) {
  const chiavi = chiaviDoc(doc);
  const testi = {};
  for (const l of LINGUE) testi[l] = Object.fromEntries(chiavi.map((k) => [k, doc.testi?.[l]?.[k] ?? ""]));
  return { ...doc, testi };
}

/** La foto scelta → JPEG con il lato lungo di 1600 px (una foto del telefono pesa 3-6 MB, ridotta ~300 KB). */
function riduci(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error(`«${file.name}»: non riesco a prepararla.`))), "image/jpeg", 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`«${file.name}»: formato non letto. Usa JPG o PNG (una foto HEIC dell'iPhone: aprila e salvala come JPG).`)); };
    img.src = url;
  });
}
async function carica(file) {
  const blob = await riduci(file);
  const r = await fetch(`${API}/foto`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Caricamento non riuscito.");
  return d.foto;
}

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
  return [...el.childNodes].map(walk).join("").replace(/ /g, " ").replace(/\*\*\*\*/g, "").replace(/\n+$/, "");
}

/**
 * Un pezzo di testo della guida che si modifica dove sta (contentEditable).
 * rich: ammette il grassetto. multiline: Invio va a capo. stale: in EN/ES, l'italiano è cambiato e
 * questa frase si ritraduce al salvataggio. Il DOM si riscrive solo quando il valore cambia da fuori
 * (lingua, annulla, ripristino): mentre scrivi non si tocca, così il cursore non salta.
 */
function Editabile({ value, onChange, as: Tag = "span", rich = false, multiline = false, max, placeholder, label, stale, className = "", style }) {
  const ref = useRef(null);
  const ultimo = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === ultimo.current) return;
    el.innerHTML = rich ? testoHtml(value || "") : escapeHtml(value || "");
    ultimo.current = value;
  }, [value, rich]);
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
      title={over ? `Troppo lungo: ${(value || "").length}/${max}` : stale ? "L'italiano è cambiato: questa frase si ritraduce quando salvi" : undefined}
      className={`gf-ed${over ? " gf-over" : ""}${stale ? " gf-stale" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      onInput={() => { const v = leggi(ref.current, rich); ultimo.current = v; onChange(v); }}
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

/** La guida come la vede la modella, modificabile al suo posto. In italiano anche la struttura. */
function Documento({ doc, lang, onChange, onCarica, caricando }) {
  const it = lang === LINGUA_MADRE;
  const T = doc.testi[lang] || {};
  const IT = doc.testi[LINGUA_MADRE] || {};
  const stale = (k) => !it && Boolean(IT[k]) && doc.fonte?.[lang]?.[k] !== IT[k];
  // sempre in forma di aggiornamento: due modifiche ravvicinate non si cancellano a vicenda
  const set = (k) => (v) => onChange((d) => ({ ...d, testi: { ...d.testi, [lang]: { ...d.testi[lang], [k]: v } } }));
  const ed = (k, props) => {
    const r = regolaChiave(k);
    return <Editabile value={T[k]} onChange={set(k)} max={r.max} stale={stale(k)} label={r.nome} placeholder={!it && IT[k] ? IT[k].replace(/\*\*/g, "") : props.placeholder} {...props} />;
  };
  const conStruttura = (fn) => onChange((d) => fn(structuredClone(d)));
  const sposta = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return arr; [arr[i], arr[j]] = [arr[j], arr[i]]; return arr; };

  async function togliSezione(si) {
    const sz = doc.sezioni[si];
    if (sz.voci.length && !(await confirmDialog({ title: "Togliere la sezione?", message: `«${(IT[`sez.${sz.id}`] || "Sezione").replace(/\*\*/g, "")}» e le sue ${sz.voci.length} foto spariscono dalla guida (in tutte le lingue). Finché non salvi puoi annullare; dopo, resta tra le versioni precedenti.`, ok: "Togli la sezione", danger: true }))) return;
    conStruttura((d) => { d.sezioni = d.sezioni.filter((x) => x.id !== sz.id); return d; });
  }
  const aggiungiSezione = () => {
    const id = nuovoId("s");
    conStruttura((d) => { d.sezioni.push({ id, voci: [] }); return d; });
    setTimeout(() => document.querySelector(`[data-sez="${id}"] h2.gf-ed`)?.focus(), 0);
  };
  const aggiungiRegola = () => {
    const id = nuovoId("r");
    conStruttura((d) => { d.regole.push(id); return d; });
    setTimeout(() => document.querySelector(".gf-rule:last-child .gf-ed")?.focus(), 0);
  };

  let n = 0;
  return (
    <div className="gf-doc">
      <div className="gf-brand">House of Creators</div>
      {ed("titolo", { as: "h1", rich: true, placeholder: "Titolo" })}
      {ed("sottotitolo", { as: "p", className: "gf-sub", rich: true, multiline: true, placeholder: "Sottotitolo" })}
      {ed("totale", { as: "div", className: "gf-tot", rich: true, multiline: true, placeholder: "Riquadro nero: la prima frase in grassetto fa da titolo" })}

      {doc.sezioni.map((sz, si) => (
        <section key={sz.id} data-sez={sz.id} className="gf-sez">
          {it && (
            <span className="gf-sez-ctl">
              <button type="button" style={ctl} title="Sposta la sezione su" aria-label="Sposta la sezione su" disabled={si === 0} onClick={() => conStruttura((d) => { sposta(d.sezioni, si, -1); return d; })}><ArrowUp size={15} /></button>
              <button type="button" style={ctl} title="Sposta la sezione giù" aria-label="Sposta la sezione giù" disabled={si === doc.sezioni.length - 1} onClick={() => conStruttura((d) => { sposta(d.sezioni, si, 1); return d; })}><ArrowDown size={15} /></button>
              <button type="button" style={ctl} title="Togli la sezione" aria-label="Togli la sezione" onClick={() => togliSezione(si)}><Trash2 size={15} /></button>
            </span>
          )}
          {ed(`sez.${sz.id}`, { as: "h2", placeholder: "Titolo della sezione" })}
          {(it || T[`sezt.${sz.id}`] || IT[`sezt.${sz.id}`]) && ed(`sezt.${sz.id}`, { as: "p", className: "gf-sezt", rich: true, multiline: true, placeholder: "Testo sotto il titolo (facoltativo)" })}
          <div className="gf-grid">
            {sz.voci.map((v, vi) => {
              n += 1;
              return (
                <figure key={v.id}>
                  <div className="gf-img">
                    <img src={fotoSrc(v.foto)} alt="" />
                    {it && (
                      <span className="gf-img-ctl">
                        <button type="button" style={ctl} title="Sposta prima" aria-label={`Sposta prima la foto ${n}`} disabled={vi === 0} onClick={() => conStruttura((d) => { sposta(d.sezioni[si].voci, vi, -1); return d; })}><ArrowLeft size={15} /></button>
                        <button type="button" style={ctl} title="Sposta dopo" aria-label={`Sposta dopo la foto ${n}`} disabled={vi === sz.voci.length - 1} onClick={() => conStruttura((d) => { sposta(d.sezioni[si].voci, vi, 1); return d; })}><ArrowRight size={15} /></button>
                        <label style={ctl} title="Cambia la foto (il testo resta)"><RefreshCw size={15} /><input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onCarica([f], { sezione: sz.id, sostituisci: v.id }); }} /></label>
                        <button type="button" style={ctl} title="Togli la foto" aria-label={`Togli la foto ${n}`} onClick={() => conStruttura((d) => { d.sezioni[si].voci.splice(vi, 1); return d; })}><Trash2 size={15} /></button>
                      </span>
                    )}
                  </div>
                  <figcaption>
                    <b><span className="gf-num">{n} · </span>{ed(`voce.${v.id}.titolo`, { placeholder: "Titolo" })}</b>
                    <small>
                      {ed(`voce.${v.id}.dettaglio`, { placeholder: "dettaglio" })}
                      <em>{ed(`voce.${v.id}.quante`, { placeholder: "quante" })}</em>
                    </small>
                  </figcaption>
                </figure>
              );
            })}
            {it && sz.voci.length < MAX.voci && (
              <label className={`gf-addfoto${caricando === sz.id ? " gf-busy" : ""}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const fs = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/")); if (fs.length) onCarica(fs, { sezione: sz.id }); }}>
                <ImagePlus size={22} />
                <span>{caricando === sz.id ? "Carico…" : "Aggiungi foto"}</span>
                <small>clicca o trascina qui (anche più di una)</small>
                <input type="file" accept="image/*" multiple hidden disabled={Boolean(caricando)} onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) onCarica(fs, { sezione: sz.id }); }} />
              </label>
            )}
          </div>
        </section>
      ))}
      {it && doc.sezioni.length < MAX.sezioni && (
        <button type="button" className="gf-add gf-add-sez" onClick={aggiungiSezione}><Plus size={14} /> Aggiungi una sezione</button>
      )}

      <div className="gf-rules">
        {ed("regole_titolo", { as: "h3", placeholder: "Titolo del riquadro" })}
        <ul>
          {doc.regole.map((r, i) => (
            <li key={r} className="gf-rule">
              {ed(`regola.${r}`, { rich: true, multiline: true, placeholder: "Scrivi la regola" })}
              {it && (
                <span className="gf-rule-ctl">
                  <button type="button" style={ctl} title="Sposta su" aria-label={`Sposta su la regola ${i + 1}`} disabled={i === 0} onClick={() => conStruttura((d) => { sposta(d.regole, i, -1); return d; })}><ArrowUp size={15} /></button>
                  <button type="button" style={ctl} title="Sposta giù" aria-label={`Sposta giù la regola ${i + 1}`} disabled={i === doc.regole.length - 1} onClick={() => conStruttura((d) => { sposta(d.regole, i, 1); return d; })}><ArrowDown size={15} /></button>
                  <button type="button" style={ctl} title="Togli la regola" aria-label={`Togli la regola ${i + 1}`} onClick={() => conStruttura((d) => { d.regole.splice(i, 1); return d; })}><Trash2 size={15} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {it && doc.regole.length < MAX.regole && (
          <button type="button" className="gf-add" onClick={aggiungiRegola}><Plus size={14} /> Aggiungi una regola</button>
        )}
      </div>
      {ed("piede", { as: "p", className: "gf-foot", rich: true, placeholder: "Nota in fondo (facoltativa)" })}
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
.gf-sez{position:relative}
.gf-sez-ctl{position:absolute;right:0;top:-2px;display:none;gap:4px;z-index:2}
.gf-sez:hover>.gf-sez-ctl,.gf-sez:focus-within>.gf-sez-ctl{display:inline-flex}
.gf-doc h2{font-size:22px;margin:32px 0 14px;padding-bottom:6px;border-bottom:2px solid #1a1a1a;font-weight:700}
.gf-sezt{font-size:16px;color:#444;margin:-6px 0 14px}
.gf-sezt:empty:not(:focus){min-height:0;margin:-14px 0 14px;padding:4px 0}.gf-sezt:empty:not(:focus)::before{opacity:0}.gf-sez:hover .gf-sezt:empty::before{opacity:1}
.gf-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}
@media(min-width:720px){.gf-grid{grid-template-columns:repeat(3,1fr);gap:20px}}
.gf-doc figure{margin:0}
.gf-img{position:relative}
.gf-img img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px;display:block;background:#eee}
.gf-img-ctl{position:absolute;left:6px;right:6px;bottom:6px;display:none;gap:4px;justify-content:flex-end}
.gf-doc figure:hover .gf-img-ctl,.gf-doc figure:focus-within .gf-img-ctl{display:flex}
.gf-doc figcaption{margin-top:7px;font-size:15px}
.gf-doc figcaption > b{display:block}
.gf-doc figcaption small{display:block;color:#666;font-size:14px}
.gf-doc figcaption em{font-style:normal;white-space:nowrap;font-weight:600;color:#1a1a1a;margin-left:4px}
.gf-addfoto{aspect-ratio:1;border:2px dashed #c9c2b5;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:#666;cursor:pointer;text-align:center;padding:10px;font-size:15px}
.gf-addfoto small{font-size:12px;color:#999}
.gf-addfoto:hover{border-color:#1a1a1a;color:#1a1a1a}
.gf-addfoto.gf-busy{opacity:.6;cursor:progress}
.gf-rules{margin-top:32px;background:#f0ede7;border-radius:16px;padding:20px 22px}
.gf-rules h3{font-size:20px;margin:0 0 8px;font-weight:700}
.gf-rules ul{margin:0;padding:0;list-style:disc}
.gf-rule{margin:4px 0 4px 20px;font-size:16px;position:relative}
.gf-rule-ctl{position:absolute;right:-6px;top:-4px;display:none;gap:3px}
.gf-rule:hover .gf-rule-ctl,.gf-rule:focus-within .gf-rule-ctl{display:inline-flex}
.gf-rule:hover,.gf-rule:focus-within{padding-right:100px}
@media(hover:none){.gf-rule-ctl,.gf-sez-ctl{display:inline-flex;position:static;margin-left:6px;vertical-align:middle}.gf-img-ctl{display:flex}.gf-rule:hover,.gf-rule:focus-within{padding-right:0}}
.gf-add{margin-top:10px;display:inline-flex;align-items:center;gap:6px;background:transparent;border:1px dashed #b9b2a6;color:#555;border-radius:8px;padding:6px 10px;font:inherit;font-size:14px;cursor:pointer}
.gf-add:hover{border-color:#1a1a1a;color:#1a1a1a}
.gf-add-sez{margin-top:24px}
.gf-foot{margin-top:16px;font-size:13px;color:#999}
.gf-ed{outline:1px dashed transparent;outline-offset:2px;border-radius:4px;cursor:text;transition:outline-color .12s;min-width:1ch}
.gf-ed:hover{outline-color:#c9c2b5}
.gf-tot.gf-ed:hover{outline-color:#888}
.gf-ed:focus{outline:2px solid ${CP.accent};outline-offset:3px}
.gf-ed:empty::before{content:attr(data-ph);color:#aaa;font-weight:400}
.gf-ed.gf-stale{outline:1px dashed #d9a400;background:rgba(255,214,0,.12)}
.gf-ed.gf-over,.gf-ed.gf-over:focus{outline:2px solid #d33}
`;

function caricaBozza() {
  try { return JSON.parse(localStorage.getItem(BOZZA_KEY) || "null"); } catch { return null; }
}
const nomi = (ls) => ls.map((l) => NOMI_LINGUA[l]).join(", ");

export default function GuidaFotoPage() {
  const { data, error, isLoading, mutate } = useSWR(API, fetcher, { revalidateOnFocus: false });
  const { data: me } = useSWR("/api/whoami", fetcher, { revalidateOnFocus: false });
  const [lang, setLang] = useState(LINGUA_MADRE);
  const [bozza, setBozza] = useState(null);
  const [busy, setBusy] = useState(false);
  const [caricando, setCaricando] = useState(null); // id della sezione dove si sta caricando
  const [esito, setEsito] = useState(null); // { ok, text, errori }
  const [ripresa, setRipresa] = useState(null);

  const salvato = data?.guida;
  const salvatoDoc = useMemo(() => (salvato ? ripulisci(salvato.doc) : null), [salvato]);
  useEffect(() => {
    if (!salvatoDoc || bozza) return;
    setBozza(structuredClone(salvatoDoc));
    const b = caricaBozza();
    if (b?.doc?.sezioni && lingueCambiate(ripulisci(b.doc), salvatoDoc).length) setRipresa(b);
  }, [salvatoDoc, bozza]);

  const cambiate = useMemo(() => (bozza && salvatoDoc ? lingueCambiate(bozza, salvatoDoc) : []), [bozza, salvatoDoc]);
  const sporco = cambiate.length > 0;
  const daTrad = useMemo(() => (bozza ? Object.fromEntries(TRADOTTE.map((l) => [l, daTradurre(bozza, l).length])) : {}), [bozza]);

  // la bozza resta nel browser mentre scrivi: chiudere la scheda per sbaglio non fa perdere niente
  useEffect(() => {
    if (!bozza || !salvato || ripresa) return;
    const id = setTimeout(() => {
      try {
        if (sporco) localStorage.setItem(BOZZA_KEY, JSON.stringify({ doc: bozza, baseRev: salvato.rev, at: new Date().toISOString() }));
        else localStorage.removeItem(BOZZA_KEY);
      } catch { /* spazio pieno o modalità privata: niente bozza, si salva comunque */ }
    }, 400);
    return () => clearTimeout(id);
  }, [bozza, salvato, sporco, ripresa]);

  useEffect(() => {
    if (!sporco && !caricando) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sporco, caricando]);

  const cambia = (fn) => setBozza((b) => ripulisci(fn(b)));

  async function onCarica(files, { sezione, sostituisci }) {
    setCaricando(sezione); setEsito(null);
    const errori = [];
    for (const f of files.slice(0, MAX.voci)) {
      try {
        const foto = await carica(f);
        setBozza((b) => {
          const d = structuredClone(b);
          const sz = d.sezioni.find((x) => x.id === sezione);
          if (!sz) return b;
          if (sostituisci) { const v = sz.voci.find((x) => x.id === sostituisci); if (v) v.foto = foto; }
          else if (sz.voci.length < MAX.voci) sz.voci.push({ id: nuovoId("f"), foto });
          return ripulisci(d);
        });
      } catch (e) { errori.push(e.message); }
    }
    setCaricando(null);
    if (errori.length) setEsito({ ok: false, text: errori.length === files.length ? "Nessuna foto caricata." : "Alcune foto non sono entrate.", errori });
    else if (!sostituisci) setEsito({ ok: true, text: `${files.length === 1 ? "Foto aggiunta" : `${files.length} foto aggiunte`}: scrivi il titolo sotto, poi salva.` });
  }

  async function salva() {
    setBusy(true); setEsito(null);
    try {
      const d = await post({ action: "save", doc: bozza, baseRev: salvato.rev });
      await mutate();
      setBozza(ripulisci(d.guida.doc));
      try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ }
      const t = d.traduzione;
      let text = "Salvato. La pagina online si aggiorna entro un minuto.";
      if (t?.errore) text = `Salvato, ma la traduzione non è riuscita (${t.errore}): ${t.mancano} ${t.mancano === 1 ? "frase resta" : "frasi restano"} da tradurre e nella pagina, fino ad allora, ${t.mancano === 1 ? "esce" : "escono"} in italiano. Riprovo al prossimo salvataggio.`;
      else if (t?.tradotte) text = `Salvato e tradotto: ${t.tradotte} ${t.tradotte === 1 ? "frase" : "frasi"} in inglese e spagnolo. La pagina online si aggiorna entro un minuto.${t.mancano ? ` ${t.mancano} da ricontrollare: riprovo al prossimo salvataggio.` : ""}`;
      setEsito({ ok: !t?.errore, text });
    } catch (e) {
      if (e.status === 409) {
        await mutate();
        setEsito({ ok: false, text: "Mentre lavoravi qualcun altro ha salvato una versione nuova. Le tue modifiche sono ancora qui: se salvi adesso prendono il posto della sua, che resta tra le versioni precedenti." });
      } else setEsito({ ok: false, text: e.message, errori: e.errori });
    } finally { setBusy(false); }
  }

  async function ripristina(v) {
    const ok = await confirmDialog({
      title: v.rev === 0 ? "Tornare alla guida di partenza?" : `Tornare alla versione del ${quando(v.updatedAt)}?`,
      message: "Quella versione diventa quella online, foto comprese. La versione di adesso resta nello storico." + (sporco ? " Le modifiche non salvate si perdono." : ""),
      ok: "Ripristina",
    });
    if (!ok) return;
    setBusy(true); setEsito(null);
    try {
      const d = await post({ action: "restore", rev: v.rev, baseRev: salvato.rev });
      await mutate();
      setBozza(ripulisci(d.guida.doc));
      try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ }
      setEsito({ ok: true, text: "Versione ripristinata. La pagina online si aggiorna entro un minuto." });
    } catch (e) {
      setEsito({ ok: false, text: e.message });
    } finally { setBusy(false); }
  }

  async function annulla() {
    const ok = await confirmDialog({ title: "Buttare le modifiche non salvate?", message: `Torna la guida che è online adesso (${nomi(cambiate)}).`, ok: "Butta le modifiche", danger: true });
    if (!ok) return;
    setBozza(structuredClone(salvatoDoc)); setEsito(null);
  }

  // onMouseDown: la selezione resta dov'è. Solo nei testi che ammettono il grassetto (non i titoli delle foto).
  const grassetto = (e) => { e.preventDefault(); if (document.activeElement?.dataset?.rich) document.execCommand("bold"); };
  const crumbs = [{ label: "Marketing" }, me?.admin ? { label: "Modelle salary", href: "/admin/salary-modelle" } : { label: "Modelle salary" }];
  const it = lang === LINGUA_MADRE;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 18, maxWidth: 1500, margin: "0 auto", padding: "8px 0 40px" }}>
      <style>{DOC_CSS}</style>
      <PageHead crumbs={crumbs} title="Guida foto AI"
        subtitle="La pagina che mandiamo alla modella per la sua versione AI. Si modifica tutta qui, come un documento: testi, foto, sezioni, regole. Scrivi in italiano: inglese e spagnolo si traducono da soli quando salvi."
        actions={<a href={`${PUBLIC_URL}?l=${lang}`} target="_blank" rel="noreferrer" style={BTN}><ExternalLink size={15} /> Apri la pagina</a>} />

      {data?.prova && <Notice>Questa è una <b>copia di prova</b> (ambiente di test): quello che salvi qui non cambia la pagina che ricevono le modelle.</Notice>}
      {error && <Notice danger>{error.message}</Notice>}
      {isLoading && <p style={{ color: CP.textMuted, fontSize: 14 }}>Carico la guida…</p>}

      {ripresa && salvatoDoc && (
        <Notice>
          Hai delle modifiche non salvate in questo browser, del {quando(ripresa.at)}.
          {Number(ripresa.baseRev) !== Number(salvato.rev) && " Nel frattempo qualcuno ha salvato una versione nuova: riprendendole, le tue prendono il posto della sua (che resta tra le versioni precedenti)."}
          <span style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button type="button" style={BTN_PRIMARY_OFF(false)} onClick={() => { setBozza(ripulisci(ripresa.doc)); setRipresa(null); }}>Riprendi le modifiche</button>
            <button type="button" style={BTN} onClick={() => { try { localStorage.removeItem(BOZZA_KEY); } catch { /* niente */ } setRipresa(null); }}>Buttale</button>
          </span>
        </Notice>
      )}

      {bozza && (
        <>
          {/* barra fissa in alto, come quella di un documento: lingua, grassetto, salva */}
          <div style={{ position: "sticky", top: 0, zIndex: 5, background: CP.panel, margin: "0 -12px", padding: "6px 12px 0", display: "grid", gap: 10 }}>
            <Tabs items={[LINGUA_MADRE, ...TRADOTTE].map((l) => [l, NOMI_LINGUA[l], l === LINGUA_MADRE ? (cambiate.length ? "da salvare" : "si scrive qui") : (daTrad[l] ? `${daTrad[l]} da tradurre` : "")])} value={lang} onChange={setLang}
              aside={<span style={{ fontSize: 12.5, color: CP.textMuted }}>{salvato.updatedAt ? `Ultima modifica ${quando(salvato.updatedAt)}${salvato.updatedBy ? ` · ${salvato.updatedBy}` : ""}` : "Guida di partenza, mai modificata"}</span>} />
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", paddingBottom: 10, borderBottom: `1px solid ${CP.border}` }}>
              <button type="button" style={{ ...BTN, minHeight: 34, padding: "4px 10px" }} onMouseDown={grassetto} title="Grassetto (⌘B): seleziona il testo e premi" aria-label="Grassetto"><Bold size={15} /></button>
              <span style={{ fontSize: 12.5, color: CP.textMuted, flex: "1 1 260px" }}>
                {it
                  ? (sporco ? "Modifiche non salvate" : "Tutto salvato · clicca su un testo per cambiarlo, passa sopra a una foto per spostarla o cambiarla")
                  : "Tradotto in automatico dall'italiano. Puoi correggere una frase: la correzione resta finché non cambi l'italiano. Le foto e le sezioni si cambiano dalla linguetta Italiano."}
              </span>
              {sporco && <button type="button" style={BTN} disabled={busy || Boolean(caricando)} onClick={annulla}>Annulla le modifiche</button>}
              <button type="button" style={BTN_PRIMARY_OFF(!sporco || busy || Boolean(caricando))} disabled={!sporco || busy || Boolean(caricando)} onClick={salva}>
                {busy ? (TRADOTTE.some((l) => daTrad[l]) ? "Salvo e traduco…" : "Salvo…") : "Salva e pubblica"}
              </button>
            </div>
            {esito && (
              <Notice danger={!esito.ok}>
                {esito.text}
                {esito.errori?.length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{esito.errori.slice(0, 12).map((x) => <li key={x}>{x}</li>)}</ul>}
              </Notice>
            )}
          </div>

          <Documento doc={bozza} lang={lang} onChange={cambia} onCarica={onCarica} caricando={caricando} />

          <Spiega label="Come si usa" style={{ maxWidth: 980, margin: "0 auto", width: "100%" }}>
            <b>Testi:</b> clicca e scrivi. Grassetto con ⌘B (o il pulsante B). Invio va a capo nei paragrafi e nelle regole. Quello che incolli entra come testo semplice.
            {" "}<b>Foto:</b> «Aggiungi foto» in fondo a ogni sezione (anche più foto insieme, o trascinandole); passando sopra a una foto la sposti, la cambi o la togli.
            Le foto vengono ridotte prima di caricarle, così la pagina resta leggera sul telefono.
            {" "}<b>Sezioni e regole:</b> «Aggiungi una sezione» sotto l'ultima; passando sopra al titolo di una sezione la sposti o la togli.
            {" "}<b>Lingue:</b> scrivi in italiano; quando salvi, le frasi cambiate si traducono in inglese e spagnolo. Le frasi in giallo nelle altre linguette sono quelle che verranno ritradotte.
            {" "}Niente si perde: le modifiche restano in questo browser finché non salvi, e ogni versione salvata resta qui sotto.
          </Spiega>

          <div style={{ ...box, maxWidth: 980, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
            <SectionTitle aside={<History size={15} color={CP.textMuted} />}>Versioni precedenti</SectionTitle>
            {(data.storico || []).length === 0
              ? <p style={{ fontSize: 13.5, color: CP.textMuted, margin: "4px 0 0" }}>Nessuna ancora: ogni salvataggio tiene qui la versione di prima, con il nome di chi l'aveva scritta, per tornarci se serve.</p>
              : (
                <div style={{ display: "grid", gap: 6 }}>
                  {data.storico.map((v) => (
                    <div key={`${v.rev}-${v.updatedAt}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 13.5, padding: "6px 0", borderTop: `1px solid ${CP.border}` }}>
                      <span>{v.rev === 0 ? "Guida di partenza" : `Versione ${v.rev} · ${quando(v.updatedAt)}${v.updatedBy ? ` · ${v.updatedBy}` : ""}`}</span>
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
