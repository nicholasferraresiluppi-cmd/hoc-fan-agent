import { RICHIESTE_MODELLA } from "./tutorial-public";

export { fmtDuration } from "./tutorial-public";

/**
 * Catalogo dei tutorial video (03/10/2026).
 *
 * Nicholas ha scelto i tutorial come VIDEO (voce, interfaccia animata, sottotitoli) invece che
 * come testo da leggere. I video si producono fuori dal repo con il toolkit
 * ~/Documents/progetti/hoc-video (skill "hoc-video-tutorial") e qui arrivano compressi per il web
 * in public/video/ (H.264 ~4-6 MB, poster .jpg). Aggiungere un video = aggiungere una riga.
 *
 * Campi:
 *  - orientation: "portrait" (9:16, pensato per il telefono) | "landscape" (16:9, desktop)
 *  - audience: a chi serve; adminOnly: true se mostra pagine riservate agli admin (in /guida
 *    lo vede solo chi ha accesso a quelle pagine — non è una difesa, è solo pertinenza)
 *  - leadsOnly: true se serve solo a chi guida una squadra (stessa logica di pertinenza)
 *  - asOf: data della versione dell'interfaccia mostrata: se la pagina cambia molto, il video va rifatto
 *  - staffOnly: true se serve solo a chi ha una vista (Board / Sales Manager / HR) o è admin
 *  - group: sezione in /guida ("Per tutti" | "Sales Manager" | "HR" | "Board"); senza group = "Altri video"
 */
