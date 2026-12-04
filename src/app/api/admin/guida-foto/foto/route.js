/**
 * POST /api/admin/guida-foto/foto — carica una foto per la guida (corpo = l'immagine, già ridotta
 * dal browser a JPEG ≤ 1600 px). → { foto: "u_<hex>" }. Permesso GUIDE_EDIT.
 * La foto entra nella guida solo quando la si salva; finché non si salva non la vede nessuno
 * (l'indirizzo è casuale). Una foto tolta dalla guida resta nello spazio: pochi KB, e le versioni
 * precedenti la usano ancora (Ripristina deve poterla mostrare).
 */
import crypto from "crypto";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { FOTO_MAX_BYTES, fotoPath } from "@/lib/guida-foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIPI = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request) {
  const az = await authorize(CAPABILITIES.GUIDE_EDIT);
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return Response.json({ error: "Spazio per le foto non configurato in questo ambiente." }, { status: 503 });
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!TIPI.has(type)) return Response.json({ error: "Manda una foto JPG, PNG o WebP." }, { status: 415 });
  const buf = Buffer.from(await request.arrayBuffer());
  if (!buf.length) return Response.json({ error: "Foto vuota." }, { status: 400 });
  if (buf.length > FOTO_MAX_BYTES) return Response.json({ error: "Foto troppo grande (massimo 4 MB)." }, { status: 413 });
  const id = `u_${crypto.randomBytes(10).toString("hex")}`;
  try {
    const { put } = await import("@vercel/blob");
    await put(fotoPath(id), buf, { access: "private", contentType: type, addRandomSuffix: false, allowOverwrite: false });
  } catch {
    return Response.json({ error: "Caricamento non riuscito. Riprova." }, { status: 502 });
  }
  return Response.json({ foto: id });
}
