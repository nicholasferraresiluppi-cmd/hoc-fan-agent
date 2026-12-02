"use client";
/**
 * Nota vocale registrata dal browser: consegna il file a chi lo salva (01/12/2026: prima si caricava da
 * sola, in una schermata diversa da quella in cui si scriveva la ripresa).
 */
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { CP } from "@/lib/brand";
import { BTN } from "@/components/ds";
import { small } from "./shared";

/** Il browser applica la regola del documento con cui si è entrati: chi arriva da un'altra pagina ha il microfono spento. */
export function micBlocked() {
  try { const p = document.permissionsPolicy || document.featurePolicy; return Boolean(p?.allowsFeature && !p.allowsFeature("microphone")); } catch { return false; }
}

const VOICE_MAX_S = 120;
const Recorder = () => (typeof window !== "undefined" ? window.MediaRecorder : undefined);
function pickAudioType() {
  const MR = Recorder();
  if (!MR) return null;
  for (const t of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) {
    try { if (MR.isTypeSupported(t)) return t; } catch { /* niente */ }
  }
  return "";
}
export function VoiceRecorder({ has, onFile, onRemove, onError, onRec }) {
  const [state, setState] = useState("idle"); // idle | rec
  const [secs, setSecs] = useState(0);
  const rec = useRef(null);
  const timer = useRef(null);
  // chi salva deve sapere che c'è una registrazione in corso
  useEffect(() => { onRec?.(state === "rec"); /* eslint-disable-next-line */ }, [state]);
  useEffect(() => () => { clearInterval(timer.current); try { rec.current?.stream?.getTracks().forEach((t) => t.stop()); } catch { /* niente */ } }, []);

  async function start() {
    onError(null);
    const type = pickAudioType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) { onError("Questo browser non registra l'audio: prova con Chrome o Safari aggiornati."); return; }
    if (micBlocked()) { onError("Il microfono è spento in questa pagina: salva, ricarica la pagina e riprova."); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { onError("Serve il permesso al microfono per registrare la nota."); return; }
    const MR = Recorder();
    const mr = new MR(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    mr.onstop = async () => {
      clearInterval(timer.current);
      stream.getTracks().forEach((t) => t.stop());
      const raw = (mr.mimeType || type || "audio/webm").split(";")[0];
      const ct = raw.includes("mp4") ? "audio/mp4" : raw.includes("ogg") ? "audio/ogg" : "audio/webm";
      const ext = ct === "audio/mp4" ? "m4a" : ct === "audio/ogg" ? "ogg" : "webm";
      const file = new File(chunks, `nota.${ext}`, { type: ct });
      setState("idle");
      if (!file.size) { onError("La registrazione è vuota: riprova."); return; }
      onFile(file);
    };
    rec.current = { mr, stream };
    mr.start(1000);
    setSecs(0); setState("rec");
    timer.current = setInterval(() => setSecs((x) => { if (x + 1 >= VOICE_MAX_S) { try { mr.stop(); } catch { /* niente */ } } return x + 1; }), 1000);
  }
  const stop = () => { try { rec.current?.mr.stop(); } catch { /* niente */ } };

  if (state === "rec") return <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button style={{ ...BTN, color: CP.accentRed, border: `1px solid ${CP.accentRed}` }} onClick={stop}><Square size={13} />Ferma ({secs}s)</button><span style={small}>Registro… massimo {VOICE_MAX_S / 60} minuti</span></div>;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button style={BTN} onClick={start}><Mic size={14} />{has ? "Registra di nuovo" : "Registra una nota vocale"}</button>
      {has && <button style={BTN} onClick={onRemove}><Trash2 size={14} />Togli</button>}
    </div>
  );
}
