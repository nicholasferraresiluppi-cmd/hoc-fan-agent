# Fotografia del warehouse HOC — 7 dicembre 2026

Aggiorna quella del 9 ottobre (`docs/warehouse-snapshot-2026-10-09/`). Lì resta l'analisi che non cambia: la catena dalla piattaforma al grafico, la verifica pagina per pagina dei report Looker e gli scenari di rischio.

## Cosa contiene

- `views/`: il codice SQL di tutte le **109 viste** (`dataset.nome.sql`). Rispetto a ottobre è nuova `ofapi.creator_per_account` e sono cambiate 5 viste (`hoc.meta_ads_campaign_daily_utc` e 4 di `ofapi`). Le altre sono identiche.
- `tables.json`: catalogo di **6.236 oggetti**, cioè 6.111 tabelle, 109 viste e 16 tabelle esterne su fogli Google. Per ogni oggetto ci sono colonne, righe, ultima modifica, partizione e foglio collegato. Le tabelle giornaliere di Google Analytics (`events_intraday_AAAAMMGG`, `pseudonymous_users_AAAAMMGG`) sono raggruppate in una voce per proprietà (`…_*`), con numero di giorni, primo e ultimo giorno.

Per rifarla (solo metadati, nessuna query a pagamento):

```bash
~/.config/hoc/venv/bin/python scripts/warehouse-snapshot.py --key ~/.config/hoc/hoc-pro-bigquery.json --out docs/warehouse-snapshot-AAAA-MM-GG
```

## Copia di sicurezza: cosa copia da questa data

Ogni notte il dispatcher (03:00 UTC) chiama `/api/cron/warehouse-backup`, che copia in **`hoc-pro.warehouse_backup`**, il progetto Google Cloud di Nicholas. Le tabelle si chiamano `<dataset>__<tabella>` e le sorgenti sono definite in `BACKUP_SOURCES` (`src/lib/warehouse-backup-core.js`).

| Dataset | Dal | Note |
|---|---|---|
| `onlyfans` (21 tabelle) | 9/10 | nucleo: transazioni, abbonati, reach, kpi |
| `postgres` (69) | 9/10 | grezzi della piattaforma (CDC), ricreati ogni notte con CTAS |
| `hoc.ws_chat`, `hoc.newsubs_spending_daily` | 9/10 | chat in tempo reale (~1 TB) |
| **resto di `hoc`** | **7/12** | `ws_messages` (497 GB, 939 milioni di righe), biolinks, cache e tabelle Looker |
| **`infloww`, `ofapi`, `meta_ads`, `telegram`, `tg`, `of_lists`, `dataform_postgres`** | **7/12** | pochi GB in tutto |
| **Google Analytics (`analytics_*`, 9 proprietà)** | **7/12** | ~5.900 tabelle giornaliere. L'export è solo streaming, quindi gli eventi stanno nelle `events_intraday_*` |
| `ads` | 7/12, una volta | sta negli USA ed è fermo dal 10/12/2025: copiato a mano, non è nel giro notturno |

**Restano fuori, per scelta:**
- i dataset social `ig`, `instagram`, `tiktok`, `tt`, `tf`, `graph` e `trendfinder` (~9 TB: costerebbero 150–250 $/mese);
- quelli di prova o di servizio: `ig_test`, `ig_dev`, `TMP`, `cost_monitoring`;
- le viste, il cui SQL è qui in `views/`;
- i 16 fogli Google collegati, che il service account non può leggere;
- il codice Dataform che costruisce `onlyfans.*`, che sta su un GitHub privato.

**Come lavora:**
- Righe e data di modifica di tutte le tabelle arrivano da **una** query su `INFORMATION_SCHEMA.TABLE_STORAGE`, che legge ~0,25 GB a notte.
- Una copy job parte **solo se la tabella è cambiata** dall'ultima copia riuscita. Le `postgres` (CTAS) si rifanno sempre, come prima.
- Al massimo **1.000 job per notte**, in ordine di priorità (prima il nucleo). Il primo giro su Google Analytics si completa quindi in circa 6 notti: dopo, ogni notte si copiano solo i giorni nuovi.
- **Guardia invariata:** se una tabella scende sotto metà delle righe dell'ultima copia riuscita, la copia non viene sovrascritta. In più, il time travel di BigQuery conserva 7 giorni.

**Costo:** circa 35 $/mese di conservazione, contro i ~20 di prima. Quasi tutta la differenza è `hoc.ws_messages`.

Prima prova reale, 7/12/2026: 999 job lanciati in 46 secondi, nessun errore tranne `ads` (regione USA, poi copiato a mano).
