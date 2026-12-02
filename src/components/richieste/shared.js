"use client";
// Pezzi comuni di «Richieste alla modella» (lato app).
import { Check } from "lucide-react";
import { CP } from "@/lib/brand";
import { REQUEST_STATE, SHOT_STATE } from "@/lib/richieste-core";

export const API = "/api/admin/richieste";
export const fetcher = async (url) => {
  const r = await fetch(url);
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error || `HTTP ${r.status}`), { status: r.status });
  return j;
};
export async function send(url, method, body) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error || `HTTP ${r.status}`), { errors: j?.errors });
  return j;
}
export const fmtWhen = (ts) => (ts ? new Date(ts).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const input = { width: "100%", padding: "9px 11px", borderRadius: 8, border: `1px solid ${CP.border}`, background: CP.surface, color: CP.textPrimary, fontSize: 14, fontFamily: "inherit", boxSizing: "border-box" };
export const lbl = { display: "block", fontSize: 12.5, color: CP.textSecondary, marginBottom: 5 };
export const small = { fontSize: 12.5, color: CP.textMuted };

// Lo spazio file risponde con «salva con nome» se il link finisce con download=1 (non fa parte della firma)
export function downloadUrl(url) {
  try { const u = new URL(url); u.searchParams.set("download", "1"); return u.toString(); } catch { return url; }
}

export function StateTag({ state, kind = "request" }) {
  const label = kind === "request" ? REQUEST_STATE[state]?.label : SHOT_STATE[state]?.app;
  // forma oltre al colore: approvata ha la spunta, da guardare il bordo tratteggiato
  const look = state === "approvata" ? { color: CP.accentGreen, border: `1px solid ${CP.accentGreen}` }
    : state === "da_rifare" ? { color: CP.attn, border: `1px solid ${CP.attn}` }
    : state === "da_vedere" || state === "consegnata" ? { color: CP.textPrimary, border: `1px dashed ${CP.accent}` }
    : { color: CP.textSecondary, border: `1px solid ${CP.border}` };
  const style = { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 500, padding: "2px 9px", borderRadius: 999, whiteSpace: "nowrap", background: CP.surfaceAlt, ...look };
  return <span style={style}>{state === "approvata" ? <Check size={12} /> : null}{label || state}</span>;
}

/** A chi tocca, in una pastiglia: piena quando tocca a noi, vuota quando tocca a lei. */
export function TurnTag({ turn }) {
  const noi = turn.who === "noi", fine = turn.who === "fine";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 500, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap",
      background: noi ? CP.accentSoft : CP.surfaceAlt, color: noi ? CP.accentSoftText : fine ? CP.accentGreen : CP.textSecondary, border: `1px solid ${noi ? CP.accent : fine ? CP.accentGreen : CP.border}` }}>
      {fine && <Check size={12} />}{turn.text}
    </span>
  );
}
