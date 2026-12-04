/**
 * GET/POST /api/cron/dispatch — smistatore giornaliero dei lavori schedulati.
 *
 * PERCHÉ (lun 20 lug 2026): su Hobby ogni cron scatta "entro l'ora" (±59
 * min, doc Vercel) → l'ORDINE tra cron separati non è garantito: il digest
 * delle 06:05 può scattare prima del run delle 06:00 (slittato alle 06:50)
 * e leggere findings stantii. Osservato inoltre il primo lunedì reale: lo
 * snapshot (00:05) è scattato alle 00:10, il run alert (06:00) ha perso la
 * finestra (probabile interferenza del deploy delle ~06:40, in mezzo alla
 * finestra) — con cron indipendenti un lavoro perso non si nota. Il limite
 * di CONTEGGIO invece non c'entra: 100 cron/progetto su tutti i piani dal
 * 20 gen 2026 (changelog Vercel).
 *
 * Soluzione: vercel.json dichiara SOLO 2 cron — lo snapshot leaderboard
 * (sensibile al confine settimana, resta alle 00:05 del lunedì) e questo
 * dispatcher (03:00 UTC ogni giorno), che esegue il resto in SEQUENZA
 * deterministica in base al giorno:
 *   - sempre:            tick cp-wages, payout-ledger e infloww-agency (auto-concatenanti)
 *                        + snapshot coda del loop azione→esito (queue-snapshot)
 *   - sempre:            run alert operativi (watchdog catena incluso)
 *   - sempre:            copia di sicurezza del warehouse (warehouse-backup)
 *   - sempre:            pilota OnlyFansAPI (ofapi-pilot)
 *   - sempre:            Radar creator (scouting-refresh: giro Apify settimanale, esito al giro dopo;
 *                        scouting-webcheck: OnlyFans cercato su Google, catena propria)
 *   - sempre:            Radar salary (salary-radar: giro Apify settimanale sugli account aggiunti a mano)
 *   - sempre:            Radar salary · Trend (salary-reels: reel delle nostre dal magazzino, delle altre da Apify)
 *   - sempre:            Radar creator, rilettura delle prime evidenze (riaccende la catena se in corso)
 *   - sempre:            Warm-up: numeri pubblici dei profili IG e X (warmup-metrics, una volta al giorno)
 *   - sempre:            Trend modelle: reel esplosi dal warehouse + descrizione AI (trend-modelle)
 *   - lunedì:            + digest email (dopo il run: legge i suoi findings)
 *   - giorno 1 del mese: snapshot leghe (chiusura stagione)
 *   - sempre, in fondo:  Centro HR: riconciliazione con ClickUp (solo con HR_CLICKUP_LIST_ID)
 *                        — poi creator_difficulty, che resta ULTIMO
 *
 * Gli endpoint smistati restano invocabili singolarmente (UI/manuale).
 * Auth: Bearer CRON_SECRET o sessione SEED; path pubblico nel middleware.
 */
import { kv } from "@vercel/kv";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { isCronAuthorized } from "@/lib/cron-auth";
import { kickEndpoint } from "@/lib/cron-chain";

// 300s (Vercel Pro): il 4/10/2026 il centralino chiudeva in 58s su 60 e la
// "Misura del progresso" riparata aggiunge ~16s di BigQuery → i lavori in fondo
// (difficoltà creator) sarebbero stati tagliati in silenzio.
export const maxDuration = 300;

