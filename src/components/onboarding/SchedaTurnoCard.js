"use client";
// Scheda rapida in cima a «Il mio turno»: arriva da sola per le creator del turno che hanno un
// onboarding con la scheda compilata. Senza scheda non mostra niente (come PlanCard).
import useSWR from "swr";
import { Zap } from "lucide-react";
import { CP } from "@/lib/brand";
import { card } from "@/components/ds";
import { QuickCardBody } from "./OnboardingDetail";

const fetcher = (url) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : { cards: [] }));

export function SchedaTurnoCard({ demoCreatorId }) {
  const q = demoCreatorId ? `?creator_id=${encodeURIComponent(demoCreatorId)}` : "";
  const { data } = useSWR(`/api/me/onboarding-scheda${q}`, fetcher, { revalidateOnFocus: false });
  const cards = data?.cards || [];
  if (!cards.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, margin: "0 0 16px" }}>
      {cards.map((c) => (
        <details key={c.id} open style={{ ...card, padding: "12px 16px" }}>
          <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 500, color: CP.textPrimary, listStyle: "none", minHeight: 32 }}>
            <Zap size={15} color={CP.accent} aria-hidden="true" />Scheda rapida · {c.creatorName}
            <span style={{ marginLeft: "auto", fontSize: 12.5, color: CP.textMuted, fontWeight: 400 }}>da leggere prima del turno</span>
          </summary>
          <div style={{ marginTop: 10 }}><QuickCardBody card={c.card} /></div>
        </details>
      ))}
    </div>
  );
}
