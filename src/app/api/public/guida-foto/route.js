/**
 * GET /api/public/guida-foto → { rev, updatedAt, doc: { sezioni: [{ id, voci: [{ id, src }] }], regole, testi: { it, en, es } } }
 *
 * PUBBLICA (vedi middleware): è la guida che mandiamo alle modelle, già pubblica sulla pagina
 * welcome.houseofcreators.app/guida-foto. Solo lettura, solo questa chiave KV; niente nomi
 * (updatedBy resta fuori). Le foto escono con l'indirizzo pieno; un testo non ancora tradotto esce
 * in italiano. La pagina welcome la chiama passando dal proprio dominio (rewrite in
 * hoc-offerte/vercel.json); CORS aperto comunque, il contenuto è pubblico.
 * Cache CDN breve: una modifica salvata si vede entro ~1 minuto.
 * (Fino al 04/12/2026 la risposta aveva `lingue` a voci fisse: la pagina vecchia, senza `lingue`,
 * mostra i testi scritti dentro di sé — nessuna rottura durante il passaggio.)
 */
import { getGuida } from "@/lib/guida-foto";
import { docPubblico } from "@/lib/guida-foto-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(request) {
  try {
    const { rev, doc, updatedAt } = await getGuida();
    const hoc = process.env.VERCEL_ENV === "production" ? "https://houseofcreators.app" : new URL(request.url).origin;
    return Response.json({ rev, updatedAt, doc: docPubblico(doc, hoc) }, { headers: HEADERS });
  } catch {
    // La pagina ha la guida di riserva scritta dentro: un errore qui non la rompe.
    return Response.json({ error: "Non disponibile" }, { status: 503, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  }
}
