import { getRedis, SESSION_TTL_SECONDS } from "@/lib/redis";
import {
  ANALYTICS_PATH_RE,
  ANALYTICS_SESSION_ID_RE,
  allowsSameOrigin,
  checkRateLimit,
  getClientIpHash,
  jsonNoStore,
  readBoundedJson,
} from "@/lib/apiSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024;

/**
 * POST /api/analytics/pageview
 * Body: { sessionId, path, isNewSession }
 *
 * One call = one page load, so pv:total is incremented every time. isNewSession
 * is informational only (the client uses it to decide firstVisit); we don't do
 * server-side dedup — the client's per-path ref guard is the primary defense
 * against React Strict Mode double-firing.
 */
export async function POST(request: Request) {
  if (!allowsSameOrigin(request, { requireOrigin: true })) {
    return jsonNoStore({ error: true }, 403);
  }

  const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
  if (!parsed.ok) {
    return jsonNoStore({ error: true }, parsed.response.status);
  }

  const input = parsed.data;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return jsonNoStore({ error: true }, 400);
  }

  const { sessionId, path } = input as Record<string, unknown>;
  if (
    typeof sessionId !== "string" ||
    !ANALYTICS_SESSION_ID_RE.test(sessionId) ||
    typeof path !== "string" ||
    !ANALYTICS_PATH_RE.test(path)
  ) {
    return jsonNoStore({ error: true }, 400);
  }

  try {
    const ipHash = getClientIpHash(request);
    const rate = await checkRateLimit("analytics-pv", ipHash, 30, 60);
    if (!rate.allowed) {
      return jsonNoStore({ error: true }, 429, {
        "Retry-After": String(rate.retryAfter),
      });
    }

    const redis = getRedis();
    const now = Date.now();
    // firstVisit is set to now here; nothing reads it back (stats only counts
    // keys + reads counters) and the key lives at most 60s, so an approximate
    // value is fine rather than paying a read-before-write round trip.
    const payload = JSON.stringify({ firstVisit: now, currentPage: path, lastSeen: now });

    await Promise.all([
      redis.incr("pv:total"),
      redis.incr(`pv:page:${encodeURIComponent(path)}`),
      redis.set(`session:${sessionId}`, payload, { ex: SESSION_TTL_SECONDS }),
    ]);

    return jsonNoStore({ ok: true }, 200);
  } catch {
    // Never surface a stack trace — the widget renders its own fallback.
    return jsonNoStore({ error: true }, 200);
  }
}
