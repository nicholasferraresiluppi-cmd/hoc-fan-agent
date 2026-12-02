"use client";
import { useCallback, useEffect, useState } from "react";
import { TutorialPlayer } from "@/components/TutorialPlayer";
import { RICHIESTE_MODELLA, fmtDuration } from "@/lib/tutorial-public";
import { inCreatorApp } from "@/lib/richieste-app";

/**
 * Il video che spiega la pagina: si scarica solo se lo apre.
 * Nell'app «House of Creators» non si mostra (02/12/2026): il video racconta la pagina nel browser
 * («senza app e senza password»), e dentro l'app si contraddirebbe. Torna quando il tutorial sarà rifatto.
 */
export function HowTo() {
  const [open, setOpen] = useState(false);
  const [app, setApp] = useState(true);
  useEffect(() => { setApp(inCreatorApp()); }, []);
  const close = useCallback(() => setOpen(false), []);
  if (app) return null;
  return (
    <>
      <button className="btn ghost small-btn howto" onClick={() => setOpen(true)}>▶&ensp;Guarda come funziona&ensp;<span className="muted">{fmtDuration(RICHIESTE_MODELLA.durationSec)}</span></button>
      {open && <TutorialPlayer video={RICHIESTE_MODELLA} onClose={close} />}
    </>
  );
}
