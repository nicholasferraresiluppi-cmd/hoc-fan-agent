// Unit test — Trend delle salary (salary-reels-core). Esegui: node tests/salary-reels.mjs
import assert from "node:assert/strict";
import { parseReel, packEmbed, groupCopies, baselines, enrich, rawScore, timesOver, mergeReads, parseFilters, board, linkExpiry, BASE_FLOOR } from "../src/lib/salary-reels-core.js";

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const NOW = Date.UTC(2026, 10, 30, 3), DAY = 86400000;
const R = (o) => ({ c: "x", u: "a", at: NOW - DAY, v: 1000, l: 10, m: 1, sh: 1, sv: 1, d: 10, t: "", side: "nostra", modelId: "t:a", model: "A", ...o });

// --- lettura: stesso formato dalle due fonti ---
const ap = parseReel({ code: "DgVMPMNsYzX", taken_at: 1795967404, ig_play_count: 64679, play_count: 70000, like_count: 1038, comment_count: 4, share_count: 712, save_count: 127, video_duration: 11.538, is_pinned: false, user: { username: "LaGiuliaNava" }, caption: { text: " ciao " }, coauthor_producers: [{ username: "Altra" }, { username: "lagiulianava" }], thumbnail_url: "T", video_url: "V", clips_metadata: { music_info: { music_asset_info: { title: "Canzone" } } } });
eq(ap.reel, { c: "DgVMPMNsYzX", u: "lagiulianava", at: 1795967404000, v: 64679, l: 1038, m: 4, sh: 712, sv: 127, d: 11.54, t: "ciao", mu: "Canzone", co: ["altra"] }, "riga Apify");
eq(ap.media, { p: "T", v: "V" }, "link a tempo separati");
const wh = parseReel({ code: "DgVMPMNsYzX", taken_at: "1795967404", play_count: "5", ig_play_count: null, like_count: null, u: "b", cap: "x", coauthors: "b,c", is_pinned: "true", emb: "null" });
eq([wh.reel.v, wh.reel.l, wh.reel.co, wh.reel.pin, wh.reel.e], [5, null, ["c"], 1, undefined], "riga magazzino: like mancante resta vuoto, non zero");
eq(parseReel({ error: "no_items" }), null, "errore dell'attore scartato");
eq(parseReel(null), null, "vuoto");
eq(linkExpiry("https://x/y.mp4?a=1&oe=6B0F64EB"), 0x6B0F64EB * 1000, "scadenza del link");
eq(linkExpiry("https://x"), null, "senza scadenza");

// --- il solito ---
const hist = [100, 200, 300, 400, 500].map((v, i) => R({ c: `h${i}`, at: NOW - (5 + i) * DAY, v }));
eq(baselines(hist, NOW).get("a"), { base: 300, n: 5 }, "mediana");
eq(baselines(hist.slice(1), NOW).get("a"), undefined, "sotto i 5 reel non si dice");
eq(baselines([...hist, R({ c: "p", at: NOW - 6 * DAY, v: 9e6, pin: 1 }), R({ c: "k", at: NOW - 6 * DAY, v: 9e6, co: ["z"] }), R({ c: "g", at: NOW - DAY, v: 9e6 }), R({ c: "o", at: NOW - 70 * DAY, v: 9e6 })], NOW).get("a").base, 300, "fissati, collab, giovani e vecchi fuori");
eq(timesOver(1000, 20), Math.round((1000 / BASE_FLOOR) * 10) / 10, "base minima per gli account piccolissimi");
eq(timesOver(6000, 1000), 6, "volte");
eq(timesOver(6000, null), null, "senza solito");
eq(enrich([...hist, R({ c: "n", v: 3000 })], NOW).find((r) => r.c === "n").x, 10, "arricchito");

// --- copie ---
const vec = (seed) => Array.from({ length: 100 }, (_, i) => Math.sin(seed * 13.7 + i * (1 + seed)) * 5);
const near = (v, k) => v.map((x, i) => x + (i % 7 === 0 ? k : 0));
ok(packEmbed(vec(1)).length < 140, "impronta compatta");
eq(packEmbed("null"), null, "impronta mancante");
eq(packEmbed(JSON.stringify(vec(1))), packEmbed(vec(1)), "testo o lista, uguale");
const G = [
  R({ c: "A", d: 7, e: packEmbed(vec(1)) }), R({ c: "B", d: 7, u: "b", e: packEmbed(near(vec(1), 0.3)) }),
  R({ c: "C", d: 7.03, u: "c", e: packEmbed(vec(2)) }), R({ c: "D", d: 12, u: "d", e: packEmbed(vec(1)) }), R({ c: "E", d: 7 }),
];
const g = groupCopies(G);
eq([g.get("A"), g.get("B"), g.get("C"), g.get("D"), g.get("E")], ["A", "A", undefined, undefined, undefined], "stessa immagine e durata; durata diversa o senza impronta restano fuori");

// --- punteggio ---
ok(rawScore(R({ x: 10, v: 10000 }), NOW) > rawScore(R({ x: 2, v: 10000 }), NOW), "battere il solito conta");
ok(rawScore(R({ x: 5, v: 10000, at: NOW - DAY }), NOW) > rawScore(R({ x: 5, v: 10000, at: NOW - 6 * DAY }), NOW), "a pari view vince il più fresco");
ok(rawScore(R({ x: 5, sh: 500 }), NOW) > rawScore(R({ x: 5, sh: 0 }), NOW), "le condivisioni contano");
ok(rawScore(R({ x: 500, v: 1e9, l: 1e9 }), NOW) <= 1, "tetto a 1");
ok(rawScore(R({ x: null, v: 0, l: null, m: null, sh: null, sv: null }), NOW) >= 0, "dati mancanti non rompono");
ok(rawScore(R({ x: 1, at: NOW + DAY }), NOW) < 1, "data futura non rompe");

