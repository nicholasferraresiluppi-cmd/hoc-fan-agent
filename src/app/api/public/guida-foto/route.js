/**
 * GET /api/public/guida-foto → { rev, lingue, updatedAt }
 *
 * PUBBLICA (vedi middleware): sono i testi della guida che mandiamo alle modelle, già pubblici sulla
 * pagina welcome.houseofcreators.app/guida-foto. Solo lettura, solo questa chiave KV; niente nomi
 * (updatedBy resta fuori). La pagina welcome la chiama passando dal proprio dominio (rewrite in
 * hoc-offerte/vercel.json); CORS aperto comunque, il contenuto è pubblico.
 * Cache CDN breve: una modifica salvata si vede entro ~1 minuto.
 */
import { getGuida } from "@/lib/guida-foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET() {
  try {
    const { rev, lingue, updatedAt } = await getGuida();
    return Response.json({ rev, lingue, updatedAt }, { headers: HEADERS });
  } catch {
    // La pagina ha i testi di riserva scritti dentro: un errore qui non la rompe.
    return Response.json({ error: "Non disponibile" }, { status: 503, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  }
}
