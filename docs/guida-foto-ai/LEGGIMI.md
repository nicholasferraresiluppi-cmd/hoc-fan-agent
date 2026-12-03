# Guida foto per la versione AI di una modella

Online: https://welcome.houseofcreators.app/guida-foto (scelta lingua ES / EN / IT; link diretto con `?l=es`, `?l=en`, `?l=it`).
Generica: vale per tutte le modelle, senza nomi. Le foto d'esempio sono di una donna **inventata**, generata su Higgsfield (nano_banana_2), non di una persona reale.

Cosa chiede: 30-40 foto (fino a 50) — 6 tipi per il volto, 9 per il fisico, 2-3 foto per tipo. Ne servono così tante perché Soul ID su Higgsfield ne usa 5-20 (scegliamo le migliori) e la LoRA per i video ne vuole di più.

Regole: guide per le modelle sempre in tre lingue (IT/EN/ES). Allenare il sosia solo dopo il contratto firmato con la clausola AI.

## Modificare i testi (dal 03/12/2026: da HOC Pro, senza deploy)
**https://houseofcreators.app/admin/guida-foto** (Marketing → Guida foto AI, accesso admin): i testi nelle tre lingue con l'anteprima accanto. «Salva e pubblica» li mette online sullo stesso link entro ~1 minuto; ogni salvataggio tiene la versione precedente in «Versioni precedenti» (ultime 15) per ripristinarla.

Come funziona: la pagina chiede i testi a `/api/guida-foto`, che sul dominio welcome è un rewrite verso `https://houseofcreators.app/api/public/guida-foto` (KV `welcome:guida-foto`, `src/lib/guida-foto*.js`). Se HOC Pro non risponde entro 3 s mostra i testi di riserva scritti dentro la pagina (= dizionario `T` di `genera.py`).

Da HOC Pro NON si cambiano le foto né il numero di voci (6 volto, 9 fisico: una voce per foto).

## Modificare struttura, stile o foto (serve il deploy)
1. `genera_sito.py` (struttura, stile, script) e le foto `v*.jpg` / `c*.jpg`. I testi di riserva: dizionario `T` in `genera.py` — conviene riallinearli a quelli salvati in HOC Pro quando si rigenera.
2. `python3 genera_sito.py` → `sito/` (index.html + img/).
3. Copiare `sito/` in `~/Documents/progetti/hoc-offerte/public/guida-foto/` e fare il deploy (`npx -y vercel@latest deploy --prod --yes` da `hoc-offerte`). Il deploy carica tutta `public/` e `vercel.json` (che contiene il rewrite `/api/guida-foto`): prima controllare che le altre pagine locali siano uguali a quelle online.
4. `python3 genera.py` rifà anche le tre immagini PNG (serve Google Chrome): queste usano SOLO `T`, non i testi salvati in HOC Pro.
