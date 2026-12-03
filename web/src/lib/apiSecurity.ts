import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { getRedis } from "@/lib/redis";

const DEV_SECRET_KEY = "__hx_dev_security_secret__";

function getGlobalDevSecret(): string {
  const g = globalThis as Record<string, unknown>;
  if (typeof g[DEV_SECRET_KEY] !== "string") {
    g[DEV_SECRET_KEY] = randomBytes(32).toString("hex");
  }
  return g[DEV_SECRET_KEY] as string;
}

/**
 * Derive the server HMAC secret.
 * Production requires an explicit environment secret (fail-closed); local dev
 * falls back to a process-stable random 32-byte key.
 */
export function getSecuritySecret(): string {
  const secret =
    process.env.DEVICE_IDENTITY_SECRET ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN;

  if (secret) return secret;

  if (process.env.NODE_ENV !== "production" && process.env.VERCEL !== "1") {
    return getGlobalDevSecret();
  }

  throw new Error("Security secret is not configured");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hmacHex(purpose: string, value: string): string {
  return createHmac("sha256", getSecuritySecret())
    .update(`${purpose}\0${value}`, "utf8")
    .digest("hex");
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

export function jsonNoStore(
  body: object,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

/**
 * Enforce same-origin requests.
 * - Blocks `sec-fetch-site: cross-site` and `same-site` on all routes.
 * - On mutating routes (`requireOrigin: true`), requires `Origin` to match
 *   `${protocol}//${host}` unless `sec-fetch-site === "same-origin"`.
 */
export function allowsSameOrigin(
  request: Request,
  options?: { requireOrigin?: boolean },
): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase() ?? null;
  if (secFetchSite === "cross-site" || secFetchSite === "same-site") {
    return false;
  }

  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = process.env.VERCEL === "1" ? "https:" : url.protocol;
  const expectedOrigin = `${protocol}//${host}`;

  const origin = request.headers.get("origin");
  if (origin !== null) {
    return origin === expectedOrigin;
  }

  if (options?.requireOrigin) {
    return secFetchSite === "same-origin";
  }

  return true;
}

function extractClientIp(request: Request): string | null {
  if (process.env.VERCEL === "1") {
    const raw =
      request.headers.get("x-vercel-forwarded-for") ??
      request.headers.get("x-real-ip");
    const first = raw?.split(",", 1)[0]?.trim() ?? "";
    return isIP(first) !== 0 ? first : null;
  }

  const raw =
    request.headers.get("x-forwarded-for") ??
    request.headers.get("x-real-ip");
  const first = raw?.split(",", 1)[0]?.trim() ?? "";
  if (isIP(first) !== 0) return first;
  return "127.0.0.1";
}

/**
 * Keyed hash of the client's IP address for rate limiting and hw-ip binding.
 * On Vercel, only platform-vouched headers are trusted; unidentified clients
 * fall into a shared bucket.
 */
export function getClientIpHash(request: Request): string {
  const ip = extractClientIp(request);
  if (!ip) return "unidentified";
  return hmacHex("client-ip", ip);
}

export type BoundedJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; response: Response };

export async function readBoundedJson(
  request: Request,
  maxBytes: number,
): Promise<BoundedJsonResult> {
  const mediaType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (mediaType !== "application/json") {
    return {
      ok: false,
      response: jsonNoStore({ error: "Send application/json." }, 415),
    };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > maxBytes) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Request body is too large." }, 413),
    };
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Send a valid JSON body." }, 400),
    };
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        return {
          ok: false,
          response: jsonNoStore({ error: "Request body is too large." }, 413),
        };
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(body + decoder.decode());
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      response: jsonNoStore({ error: "Send a valid JSON body." }, 400),
    };
  } finally {
    reader.releaseLock();
  }
}

const rateLimitScript = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
if count >= limit then
  local ttl = redis.call("TTL", KEYS[1])
  if ttl < 1 then ttl = window end
  return {0, ttl}
end
if count == 0 then
  redis.call("SET", KEYS[1], 1, "EX", window)
else
  redis.call("INCR", KEYS[1])
end
return {1, 0}
`;

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfter: number };

export async function checkRateLimit(
  bucket: string,
  clientKey: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const redis = getRedis();
  const [allowed, ttl] = await redis.eval<string[], [number, number]>(
    rateLimitScript,
    [`rl:${bucket}:${clientKey}`],
    [String(limit), String(windowSeconds)],
  );
  if (allowed === 0) {
    return { allowed: false, retryAfter: Math.max(1, Number(ttl) || windowSeconds) };
  }
  return { allowed: true };
}

export type SanitizeMessageResult =
  | { ok: true; value: string }
  | { ok: false; reason: "invalid" | "empty" | "too_long" };

/**
 * Strip dangerous ASCII control chars & Unicode bidi overrides, collapse
 * excessive zero-width characters, normalize line endings, trim, and verify
 * length is 1–180 Unicode code points.
 */
export function sanitizeMessage(raw: unknown): SanitizeMessageResult {
  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid" };
  }

  const cleaned = raw
    .replace(/\r\n?/g, "\n")
    // Strip ASCII control chars except \t (0x09) and \n (0x0A)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    // Strip Unicode bidirectional override / isolate / directional marks
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    // Strip invisible spacing/BOM chars that have no legitimate display role
    .replace(/[\u200B\u2060\uFEFF]+/g, "")
    // Collapse repeated ZWNJ/ZWJ runs to a single character (preserves emoji ZWJ)
    .replace(/([\u200C\u200D]){2,}/g, "$1")
    .trim();

  // Reject messages made solely of invisible joiners/whitespace
  const visible = cleaned.replace(/[\u200C\u200D\s]/g, "");
  if (visible.length === 0) {
    return { ok: false, reason: "empty" };
  }

  const codePointCount = [...cleaned].length;
  if (codePointCount < 1) {
    return { ok: false, reason: "empty" };
  }
  if (codePointCount > 180) {
    return { ok: false, reason: "too_long" };
  }

  return { ok: true, value: cleaned };
}

export type SanitizeSignatureResult =
  | { ok: true; value: string | null }
  | { ok: false; reason: "invalid" | "too_long" };

/**
 * Sanitize an optional public signature (up to 40 Unicode code points).
 * Preserves exact capitalization, diacritics, and internal spacing while
 * stripping dangerous control chars, bidi overrides, and invisible BOM/ZW spam.
 * Undefined/null or blank inputs resolve to `{ ok: true, value: null }`.
 */
export function sanitizeSignature(raw: unknown): SanitizeSignatureResult {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid" };
  }

  const cleaned = raw
    // Strip ASCII control chars except \t (0x09), \n (0x0A), and \r (0x0D)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    // Normalize newlines and tabs to a single space without altering inner spaces
    .replace(/[\r\n\t]+/g, " ")
    // Strip Unicode bidirectional override / isolate / directional marks
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    // Strip invisible spacing/BOM chars that have no legitimate display role
    .replace(/[\u200B\u2060\uFEFF]+/g, "")
    // Collapse repeated ZWNJ/ZWJ runs to a single character (preserves emoji ZWJ)
    .replace(/([\u200C\u200D]){2,}/g, "$1")
    .trim();

  const visible = cleaned.replace(/[\u200C\u200D\s]/g, "");
  if (visible.length === 0) {
    return { ok: true, value: null };
  }

  if ([...cleaned].length > 40) {
    return { ok: false, reason: "too_long" };
  }

  return { ok: true, value: cleaned };
}

export const ANALYTICS_SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
export const ANALYTICS_PATH_RE = /^\/[a-zA-Z0-9/_-]{0,127}$/;
