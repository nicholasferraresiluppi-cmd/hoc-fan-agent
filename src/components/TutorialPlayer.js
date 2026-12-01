"use client";

/**
 * Il lettore dei tutorial, da solo (01/12/2026, staccato da TutorialVideo.js).
 * Non importa il catalogo: le pagine viste da chi è fuori dall'azienda (/richiesta/[token]) lo usano con il
 * loro video, senza portarsi nel browser titoli e descrizioni di tutti i video interni.
 */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { FONTS } from "@/lib/brand";
import { fmtDuration } from "@/lib/tutorial-public";

export function TutorialPlayer({ video, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  const portrait = video.orientation === "portrait";
  // Portal nel <body>: se un antenato ha transform/filter (es. il fade del modulo), un position:fixed
  // si misurerebbe su quell'antenato invece che sullo schermo (lettore rimpicciolito: visto in prova).
  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={video.title} onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(5,6,9,.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ position: "relative", display: "grid", gap: 10, justifyItems: "center", maxWidth: "100%" }}>
        <button type="button" onClick={onClose} aria-label="Chiudi il video"
          style={{ position: "absolute", top: 10, right: 10, width: 36, height: 36, borderRadius: 999, border: "1px solid rgba(255,255,255,.18)", background: "rgba(20,20,26,.9)", color: "#f2eee6", display: "grid", placeItems: "center", cursor: "pointer", zIndex: 2 }}>
          <X size={18} />
        </button>
        <video src={video.src} poster={video.poster} controls autoPlay playsInline preload="auto"
          style={portrait
            // la larghezza è il minimo tra lo spazio orizzontale e quello verticale (nel rapporto del video):
            // così il lettore non esce mai dallo schermo, né su telefono né su desktop
            ? { width: "min(94vw, calc(84vh * 9 / 16), 506px)", height: "auto", aspectRatio: "9 / 16", borderRadius: 16, background: "#000", boxShadow: "0 30px 80px rgba(0,0,0,.6)", display: "block" }
            : { width: "min(94vw, calc(80vh * 16 / 9), 1180px)", height: "auto", aspectRatio: "16 / 9", borderRadius: 14, background: "#000", boxShadow: "0 30px 80px rgba(0,0,0,.6)", display: "block" }} />
        <div style={{ fontFamily: FONTS.body, fontSize: 13, color: "rgba(242,238,230,.7)", textAlign: "center" }}>{video.title} · {fmtDuration(video.durationSec)}</div>
      </div>
    </div>,
    document.body
  );
}
