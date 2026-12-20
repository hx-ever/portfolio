import "server-only";
import { isAnalyticsPath, isSessionId } from "@/lib/analyticsPaths";
import { allowsSameOrigin, checkRateLimit, getClientIpHash, jsonNoStore, readBoundedJson } from "@/lib/apiSecurity";
import { getRedis, SESSION_TTL_SECONDS } from "@/lib/redis";

export async function trackVisit(request: Request, kind: "pv" | "hb") {
  if (!allowsSameOrigin(request, { requireOrigin: true })) {
    return jsonNoStore({ error: true }, 403);
  }
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return jsonNoStore({ error: true }, parsed.response.status);
  const input = parsed.data;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return jsonNoStore({ error: true }, 400);
  }
  const { sessionId, path, isNewSession } = input as Record<string, unknown>;
  if (!isSessionId(sessionId) || !isAnalyticsPath(path) ||
      (isNewSession !== undefined && typeof isNewSession !== "boolean")) {
    return jsonNoStore({ error: true }, 400);
  }

  try {
    // Up to 120 active tabs per shared address at one heartbeat per 20s.
    const rate = await checkRateLimit(
      `analytics-${kind}`, getClientIpHash(request), kind === "hb" ? 360 : 180, 60,
    );
    if (!rate.allowed) {
      return jsonNoStore({ error: true }, 429, { "Retry-After": String(rate.retryAfter) });
    }

    const redis = getRedis();
    const now = Date.now();
    const payload = JSON.stringify({ firstVisit: now, currentPage: path, lastSeen: now });
    const session = redis.set(`session:${sessionId}`, payload, { ex: SESSION_TTL_SECONDS });
    if (kind === "pv") {
      await Promise.all([session, redis.incr("pv:total"), redis.incr(`pv:page:${encodeURIComponent(path)}`)]);
    } else {
      await session;
    }
    return jsonNoStore({ ok: true }, 200);
  } catch {
    return jsonNoStore({ error: true }, 200);
  }
}
