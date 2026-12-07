// node tests/warehouse-backup.mjs
import assert from "node:assert/strict";
import { planBackup, jobConfiguration, backupTableName, sourceMatches, readCopies, splitCopies, BACKUP_SOURCES } from "../src/lib/warehouse-backup-core.js";

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const P = { dataProject: "src-proj", billingProject: "bill-proj" };

// nomi
ok(backupTableName("onlyfans", "chat") === "onlyfans__chat", "nome destinazione");

// primo giro: niente storico → copia tutto
{
  const { jobs, skipped } = planBackup([
    { dataset: "onlyfans", table: "chat", mode: "copy", numRows: 100 },
    { dataset: "postgres", table: "public_creators", mode: "ctas", numRows: 342, clustering: ["id"] },
  ]);
  ok(jobs.length === 2 && skipped.length === 0, "primo giro copia tutto");
  ok(jobs[1].mode === "ctas" && jobs[1].clustering[0] === "id", "postgres resta ctas con clustering");
}

// guardia: calo sotto metà → salta
{
  const { jobs, skipped } = planBackup(
    [{ dataset: "onlyfans", table: "attributed_transactions", mode: "copy", numRows: 1000 }],
    { onlyfans__attributed_transactions: 5_953_928 }
  );
  ok(jobs.length === 0 && skipped[0].reason === "shrink", "upstream svuotato non sovrascrive la copia");
  ok(skipped[0].prev === 5_953_928 && skipped[0].now === 1000, "lo skip riporta i numeri");
}

// guardia: tabella vuota a monte → salta
{
  const { skipped } = planBackup([{ dataset: "onlyfans", table: "x", mode: "copy", numRows: 0 }], { onlyfans__x: 50_000 });
  ok(skipped.length === 1, "zero righe a monte = salta");
}

// guardia: calo normale (sopra metà) → copia
{
  const { jobs } = planBackup([{ dataset: "onlyfans", table: "x", mode: "copy", numRows: 40_000 }], { onlyfans__x: 50_000 });
  ok(jobs.length === 1, "calo del 20% passa (tabelle ricostruite ogni notte possono oscillare)");
}

// guardia: tabelle piccole oscillano liberamente
{
  const { jobs } = planBackup([{ dataset: "postgres", table: "y", mode: "ctas", numRows: 10 }], { postgres__y: 900 });
  ok(jobs.length === 1, "sotto 1000 righe di riferimento niente guardia");
}

// partizionata in modalità ctas → copy
{
  const { jobs } = planBackup([{ dataset: "postgres", table: "z", mode: "ctas", numRows: 5, partitioned: true }]);
  ok(jobs[0].mode === "copy", "partizionata passa dalla copy job");
}

// configurazione job: copy
{
  const cfg = jobConfiguration({ key: "hoc__ws_chat", dataset: "hoc", table: "ws_chat", mode: "copy", clustering: [] }, P);
  ok(cfg.copy.sourceTable.projectId === "src-proj" && cfg.copy.sourceTable.tableId === "ws_chat", "copy legge dal progetto dati");
  ok(cfg.copy.destinationTable.projectId === "bill-proj" && cfg.copy.destinationTable.datasetId === "warehouse_backup", "copy scrive nel progetto di Nicholas");
  ok(cfg.copy.writeDisposition === "WRITE_TRUNCATE", "copy sovrascrive");
}

// configurazione job: ctas
{
  const cfg = jobConfiguration({ key: "postgres__public_creators", dataset: "postgres", table: "public_creators", mode: "ctas", clustering: ["id"] }, P);
  const q = cfg.query.query;
  ok(q.startsWith("CREATE OR REPLACE TABLE `bill-proj.warehouse_backup.postgres__public_creators` CLUSTER BY `id` AS SELECT * FROM `src-proj.postgres.public_creators`"), "ctas SQL: " + q);
  ok(Number(cfg.query.maximumBytesBilled) > 0 && Number(cfg.query.maximumBytesBilled) <= 50e9, "ctas con tetto di spesa");
  const noCl = jobConfiguration({ key: "postgres__a", dataset: "postgres", table: "a", mode: "ctas", clustering: [] }, P);
  ok(!noCl.query.query.includes("CLUSTER BY"), "senza clustering niente CLUSTER BY");
}

// copia completa: nessuna colonna esclusa (decisione 9/10/2026)
{
  const { jobs } = planBackup([{ dataset: "postgres", table: "public_creators", mode: "ctas", numRows: 342, clustering: ["id"] }]);
  const q = jobConfiguration(jobs[0], P).query.query;
  ok(!q.includes("EXCEPT"), "public_creators copiata intera: " + q);
}
{
  const { jobs } = planBackup([{ dataset: "postgres", table: "public_accounts", mode: "copy", numRows: 10 }]);
  ok(jobs[0].mode === "copy", "senza esclusioni la copy job resta copy job");
}

