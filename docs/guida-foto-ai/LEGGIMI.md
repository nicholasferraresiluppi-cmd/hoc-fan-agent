# Guida foto per la versione AI di una modella

Online: https://welcome.houseofcreators.app/guida-foto (scelta lingua ES / EN / IT; link diretto con `?l=es`, `?l=en`, `?l=it`).
Generica: vale per tutte le modelle, senza nomi. Le foto d'esempio sono di una donna **inventata**, generata su Higgsfield (nano_banana_2), non di una persona reale.

Cosa chiede: 30-40 foto (fino a 50) — 6 tipi per il volto, 9 per il fisico, 2-3 foto per tipo. Ne servono così tante perché Soul ID su Higgsfield ne usa 5-20 (scegliamo le migliori) e la LoRA per i video ne vuole di più.

Regole: guide per le modelle sempre in tre lingue (IT/EN/ES). Allenare il sosia solo dopo il contratto firmato con la clausola AI.

## Modificare
1. Testi: dizionario `T` in `genera.py` (una sola fonte per sito e immagini).
2. `python3 genera_sito.py` → `sito/` (index.html + img/).
3. Copiare `sito/` in `~/Documents/progetti/hoc-offerte/public/guida-foto/` e fare il deploy (`npx -y vercel@latest deploy --prod --yes` da `hoc-offerte`). Il deploy carica tutta `public/`: prima controllare che le altre pagine locali siano uguali a quelle online.
4. `python3 genera.py` rifà anche le tre immagini PNG (serve Google Chrome).
