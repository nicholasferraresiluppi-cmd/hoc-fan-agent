// Logica pura della copia di sicurezza del warehouse (vedi warehouse-backup.js).
// Niente KV né rete: testata in tests/warehouse-backup.mjs.

export const BACKUP_DATASET = "warehouse_backup";
export const BACKUP_LOCATION = "europe-west3";
const MAX_BYTES_CTAS = 20 * 10 ** 9; // la tabella postgres più grande pesa ~10 GB
const SHRINK_GUARD = 0.5;
const GUARD_MIN_ROWS = 1000; // sotto questa soglia le oscillazioni sono normali
// Job lanciati al massimo per giro: Google Analytics è diviso in ~5.900 tabelle
// giornaliere, il primo giro le recupera a rate (core sempre per primo, vedi ordine sotto).
export const MAX_JOBS_PER_RUN = 1000;

/**
 * Sorgenti, IN ORDINE DI PRIORITÀ (il tetto per giro taglia dal fondo).
 * `dataset` intero (solo TABLE) o `datasetPrefix` (tutti i dataset che iniziano così);
 * `only` = solo queste tabelle; `exclude` = regex sui nomi da saltare;
 * `core` = se il catalogo non risponde, almeno queste si copiano lo stesso.
 *
 * 9/10/2026: onlyfans + postgres + hoc.ws_chat/newsubs_spending_daily.
 * 7/12/2026 (Nicholas, "allarga"): tutto `hoc` (anche ws_messages, 497 GB, e i
 * biolinks), i dataset piccoli e Google Analytics. Fuori, per scelta di costo:
 * i dataset social (ig, instagram, tiktok, tt, tf, graph, trendfinder, ~9 TB)
 * e quelli di prova/servizio (ig_test, ig_dev, TMP, cost_monitoring).
 * `ads` sta negli USA (le copy job qui girano in europe-west3) ed è fermo dal
 * 10/12/2025: copiato UNA volta a mano il 7/12/2026 in warehouse_backup.ads__datasource.
 */
export const BACKUP_SOURCES = [
  { dataset: "onlyfans", mode: "copy", core: true },
  { dataset: "postgres", mode: "ctas", core: true },
  { dataset: "hoc", mode: "copy", only: ["ws_chat", "newsubs_spending_daily"], core: true },
  { dataset: "hoc", mode: "copy", exclude: /^(ws_chat|newsubs_spending_daily)$/ },
  { dataset: "infloww", mode: "copy" },
  { dataset: "ofapi", mode: "copy" },
  { dataset: "meta_ads", mode: "copy" },
  { dataset: "telegram", mode: "copy" },
  { dataset: "tg", mode: "copy" },
  { dataset: "of_lists", mode: "copy" },
  { dataset: "dataform_postgres", mode: "copy" },
  // GA4: qui l'export è SOLO streaming → gli eventi stanno nelle events_intraday_*
  // (una al giorno, permanenti: non esistono events_* giornaliere). Non escluderle.
  { datasetPrefix: "analytics_", mode: "copy" },
];

// Colonne da NON copiare, per tabella ("dataset.tabella": [colonne]).
// Vuoto per decisione di Nicholas (9/10/2026): la copia è COMPLETA, credenziali
// incluse (token di sessione OnlyFans, password dei proxy, device token, graph
// token Meta) — sono dati di HOC e il progetto hoc-pro è suo. Attenzione: chi
// ha accesso a hoc-pro.warehouse_backup può usare quelle sessioni finché valide.
export const EXCLUDED_COLUMNS = {};

export const backupTableName = (dataset, table) => `${dataset}__${table}`;

/** La tabella appartiene a questa sorgente? */
export function sourceMatches(src, dataset, table) {
  const dsOk = src.dataset ? src.dataset === dataset : dataset.startsWith(src.datasetPrefix);
  if (!dsOk) return false;
  if (src.only && !src.only.includes(table)) return false;
  if (src.exclude && src.exclude.test(table)) return false;
  return true;
}