// --- fusione delle letture ---
const first = mergeReads([], [R({ c: "m", v: 100 })], { at: NOW - DAY });
eq(first[0].vd, undefined, "prima lettura: nessuna crescita");
const second = mergeReads(first, [R({ c: "m", v: 340 })], { at: NOW });
eq([second.length, second[0].v, second[0].vd], [1, 340, 240], "crescita di 24 ore");
eq(mergeReads(second, [R({ c: "m", v: 350 })], { at: NOW + 3 * 3600000 })[0].vd, 240, "riletto subito dopo: tiene la crescita di prima");
eq(mergeReads(second, [R({ c: "m", v: 900 })], { at: NOW + 5 * DAY })[0].vd, undefined, "lettura troppo lontana: niente crescita");
eq(mergeReads(second, [], { at: NOW }).length, 1, "un reel non riletto resta");
eq(mergeReads([R({ c: "z", at: NOW - 61 * DAY })], [], { at: NOW }).length, 0, "oltre 60 giorni esce");

// --- filtri ---
const f0 = parseFilters({});
eq([f0.days, f0.side, f0.sort, f0.copies, f0.page], [7, null, "score", "one", 0], "valori di partenza");
const f1 = parseFilters(new URLSearchParams("giorni=30&chi=altra&cerca=@Giu&ordine=boh&view=abc&volte=-3&pagina=-2&verso=su"));
eq([f1.days, f1.side, f1.q, f1.sort, f1.minV, f1.minX, f1.page, f1.asc], [30, "altra", "giu", "score", null, null, 0, true], "valori strani ripuliti");

// --- bacheca ---
const L = [
  R({ c: "1", v: 50000, x: 20, g: "1" }), R({ c: "2", u: "b", v: 9000, x: 3, g: "1" }),
  R({ c: "3", u: "comp", v: 20000, x: 8, side: "altra", modelId: "m:c", model: "C", vd: 500 }),
  R({ c: "4", v: 100, x: null, at: NOW - 20 * DAY }), R({ c: "5", v: null }),
];
const b = board(L, parseFilters({}), { now: NOW });
eq([b.total, b.reels, b.counts], [2, 3, { tutte: 2, nostra: 1, altra: 1 }], "copie unite, fuori periodo e senza view esclusi");
eq([b.cards[0].c, b.cards[0].score, b.cards[0].nAcc, b.cards[0].vTot, b.cards[0].copies.length], ["1", 1000, 2, 59000, 1], "la copia migliore rappresenta le altre");
eq(b.counts.nostra + b.counts.altra, b.counts.tutte, "i conteggi tornano");
eq(board(L, parseFilters({ copie: "tutte" }), { now: NOW }).total, 3, "tutte le copie");
eq(board(L, parseFilters({ giorni: "30" }), { now: NOW }).total, 3, "30 giorni");
const bf = board(L, parseFilters({ chi: "altra" }), { now: NOW });
eq([bf.total, bf.counts.tutte], [1, 2], "i conteggi non cambiano col filtro");
const al = [R({ c: "w", u: "alice", v: 50000, g: "w" }), R({ c: "z", u: "allie", v: 9000, g: "w", modelId: "t:allie", model: "Allie" })];
const bq = board(al, parseFilters({ cerca: "allie" }), { now: NOW });
eq([bq.total, bq.cards[0].c, bq.cards[0].nCopies, bq.cards[0].vTot], [1, "z", 2, 59000], "cercare un account trova anche le sue copie meno viste");
eq(board(al, parseFilters({ modella: "t:allie" }), { now: NOW }).cards.map((r) => r.c), ["z"], "…e filtrando per modella");
eq(bq.models.map((m) => [m.id, m.n]), [["t:a", 1], ["t:allie", 1]], "ogni modella conta i video che ha pubblicato");
eq(board(al, parseFilters({ salvati: "1" }), { now: NOW, savedCodes: new Set(["z"]) }).cards[0].score, null, "nei salvati niente punteggio");
eq([enrich([R({ ra: NOW - 10 * DAY, vd: 5000 })], NOW)[0].vd, enrich([R({ ra: NOW - 3600000, vd: 5000 })], NOW)[0].vd], [null, 5000], "la crescita «di ieri» vale solo se letta da poco");
eq(rawScore(R({ x: 5, at: NOW - 12 * DAY, ra: NOW - 10 * DAY }), NOW), rawScore(R({ x: 5, at: NOW - 2 * DAY, ra: NOW }), NOW), "l'età si ferma all'ultima lettura");
eq(bf.cards[0].score, b.cards.find((r) => r.c === "3").score, "il punteggio non cambia filtrando");
eq(board(L, parseFilters({ ordine: "vd" }), { now: NOW }).cards.map((r) => r.c), ["3", "1"], "senza dato in fondo");
eq(board(L, parseFilters({ ordine: "vd", verso: "su" }), { now: NOW }).cards.map((r) => r.c), ["3", "1"], "…anche al contrario");
eq(board(L, parseFilters({ volte: "5", view: "30000" }), { now: NOW }).cards.map((r) => r.c), ["1"], "soglie");
eq(board(L, parseFilters({ follower: "1000" }), { now: NOW, fol: new Map([["comp", 900]]) }).cards.map((r) => r.c), ["3"], "follower: chi non si sa resta fuori");
eq(board(L, parseFilters({ salvati: "1" }), { now: NOW, savedCodes: new Set(["4"]) }).cards.map((r) => r.c), ["4"], "salvati: anche fuori periodo");
eq(board([], parseFilters({}), { now: NOW }).total, 0, "vuoto");

console.log(`salary-reels: ${n} verifiche ok`);
