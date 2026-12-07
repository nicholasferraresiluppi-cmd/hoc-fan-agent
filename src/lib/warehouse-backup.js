// Copia di sicurezza giornaliera del warehouse HOC nel progetto di Nicholas.
//
// PERCHÉ (9/10/2026): i dati di HOC vivono in `house-of-creators-358213`, un
// progetto che non controlliamo (accesso in sola lettura concesso dal
// proprietario). La pipeline che li produce (Datastream → postgres.* →
// Dataform 05:00 UTC → onlyfans.*) e il suo codice (GitHub privato) non sono
// nostri. Se l'accesso venisse revocato perderemmo anche lo STORICO. Questa
// copia lo tiene nel billing project (`hoc-pro.warehouse_backup`), con nome
// `<dataset>__<tabella>`. Cosa entra e cosa no: BACKUP_SOURCES nel core.
// Mappa completa del warehouse: docs/warehouse-snapshot-2026-12-07/ (script
// scripts/warehouse-snapshot.py per rifarla).
//
// COME:
//   - onlyfans.*, hoc.* e i dataset piccoli → copy job (stessa regione = gratis).
//     Una copy job parte solo se la tabella è cambiata dall'ultima copia riuscita
//     (Google Analytics ha ~5.900 tabelle giornaliere ferme da mesi).
//   - postgres.* → CREATE OR REPLACE TABLE AS SELECT: sono tabelle CDC di
//     Datastream e la copy job salta le righe ancora nel buffer di streaming.
//     ~15 GB letti al giorno (pochi centesimi), tetto per job in MAX_BYTES_CTAS.
//   - Le viste NON si copiano (il loro SQL è salvato nel repo); le tabelle
//     esterne (fogli Google) nemmeno: il service account non può leggerle.
//
// GUARDIA: se una tabella di origine scende sotto metà delle righe che aveva
// all'ultima copia riuscita, NON la sovrascriviamo (un upstream svuotato o
// rotto distruggerebbe proprio la copia che serve). Resta saltata e segnalata
// finché qualcuno non guarda; il time travel di BigQuery (7 giorni) copre il resto.
//
// Righe e data di modifica di TUTTE le tabelle arrivano da una sola query su
// INFORMATION_SCHEMA.TABLE_STORAGE (~0,25 GB letti, frazioni di centesimo) invece
// di una chiamata per tabella. Se quella query fallisce, si copiano almeno le
// sorgenti `core` leggendo le tabelle una a una, come prima.
//
// I job partono in asincrono (la copia di ws_chat, ~1 TB, dura minuti): l'esito
// si legge al giro successivo e finisce nel heartbeat `cron:heartbeat:warehouse-backup`.

import { kv } from "@vercel/kv";
import { bqApi, bqProjects, bqQuery } from "@/lib/bigquery-api";

import {
  BACKUP_DATASET,
  BACKUP_LOCATION,
  BACKUP_SOURCES,
  MAX_JOBS_PER_RUN,
  planBackup,
  jobConfiguration,
  sourceMatches,
  readCopies,
  splitCopies,
} from "@/lib/warehouse-backup-core";

const KV_STATE = "warehouse:backup:state";

async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

async function listAll(path, field) {
  const items = [];
  let pageToken;
  do {
    const r = await bqApi(path, { params: { maxResults: 1000, pageToken } });
    items.push(...(r[field] || []));
    pageToken = r.nextPageToken;
  } while (pageToken);
  return items;
}

async function ensureDataset(billingProject) {
  try {
    await bqApi(`/projects/${billingProject}/datasets/${BACKUP_DATASET}`, { write: true });
  } catch (e) {
    if (e.status !== 404) throw e;
    await bqApi(`/projects/${billingProject}/datasets`, {
      method: "POST",
      write: true,
      body: {
        datasetReference: { projectId: billingProject, datasetId: BACKUP_DATASET },
        location: BACKUP_LOCATION,
        description: "Copia di sicurezza del warehouse HOC. Vedi src/lib/warehouse-backup.js.",
      },
    });
  }
}

/** Righe e ultima modifica di tutte le tabelle della regione, in una query. */
async function storageCatalog(dataProject) {
  const { rows } = await bqQuery(
    `SELECT table_schema, table_name, total_rows, UNIX_MILLIS(storage_last_modified_time) AS modified_ms
     FROM \`${dataProject}.region-${BACKUP_LOCATION}.INFORMATION_SCHEMA.TABLE_STORAGE\`
     WHERE NOT deleted`,
    { location: BACKUP_LOCATION, maxBytesBilled: 2 * 10 ** 9, timeoutMs: 60_000 }
  );
  return new Map(rows.map((r) => [`${r.table_schema}.${r.table_name}`, { numRows: r.total_rows, modifiedMs: r.modified_ms }]));
}

