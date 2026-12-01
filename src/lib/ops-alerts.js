/**
 * Alert operativi — motore check + findings store (ADR: docs/ALERT_OPERATIVI.md).
 *
 * Pattern "issue tracker" (Sentry/Datadog), non notification feed:
 * - ogni alert è un oggetto stateful identificato da un FINGERPRINT
 * - un run che ritrova la stessa condizione AGGIORNA la riga (mai duplicati)
 * - la risoluzione è SOLO automatica: quando il check ripassa l'alert si
 *   chiude da solo — così la lista non può mentire
 * - lo stato (open → ack → resolved) è globale di team, non per-utente
 *
 * Chiavi KV:
 *   ops:alerts:{fingerprint}  oggetto alert (JSON)
 *   ops:alerts:index          SET dei fingerprint
 *   ops:alerts:last_run       esito ultimo run { at, trigger, checks, ... }
 *   ops:alerts:log            LIST eventi append-only (cap 500)
 */
import { kv } from "@vercel/kv";
import { MONTHS_IT } from "@/lib/format";

/** "2026-09" → "settembre" (i codici periodo grezzi non vanno a schermo). */
const meseLabel = (pid) => MONTHS_IT[Number(String(pid).slice(5, 7)) - 1] || String(pid);
import { buildOperatorsForCpLeaderboard, hasCpDataForPeriod } from "@/lib/creatorspro-data";
import { buildCpLeaderboard } from "@/lib/creatorspro-score";
import { loadGroupCategories } from "@/app/api/admin/group-categories/route";
import { loadGroupLanguages } from "@/app/api/admin/group-languages/route";
import { detectLanguage } from "@/lib/leaderboard-calc";
import { getWages } from "@/lib/cp-wages-store";
import { shiftsByCreator, creatorDrops, monthShrink, unmappedSales, dayHoles } from "@/lib/data-health-core";
import { getEndedCreators } from "@/lib/creators-ended";