export const TUTORIAL_VIDEOS = [
  // Publisher X (11/11/2026): due video. Gestione 16:9 per chi assegna link e invita (pulsante «Come funziona»
  // in /admin/publisher-x); publisher 9:16 perché lo apre dal telefono (pulsante in /me/publisher, l'unica pagina
  // che vede). Sorgenti in ~/Documents/progetti/hoc-video/tutorial-publisher-admin e tutorial-publisher.
  { id: "publisher-x-gestione", title: "Publisher X: link, inviti e pagamenti", summary: "Assegnare un link e la data «Conta dal», Salva dalla barra in basso, email e «Salva e invita», Rimanda invito, il conto del mese e le buste, «Copia il testo» del deal, le sezioni riservate, «Vedi come» e come correggere un abbinamento.", src: "/video/tutorial-publisher-x-gestione.mp4", poster: "/video/tutorial-publisher-x-gestione.jpg", orientation: "landscape", durationSec: 87, audience: "Chi gestisce i publisher su X", adminOnly: true, asOf: "2026-11-11" },
  { id: "publisher-i-miei-fan", title: "I miei fan: la pagina del publisher", summary: "Le buste da 30 giorni, Sbloccato e Sta maturando, il tuo deal (5% + 150 € per profilo), i filtri, i fan numerati e lo storico mese per mese.", src: "/video/tutorial-publisher-i-miei-fan.mp4", poster: "/video/tutorial-publisher-i-miei-fan.jpg", orientation: "portrait", durationSec: 82, audience: "Publisher su X", asOf: "2026-11-11" },
  // Richieste alla modella (01/12/2026): due video. Agenzia 16:9 (pulsante «Come funziona» in /admin/richieste, lo vede
  // anche il ruolo smm che non apre /guida); modella 9:16, pulsante «Guarda come funziona» in /richiesta/[token].
  // Quello della modella lo guarda chi è fuori dall'azienda: niente parti interne. Sorgenti in hoc-video/tutorial-richieste.
  { id: "richieste-agenzia", title: "Richieste alla modella: dalla richiesta al montaggio", summary: "Nuova richiesta, riprese, video di esempio e nota vocale, «Apri come la vede lei», il messaggio per WhatsApp, gli stati, Approva o Chiedi di rifarla (al massimo due volte), il messaggio «da rifare», lo scarico e «Segna passati al montaggio».", src: "/video/tutorial-richieste-agenzia.mp4", poster: "/video/tutorial-richieste-agenzia.jpg", orientation: "landscape", durationSec: 104, audience: "Social media manager", adminOnly: true, asOf: "2026-11-30" },
  RICHIESTE_MODELLA,
  // Serie «HOC Pro, vista per vista» (14/10/2026): 8 video 16:9, uno per pezzo di lavoro, con i passaggi
  // tra una pagina e l'altra. Sorgenti in ~/Documents/progetti/hoc-video/tour-app (motore riusabile).
  // Sostituisce il vecchio «La settimana del Sales Manager» (03/10), coperto e aggiornato da hoc-sm-settimana.
  { id: "hoc-intro", group: "Per tutti", title: "Come è fatta HOC Pro", summary: "La mia vista, la pagina Oggi, gli alert, le pagine a schede, come gli strumenti si passano il lavoro e da dove arrivano i numeri.", src: "/video/hoc-pro-come-e-fatta.mp4", poster: "/video/hoc-pro-come-e-fatta.jpg", orientation: "landscape", durationSec: 101, audience: "Tutti", staffOnly: true, asOf: "2026-10-14" },
  { id: "hoc-sm-settimana", group: "Sales Manager", title: "La settimana del sales manager", summary: "Da seguire → scheda operatore → Sotto soglia con la vista colloquio → Da far crescere → Sessioni di coaching.", src: "/video/hoc-pro-sales-settimana.mp4", poster: "/video/hoc-pro-sales-settimana.jpg", orientation: "landscape", durationSec: 133, audience: "Sales Manager e team lead", leadsOnly: true, asOf: "2026-10-14" },
  { id: "hoc-sm-creator", group: "Sales Manager", title: "Le creator: come vanno e perché", summary: "Analisi vendite e Leggi le chat, HOC Analytics, Revenue e chat dal vivo, Creator, Mappa operatore × creator, Difficoltà creator.", src: "/video/hoc-pro-sales-creator.mp4", poster: "/video/hoc-pro-sales-creator.jpg", orientation: "landscape", durationSec: 133, audience: "Sales Manager e team lead", leadsOnly: true, asOf: "2026-10-14" },
  { id: "hoc-sm-coaching", group: "Sales Manager", title: "Le chat e il coaching", summary: "Presidio chat, Qualità turni, Profilo operatore e Game film, Coaching vendite, Sales manager AI, Manuale vendite.", src: "/video/hoc-pro-sales-chat-coaching.mp4", poster: "/video/hoc-pro-sales-chat-coaching.jpg", orientation: "landscape", durationSec: 145, audience: "Sales Manager e team lead", leadsOnly: true, asOf: "2026-10-14" },
  { id: "hoc-sm-giorno", group: "Sales Manager", title: "Il lavoro di ogni giorno", summary: "Fan da recuperare, i passi del giorno nel Calendario S4S, la supervisione del turno nel Cockpit CM.", src: "/video/hoc-pro-sales-ogni-giorno.mp4", poster: "/video/hoc-pro-sales-ogni-giorno.jpg", orientation: "landscape", durationSec: 109, audience: "Sales Manager e team lead", leadsOnly: true, asOf: "2026-10-14" },
  { id: "hoc-hr", group: "HR", title: "Persone, contratti e accessi", summary: "Persone e Link del modulo, la scheda, Controllo contratti, l'uscita che chiude Membri e Team, Contestazioni, Assessment candidati.", src: "/video/hoc-pro-hr-persone.mp4", poster: "/video/hoc-pro-hr-persone.jpg", orientation: "landscape", durationSec: 137, audience: "Team HR", adminOnly: true, asOf: "2026-10-14" },
  { id: "hoc-board-soldi", group: "Board", title: "Andamento e soldi", summary: "Oggi, P&L Live, Calendario compensi, Anomalie compensi ed Esame creator, Incassi Infloww, Classifica vendite.", src: "/video/hoc-pro-board-soldi.mp4", poster: "/video/hoc-pro-board-soldi.jpg", orientation: "landscape", durationSec: 120, audience: "Board", adminOnly: true, asOf: "2026-10-14" },
  { id: "hoc-board-decisioni", group: "Board", title: "Le persone e le decisioni", summary: "La Sede, Controllo qualità, La città e la Roadmap: se l'azienda lavora, dove guardare, cosa decidere.", src: "/video/hoc-pro-board-decisioni.mp4", poster: "/video/hoc-pro-board-decisioni.jpg", orientation: "landscape", durationSec: 115, audience: "Board", adminOnly: true, asOf: "2026-10-14" },
  // Radar creator (16/10/2026): 9:16 perché i social media manager lo usano dal telefono. Il pulsante
  // «Come funziona» è nell'intestazione di /admin/scouting (lo vede anche il ruolo smm, che non apre /guida).
  { id: "radar-smm", title: "Il Radar creator per i social media manager", summary: "Oggi, Valuta (Scarta / Vista / Interessante), Segnala dal telefono con Condividi → HOC Pro, Esplora e la scheda, Format e Mercato, Le nostre creator.", src: "/video/hoc-pro-radar-smm.mp4", poster: "/video/hoc-pro-radar-smm.jpg", orientation: "portrait", durationSec: 124, audience: "Social media manager", adminOnly: true, asOf: "2026-10-16" },
  // Prova fedeltà (16/10/2026): 16:9 per il sales manager, pulsante «Come funziona» in /admin/prova-fedelta.
  // Regola 3 ri-registrata il 16/10 (un'alternativa dopo un no; stop solo con difficoltà vera).
  // Porta un amico (27/10/2026, rifatto il 07/11 e l'08/11/2026: storie passo per passo): 16:9 per l'Area Partner, pulsante «Come funziona» in /admin/referral.
  // Regole ref-4 (prova fino al 30/11) e persona portata legata alla scheda CRM (primo turno e uscita da soli).
  // Sorgenti in ~/Documents/progetti/hoc-video/tutorial-referral-v2.
  { id: "porta-un-collega", group: "HR", title: "Porta un amico: il programma referral", summary: "Le regole (prova fino al 30/11, storie, primo turno, €100 ogni 25 turni, percentuali sui primi 50 turni), referente, la persona portata a tappe (inserimento, colloquio, formazione, primo turno da solo), la scheda del CRM che arriva dopo la formazione e si collega dall'avviso, le storie riga per riga (screen del referente da confermare, visualizzazioni lette dall'AI, profilo Instagram e follower), Cambio, Da pagare, Premi del mese, la Panoramica e cosa vede il referente.", src: "/video/tutorial-porta-un-amico-v5.mp4", poster: "/video/tutorial-porta-un-amico-v5.jpg", orientation: "landscape", durationSec: 225, audience: "Area Partner", asOf: "2026-11-08" },
  // Porta un amico, la pagina del referente (08/11/2026): 9:16 perché i referenti sono operatori e la aprono dal
  // telefono; pulsante «Come funziona» in /me/porta-un-amico. Sorgenti in ~/Documents/progetti/hoc-video/tutorial-referente.
  { id: "porta-un-amico-referente", title: "Porta un amico: la tua pagina", summary: "Come si entra (invito, stessa email, menu Il mio quadro), i quattro numeri, la scheda di ogni persona con le tappe e il prossimo premio, le missioni, le storie Instagram con gli screen da caricare (la storia conta quando l'Area Partner la conferma), i premi del mese e Come si guadagna.", src: "/video/tutorial-porta-un-amico-referente-v2.mp4", poster: "/video/tutorial-porta-un-amico-referente-v2.jpg", orientation: "portrait", durationSec: 94, audience: "Referenti", asOf: "2026-11-08" },
  // Collegare le persone a Infloww (07/11/2026): 16:9 per l'Area Partner, pulsante «Come funziona» in /admin/hr.
  // Sorgenti in ~/Documents/progetti/hoc-video/tutorial-collega-infloww.
  { id: "collega-infloww", group: "HR", title: "Collegare le persone a Infloww", summary: "Rivedi e collega dall'elenco Persone (identici già spuntati, simili da guardare) e il riquadro «Su Infloww e CreatorsPro» della scheda.", src: "/video/tutorial-collega-infloww.mp4", poster: "/video/tutorial-collega-infloww.jpg", orientation: "landscape", durationSec: 78, audience: "Area Partner", asOf: "2026-11-07" },
  { id: "prova-fedelta", group: "Sales Manager", title: "La prova fedeltà su Martina Scavo", summary: "Perché la facciamo, come si dividono i fan, le regole per gli operatori, la lista Da fare adesso e come si legge la misura.", src: "/video/tutorial-prova-fedelta.mp4", poster: "/video/tutorial-prova-fedelta.jpg", orientation: "landscape", durationSec: 120, audience: "Sales Manager", leadsOnly: true, asOf: "2026-10-16" },
  {
    id: "persone-hr",
    title: "Persone HR: come si usa il CRM",
    summary: "Il link del modulo, le fasi, i filtri, la scheda persona, il contratto, la sincronizzazione con ClickUp e la regola del «non si cancella mai».",
    src: "/video/tutorial-persone-hr.mp4",
    poster: "/video/tutorial-persone-hr.jpg",
    orientation: "landscape",
    durationSec: 70,
    audience: "Team HR",
    adminOnly: true,
    group: "HR",
    asOf: "2026-10-03",
  },
  {
    id: "modulo-collaboratori",
    title: "Il modulo dei tuoi dati e la tessera",
    summary: "Cosa trova chi riceve il link: i sette capitoli, cosa serve, perché chiediamo il codice fiscale, i documenti e la tessera finale.",
    src: "/video/tutorial-modulo-collaboratori.mp4",
    poster: "/video/tutorial-modulo-collaboratori.jpg",
    orientation: "portrait",
    durationSec: 50,
    audience: "Collaboratori",
    adminOnly: false,
    asOf: "2026-10-03",
  },
];