/**
 * Logica pura: decide cosa copiare e cosa saltare.
 * @param {Array<{dataset, table, mode, numRows, modifiedMs?: number, clustering?: string[], partitioned?: boolean}>} sources
 *   in ordine di priorità
 * @param {Record<string, number>} lastRows - righe di origine all'ultima copia riuscita, per chiave
 * @param {{copiedAt?: Record<string, number>, maxJobs?: number}} [opts]
 *   copiedAt = istante (ms) in cui è partita l'ultima copia riuscita, per chiave
 * @returns {{ jobs: object[], skipped: object[], unchanged: number, deferred: number }}
 */
export function planBackup(sources, lastRows = {}, { copiedAt = {}, maxJobs = Infinity } = {}) {
  const jobs = [];
  const skipped = [];
  let unchanged = 0;
  let deferred = 0;
  for (const s of sources) {
    const key = backupTableName(s.dataset, s.table);
    const prev = Number(lastRows[key] || 0);
    const now = Number(s.numRows || 0);
    if (prev >= GUARD_MIN_ROWS && now < prev * SHRINK_GUARD) {
      skipped.push({ key, reason: "shrink", prev, now });
      continue;
    }
    // CTAS solo su tabelle non partizionate (PARTITION BY andrebbe ricostruito
    // dallo schema); le partizionate passano dalla copy job, che conserva lo schema.
    const except = EXCLUDED_COLUMNS[`${s.dataset}.${s.table}`] || [];
    // con colonne escluse serve per forza la CTAS (la copy job copia tutto)
    const mode = (s.mode === "ctas" && !s.partitioned) || except.length ? "ctas" : "copy";
    // Non toccata da prima dell'ultima copia riuscita → la copia è già uguale.
    // Solo per le copy job: le postgres (CTAS) sono CDC con righe nel buffer di
    // streaming, lì si rifà sempre come prima (~15 GB al giorno, già messi in conto).
    const last = Number(copiedAt[key] || 0);
    if (mode === "copy" && last && s.modifiedMs && s.modifiedMs < last) {
      unchanged++;
      continue;
    }
    if (jobs.length >= maxJobs) {
      deferred++;
      continue;
    }
    jobs.push({ key, dataset: s.dataset, table: s.table, mode, clustering: s.clustering || [], numRows: now, except });
  }
  return { jobs, skipped, unchanged, deferred };
}

/** Corpo del job BigQuery per una voce del piano. */
export function jobConfiguration(job, { dataProject, billingProject }) {
  const dest = { projectId: billingProject, datasetId: BACKUP_DATASET, tableId: job.key };
  if (job.mode === "copy") {
    return {
      copy: {
        sourceTable: { projectId: dataProject, datasetId: job.dataset, tableId: job.table },
        destinationTable: dest,
        writeDisposition: "WRITE_TRUNCATE",
        createDisposition: "CREATE_IF_NEEDED",
      },
    };
  }
  const cluster = job.clustering.length ? ` CLUSTER BY ${job.clustering.map((c) => `\`${c}\``).join(", ")}` : "";
  return {
    query: {
      query: `CREATE OR REPLACE TABLE \`${billingProject}.${BACKUP_DATASET}.${job.key}\`${cluster} AS SELECT *${job.except?.length ? ` EXCEPT(${job.except.map((c) => `\`${c}\``).join(", ")})` : ""} FROM \`${dataProject}.${job.dataset}.${job.table}\``,
      useLegacySql: false,
      maximumBytesBilled: String(MAX_BYTES_CTAS),
    },
  };
}

/**
 * Stato compatto in KV: { key: [righe, copiatoAlleMs] } — con ~6.000 tabelle le due
 * mappe separate starebbero vicine al tetto di 1 MB per valore di Upstash.
 * Legge anche il formato del 9/10 (`lastRows` senza istante).
 */
export function readCopies(state) {
  if (state?.copies) return state.copies;
  return Object.fromEntries(Object.entries(state?.lastRows || {}).map(([k, rows]) => [k, [Number(rows) || 0, 0]]));
}

export function splitCopies(copies) {
  const lastRows = {};
  const copiedAt = {};
  for (const [k, [rows, at]] of Object.entries(copies || {})) {
    lastRows[k] = rows;
    if (at) copiedAt[k] = at;
  }
  return { lastRows, copiedAt };
}