const monthOffset = (id, n) => {
  const [y, m] = id.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

const INDEX_KEY = "ops:alerts:index";
const LAST_RUN_KEY = "ops:alerts:last_run";
const LOG_KEY = "ops:alerts:log";
const LOG_CAP = 500;

// Soglie v1 — versionate qui, non sparse nei check.
// STALE_DAYS 8: cadenza attesa settimanale (import CSV e sync CP), +1 di grazia.
const STALE_DAYS = 8;
// Import Infloww: dal 29/07/2026 lo carica il ROBOT ogni mattina (non più a mano a
// settimana). Con 8 giorni un robot fermo dal 27/09 non era ancora segnalato il
// 4/10 (trovato dalla Sede). 3 giorni = margine per un weekend col Mac spento.
const INFLOWW_STALE_DAYS = 3;
// Specchiano il filtro underperformers della leaderboard Sales CP
// (src/app/leaderboard/sales-cp/page.js — score ≤25 = tier Average boundary).
const UNDERPERF_SCORE_MAX = 25;
const UNDERPERF_MIN_SHIFTS = 5;
const RESOLVED_RETENTION_MS = 90 * 24 * 3600 * 1000;

const alertKey = (fp) => `ops:alerts:${fp}`;

function currentMonthId() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const daysAgo = (ts) => Math.floor((Date.now() - ts) / 86400000);

const h0 = (holes) => holes[0]?.median || 0;

/* ------------------------------------------------------------------ */
/* Check registry — ogni check emette SOLO le condizioni fallite.      */
/* Contratto finding: { fingerprint, title, detail, value, cta }       */
/* ------------------------------------------------------------------ */

const CHECKS = [
  {
    id: "ai-credit",
    severity: "critical",
    label: "AI senza credito",
    async run() {
      const { probeAi } = await import("@/lib/ai-health");
      const p = await probeAi();
      if (p.ok) return [];
      const seen = await kv.get("ai:credit:error").catch(() => null);
      return [{
        fingerprint: "ai-credit",
        title: p.credit ? "Credito Anthropic esaurito: simulatore e funzioni AI fermi" : "L'AI non risponde",
        detail: `${p.credit ? "Il simulatore degli operatori, la valutazione delle sessioni e la classificazione della città non funzionano finché non si ricarica il credito (console Anthropic → Plans & Billing)." : p.message}${seen?.first_at ? ` · primo errore visto il ${new Date(seen.first_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}` : ""}`,
        value: p.credit ? "credito" : "errore",
        cta: { href: "https://console.anthropic.com/settings/billing", label: "Apri la fatturazione Anthropic" },
      }];
    },
  },
  {
    id: "wage-gap",
    severity: "critical",
    label: "Wage mancanti nel sync CP",
    async run() {
      // Stessa fonte del banner storico dell'hub: cp:_meta.gap_check
      // (calcolato da finalizeSync in creatorspro-sync.js).
      const meta = await kv.get("cp:_meta");
      const gap = meta?.gap_check?.gap || 0;
      if (!(gap > 0)) return [];
      return [{
        fingerprint: `wage-gap:${meta.last_sync_period || "unknown"}`,
        title: `Wage mancanti nel sync ${meta.last_sync_period || ""}`.trim(),
        detail: `KV ${meta.gap_check.kv_count} vs CP API live ${meta.gap_check.cp_live_count}`,
        value: String(gap),
        cta: { href: "/admin/wage-audit", label: "Apri Wage Audit" },
      }];
    },
  },
  {
    // Fee del deal tolte da P&L Live il 15/10/2026: gli accordi delle creator
    // sono riservati (stanno nel conto dello split, fuori da RBAC). Il check
    // resta, vuoto, così l'alert "fee-config" ancora aperto si risolve da solo
    // al primo giro, e cancella le vecchie chiavi in chiaro leggibili agli admin.
    id: "fee-config",
    severity: "critical",
    label: "Fee % (P&L, dismesso)",
    async run() {
      await kv.del("pnl:deal_fees", "pnl:deal_fee_default");
      return [];
    },
  },
  {
    id: "infloww-import-stale",
    severity: "warning",
    label: "Import Infloww fermo",
    async run() {
      const last = (await kv.zrange("ops_kpi:imports", 0, 0, { rev: true, withScores: true })) || [];
      // formato [member, score] — score = timestamp import (ms)
      const ts = Number(last[1]) || 0;
      if (!ts) return [];
      const age = daysAgo(ts);
      if (age < INFLOWW_STALE_DAYS) return [];
      return [{
        fingerprint: "infloww-import-stale",
        title: "Import Infloww fermo",
        detail: `Ultimo file caricato: ${meseLabel(String(last[0]).split(":")[1] || "")}. Lo carica il robot ogni mattina alle 8 dal Mac di Nicholas: serve il Mac acceso e sbloccato, con Infloww aperto in primo piano (verifica: bash ~/infloww-daily/verify.sh).`,
        value: `${age} giorni fa`,
        cta: { href: "/admin/leaderboard-import", label: "Carica file" },
      }];
    },
  },
  {
    // La città: un piano in ritardo per 14 giorni di fila non è più un incidente, è un problema
    // che nessuno sta risolvendo. Serve lo storico completo (citta:day:*, scritto ogni notte).
    id: "citta-stuck",
    severity: "warning",
    label: "Piani della città in ritardo da due settimane",
    async run() {
      const { stuckAreas } = await import("@/lib/citta");
      const { complete, stuck } = await stuckAreas(14);
      if (!complete || stuck.length === 0) return [];
      return [{
        fingerprint: "citta-stuck",
        title: "Piani della città in ritardo da due settimane",
        detail: stuck.slice(0, 8).map((k) => k.replace("|", " · ")).join(" — ") + (stuck.length > 8 ? ` e altri ${stuck.length - 8}` : ""),
        value: String(stuck.length),
        cta: { href: "/admin/citta", label: "Apri la città" },
      }];
    },
  },
  {
    // Fase 3 della città: una priorità misurata ("Da guardare") senza nessuno che la prenda in carico da 48 ore
    id: "citta-unclaimed",
    severity: "warning",
    label: "Priorità della città senza responsabile",
    async run() {
      const { unclaimedTop } = await import("@/lib/citta");
      const keys = await unclaimedTop(48);
      if (!keys.length) return [];
      return [{
        fingerprint: "citta-unclaimed",
        title: "Priorità della città senza nessuno da 48 ore",
        detail: keys.slice(0, 6).map((k) => k.replace("|", " · ")).join(" — ") + " · aprila e premi «Prendi in carico»",
        value: String(keys.length),
        cta: { href: "/admin/citta", label: "Apri la città" },
      }];
    },
  },
  {
    id: "underperformers",
    severity: "warning",
    label: "Operatori sotto soglia",
    async run() {
      // Replica del filtro della leaderboard Sales CP (stesso build + stesse
      // decorazioni, perché lo score v3 è percentile-based sulla coorte).
      const period = currentMonthId();
      if (!(await hasCpDataForPeriod(period))) return [];
      const [operatorsRaw, categories, langOverrides, manualExclusions] = await Promise.all([
        buildOperatorsForCpLeaderboard(period),
        loadGroupCategories(),
        loadGroupLanguages(),
        kv.get("leaderboard:exclusions"),
      ]);
      const exclusions = manualExclusions || {};
      const decorated = operatorsRaw
        .filter((op) => !exclusions[op.employee])
        .map((op) => {
          const lang = langOverrides?.[op.group] || detectLanguage(op.group);
          return { ...op, category: categories?.[op.group] || null, language: lang || null };
        });
      const { ranking } = await buildCpLeaderboard(decorated, period);
      const count = ranking.filter(
        (r) => r.score !== null && r.score > 0 && r.score <= UNDERPERF_SCORE_MAX
          && (r.cp_aggregates?.total_shifts || 0) >= UNDERPERF_MIN_SHIFTS
      ).length;
      if (count === 0) return [];
      return [{
        fingerprint: `underperformers:${period}`,
        title: "Operatori sotto soglia questo mese",
        detail: `Score vendite ≤ ${UNDERPERF_SCORE_MAX} con almeno ${UNDERPERF_MIN_SHIFTS} turni`,
        value: String(count),
        cta: { href: "/admin/action-center", label: "Apri Sotto soglia" },
      }];
    },
  },
  {
    id: "cp-sync-stale",
    severity: "warning",
    label: "Sync CP obsoleto",
    async run() {
      const meta = await kv.get("cp:_meta");
      const ts = meta?.last_sync_at || 0;
      if (!ts) return [];
      const age = daysAgo(ts);
      if (age < STALE_DAYS) return [];
      return [{
        fingerprint: "cp-sync-stale",
        title: "Sync CreatorsPro obsoleto",
        detail: `Ultimo sync: ${meta.last_sync_period || "?"}`,
        value: `${age} giorni fa`,
        cta: { href: "/admin/creatorspro-sync", label: "Apri sync CP" },
      }];
    },
  },
  {
    // Sanità dati (25/09/2026, caso Sparagno): la ricostruzione notturna non è
    // stata pubblicata perché molto più piccola della versione precedente.
    id: "cp-promotion-blocked",
    severity: "critical",
    label: "Sync CP non pubblicata",
    async run() {
      const meta = await kv.get("cp:_meta");
      if (meta?.promotion !== "blocked_shrink") return [];
      return [{
        fingerprint: `cp-promotion-blocked:${meta.last_sync_period}`,
        title: `Sync CreatorsPro di ${meta.last_sync_period} scartata: dati molto più scarsi del solito`,
        detail: `Ricostruite ${meta.staged_count} wage contro ${meta.counts?.wages_normalized} già pubblicate: si continua a mostrare la versione precedente. Probabile errore di scaricamento da CreatorsPro.`,
        value: String(meta.staged_count ?? "?"),
        cta: { href: "/admin/wage-audit", label: "Apri Sync & Audit CP" },
      }];
    },
  },
  {
    id: "cp-month-shrink",
    severity: "critical",
    label: "Mese CP incompleto",
    async run() {
      const cur = currentMonthId();
      const out = [];
      const pairs = [[monthOffset(cur, -1), monthOffset(cur, -2)]];
      if (new Date().getUTCDate() >= 7) pairs.unshift([cur, monthOffset(cur, -1)]);
      for (const [m, prevM] of pairs) {
        const [w, pw] = await Promise.all([getWages(m), getWages(prevM)]);
        const hit = monthShrink({ currentCount: (w || []).length, previousCount: (pw || []).length });
        if (!hit) continue;
        out.push({
          fingerprint: `cp-month-shrink:${m}`,
          title: `${m}: operatori pagati molto meno del mese prima`,
          detail: `${hit.currentCount} wage contro ${hit.previousCount} di ${prevM} (${Math.round(hit.ratio * 100)}%). Di solito è un sync incompleto, non un calo vero: controlla prima di usare i numeri del mese.`,
          value: `${Math.round(hit.ratio * 100)}%`,
          cta: { href: "/admin/wage-audit", label: "Verifica il mese" },
        });
      }
      return out;
    },
  },
  {
    id: "creator-activity-drop",
    severity: "warning",
    label: "Creator con turni crollati",
    async run() {
      const now = new Date();
      const cur = currentMonthId();
      const out = [];
      const checks = [{ m: monthOffset(cur, -1), prevM: monthOffset(cur, -2), isCurrentMonth: false }];
      if (now.getUTCDate() >= 7) checks.unshift({ m: cur, prevM: monthOffset(cur, -1), isCurrentMonth: true });
      for (const c of checks) {
        const [w, pw] = await Promise.all([getWages(c.m), getWages(c.prevM)]);
        if (!w?.length || !pw?.length) continue;
        const [y, mm] = c.m.split("-").map(Number);
        const drops = creatorDrops({
          current: shiftsByCreator(w), previous: shiftsByCreator(pw),
          isCurrentMonth: c.isCurrentMonth, dayOfMonth: now.getUTCDate(), daysInMonth: new Date(Date.UTC(y, mm, 0)).getUTCDate(),
        });
        // creator che hanno smesso (segnate da un admin) prima del mese: calo atteso
        const ended = await getEndedCreators();
        const monthStart = `${c.m}-01`;
        const real = drops.filter((d) => !(ended[d.creator]?.ended_on && ended[d.creator].ended_on < monthStart));
        if (!real.length) continue;
        drops.length = 0; drops.push(...real);
        out.push({
          fingerprint: `creator-activity-drop:${c.m}`,
          title: `${c.m}: ${drops.length} ${drops.length === 1 ? "creator ha" : "creator hanno"} molti meno turni del previsto`,
          detail: drops.slice(0, 6).map((d) => `${d.creator}: ${d.current} turni (attesi ~${d.expected})`).join(" · ") + ". Può essere reale (creator in pausa o che ha smesso: segnala in Alert → Creator terminate) o un buco di dati: guarda prima di usare quei numeri.",
          value: String(drops.length),
          cta: { href: "/leaderboard/creators", label: "Apri Creator" },
        });
      }
      return out;
    },
  },
  {
    // Giorni bucati nei dati CP (set 2026: luglio con 20-26/07 quasi a zero e 5
    // giorni mancanti, invisibile al controllo sul numero di wage). Mese in corso
    // (fino a 2 giorni fa) + i due precedenti.
    id: "cp-day-holes",
    severity: "critical",
    label: "Giorni mancanti nei dati CP",
    async run() {
      const cur = currentMonthId();
      const lastFull = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const out = [];
      for (const m of [cur, monthOffset(cur, -1), monthOffset(cur, -2)]) {
        const w = await getWages(m);
        if (!w?.length) continue;
        const holes = dayHoles(w, m, { lastFullDay: m === cur ? lastFull : null });
        if (!holes.length) continue;
        out.push({
          fingerprint: `cp-day-holes:${m}`,
          title: `${m}: ${holes.length} ${holes.length === 1 ? "giorno" : "giorni"} con vendite CP quasi a zero`,
          detail: `${holes.slice(0, 8).map((h) => h.day.slice(8)).join(", ")} (sotto il 30% di un giorno tipico, $${h0(holes).toLocaleString("it-IT")}). Quasi sempre è una sincronizzazione incompleta: rilancia il sync del mese prima di usarne i numeri.`,
          value: String(holes.length),
          cta: { href: "/admin/wage-audit", label: "Verifica e ripara il mese" },
        });
      }
      return out;
    },
  },
  {
    // Ricavi agenzia Infloww (Revenue agency, Controllo dati CP) non aggiornati:
    // il sync era solo a bottone ed è rimasto fermo dall'8/07 al 26/09 senza che
    // nessuno se ne accorgesse (le pagine mostravano $0). Ora gira ogni notte:
    // questo controllo dice se la catena si è fermata. Severità per finding.
    id: "infloww-agency-stale",
    severity: "warning",
    label: "Ricavi Infloww non aggiornati",
    async run() {
      const meta = await kv.get("infloww:sync:meta").catch(() => null);
      const age = meta?.last_sync_at ? (Date.now() - meta.last_sync_at) / 86400000 : Infinity;
      const failedN = meta?.failed_creators?.length || 0;
      const total = meta?.creators_total || 0;
      if (age <= 3 && !(total && failedN >= total / 2)) return [];
      if (age <= 3) {
        // fresco ma a metà: più di metà delle creator non scaricate nell'ultimo giro
        return [{
          fingerprint: "infloww-agency-stale",
          severity: "warning",
          title: `Ricavi Infloww: ${failedN} creator su ${total} non scaricate nell'ultimo giro`,
          detail: `I totali di Incassi Infloww sono incompleti.${meta.last_error ? ` Errore: ${meta.last_error}.` : ""} Il giro si ripete ogni notte; se resta così, va guardato l'accesso all'API Infloww.`,
          value: `${failedN}/${total}`,
          cta: { href: "/admin/infloww-agency", label: "Apri Incassi Infloww" },
        }];
      }
      const days = Number.isFinite(age) ? Math.floor(age) : null;
      return [{
        fingerprint: "infloww-agency-stale",
        severity: age > 7 ? "critical" : "warning",
        title: days != null ? `Ricavi Infloww fermi da ${days} giorni` : "Ricavi Infloww mai sincronizzati",
        detail: `Incassi Infloww e Controllo dati CP leggono una copia dei ricavi Infloww che si aggiorna ogni notte. ${days != null ? `L'ultimo aggiornamento è del ${new Date(meta.last_sync_at).toLocaleDateString("it-IT")}` : "Non risulta nessun aggiornamento"}: finché non riparte quelle pagine mostrano numeri vecchi o a zero.${meta?.failed_creators?.length ? ` Ultimo giro: ${meta.failed_creators.length} creator non scaricate${meta.last_error ? ` (${meta.last_error})` : ""}.` : ""}`,
        value: days != null ? `${days}g` : "mai",
        cta: { href: "/admin/infloww-agency", label: "Apri Incassi Infloww e rilancia" },
      }];
    },
  },
  {
    // Venduto di persone CP non collegate a un operatore: spariscono da tutte
    // le viste performance (set 2026: 168 persone, $126k = 7% del mese, visto
    // solo confrontando i totali di Sales CP / Creator / P&L).
    id: "cp-unmapped-sales",
    severity: "warning",
    label: "Venduto di persone non collegate",
    async run() {
      const cur = currentMonthId();
      const m = new Date().getUTCDate() >= 5 ? cur : monthOffset(cur, -1);
      const [w, mapping] = await Promise.all([getWages(m), kv.get("cp:member_mapping")]);
      if (!w?.length) return [];
      const u = unmappedSales(w, mapping);
      if (u.share < 0.02 && u.unmapped < 5000) return [];
      const pct = (Math.round(u.share * 1000) / 10).toLocaleString("it-IT");
      const mese = meseLabel(m);
      return [{
        fingerprint: `cp-unmapped-sales:${m}`,
        severity: u.share >= 0.05 ? "critical" : "warning",
        title: `${mese[0].toUpperCase() + mese.slice(1)}: $${Math.round(u.unmapped).toLocaleString("it-IT")} di venduto da ${u.people.length} persone non collegate a un operatore`,
        detail: `${pct}% del venduto del mese non compare in Classifica vendite, Creator, Sotto soglia e Da far crescere. I più grandi: ${u.people.slice(0, 5).map((p) => `${p.name} $${Math.round(p.sales).toLocaleString("it-IT")}`).join(" · ")}.`,
        value: `${pct}%`,
        cta: { href: "/admin/creatorspro-sync#collega", label: "Collega le persone" },
      }];
    },
  },
  {
    // Controllo delle uscite (Sede, 04/10/2026): /api/cron/controllori scrive ogni
    // mattina l'esito per ufficio in sede:ctrl:{id}; qui diventa un alert per ogni
    // ufficio il cui RISULTATO non è credibile (vuoto, vecchio, crollato, contraddice lo studio).
    id: "uscite-sospette",
    severity: "warning",
    label: "Risultati non credibili",
    async run() {
      const { CONTROLLI } = await import("@/lib/sede-controllori");
      const recs = await Promise.all(CONTROLLI.map((c) => kv.get(`sede:ctrl:${c.id}`).catch(() => null)));
      return CONTROLLI.flatMap((c, i) => {
        const r = recs[i];
        if (!r || r.ok) return [];
        return [{
          fingerprint: `uscita-sospetta:${c.id}`,
          title: `${c.label}: risultato non credibile`,
          detail: (r.problemi || []).join(" · "),
          value: String((r.problemi || []).length),
          cta: { href: "/admin/sede", label: "Apri la Sede" },
        }];
      });
    },
  },
  {
    // Watchdog della catena notturna: dal 20/07 al 25/09/2026 i lavori smistati
    // dal dispatcher prendevano 401 dalla Deployment Protection Vercel e nessuno
    // se n'è accorto (il dispatcher scriveva "kicked"). Qui si guarda la PROVA
    // di esecuzione: il heartbeat dei figli, non l'esito dichiarato dal padre.
    id: "cron-chain-broken",
    severity: "critical",
    label: "Lavori notturni fermi",
    async run() {
      const dispatch = await kv.get("cron:heartbeat:dispatch");
      if (!dispatch?.at) return [];
      const children = ["cp-wages", "payout-ledger", "infloww-agency"];
      const beats = await Promise.all(children.map((c) => kv.get(`cron:heartbeat:${c}`).catch(() => null)));
      const stale = children.filter((c, i) => !beats[i]?.at || Date.now() - beats[i].at > 30 * 3600 * 1000);
      const failed = dispatch.failed_kicks || [];
      // catene spezzate a metà (27/10/2026: Vercel risponde 508 dal 5º salto) — partire non basta
      const { recentChainBreaks } = await import("@/lib/cron-chain");
      const breaks = (await recentChainBreaks().catch(() => [])).filter((b) => b.reason !== "max_chain");
      if (!stale.length && !failed.length && !breaks.length) return [];
      return [{
        fingerprint: "cron-chain-broken",
        title: stale.length || failed.length ? "Lavori notturni non partiti" : "Lavori notturni interrotti a metà",
        detail: [
          stale.length ? `Senza esecuzione da oltre 30h: ${stale.join(", ")}` : null,
          failed.length ? `Kick falliti: ${failed.join(", ")}` : null,
          breaks.length ? `Catena interrotta: ${breaks.map((b) => `${b.path.replace("/api/cron/", "")} al passo ${b.chain + 1} (${b.reason})`).join(", ")} — riprende col cron dei 10 minuti` : null,
        ].filter(Boolean).join(" · "),
        value: String(stale.length + failed.length + breaks.length),
        cta: { href: "/admin/creatorspro-sync", label: "Apri sync CP" },
      }];
    },
  },
  {
    // Giri settimanali Apify fermi (26/11/2026): dal 11 al 16/11 la chiave Apify ruotata ha fermato
    // Radar creator e Radar salary e l'errore stava solo nel heartbeat; a ottobre una pausa e il
    // ciclo di 8 giorni avevano già lasciato settimane senza lettura (la crescita «in 4 settimane»
    // ne copriva 7). Qui: niente giro completato da 9 giorni, o l'ultimo tentativo è finito in errore.
    id: "weekly-reads-stale",
    severity: "warning",
    label: "Letture settimanali ferme",
    async run() {
      const giri = [
        { id: "scouting", name: "Radar creator", state: "scouting:refresh", beat: "cron:heartbeat:scouting-refresh", href: "/admin/scouting" },
        { id: "salary", name: "Radar salary", state: "salradar:refresh", beat: "cron:heartbeat:salary-radar", href: "/admin/salary-radar" },
        { id: "salary-reels", name: "Trend salary", state: "salradar:reels:run", beat: "cron:heartbeat:salary-reels", href: "/admin/salary-radar?vista=trend" },
      ];
      const out = [];
      const day = (t) => new Date(t).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });
      for (const g of giri) {
        const [st, beat] = await Promise.all([kv.get(g.state).catch(() => null), kv.get(g.beat).catch(() => null)]);
        if (!st?.lastCompletedAt) continue; // mai partito: niente da dire
        if (st.pausedUntil && Date.now() < st.pausedUntil) continue; // pausa decisa da un admin
        const days = (Date.now() - st.lastCompletedAt) / 86400000;
        const errAfter = st.lastError && (st.lastErrorAt || 0) > st.lastCompletedAt;
        const beatErr = beat?.error && (beat.at || 0) > st.lastCompletedAt;
        if (days <= 9 && !errAfter && !beatErr) continue;
        out.push({
          fingerprint: `weekly-reads-stale:${g.id}`,
          title: `${g.name}: numeri settimanali fermi dal ${day(st.lastCompletedAt)}`,
          detail: [
            `Ultimo giro completato ${Math.floor(days)} giorni fa: le crescite perdono settimane.`,
            errAfter ? `Ultimo errore: ${String(st.lastError).slice(0, 120)}` : null,
            beatErr ? `Ultima notte: ${String(beat.result || "errore").slice(0, 120)}` : null,
          ].filter(Boolean).join(" · "),
          value: `${Math.floor(days)}g`,
          cta: { href: g.href, label: `Apri ${g.name}` },
        });
      }
      return out;
    },
  },
  {
    // Doppioni nel warehouse (15/10/2026, lib/warehouse-duplicates): lo stesso account OnlyFans con due record creator
    // attivi scrive ogni vendita due volte. Ogni notte si ricalcolano le coppie e si aggiorna lo scudo di HOC Pro;
    // l'alert dice che il doppione esiste a monte (HOC Pro lo neutralizza già, chi legge il warehouse no).
    id: "warehouse-duplicates",
    severity: "warning",
    label: "Doppioni nel warehouse",
    async run() {
      const { refreshDuplicates } = await import("@/lib/warehouse-duplicates");
      const { pairs } = await refreshDuplicates();
      const usd = (v) => `$${Math.round(v).toLocaleString("it-IT", { useGrouping: "always" })}`;
      const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      return pairs.filter((p) => p.kind === "doppione").map((p) => ({
        fingerprint: `wh-dup:${p.drop.id}`,
        title: `${p.keep.name}: vendite registrate due volte nel warehouse`,
        detail: `Lo stesso account OnlyFans ha due record attivi nella stessa organizzazione: ${p.keep.name} (${p.keep.id}, tenuto) e ${p.drop.name} (${p.drop.id}, doppio). `
          + `Dal ${day(p.first_both)}: ${p.identical_days} giorni con incasso identico, ${usd(p.gross_doubled)} di lordo contato due volte. `
          + "In HOC Pro è già neutralizzato; chi legge i totali direttamente dal warehouse li vede gonfiati.",
        value: usd(p.gross_doubled),
        cta: { href: "/admin/qualita", label: "Apri Controllo qualità" },
      }));
    },
  },
  {
    // Controllo qualità 1 (10/10/2026, lib/qualita): ruolo, creator e vista di un membro si
    // contraddicono. Caso d'origine: Membri diceva «nessun ruolo» a un Sales Manager vero.
    id: "access-coherence",
    severity: "warning",
    label: "Accessi incoerenti",
    async run() {
      const { coherenceReport } = await import("@/lib/qualita");
      const bad = await coherenceReport();
      return bad.flatMap((m) => m.issues.map((x) => ({
        fingerprint: `access:${m.userId}:${x.code}`,
        title: `${m.name}: accessi da sistemare`,
        detail: x.text,
        value: x.code,
        cta: { href: "/admin/ruoli", label: "Apri Membri e ruoli" },
      })));
    },
  },
  {
    // Controlli qualità 2 e 3 (10/10/2026): il robot del giro per persona ha trovato pagine rosse o
    // compiti non riusciti — oppure non gira da più di una settimana (assenza di rapporto ≠ tutto ok).
    id: "qa-giro",
    severity: "warning",
    label: "Giro per persona",
    async run() {
      const { getGiroReport, GIRO_STALE_DAYS } = await import("@/lib/qualita");
      const { last } = await getGiroReport();
      if (!last || Date.now() - last.at > GIRO_STALE_DAYS * 86400000) {
        return [{
          fingerprint: "qa-giro-stale",
          title: "Il giro per persona non gira",
          detail: last ? `Ultimo rapporto del robot il ${new Date(last.at).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })}: oltre ${GIRO_STALE_DAYS} giorni fa.` : "Il robot non ha mai consegnato un rapporto.",
          value: last ? `${daysAgo(last.at)}g` : "mai",
          cta: { href: "/admin/qualita", label: "Apri Controllo qualità" },
        }];
      }
      return last.personas.flatMap((p) => {
        const fails = p.pages.filter((g) => g.status === "fail");
        const tasks = p.tasks.filter((t) => !t.ok);
        if (!fails.length && !tasks.length && !p.error) return [];
        const parts = [
          p.error ? `Il robot non è riuscito a entrare con i suoi permessi: ${p.error}` : null,
          tasks.length ? `Compiti non riusciti: ${tasks.map((t) => t.title).join(" · ")}` : null,
          fails.length ? `Pagine in errore: ${fails.map((g) => g.label || g.href).join(", ")}` : null,
        ].filter(Boolean);
        return [{
          fingerprint: `qa-giro:${p.key}`,
          severity: tasks.length || p.error ? "critical" : "warning",
          title: `${p.label}: ${tasks.length ? `${tasks.length} ${tasks.length === 1 ? "compito non riesce" : "compiti non riescono"}` : `${fails.length} ${fails.length === 1 ? "pagina in errore" : "pagine in errore"}`}`,
          detail: parts.join(" — "),
          value: String(tasks.length + fails.length),
          cta: { href: "/admin/qualita", label: "Apri Controllo qualità" },
        }];
      });
    },
  },
];

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

