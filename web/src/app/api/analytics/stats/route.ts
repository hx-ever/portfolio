import { getRedis } from "@/lib/redis";
import { isAnalyticsPath } from "@/lib/analyticsPaths";
import {
  allowsSameOrigin,
  checkRateLimit,
  getClientIpHash,
  jsonNoStore,
} from "@/lib/apiSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/analytics/stats?path=/some/path
 * Returns { online, totalViews, currentPageViews } or { error: true }.
 *
 * online is derived purely from live TTL keys: SCAN session:* and count.
 * Traffic on a personal portfolio is low, so scanning is cheap and needs no
 * sorted-set workaround.
 */
export async function GET(request: Request) {
  if (!allowsSameOrigin(request)) {
    return jsonNoStore({ error: true }, 403);
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path") ?? "/";
  if (searchParams.getAll("path").length > 1 || !isAnalyticsPath(path)) {
    return jsonNoStore({ error: true }, 400);
  }

  try {
    const ipHash = getClientIpHash(request);
    const rate = await checkRateLimit("analytics-stats", ipHash, 240, 60);
    if (!rate.allowed) {
      return jsonNoStore({ error: true }, 429, {
        "Retry-After": String(rate.retryAfter),
      });
    }

    const redis = getRedis();

    // Count non-expired session keys across the full cursor loop.
    let cursor = "0";
    let online = 0;
    do {
      const [next, keys] = await redis.scan(cursor, { match: "session:*", count: 100 });
      cursor = String(next);
      online += keys.length;
    } while (cursor !== "0");

    const [totalViews, currentPageViews] = await Promise.all([
      redis.get<number>("pv:total"),
      redis.get<number>(`pv:page:${encodeURIComponent(path)}`),
    ]);

    return jsonNoStore(
      {
        online,
        totalViews: Number(totalViews ?? 0),
        currentPageViews: Number(currentPageViews ?? 0),
      },
      200,
    );
  } catch {
    return jsonNoStore({ error: true }, 200);
  }
}
