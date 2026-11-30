import "server-only";

import { createHash } from "node:crypto";
import { getRedis } from "@/lib/redis";

export type TraceContent = {
  message: string;
  signature: string | null;
  shape: "round" | "square" | "diamond";
};

type TraceMark = TraceContent & { id: string; createdAt: string };
type StoredTrace = [id: string, order: string | number, content: TraceContent];
type WriteResult =
  | ["conflict"]
  | ["limited", seconds: number]
  | ["created" | "replay", order: string | number];

const namespace = "leave-a-trace:v1";
const keys = [`${namespace}:order`, `${namespace}:records`];
const pageSize = 12;

function getTraceRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Trace storage is not configured");
  return getRedis();
}

// The score is a monotonic microsecond timestamp. The public timestamp is
// rounded down to milliseconds, and the cursor retains the full order.
const writeScript = `
local id, content = ARGV[1], ARGV[2]
local existing = redis.call("HGET", KEYS[2], id)
if existing then
  if existing ~= content then return {"conflict"} end
  local order = redis.call("ZSCORE", KEYS[1], id)
  if order then return {"replay", order} end
else
  local count = tonumber(redis.call("GET", KEYS[3]) or "0")
  if count >= 6 then return {"limited", redis.call("TTL", KEYS[3])} end
  if count == 0 then
    redis.call("SET", KEYS[3], 1, "EX", 60)
  else
    redis.call("INCR", KEYS[3])
  end
end

local time = redis.call("TIME")
local order = tonumber(time[1]) * 1000000 + tonumber(time[2])
local latest = redis.call("ZREVRANGE", KEYS[1], 0, 0, "WITHSCORES")
if latest[2] then order = math.max(order, tonumber(latest[2]) + 1) end
local score = string.format("%.0f", order)

-- A retry can finish indexing an existing record if ZADD failed.
redis.call("HSETNX", KEYS[2], id, content)
redis.call("ZADD", KEYS[1], "NX", score, id)
return {"created", score}
`;

// EVAL keeps the index lookup and record reads together on the Redis primary.
const readScript = `
local upper = ARGV[1]
if ARGV[2] ~= "" then
  upper = redis.call("ZSCORE", KEYS[1], ARGV[2])
  if not upper then return nil end
end
local rows = redis.call("ZREVRANGEBYSCORE", KEYS[1], upper, "-inf",
  "WITHSCORES", "LIMIT", 0, ARGV[3])
local marks = {}
for i = 1, #rows, 2 do
  local content = redis.call("HGET", KEYS[2], rows[i])
  if not content then return redis.error_reply("Missing trace record") end
  marks[#marks + 1] = {rows[i], rows[i + 1], content}
end
return marks
`;

function toMark([id, order, content]: StoredTrace): TraceMark {
  return { id, ...content, createdAt: new Date(Math.floor(Number(order) / 1000)).toISOString() };
}

export async function readTraces({ dateEnd, before, trace }: {
  dateEnd: number | null;
  before: number | null;
  trace: string | null;
}) {
  const upper = Math.min(dateEnd ?? Infinity, before ?? Infinity);
  const rows = await getTraceRedis().eval<string[], StoredTrace[] | null>(
    readScript, keys, [upper === Infinity ? "+inf" : `(${upper}`, trace ?? "", String(pageSize + 1)],
  );
  if (rows === null) return null;

  return {
    marks: rows.slice(0, pageSize).map(toMark),
    nextCursor: rows.length > pageSize ? String(rows[pageSize - 1][1]) : null,
  };
}

export async function writeTrace(submissionId: string, content: TraceContent, client: string) {
  // A deterministic public ID doubles as a permanent idempotency lookup.
  const id = createHash("sha256").update(submissionId).digest("hex");
  const result = await getTraceRedis().eval<string[], WriteResult>(
    writeScript, [...keys, `${namespace}:rate:${client}`], [id, JSON.stringify(content)],
  );

  if (result[0] === "conflict") return { status: "conflict" } as const;
  if (result[0] === "limited") return { status: "limited", seconds: result[1] } as const;
  return { status: result[0], mark: toMark([id, result[1], content]) };
}
