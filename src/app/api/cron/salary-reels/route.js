/**
 * POST /api/cron/salary-reels — la lettura notturna della bacheca Trend del Radar salary
 * (src/lib/salary-reels.js): le nostre dal magazzino, le altre agenzie da Apify.
 * Lanciato ogni notte dal dispatcher. Auth: Bearer CRON_SECRET o sessione SEED; GET solo cron.
 */
import { kv } from "@vercel/kv";
import { authorize, CAPABILITIES } from "@/lib/rbac";
import { isCronAuthorized } from "@/lib/cron-auth";
import { reelsNightly } from "@/lib/salary-reels";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request) {
  const viaCron = isCronAuthorized(request);
  if (!viaCron) {
    const az = await authorize(CAPABILITIES.SEED);
    if (!az.ok) return Response.json({ error: az.message }, { status: az.status });
  }
  let result;
  try { result = await reelsNightly(); } catch (e) { result = { ok: false, error: e?.message || "unknown" }; }
  const bad = result.ok === false;
  await kv
    .set("cron:heartbeat:salary-reels", { at: Date.now(), via: viaCron ? "cron" : "session", result: (bad ? "err:" : "") + JSON.stringify(result).slice(0, 400), ...(bad ? { error: true } : {}) }, { ex: 40 * 24 * 3600 })
    .catch(() => {});
  return Response.json(result, { status: bad ? 500 : 200 });
}

export async function GET(request) {
  if (!isCronAuthorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return POST(request);
}
