"use client";
// Pezzi comuni dell'Onboarding guidato (pagina admin + scheda del turno).
import useSWR from "swr";
import { CP, FONTS } from "@/lib/brand";
import { card } from "@/components/ds";

export const API = "/api/admin/onboarding-creator";

const fetcher = async (url) => {
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Errore nel caricamento");
  return j;
};
export const useOnb = (q) => useSWR(q === null ? null : `${API}${q ? `?${q}` : ""}`, fetcher, { revalidateOnFocus: false });

/** POST all'API: risolve il JSON o lancia l'errore leggibile del server. */
export async function post(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Salvataggio non riuscito");
  return j;
}

export const INPUT = {
  fontFamily: FONTS.body, fontSize: 16, color: CP.textPrimary, background: CP.surface,
  border: `1px solid ${CP.border}`, borderRadius: 10, padding: "9px 12px", minHeight: 40, width: "100%",
};
export const PANEL = { ...card, padding: "16px 18px" };
export const LABEL = { fontSize: 12.5, color: CP.textMuted, display: "block", marginBottom: 4 };

const STATE = {
  chiusa: ["Chiusa", CP.accentGreen],
  in_corso: ["In corso", CP.accentSoftText],
  da_iniziare: ["Da iniziare", CP.textMuted],
  in_ritardo: ["In ritardo", CP.attn || CP.accentRed],
};
export function StatePill({ state }) {
  const [label, color] = STATE[state] || [state, CP.textMuted];
  return (
    <span style={{ fontSize: 12, fontWeight: 500, color, border: `1px solid ${CP.border}`, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap" }}>{label}</span>
  );
}

export function Bar({ pct, done }) {
  return (
    <div style={{ height: 4, borderRadius: 4, background: CP.border, overflow: "hidden" }}>
      <div style={{ width: `${pct}%`, height: "100%", background: done ? CP.accentGreen : CP.accent }} />
    </div>
  );
}

export const shortDate = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });
};
export const whenLabel = (days) => (days > 1 ? `apre tra ${days} giorni` : days === 1 ? "apre domani" : days === 0 ? "apre oggi" : `aperta da ${-days} giorni`);
