// I tutorial che si vedono anche da fuori (pagine col link personale): solo questi, non tutto il catalogo.
// Nessun import: finisce nel browser di chi non lavora in House of Creators.
export const RICHIESTE_MODELLA = { id: "richieste-modella", title: "Le tue riprese: come si guardano e come si caricano", summary: "Il link dal telefono, il video di esempio, cosa fare e dire, la nota vocale, il caricamento con la rete che cade, «Togli», Caricata / Approvata / Da rifare e l'avviso dentro Instagram.", src: "/video/tutorial-richieste-modella.mp4", poster: "/video/tutorial-richieste-modella.jpg", orientation: "portrait", durationSec: 87, audience: "Creator (dal loro link)", adminOnly: true, asOf: "2026-11-30" };

export function fmtDuration(sec) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return m ? `${m}:${String(s).padStart(2, "0")}` : `${s} s`;
}
