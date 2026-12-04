/**
 * GET /api/public/guida-foto/foto/{id} — una foto della guida foto AI, dallo spazio privato.
 * PUBBLICA (vedi middleware): sono le foto d'esempio della pagina che mandiamo alle modelle, già
 * pubbliche per natura. Solo id "u_<hex>" (nessun altro file dello spazio è raggiungibile da qui).
 * Un id non cambia mai contenuto → cache lunga sulla CDN.
 */
import { fotoPath } from "@/lib/guida-foto";
import { FOTO_RE } from "@/lib/guida-foto-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  if (!/^u_/.test(String(id || "")) || !FOTO_RE.test(String(id))) return new Response(null, { status: 404 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return new Response(null, { status: 404 });
  const { get } = await import("@vercel/blob");
  const r = await get(fotoPath(id), { access: "private", useCache: false }).catch(() => null);
  if (!r || r.statusCode !== 200 || !r.stream) return new Response(null, { status: 404 });
  return new Response(r.stream, {
    headers: {
      "Content-Type": r.blob?.contentType || "image/jpeg",
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
      "X-Robots-Tag": "noindex",
    },
  });
}