export async function POST(request) {
  const viaCron = isCronAuthorized(request);
  if (!viaCron) {
    const az = await authorize(CAPABILITIES.SEED);
    if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  }
  const now = new Date();
  // battito dei lavori che girano DENTRO il centralino (prima non lasciavano traccia: Sede, 04/10/2026)
  const beat = (name, result) => kv.set(`cron:heartbeat:${name}`, { at: Date.now(), via: viaCron ? "cron" : "session", result: String(result).slice(0, 200), ...(String(result).startsWith("err") ? { error: true } : {}) }, { ex: 40 * 24 * 3600 }).catch(() => {});
  const out = {
    monday: now.getUTCDay() === 1,
    first_of_month: now.getUTCDate() === 1,
  };
  await kv.set("cron:heartbeat:dispatch", { at: Date.now(), via: viaCron ? "cron" : "session" }, { ex: 40 * 24 * 3600 }).catch(() => {});

  // Alert ogni notte (prima solo il lunedì): il check "lavori notturni fermi"
  // deve accendersi entro un giorno, non entro una settimana. Il digest email
  // resta del lunedì.
  // stato dei piani della città PRIMA degli alert (l'avviso "ambra da 14 giorni" legge lo storico)
  // ClickUp → fotografia della città (lungo: parte da solo e registra anche lo stato del giorno)
  out.citta_clickup = await kickEndpoint(request, "/api/cron/citta-clickup");
  out.citta_day = await kickEndpoint(request, "/api/cron/citta-day", { awaitResponse: true });
  out.alerts_run = await kickEndpoint(request, "/api/admin/ops-alerts/run", { awaitResponse: true });
  if (out.monday) {
    out.alerts_digest = await kickEndpoint(request, "/api/admin/ops-alerts/digest", { awaitResponse: true });
    // il lunedì della città: priorità senza nessuno, piani riaccesi, nuovi ritardi
    out.citta_lunedi = await kickEndpoint(request, "/api/cron/citta-lunedi", { awaitResponse: true });
    // Manuale vendite: misura le prove in corso (settimane complete; una query per creator, pochi centesimi)
    try {
      const { listProve, measureProva } = await import("@/lib/manuale/store");
      const attive = (await listProve()).filter((p) => Date.now() - p.start < 70 * 86400e3);
      for (const p of attive) await measureProva(p.id);
      out.manuale_prove = `ok:${attive.length}`;
    } catch (e) {
      out.manuale_prove = "err:" + (e?.message || "unknown");
    }
    await beat("manuale-prove", out.manuale_prove);
  }
  if (out.first_of_month) {
    out.leagues_snapshot = await kickEndpoint(request, "/api/leagues/snapshot", { awaitResponse: true });
  }
  out.cp_wages = await kickEndpoint(request, "/api/cron/cp-wages");
  out.payout_ledger = await kickEndpoint(request, "/api/cron/payout-ledger");
  // ricavi agenzia Infloww (Revenue agency / Controllo dati CP): prima solo a
  // bottone, fermo dall'8 luglio senza che nessuno se ne accorgesse (26/09)
  out.infloww_agency = await kickEndpoint(request, "/api/cron/infloww-agency");
  out.queue_snapshot = await kickEndpoint(request, "/api/cron/queue-snapshot");
  // librerie game film: rinfresca le 2 più stantie → momenti nuovi in coda
  // ogni notte senza che un coach debba aprire la pagina (blueprint 26 lug)
  out.film_refresh = await kickEndpoint(request, "/api/cron/film-refresh");
  // coaching vendite (split / operatori / test): gira nella SUA route (budget
  // proprio), ricalcola solo se la cache ha più di 20h
  out.sales_coaching = await kickEndpoint(request, "/api/cron/sales-coaching");
  // la scaletta (funnel del sexting per pagina): route propria, ricalcolo SETTIMANALE (> 6 giorni)
  out.scaletta = await kickEndpoint(request, "/api/cron/scaletta");

  // sales manager AI: la notte degli uffici sui turni di ieri (catena propria,
  // aspetta i batch AI; tetto di spesa giornaliero in KV smai:config)
  out.sales_ai = await kickEndpoint(request, "/api/cron/sales-ai");

  // Fan da recuperare (10/10/2026): fan che valevano e si sono fermati + bozza di ripresa
  // personale (Sonnet 5 in batch, catena propria, tetto mensile condiviso con "Perché, nelle chat")
  out.recupero = await kickEndpoint(request, "/api/cron/recupero");

  // copia di sicurezza del warehouse HOC nel progetto di Nicholas (09/10/2026):
  // job BigQuery asincroni nella SUA route, esito letto al giro dopo
  out.warehouse_backup = await kickEndpoint(request, "/api/cron/warehouse-backup");
  // pilota OnlyFansAPI (09/10/2026): stato degli account + confronto col warehouse
  out.ofapi_pilot = await kickEndpoint(request, "/api/cron/ofapi-pilot");
  // Radar creator (10/10/2026): giro settimanale Apify sulle creator dello scouting —
  // lancia il run una volta a settimana, ne raccoglie l'esito al giro dopo
  out.scouting_refresh = await kickEndpoint(request, "/api/cron/scouting-refresh");
  // Radar salary (16/11/2026): giro settimanale Apify sugli account delle salary aggiunti a mano
  out.salary_radar = await kickEndpoint(request, "/api/cron/salary-radar");
  // Radar salary · Trend (30/11/2026): i reel delle nostre (magazzino) e delle altre agenzie (Apify, ~0,75 $ a notte)
  out.salary_reels = await kickEndpoint(request, "/api/cron/salary-reels");
  // Warm-up (22/10/2026): numeri pubblici dei profili IG e X letti con Apify, una volta al giorno
  out.warmup_metrics = await kickEndpoint(request, "/api/cron/warmup-metrics");
  // Trend modelle (03/11/2026): reel esplosi dal warehouse (trendfinder + i nostri) e descrizione AI
  out.trend_modelle = await kickEndpoint(request, "/api/cron/trend-modelle");
  // rilettura delle prime evidenze del Radar (16/10/2026): si porta avanti da sola, qui la si
  // riaccende se la catena si è interrotta (la route non fa niente se il giro non è in corso)
  out.scouting_hlreread = await kickEndpoint(request, "/api/cron/scouting-hlreread");
  // apertura dei link del Radar che da soli non dicono niente (17/10/2026, caso Elisa Esposito):
  // gratis, si concatena da sola finché ci sono link da aprire
  out.scouting_probe = await kickEndpoint(request, "/api/cron/scouting-probe");
  // OnlyFans cercato su Google (05/11/2026, caso @soryu_geggy_cosplay): primo giro su tutto il
  // radar, poi una volta a settimana sugli account nuovi; tetto 15 $ a giro
  out.scouting_webcheck = await kickEndpoint(request, "/api/cron/scouting-webcheck");
  // canali Telegram delle creator (14/10/2026): iscritti del giorno di ogni canale dal bot HOC
  out.telegram_channels = await kickEndpoint(request, "/api/cron/telegram-channels");

  // Riscalda la cache degli Academy Signals (query analitica pesante): così la
  // GET admin legge sempre dalla cache invece di calcolare inline. Best-effort:
  // un errore qui non deve far fallire il dispatcher.
  try {
    const { getAcademySignals, bigQueryConfigured } = await import("@/lib/academy-signals");
    if (bigQueryConfigured()) {
      await getAcademySignals({ force: true });
      out.academy_signals = "ok";
    } else {
      out.academy_signals = "skip:no-bq";
    }
  } catch (e) {
    out.academy_signals = "err:" + (e?.message || "unknown");
  }
  await beat("academy-signals", out.academy_signals);

  // Stessa logica per i profili-segnali per operatore (query analitica).
  try {
    const { getOperatorSignalProfiles, bigQueryConfigured } = await import("@/lib/operator-signals");
    if (bigQueryConfigured()) {
      await getOperatorSignalProfiles({ force: true });
      out.operator_signals = "ok";
    } else {
      out.operator_signals = "skip:no-bq";
    }
  } catch (e) {
    out.operator_signals = "err:" + (e?.message || "unknown");
  }
  await beat("operator-signals", out.operator_signals);

  // Transfer measurement (traiettoria comportamentale per operatore, mese×mese).
  try {
    const { getTransferTrajectories } = await import("@/lib/transfer-measurement");
    const { bigQueryConfigured } = await import("@/lib/operator-signals");
    if (bigQueryConfigured()) {
      await getTransferTrajectories({ force: true });
      out.transfer = "ok";
    } else {
      out.transfer = "skip:no-bq";
    }
  } catch (e) {
    out.transfer = "err:" + (e?.message || "unknown");
  }
  await beat("transfer", out.transfer);

  // Squadra di Coaching vendite (14/10/2026): classifica dello split da KPI Infloww +
  // calendario CP, nella SUA funzione (legge 3 mesi di wage: budget proprio)
  out.squadra = await kickEndpoint(request, "/api/cron/squadra");

  // Centro HR (29/09/2026): riconciliazione notturna con la lista ClickUp HR,
  // nella SUA funzione (budget proprio). Si chiama sempre: a sync spenta la route
  // lascia solo il heartbeat (nessuna pulizia delle archiviate dal 03/10/2026:
  // da procedura non si elimina mai una persona).
  out.hr_clickup = await kickEndpoint(request, "/api/cron/hr-clickup");
  // 18/10/2026: i contratti si gestiscono a mano (niente più giro Dropbox Sign → CRM). Al suo
  // posto, dopo la riconciliazione HR: «Contratti da recuperare» nella lista Milestone dell'Area
  // Partner (un sottotask per chi non ha il contratto firmato, chiuso quando arriva «Firmato»).
  out.hr_milestones = await kickEndpoint(request, "/api/cron/hr-milestones");
  // 17/11/2026: chi è nel CRM e non nel foglio «Anagrafica Operatori» dell'Area Partner va in fondo
  out.hr_anagrafica_sheet = await kickEndpoint(request, "/api/cron/hr-anagrafica-sheet");

  // Esito dei kick nel heartbeat: un 401 dei figli deve lasciare traccia
  // (per 2 mesi sono falliti tutti senza che nessuno lo vedesse).
  const failed = Object.entries(out).filter(([, v]) => v && typeof v === "object" && (v.kicked === false || v.ok === false)).map(([k, v]) => `${k}:${v.status || v.error || "err"}`);
  out.failed_kicks = failed;
  await kv.set("cron:heartbeat:dispatch", { at: Date.now(), via: viaCron ? "cron" : "session", failed_kicks: failed }, { ex: 40 * 24 * 3600 }).catch(() => {});

  // Profilo di difficoltà del pubblico per creator (/admin/creator-difficulty).
  // ULTIMO di proposito (review 30/07): ricalcolo SETTIMANALE (warmCreatorDifficulty
  // ricalcola solo se il dato ha più di ~6 giorni) e nessun consumatore a valle qui:
  // se il budget dei 60s finisce si sacrifica da solo. Portato in produzione il 26/09
  // (era rimasto non pubblicato nella cartella locale, vedi ramo rescue/).
  try {
    const { warmCreatorDifficulty, bigQueryConfigured } = await import("@/lib/creator-difficulty");
    out.creator_difficulty = bigQueryConfigured() ? await warmCreatorDifficulty() : "skip:no-bq";
  } catch (e) {
    out.creator_difficulty = "err:" + (e?.message || "unknown");
  }
  await beat("creator-difficulty", typeof out.creator_difficulty === "string" ? out.creator_difficulty : "ok");

  return Response.json(out);
}

export async function GET(request) {
  // GET solo per il cron (Bearer): con la sessione basta un link cliccato
  // da un admin per far partire il lavoro (CSRF). La UI usa POST.
  if (!isCronAuthorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return POST(request);
}
