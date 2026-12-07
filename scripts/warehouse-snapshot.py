"""Fotografia del warehouse HOC: codice SQL delle viste + catalogo di tabelle e colonne.

Perché: i DATI li copia ogni notte il cron (src/lib/warehouse-backup.js), ma le
VISTE non si copiano — sono solo SQL. Se il progetto house-of-creators-358213
sparisse, questo è l'unico posto dove resta scritto come erano fatte.

Solo lettura di metadati: nessuna query fatturata.

Uso (venv con google-cloud-bigquery, chiave del service account fuori dal repo):
    ~/.config/hoc/venv/bin/python scripts/warehouse-snapshot.py \
        --key ~/.config/hoc/hoc-pro-bigquery.json --out docs/warehouse-snapshot-AAAA-MM-GG
"""

import argparse
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor

from google.cloud import bigquery
from google.oauth2 import service_account

DATA_PROJECT = "house-of-creators-358213"


def describe(client, ref):
    t = client.get_table(ref)
    tp = t.time_partitioning
    ext = t.external_data_configuration
    return {
        "type": t.table_type,
        "rows": t.num_rows,
        "modified": str(t.modified) if t.modified else None,
        "created": str(t.created) if t.created else None,
        "partition": f"{tp.type_}:{tp.field or '_PARTITIONTIME'}" if tp else None,
        "external": (ext.source_uris or [None])[0] if ext else None,
        "desc": t.description,
        "cols": [[f.name, f.field_type] for f in t.schema],
        "view_sql": t.view_query if t.table_type in ("VIEW", "MATERIALIZED_VIEW") else None,
    }


SHARD = re.compile(r"^(.+?)_?(\d{8})$")


def collapse_shards(catalog, min_shards=10):
    """Google Analytics esporta una tabella al giorno (events_20240101…): migliaia di
    voci identiche. Le raggruppa in una sola, con conteggio e date, schema dell'ultima."""
    groups = {}
    for key, d in catalog.items():
        ds, name = key.split(".", 1)
        m = SHARD.match(name)
        if m and d["type"] == "TABLE":
            groups.setdefault(f"{ds}.{m.group(1)}_*", []).append((m.group(2), key))
    out = dict(catalog)
    for gkey, shards in groups.items():
        if len(shards) < min_shards:
            continue
        shards.sort()
        last = catalog[shards[-1][1]]
        for _, k in shards:
            out.pop(k)
        out[gkey] = {
            **last,
            "rows": sum(catalog[k]["rows"] or 0 for _, k in shards),
            "shards": len(shards),
            "first_shard": shards[0][0],
            "last_shard": shards[-1][0],
            "created": catalog[shards[0][1]]["created"],
        }
    return dict(sorted(out.items()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--key", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    creds = service_account.Credentials.from_service_account_file(os.path.expanduser(a.key))
    client = bigquery.Client(credentials=creds, project="hoc-pro")

    refs = []
    for ds in client.list_datasets(DATA_PROJECT):
        refs += [f"{DATA_PROJECT}.{ds.dataset_id}.{t.table_id}" for t in client.list_tables(ds.reference)]

    with ThreadPoolExecutor(16) as pool:
        described = list(pool.map(lambda r: (r, describe(client, r)), refs))

    views_dir = os.path.join(a.out, "views")
    os.makedirs(views_dir, exist_ok=True)
    catalog = {}
    for ref, d in sorted(described):
        key = ref.split(".", 1)[1]
        sql = d.pop("view_sql")
        if sql:
            with open(os.path.join(views_dir, f"{key}.sql"), "w") as f:
                f.write(sql.rstrip() + "\n")
        catalog[key] = d
    catalog = collapse_shards(catalog)
    with open(os.path.join(a.out, "tables.json"), "w") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=1)

    kinds = {}
    for d in catalog.values():
        kinds[d["type"]] = kinds.get(d["type"], 0) + 1
    print(json.dumps({"oggetti": len(catalog), "per_tipo": kinds}))


if __name__ == "__main__":
    main()