async function logEvent(action, fingerprint, meta = {}) {
  try {
    await kv.lpush(LOG_KEY, JSON.stringify({ action, fingerprint, at: Date.now(), meta }));
    await kv.ltrim(LOG_KEY, 0, LOG_CAP - 1);
  } catch (err) {
    console.error("ops-alerts log failed:", err?.message || err);
  }
}

export async function listAlerts() {
  const fps = (await kv.smembers(INDEX_KEY)) || [];
  if (fps.length === 0) return { alerts: [], last_run: await kv.get(LAST_RUN_KEY) };
  const raw = await kv.mget(...fps.map(alertKey));
  const alerts = raw.filter(Boolean);
  const sevRank = (a) => (a.severity === "critical" ? 0 : 1);
  const stRank = (a) => (a.status === "resolved" ? 1 : 0);
  alerts.sort((a, b) =>
    stRank(a) - stRank(b) || sevRank(a) - sevRank(b) || (b.lastSeen || 0) - (a.lastSeen || 0)
  );
  return { alerts, last_run: await kv.get(LAST_RUN_KEY) };
}

export async function ackAlert(fingerprint, { userId, name } = {}) {
  const alert = await kv.get(alertKey(fingerprint));
  if (!alert) return { ok: false, status: 404, message: "Alert non trovato" };
  if (alert.status !== "open") return { ok: false, status: 409, message: `Alert in stato ${alert.status}` };
  alert.status = "ack";
  alert.ackBy = name || userId || "?";
  alert.ackByUserId = userId || null;
  alert.ackAt = Date.now();
  await kv.set(alertKey(fingerprint), alert);
  await logEvent("acked", fingerprint, { by: alert.ackBy, userId });
  return { ok: true, alert };
}