/** Esito dei job lanciati al giro precedente. */
async function checkPreviousJobs(billingProject, previous) {
  if (!previous?.jobs?.length) return null;
  const results = await inBatches(previous.jobs, 20, async ({ id, key, numRows }) => {
    try {
      const j = await bqApi(`/projects/${billingProject}/jobs/${id}`, { write: true, params: { location: BACKUP_LOCATION } });
      const st = j.status || {};
      if (st.state !== "DONE") return { key, state: "running" };
      return st.errorResult ? { key, state: "error", error: st.errorResult.message } : { key, state: "ok", numRows };
    } catch (e) {
      return { key, state: "error", error: e.message };
    }
  });
  return {
    date: previous.date,
    ok: results.filter((r) => r.state === "ok").length,
    running: results.filter((r) => r.state === "running").length,
    errors: results.filter((r) => r.state === "error").map((r) => `${r.key}: ${String(r.error).slice(0, 120)}`),
    okRows: Object.fromEntries(results.filter((r) => r.state === "ok").map((r) => [r.key, r.numRows])),
  };
}

/** Un giro completo: controlla il giro precedente, pianifica, lancia i job. */
export async function runWarehouseBackup({ now = new Date() } = {}) {
  const { billingProject, dataProject } = bqProjects();
  if (!dataProject) throw new Error("BIGQUERY_DATA_PROJECT non configurato");
  const state = (await kv.get(KV_STATE)) || {};

  const previous = await checkPreviousJobs(billingProject, state.pending);
  // Le righe di riferimento della guardia (e l'istante della copia) si aggiornano
  // solo con copie RIUSCITE.
  const copies = readCopies(state);
  const prevAt = previous ? Date.parse(previous.date) || 0 : 0;
  for (const [k, rows] of Object.entries(previous?.okRows || {})) copies[k] = [rows, prevAt];
  const { lastRows, copiedAt } = splitCopies(copies);

  await ensureDataset(billingProject);

  let catalog = null;
  let catalogError = null;
  try {
    catalog = await storageCatalog(dataProject);
  } catch (e) {
    catalogError = e.message;
  }

  const datasetIds = (await listAll(`/projects/${dataProject}/datasets`, "datasets")).map((d) => d.datasetReference.datasetId);
  const tablesByDataset = new Map();
  const tablesOf = async (ds) => {
    if (!tablesByDataset.has(ds)) tablesByDataset.set(ds, await listAll(`/projects/${dataProject}/datasets/${ds}/tables`, "tables"));
    return tablesByDataset.get(ds);
  };

  // Ogni tabella va alla PRIMA sorgente che la comprende: l'ordine è la priorità.
  const listed = [];
  const seen = new Set();
  for (const src of BACKUP_SOURCES) {
    if (!catalog && !src.core) continue;
    const dss = src.dataset ? (datasetIds.includes(src.dataset) ? [src.dataset] : []) : datasetIds.filter((d) => d.startsWith(src.datasetPrefix)).sort();
    for (const ds of dss) {
      for (const t of await tablesOf(ds)) {
        const tableId = t.tableReference.tableId;
        const id = `${ds}.${tableId}`;
        if (t.type !== "TABLE" || seen.has(id) || !sourceMatches(src, ds, tableId)) continue;
        seen.add(id);
        listed.push({ src, ds, tableId, meta: t });
      }
    }
  }

  // Righe e data dal catalogo; tables.get solo per chi manca (tabelle appena nate).
  const sources = await inBatches(listed, 20, async ({ src, ds, tableId, meta }) => {
    let info = catalog?.get(`${ds}.${tableId}`);
    if (!info) {
      const t = await bqApi(`/projects/${dataProject}/datasets/${ds}/tables/${tableId}`);
      info = { numRows: Number(t.numRows || 0), modifiedMs: Number(t.lastModifiedTime || 0) };
    }
    return {
      dataset: ds,
      table: tableId,
      mode: src.mode,
      numRows: Number(info.numRows || 0),
      modifiedMs: Number(info.modifiedMs || 0),
      clustering: meta.clustering?.fields || [],
      partitioned: Boolean(meta.timePartitioning || meta.rangePartitioning),
    };
  });

  const { jobs, skipped, unchanged, deferred } = planBackup(sources, lastRows, { copiedAt, maxJobs: MAX_JOBS_PER_RUN });
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = now.getTime().toString(36);
  const submitted = await inBatches(jobs, 20, async (job) => {
    const id = `wbackup_${day}_${stamp}_${job.key}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 1024);
    try {
      await bqApi(`/projects/${billingProject}/jobs`, {
        method: "POST",
        write: true,
        body: {
          jobReference: { projectId: billingProject, jobId: id, location: BACKUP_LOCATION },
          configuration: jobConfiguration(job, { dataProject, billingProject }),
        },
      });
      return { id, key: job.key, numRows: job.numRows };
    } catch (e) {
      return { key: job.key, error: e.message };
    }
  });

  const pending = submitted.filter((s) => s.id);
  const submitErrors = submitted.filter((s) => s.error).map((s) => `${s.key}: ${String(s.error).slice(0, 120)}`);
  if (catalogError) submitErrors.unshift(`catalogo: ${catalogError.slice(0, 160)} (copiate solo le sorgenti principali)`);
  const prevSummary = previous && { ...previous, okRows: undefined };
  await kv.set(KV_STATE, {
    copies,
    pending: { date: now.toISOString(), jobs: pending },
    previous: prevSummary,
    skipped,
    unchanged,
    deferred,
    submitErrors,
  });

  return { submitted: pending.length, unchanged, deferred, skipped, submitErrors, previous: prevSummary };
}
