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
 * POST /api/analytics/heartbeat
 * Body: { sessionId, path }
 *
 * Cheap TTL refresh: re-SET the session key with a fresh 60s expiry. No
 * counters. When heartbeats stop the key simply expires on its own — there is
 * no online set to prune.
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
    const rate = await checkRateLimit("analytics-hb", ipHash, 20, 60);
    if (!rate.allowed) {
      return jsonNoStore({ error: true }, 429, {
        "Retry-After": String(rate.retryAfter),
      });
    }

    const redis = getRedis();
    const now = Date.now();
    const payload = JSON.stringify({
      firstVisit: now,
      currentPage: path,
      lastSeen: now,
    });

    await redis.set(`session:${sessionId}`, payload, { ex: SESSION_TTL_SECONDS });

    return jsonNoStore({ ok: true }, 200);
  } catch {
    return jsonNoStore({ error: true }, 200);
  }
}
