// Radar salary · Trend — API (30/11/2026). GET = la bacheca dei reel, filtrata e a pagine.
// POST = { action: "save" | "unsave", code } | { action: "refresh" } (admin, al massimo ogni 4 ore).
// Vedi src/lib/salary-reels.js.
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { authorizeSalaryRadar, fail } from "../auth";
import { getBoard, saveReel, unsaveReel, manualReels } from "@/lib/salary-reels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request) {
  const az = await authorizeSalaryRadar();
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  try {
    const admin = await authorize(CAPABILITIES.SEED);
    return Response.json({ ...(await getBoard(new URL(request.url).searchParams)), canAdmin: admin.ok });
  } catch (e) { return fail(e); }
}

export async function POST(request) {
  const az = await authorizeSalaryRadar();
  if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  const body = await request.json().catch(() => ({}));
  const code = String(body.code || "");
  try {
    if (body.action === "save" || body.action === "unsave") {
      if (!/^[\w-]{5,24}$/.test(code)) return Response.json({ error: "Reel non valido." }, { status: 400 });
      if (body.action === "save") await saveReel(code, String(body.by || "").slice(0, 80));
      else await unsaveReel(code);
      return Response.json({ ok: true });
    }
    if (body.action === "refresh") {
      const admin = await authorize(CAPABILITIES.SEED);
      if (!admin.ok) return Response.json({ error: "Solo gli admin rilanciano la lettura." }, { status: 403 });
      return Response.json({ ok: true, result: await manualReels() });
    }
    return Response.json({ error: "Azione non valida." }, { status: 400 });
  } catch (e) { return fail(e); }
}