/**
 * Serie di formazione vendite «Il percorso di una vendita» (04/10/2026): 6 episodi, la coach Vera
 * (senza volto) segue un fan, Marco, dal primo messaggio al giorno dopo. Numeri dallo studio delle
 * chat (26 mesi). TENUTA FUORI da TUTORIAL_VIDEOS di proposito: /guida la mostrerebbe a tutti, e agli
 * operatori arriva solo quando la direzione vendite la approva. Per ora vive nel Manuale vendite.
 */
const ep = (n, slug, title, summary, durationSec) => ({
  id: `vendita-${slug}`, title: `${n}. ${title}`, summary,
  src: `/video/vendita-${slug}.mp4`, poster: `/video/vendita-${slug}.jpg`,
  orientation: "portrait", durationSec, audience: "Operatori (dopo l'approvazione)", asOf: "2026-10-04",
});
export const VENDITA_SERIE = [
  ep(1, "e1-il-fan-arriva", "Il fan arriva", "Chi scrive entro un'ora è un fan caldo: prima lo fai parlare, poi un contenuto gratis porta la conversazione verso una scena.", 78),
  ep(2, "e2-il-si", "Il sì", "Il momento giusto te lo dice il fan. Prima del contenuto a pagamento serve un sì: la domanda va nel messaggio che lo prepara.", 56),
  ep(3, "e3-la-proposta", "La proposta", "Il messaggio a pagamento è una frase della scena, senza domande. Il primo gradino è basso: dopo un anno il fan vale lo stesso.", 51),
  ep(4, "e4-dopo-acquisto", "Dopo l'acquisto", "Il momento più caldo: prima il calore e un piccolo regalo, poi il gradino dopo, appena più su. La mancia è il segnale più forte.", 50),
  ep(5, "e5-il-no", "Il no", "I gradini salgono col sì e scendono col no. Dopo un «basta per stasera» si smette di vendere, non di parlare.", 51),
  ep(6, "e6-il-giorno-dopo", "Il giorno dopo", "A un fan che non scrive non si manda subito il pagamento: prima si riaccende la conversazione. Sei passi, sempre uguali.", 42),
];

export const getTutorial = (id) => TUTORIAL_VIDEOS.find((v) => v.id === id) || VENDITA_SERIE.find((v) => v.id === id) || null;

/** Ordine delle sezioni in /guida; la vista dell'utente va in cima. */
export const VIDEO_GROUPS = ["Per tutti", "Sales Manager", "HR", "Board", "Altri video"];
const WS_GROUP = { sales: "Sales Manager", hr: "HR", board: "Board" };
export function groupVideos(videos, workspaceId) {
  const mine = WS_GROUP[workspaceId];
  const order = mine ? ["Per tutti", mine, ...VIDEO_GROUPS.filter((g) => g !== "Per tutti" && g !== mine)] : VIDEO_GROUPS;
  return order.map((g) => ({ group: g, videos: videos.filter((v) => (v.group || "Altri video") === g) })).filter((x) => x.videos.length);
}
