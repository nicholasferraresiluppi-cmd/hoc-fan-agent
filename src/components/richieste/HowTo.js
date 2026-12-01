"use client";
import { useCallback, useState } from "react";
import { TutorialPlayer } from "@/components/TutorialPlayer";
import { RICHIESTE_MODELLA, fmtDuration } from "@/lib/tutorial-public";

/** Il video che spiega la pagina: si scarica solo se lo apre. */
export function HowTo() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button className="btn ghost small-btn howto" onClick={() => setOpen(true)}>▶&ensp;Guarda come funziona&ensp;<span className="muted">{fmtDuration(RICHIESTE_MODELLA.durationSec)}</span></button>
      {open && <TutorialPlayer video={RICHIESTE_MODELLA} onClose={close} />}
    </>
  );
}
