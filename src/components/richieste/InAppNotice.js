"use client";
import { useEffect, useState } from "react";
import { inAppBrowser } from "@/lib/richieste-queue";

/** Dentro Instagram e simili la pagina può chiudersi da sola a metà caricamento: meglio dirlo prima. */
export function InAppNotice() {
  const [app, setApp] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setApp(inAppBrowser(navigator.userAgent)); }, []);
  if (!app) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { setCopied(false); } };
  return (
    <div className="card inapp">
      <p><strong>Sei dentro {app}.</strong> Per caricare i video apri la pagina nel browser del telefono: tocca i tre puntini in alto e scegli «Apri nel browser».</p>
      <button className="btn ghost small-btn" onClick={copy}>{copied ? "Link copiato" : "Copia il link"}</button>
    </div>
  );
}
