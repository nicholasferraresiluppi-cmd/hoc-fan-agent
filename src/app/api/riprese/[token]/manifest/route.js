/**
 * Manifest della pagina della modella (01/12/2026): aggiunta alla schermata Home si apre da lei, non
 * sulla console interna. Su iPhone è la condizione per ricevere gli avvisi. Nessun dato personale.
 */
import { TOKEN_RE } from "@/lib/richieste-core";

export const dynamic = "force-dynamic";

export async function GET(_request, props) {
  const { token } = await props.params;
  if (!TOKEN_RE.test(String(token || ""))) return Response.json({}, { status: 404 });
  return new Response(JSON.stringify({
    id: `/riprese/${token}`, name: "Le mie riprese", short_name: "Le mie riprese", lang: "it",
    start_url: `/riprese/${token}`, scope: "/", display: "standalone",
    background_color: "#F5F4F0", theme_color: "#F5F4F0",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  }), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, max-age=3600" } });
}