/**
 * Esegue tutti i check e riconcilia lo store.
 * - condizione fallita e alert assente  → crea (open)
 * - condizione fallita e alert presente → aggiorna lastSeen/runCount/value
 * - alert aperto/ack il cui check è girato SENZA errori e non l'ha ri-emesso
 *   → auto-resolve (se il check è andato in errore NON risolve: assenza di
 *   segnale non è segnale di rientro)
 * - resolved più vecchi di 90 giorni → prune
 */
export async function runChecks({ trigger = "cron", only = null } = {}) {
  const now = Date.now();
  const emitted = new Map(); // fingerprint → { finding, check }
  const checkResults = [];
  // `only`: run parziale (es. dopo un import) — gli alert degli altri check non
  // vengono toccati perché il loro checkId non è tra gli okCheckIds.
  const checks = only ? CHECKS.filter((c) => only.includes(c.id)) : CHECKS;

  for (const check of checks) {
    try {
      const findings = await check.run();
      for (const f of findings) emitted.set(f.fingerprint, { finding: f, check });
      checkResults.push({ id: check.id, ok: true, found: findings.length });
    } catch (err) {
      console.error(`ops-alerts check ${check.id} failed:`, err?.message || err);
      checkResults.push({ id: check.id, ok: false, error: String(err?.message || err) });
    }
  }
  const okCheckIds = new Set(checkResults.filter((c) => c.ok).map((c) => c.id));

  const fps = (await kv.smembers(INDEX_KEY)) || [];
  const existing = new Map();
  if (fps.length > 0) {
    const raw = await kv.mget(...fps.map(alertKey));
    fps.forEach((fp, i) => { if (raw[i]) existing.set(fp, raw[i]); });
  }

  let opened = 0, updated = 0, resolved = 0, pruned = 0;

  // upsert dei finding emessi
  for (const [fp, { finding, check }] of emitted.entries()) {
    const prev = existing.get(fp);
    if (prev && prev.status !== "resolved") {
      const next = {
        ...prev,
        title: finding.title, detail: finding.detail, value: finding.value, cta: finding.cta,
        severity: finding.severity || check.severity,
        lastSeen: now, runCount: (prev.runCount || 1) + 1,
      };
      await kv.set(alertKey(fp), next);
      updated += 1;
    } else {
      // nuovo, o ri-fallito dopo una risoluzione: riparte da open
      const next = {
        fingerprint: fp, checkId: check.id, severity: finding.severity || check.severity,
        title: finding.title, detail: finding.detail, value: finding.value, cta: finding.cta,
        status: "open", firstSeen: now, lastSeen: now, runCount: 1,
        ackBy: null, ackByUserId: null, ackAt: null, resolvedAt: null,
      };
      await kv.set(alertKey(fp), next);
      await kv.sadd(INDEX_KEY, fp);
      await logEvent(prev ? "reopened" : "created", fp, { value: finding.value });
      opened += 1;
    }
  }

  // auto-resolve + prune
  for (const [fp, alert] of existing.entries()) {
    if (alert.status === "resolved") {
      if ((alert.resolvedAt || 0) < now - RESOLVED_RETENTION_MS) {
        await kv.del(alertKey(fp));
        await kv.srem(INDEX_KEY, fp);
        pruned += 1;
      }
      continue;
    }
    if (!emitted.has(fp) && okCheckIds.has(alert.checkId)) {
      const next = { ...alert, status: "resolved", resolvedAt: now };
      await kv.set(alertKey(fp), next);
      await logEvent("resolved", fp, { after_runs: alert.runCount || 1 });
      resolved += 1;
    }
  }

  const summary = { at: now, trigger, checks: checkResults, opened, updated, resolved, pruned };
  if (!only) await kv.set(LAST_RUN_KEY, summary);
  return summary;
}
