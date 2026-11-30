import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { readTraces, writeTrace, type TraceContent } from "@/lib/trace-storage";

export const runtime = "nodejs";

const maxBodyBytes = 4096;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: object, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function error(message: string, status: number) {
  return json({ error: message }, status);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date");
  const cursor = searchParams.get("before");
  const trace = searchParams.get("trace");
  const limits = searchParams.getAll("limit");
  if (limits.length > 1 || (limits.length === 1 && !/^(?:[1-9]|1[0-2])$/.test(limits[0]))) {
    return error("Use a single integer limit from 1 to 12.", 400);
  }
  const limit = limits.length ? Number(limits[0]) : undefined;

  if (trace !== null && (date !== null || cursor !== null)) {
    return error("Use trace without date or before.", 400);
  }
  if (trace !== null && !/^[0-9a-f]{64}$/.test(trace)) {
    return error("Trace not found.", 404);
  }

  let dateEnd: number | null = null;
  if (date !== null) {
    const lastMs = Date.parse(`${date}T23:59:59.999Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(lastMs) ||
        new Date(lastMs).toISOString().slice(0, 10) !== date) {
      return error("Use a valid UTC date in YYYY-MM-DD format.", 400);
    }
    dateEnd = (lastMs + 1) * 1000;
  }

  const before = cursor === null ? null : Number(cursor);
  if (cursor !== null && (!/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(before))) {
    return error("Invalid page cursor.", 400);
  }

  try {
    const page = await readTraces({ dateEnd, before, trace, limit });
    return page === null ? error("Trace not found.", 404) : json(page);
  } catch {
    return error("Trace storage is temporarily unavailable.", 503);
  }
}

function allowsOrigin(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (origin === null) return true;

  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = process.env.VERCEL === "1" ? "https:" : url.protocol;
  return origin === `${protocol}//${host}`;
}

function rateClient(request: Request) {
  // Only Vercel can vouch for this header. Unidentified clients share a bucket.
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
  const secret = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!ip || !isIP(ip) || !secret) return "unidentified";
  return createHmac("sha256", secret).update(ip).digest("hex");
}

async function readJson(request: Request): Promise<unknown> {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json") return error("Send application/json.", 415);
  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    return error("Request body is too large.", 413);
  }

  const reader = request.body?.getReader();
  if (!reader) return error("Send a valid JSON body.", 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        void reader.cancel().catch(() => {});
        return error("Request body is too large.", 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return error("Send a valid JSON body.", 400);
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  if (!allowsOrigin(request)) return error("Submit a trace from this site.", 403);

  const input = await readJson(request);
  if (input instanceof Response) return input;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return error("Send a JSON object.", 400);
  }

  const { message, signature, shape, submissionId } = input as Record<string, unknown>;
  const trimmedMessage = typeof message === "string" ? message.trim() : "";
  if (!trimmedMessage || [...trimmedMessage].length > 180) {
    return error("Message must be 1–180 characters.", 400);
  }
  const trimmedSignature = typeof signature === "string" ? signature.trim() : "";
  if ((signature !== undefined && typeof signature !== "string") || [...trimmedSignature].length > 32) {
    return error("Signature must be at most 32 characters.", 400);
  }
  if (shape !== "round" && shape !== "square" && shape !== "diamond") {
    return error("Choose a valid trace shape.", 400);
  }
  if (typeof submissionId !== "string" || !uuidV4.test(submissionId)) {
    return error("Invalid submission ID.", 400);
  }

  const content: TraceContent = { message: trimmedMessage, signature: trimmedSignature || null, shape };
  try {
    const result = await writeTrace(submissionId.toLowerCase(), content, rateClient(request));
    if (result.status === "conflict") {
      return error("This submission ID already belongs to a different trace.", 409);
    }
    if (result.status === "limited") {
      return json({ error: "Too many traces. Try again shortly." }, 429, {
        "Retry-After": String(Math.max(1, result.seconds)),
      });
    }
    return json({ mark: result.mark }, result.status === "created" ? 201 : 200);
  } catch {
    return error("Trace storage is temporarily unavailable.", 503);
  }
}