// tabella non toccata dall'ultima copia riuscita → niente job (GA4: migliaia di giorni fermi)
{
  const T = 1_700_000_000_000;
  const { jobs, unchanged } = planBackup(
    [
      { dataset: "analytics_1", table: "events_intraday_20240101", mode: "copy", numRows: 5000, modifiedMs: T - 1000 },
      { dataset: "analytics_1", table: "events_intraday_20261207", mode: "copy", numRows: 5000, modifiedMs: T + 1000 },
    ],
    { analytics_1__events_intraday_20240101: 5000, analytics_1__events_intraday_20261207: 4000 },
    { copiedAt: { analytics_1__events_intraday_20240101: T, analytics_1__events_intraday_20261207: T } }
  );
  ok(unchanged === 1 && jobs.length === 1 && jobs[0].table === "events_intraday_20261207", "si ricopia solo ciò che è cambiato");
}
{
  const { jobs } = planBackup(
    [{ dataset: "hoc", table: "ws_chat", mode: "copy", numRows: 10, modifiedMs: 5 }],
    {},
    { copiedAt: {} }
  );
  ok(jobs.length === 1, "mai copiata → si copia anche se vecchia");
}
{
  const { jobs, unchanged } = planBackup(
    [{ dataset: "postgres", table: "public_transactions", mode: "ctas", numRows: 10, modifiedMs: 5 }],
    {},
    { copiedAt: { postgres__public_transactions: 100 } }
  );
  ok(jobs.length === 1 && unchanged === 0, "postgres (CTAS, buffer di streaming) si rifà sempre");
}
{
  const { jobs } = planBackup(
    [{ dataset: "hoc", table: "x", mode: "copy", numRows: 10, modifiedMs: 0 }],
    {},
    { copiedAt: { hoc__x: 100 } }
  );
  ok(jobs.length === 1, "data di modifica ignota → si copia (nel dubbio meglio una copia in più)");
}

// tetto per giro: l'arretrato passa al giro dopo, nell'ordine di priorità
{
  const src = Array.from({ length: 5 }, (_, i) => ({ dataset: "d", table: `t${i}`, mode: "copy", numRows: 1 }));
  const { jobs, deferred } = planBackup(src, {}, { maxJobs: 3 });
  ok(jobs.length === 3 && deferred === 2 && jobs[0].table === "t0", "tetto: primi 3 subito, 2 rimandati");
  const { deferred: d2 } = planBackup(src, {}, { maxJobs: 3, copiedAt: {} });
  ok(d2 === 2, "senza copie precedenti il tetto vale uguale");
}
{
  const src = [
    { dataset: "d", table: "a", mode: "copy", numRows: 1, modifiedMs: 1 },
    { dataset: "d", table: "b", mode: "copy", numRows: 1, modifiedMs: 1 },
    { dataset: "d", table: "c", mode: "copy", numRows: 1 },
  ];
  const { jobs, deferred, unchanged } = planBackup(src, {}, { maxJobs: 1, copiedAt: { d__a: 9, d__b: 9 } });
  ok(unchanged === 2 && jobs.length === 1 && deferred === 0 && jobs[0].table === "c", "le invariate non occupano posti nel tetto");
}

// sorgenti
{
  ok(sourceMatches({ datasetPrefix: "analytics_" }, "analytics_446258917", "events_intraday_20261207"), "prefisso GA4");
  ok(!sourceMatches({ datasetPrefix: "analytics_" }, "ig", "x"), "prefisso non preso a caso");
  ok(sourceMatches({ dataset: "hoc", only: ["ws_chat"] }, "hoc", "ws_chat"), "only");
  ok(!sourceMatches({ dataset: "hoc", exclude: /^ws_chat$/ }, "hoc", "ws_chat"), "exclude");
  ok(sourceMatches({ dataset: "hoc", exclude: /^ws_chat$/ }, "hoc", "ws_messages"), "exclude non tocca il resto");
  const names = BACKUP_SOURCES.map((s) => s.dataset || s.datasetPrefix);
  ok(names.indexOf("onlyfans") === 0 && names.indexOf("postgres") === 1, "il nucleo resta in testa alla priorità");
  ok(BACKUP_SOURCES.slice(0, 3).every((s) => s.core), "le prime tre sono core");
  for (const social of ["ig", "instagram", "tiktok", "tt", "tf", "graph", "trendfinder"]) {
    ok(!BACKUP_SOURCES.some((s) => sourceMatches(s, social, "qualunque")), `social escluso: ${social}`);
  }
  ok(BACKUP_SOURCES.some((s) => sourceMatches(s, "analytics_1", "events_intraday_20261207")), "GA4 intraday incluse (unico export presente)");
  ok(BACKUP_SOURCES.some((s) => sourceMatches(s, "hoc", "ws_messages")), "hoc.ws_messages inclusa");
}

// stato compatto in KV e lettura del formato vecchio
{
  const legacy = readCopies({ lastRows: { a: 10, b: 20 } });
  ok(legacy.a[0] === 10 && legacy.a[1] === 0, "formato del 9/10 letto: righe sì, istante 0");
  const { lastRows, copiedAt } = splitCopies(legacy);
  ok(lastRows.b === 20 && !("a" in copiedAt), "senza istante nessuna tabella risulta 'invariata'");
  const cur = readCopies({ copies: { a: [5, 99] }, lastRows: { a: 1 } });
  ok(cur.a[1] === 99, "il formato nuovo vince");
}

console.log(`warehouse-backup: ${n} asserzioni ok`);
