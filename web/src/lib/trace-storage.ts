import "server-only";

import { randomBytes } from "node:crypto";
import { deriveNoteSlugCandidates } from "@/lib/noteSlug";
import { getRedis } from "@/lib/redis";

export type TraceShape = "round";

export interface TraceMark {
  id: string;
  slug: string;
  message: string;
  signature?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TraceSignatureSummary {
  total: number;
  recent: Array<{ id: string; signature: string }>;
}

interface StoredTraceRecord {
  slug?: string;
  message: string;
  signature?: string;
  shape: TraceShape;
  createdAt: string;
  updatedAt?: string;
  ownerDeviceId: string;
  ownerKeyHash: string;
}

const V1_NAMESPACE = "leave-a-trace:v1";
const V1_ORDER_KEY = `${V1_NAMESPACE}:order`;
const V1_RECORDS_KEY = `${V1_NAMESPACE}:records`;

const V2_NAMESPACE = "leave-a-trace:v2";
const V2_PURGED_KEY = `${V2_NAMESPACE}:v1-purged`;
const V2_ORDER_KEY = `${V2_NAMESPACE}:order`;
const V2_RECORDS_KEY = `${V2_NAMESPACE}:records`;
const V2_BY_DEVICE_KEY = `${V2_NAMESPACE}:by-device`;
const V2_BY_KEY_KEY = `${V2_NAMESPACE}:by-key`;
const V2_BY_HWIP_KEY = `${V2_NAMESPACE}:by-hwip`;
const V2_BY_SLUG_KEY = `${V2_NAMESPACE}:by-slug`;
const V2_SIGNED_ORDER_KEY = `${V2_NAMESPACE}:signed-order`;
const V2_SIGNED_OFFSET_KEY = `${V2_NAMESPACE}:signed-offset`;

let v1PurgedInProcess = false;

function getTraceRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Trace storage is not configured");
  return getRedis();
}

const purgeV1Script = `
if redis.call("GET", KEYS[1]) ~= "1" then
  redis.call("DEL", KEYS[2], KEYS[3])
  redis.call("SET", KEYS[1], "1")
end
return 1
`;

async function ensureV1Purged() {
  if (v1PurgedInProcess) return;
  const redis = getTraceRedis();
  await redis.eval<string[], number>(
    purgeV1Script,
    [V2_PURGED_KEY, V1_ORDER_KEY, V1_RECORDS_KEY],
    [],
  );
  v1PurgedInProcess = true;
}

function parseStoredRecord(raw: unknown): StoredTraceRecord {
  if (typeof raw === "string") {
    return JSON.parse(raw) as StoredTraceRecord;
  }
  return raw as StoredTraceRecord;
}

function toPublicMark(
  id: string,
  record: StoredTraceRecord,
  resolvedSlug: string,
): TraceMark {
  const mark: TraceMark = {
    id,
    slug: resolvedSlug,
    message: record.message,
    createdAt: record.createdAt,
  };
  if (typeof record.signature === "string" && record.signature.length > 0) {
    mark.signature = record.signature;
  }
  if (record.updatedAt) {
    mark.updatedAt = record.updatedAt;
  }
  return mark;
}

const backfillSlugScript = `
local markId = ARGV[1]
local candidatesJson = ARGV[2]

local raw = redis.call("HGET", KEYS[1], markId)
if not raw then
  return ""
end

local rec = cjson.decode(raw)
if type(rec.slug) == "string" and rec.slug ~= "" then
  if redis.call("HEXISTS", KEYS[2], rec.slug) == 0 then
    redis.call("HSET", KEYS[2], rec.slug, markId)
  end
  return rec.slug
end

local candidates = cjson.decode(candidatesJson)
local slug = candidates[1]
for i = 1, #candidates do
  local cand = candidates[i]
  local existing = redis.call("HGET", KEYS[2], cand)
  if not existing or existing == markId then
    slug = cand
    break
  end
end

rec.slug = slug
redis.call("HSET", KEYS[1], markId, cjson.encode(rec))
redis.call("HSET", KEYS[2], slug, markId)
return slug
`;

async function ensureStoredSlug(markId: string): Promise<string> {
  const redis = getTraceRedis();
  const candidates = deriveNoteSlugCandidates(markId);
  const slug = await redis.eval<string[], string>(
    backfillSlugScript,
    [V2_RECORDS_KEY, V2_BY_SLUG_KEY],
    [markId, JSON.stringify(candidates)],
  );
  return slug ? String(slug) : candidates[0];
}

const readScript = `
local limit = tonumber(ARGV[1])
local deviceId = ARGV[2]
local keyHash = ARGV[3]
local sharedRef = ARGV[4]
local includeSignatures = ARGV[5] == "1"
local signedTotal = 0
local signedRows = {}

if includeSignatures then
  -- Original order only grows at the newest end. Keep a cursor so older
  -- signatures are indexed in bounded batches, even across concurrent reads.
  local offset = tonumber(redis.call("GET", KEYS[7]) or "0")
  local total = redis.call("ZCARD", KEYS[1])
  if offset < total then
    local entries = redis.call("ZRANGE", KEYS[1], offset, offset + 255, "WITHSCORES")
    for i = 1, #entries, 2 do
      local raw = redis.call("HGET", KEYS[2], entries[i])
      if raw then
        local rec = cjson.decode(raw)
        if type(rec.signature) == "string" and string.find(rec.signature, "%S") then
          redis.call("ZADD", KEYS[6], entries[i + 1], entries[i])
        end
      end
    end
    offset = offset + #entries / 2
    redis.call("SET", KEYS[7], offset)
    if offset < total then return {"", {}, "", "", -1, {}} end
  end

  signedTotal = redis.call("ZCARD", KEYS[6])
  local signedIds = redis.call("ZREVRANGE", KEYS[6], 0, 4)
  for i = 1, #signedIds do
    local raw = redis.call("HGET", KEYS[2], signedIds[i])
    if raw then
      signedRows[#signedRows + 1] = {signedIds[i], raw}
    end
  end
end

local ownMarkId = false
if deviceId ~= "" then
  local byDev = redis.call("HGET", KEYS[3], deviceId)
  if byDev and redis.call("HEXISTS", KEYS[2], byDev) == 1 then
    ownMarkId = byDev
  end
end
if not ownMarkId and keyHash ~= "" then
  local byKey = redis.call("HGET", KEYS[4], keyHash)
  if byKey and redis.call("HEXISTS", KEYS[2], byKey) == 1 then
    ownMarkId = byKey
  end
end

local sharedMarkId = false
local sharedRaw = false
if sharedRef ~= "" then
  local bySlug = redis.call("HGET", KEYS[5], string.lower(sharedRef))
  if bySlug then
    local bySlugRaw = redis.call("HGET", KEYS[2], bySlug)
    if bySlugRaw then
      sharedMarkId = bySlug
      sharedRaw = bySlugRaw
    end
  end
  if not sharedRaw then
    local byIdRaw = redis.call("HGET", KEYS[2], sharedRef)
    if byIdRaw then
      sharedMarkId = sharedRef
      sharedRaw = byIdRaw
    end
  end
end

local ids = redis.call("ZREVRANGE", KEYS[1], 0, limit - 1)
local rows = {}
local ownIncluded = false
local sharedIncluded = false
for i = 1, #ids do
  local id = ids[i]
  local raw = redis.call("HGET", KEYS[2], id)
  if raw then
    rows[#rows + 1] = {id, raw}
    if ownMarkId and id == ownMarkId then
      ownIncluded = true
    end
    if sharedMarkId and id == sharedMarkId then
      sharedIncluded = true
    end
  end
end

if ownMarkId and not ownIncluded and limit > 0 then
  local ownRaw = redis.call("HGET", KEYS[2], ownMarkId)
  if ownRaw then
    if #rows < limit then
      rows[#rows + 1] = {ownMarkId, ownRaw}
    else
      local replaced = false
      for i = #rows, 1, -1 do
        if not sharedMarkId or rows[i][1] ~= sharedMarkId then
          rows[i] = {ownMarkId, ownRaw}
          replaced = true
          break
        end
      end
      if not replaced then
        rows[#rows] = {ownMarkId, ownRaw}
        if sharedMarkId then
          sharedIncluded = false
        end
      end
    end
    if sharedMarkId and ownMarkId == sharedMarkId then
      sharedIncluded = true
    end
  end
end

if sharedRaw and sharedMarkId and not sharedIncluded and limit > 0 then
  if #rows < limit then
    rows[#rows + 1] = {sharedMarkId, sharedRaw}
  else
    local replaced = false
    for i = #rows, 1, -1 do
      if not ownMarkId or rows[i][1] ~= ownMarkId then
        rows[i] = {sharedMarkId, sharedRaw}
        replaced = true
        break
      end
    end
    if not replaced then
      rows[#rows] = {sharedMarkId, sharedRaw}
    end
  end
end

return {ownMarkId or "", rows, sharedMarkId or "", sharedRaw or "", signedTotal, signedRows}
`;

type ReadScriptResult = [
  ownMarkId: string,
  rows: Array<[id: string, raw: unknown]>,
  sharedMarkId: string,
  sharedRaw: unknown,
  signedTotal: number,
  signedRows: Array<[id: string, raw: unknown]>,
];

export async function readTraces(params: {
  limit?: number;
  cookieDeviceId?: string | null;
  headerKeyHash?: string | null;
  sharedMarkId?: string | null;
  includeSignatures?: boolean;
}): Promise<{
  marks: TraceMark[];
  ownMarkId: string | null;
  sharedMark: TraceMark | null;
  signatureSummary?: TraceSignatureSummary;
}> {
  const limit = params.limit ?? 12;
  await ensureV1Purged();

  const redis = getTraceRedis();
  const sharedRef = params.sharedMarkId ?? "";
  const read = () => redis.eval<string[], ReadScriptResult>(
    readScript,
    [V2_ORDER_KEY, V2_RECORDS_KEY, V2_BY_DEVICE_KEY, V2_BY_KEY_KEY, V2_BY_SLUG_KEY, V2_SIGNED_ORDER_KEY, V2_SIGNED_OFFSET_KEY],
    [
      String(limit),
      params.cookieDeviceId ?? "",
      params.headerKeyHash ?? "",
      sharedRef,
      params.includeSignatures ? "1" : "0",
    ],
  );
  let result = await read();
  while (result[4] === -1) result = await read();
  const [ownMarkIdRaw, rows, resolvedSharedIdRaw, sharedRaw, signedTotal, signedRows] = result;

  const slugCache = new Map<string, string>();
  async function resolveSlug(id: string, record: StoredTraceRecord): Promise<string> {
    if (typeof record.slug === "string" && record.slug.length > 0) {
      return record.slug;
    }
    const cached = slugCache.get(id);
    if (cached) return cached;
    const slug = await ensureStoredSlug(id);
    slugCache.set(id, slug);
    return slug;
  }

  const parsedRows = (rows ?? []).map(([id, raw]) => ({
    id,
    record: parseStoredRecord(raw),
  }));

  const marks = await Promise.all(
    parsedRows.map(async ({ id, record }) =>
      toPublicMark(id, record, await resolveSlug(id, record)),
    ),
  );

  const resolvedSharedId = resolvedSharedIdRaw ? String(resolvedSharedIdRaw) : "";
  let sharedMark: TraceMark | null = null;
  if (resolvedSharedId && sharedRaw) {
    const sharedRecord = parseStoredRecord(sharedRaw);
    sharedMark = toPublicMark(
      resolvedSharedId,
      sharedRecord,
      await resolveSlug(resolvedSharedId, sharedRecord),
    );
  }

  return {
    marks,
    ownMarkId: ownMarkIdRaw ? String(ownMarkIdRaw) : null,
    sharedMark,
    signatureSummary: params.includeSignatures ? {
      total: signedTotal,
      recent: signedRows.flatMap(([id, raw]) => {
        const { signature } = parseStoredRecord(raw);
        return signature?.trim() ? [{ id, signature }] : [];
      }),
    } : undefined,
  };
}

const createScript = `
local markId = ARGV[1]
local message = ARGV[2]
local shape = ARGV[3]
local cookieDeviceId = ARGV[4]
local newDeviceId = ARGV[5]
local keyHash = ARGV[6]
local hwIpLock = ARGV[7]
local createdAt = ARGV[8]
local signature = ARGV[9]
local slugCandidatesJson = ARGV[10]

local count = tonumber(redis.call("GET", KEYS[6]) or "0")
if count >= 10 then
  local ttl = redis.call("TTL", KEYS[6])
  if ttl < 1 then ttl = 60 end
  return {"limited", ttl}
end
if count == 0 then
  redis.call("SET", KEYS[6], 1, "EX", 60)
else
  redis.call("INCR", KEYS[6])
end

if cookieDeviceId ~= "" then
  local existingByDevice = redis.call("HGET", KEYS[3], cookieDeviceId)
  if existingByDevice and redis.call("HEXISTS", KEYS[2], existingByDevice) == 1 then
    return {"already_commented", existingByDevice, cookieDeviceId}
  end
end

local existingByKey = redis.call("HGET", KEYS[4], keyHash)
if existingByKey and redis.call("HEXISTS", KEYS[2], existingByKey) == 1 then
  local bindDev = cookieDeviceId
  if bindDev == "" then
    local rawRec = redis.call("HGET", KEYS[2], existingByKey)
    if rawRec then
      local rec = cjson.decode(rawRec)
      if rec.ownerDeviceId and rec.ownerDeviceId ~= "" then
        bindDev = rec.ownerDeviceId
      end
    end
  end
  if bindDev == "" then
    bindDev = newDeviceId
  end
  redis.call("HSET", KEYS[3], bindDev, existingByKey)
  return {"already_commented", existingByKey, bindDev}
end

local existingByHwIp = redis.call("HGET", KEYS[5], hwIpLock)
if existingByHwIp and redis.call("HEXISTS", KEYS[2], existingByHwIp) == 1 then
  return {"already_commented", existingByHwIp, ""}
end

local deviceId = cookieDeviceId ~= "" and cookieDeviceId or newDeviceId
local time = redis.call("TIME")
local order = tonumber(time[1]) * 1000000 + tonumber(time[2])
local latest = redis.call("ZREVRANGE", KEYS[1], 0, 0, "WITHSCORES")
if latest[2] then
  order = math.max(order, tonumber(latest[2]) + 1)
end
local score = string.format("%.0f", order)

local candidates = cjson.decode(slugCandidatesJson)
local slug = candidates[1]
for i = 1, #candidates do
  local cand = candidates[i]
  if redis.call("HEXISTS", KEYS[7], cand) == 0 then
    slug = cand
    break
  end
end

local recordTable = {
  slug = slug,
  message = message,
  shape = shape,
  createdAt = createdAt,
  ownerDeviceId = deviceId,
  ownerKeyHash = keyHash,
}
if signature ~= "" then
  recordTable.signature = signature
end
local record = cjson.encode(recordTable)

redis.call("HSET", KEYS[2], markId, record)
redis.call("ZADD", KEYS[1], score, markId)
if signature ~= "" then
  redis.call("ZADD", KEYS[8], score, markId)
end
redis.call("HSET", KEYS[3], deviceId, markId)
redis.call("HSET", KEYS[4], keyHash, markId)
redis.call("HSET", KEYS[5], hwIpLock, markId)
redis.call("HSET", KEYS[7], slug, markId)

return {"created", markId, deviceId, createdAt, slug}
`;

type CreateScriptResult =
  | ["limited", seconds: number]
  | ["already_commented", existingMarkId: string, deviceId: string]
  | ["created", markId: string, deviceId: string, createdAt: string, slug: string];

export type CreateTraceResult =
  | { status: "limited"; seconds: number }
  | { status: "already_commented"; ownMarkId: string; deviceId: string | null }
  | { status: "created"; mark: TraceMark; deviceId: string };

export async function createTrace(params: {
  message: string;
  signature?: string | null;
  shape: TraceShape;
  cookieDeviceId: string | null;
  newDeviceId: string;
  keyHash: string;
  hwIpLock: string;
  ipHash: string;
}): Promise<CreateTraceResult> {
  await ensureV1Purged();

  const redis = getTraceRedis();
  const markId = randomBytes(16).toString("hex");
  const createdAt = new Date().toISOString();
  const rateKey = `${V2_NAMESPACE}:rate:create:${params.ipHash}`;
  const slugCandidates = deriveNoteSlugCandidates(markId);
  const signature = params.signature ?? "";

  const result = await redis.eval<string[], CreateScriptResult>(
    createScript,
    [
      V2_ORDER_KEY,
      V2_RECORDS_KEY,
      V2_BY_DEVICE_KEY,
      V2_BY_KEY_KEY,
      V2_BY_HWIP_KEY,
      rateKey,
      V2_BY_SLUG_KEY,
      V2_SIGNED_ORDER_KEY,
    ],
    [
      markId,
      params.message,
      params.shape,
      params.cookieDeviceId ?? "",
      params.newDeviceId,
      params.keyHash,
      params.hwIpLock,
      createdAt,
      signature,
      JSON.stringify(slugCandidates),
    ],
  );

  if (result[0] === "limited") {
    return { status: "limited", seconds: Math.max(1, Number(result[1]) || 60) };
  }

  if (result[0] === "already_commented") {
    return {
      status: "already_commented",
      ownMarkId: String(result[1]),
      deviceId: result[2] ? String(result[2]) : null,
    };
  }

  const mark: TraceMark = {
    id: String(result[1]),
    slug: String(result[4]),
    message: params.message,
    createdAt: String(result[3]),
  };
  if (signature) {
    mark.signature = signature;
  }

  return {
    status: "created",
    deviceId: String(result[2]),
    mark,
  };
}

const editScript = `
local mode = ARGV[1]
local targetId = ARGV[2]
local value = ARGV[3]
local cookieDeviceId = ARGV[4]
local keyHash = ARGV[5]
local updatedAt = ARGV[6]

local count = tonumber(redis.call("GET", KEYS[4]) or "0")
if count >= 20 then
  local ttl = redis.call("TTL", KEYS[4])
  if ttl < 1 then ttl = 60 end
  return {"limited", ttl}
end
if count == 0 then
  redis.call("SET", KEYS[4], 1, "EX", 60)
else
  redis.call("INCR", KEYS[4])
end

local ownedMarkId = false
if cookieDeviceId ~= "" then
  local byDev = redis.call("HGET", KEYS[2], cookieDeviceId)
  if byDev and redis.call("HEXISTS", KEYS[1], byDev) == 1 then
    ownedMarkId = byDev
  end
end
if not ownedMarkId and keyHash ~= "" then
  local byKey = redis.call("HGET", KEYS[3], keyHash)
  if byKey and redis.call("HEXISTS", KEYS[1], byKey) == 1 then
    ownedMarkId = byKey
  end
end

if targetId ~= "" then
  local targetRaw = redis.call("HGET", KEYS[1], targetId)
  if targetRaw then
    if not ownedMarkId or targetId ~= ownedMarkId then
      local targetRec = cjson.decode(targetRaw)
      local ownsTarget =
        (cookieDeviceId ~= "" and targetRec.ownerDeviceId == cookieDeviceId) or
        (keyHash ~= "" and targetRec.ownerKeyHash == keyHash)
      if not ownsTarget then
        return {"forbidden"}
      end
      ownedMarkId = targetId
    end
  else
    if ownedMarkId then
      return {"forbidden"}
    end
    return {"not_found"}
  end
end

if not ownedMarkId then
  return {"not_found"}
end

local raw = redis.call("HGET", KEYS[1], ownedMarkId)
if not raw then
  return {"not_found"}
end

local rec = cjson.decode(raw)
local ownsByDevice = (cookieDeviceId ~= "" and rec.ownerDeviceId == cookieDeviceId)
local ownsByKey = (keyHash ~= "" and rec.ownerKeyHash == keyHash)
if not (ownsByDevice or ownsByKey) then
  return {"forbidden"}
end

if mode == "sign" then
  if type(rec.signature) == "string" and rec.signature ~= "" then
    return {"already_signed"}
  end
  rec.signature = value
  local score = redis.call("ZSCORE", KEYS[5], ownedMarkId)
  if score then redis.call("ZADD", KEYS[6], score, ownedMarkId) end
else
  rec.message = value
end
rec.updatedAt = updatedAt
redis.call("HSET", KEYS[1], ownedMarkId, cjson.encode(rec))

local effectiveDeviceId = rec.ownerDeviceId or ""
if ownsByKey and cookieDeviceId == "" and effectiveDeviceId ~= "" then
  redis.call("HSET", KEYS[2], effectiveDeviceId, ownedMarkId)
end

local sig = type(rec.signature) == "string" and rec.signature or ""
local slug = type(rec.slug) == "string" and rec.slug or ""
return {"updated", ownedMarkId, effectiveDeviceId, rec.message or "", rec.createdAt or updatedAt, updatedAt, sig, slug}
`;

type EditScriptResult =
  | ["limited", seconds: number]
  | ["forbidden"]
  | ["not_found"]
  | ["already_signed"]
  | [
      "updated",
      markId: string,
      deviceId: string,
      message: string,
      createdAt: string,
      updatedAt: string,
      signature: string,
      slug: string,
    ];

export type EditTraceResult =
  | { status: "limited"; seconds: number }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "updated"; mark: TraceMark; deviceId: string | null };

export type SignTraceOnceResult =
  | EditTraceResult
  | { status: "already_signed" };

async function runTraceUpdate(params: {
  mode: "message" | "sign";
  targetId?: string;
  value: string;
  cookieDeviceId: string | null;
  keyHash: string;
  ipHash: string;
}): Promise<SignTraceOnceResult> {
  await ensureV1Purged();

  const redis = getTraceRedis();
  const updatedAt = new Date().toISOString();
  const rateKey = `${V2_NAMESPACE}:rate:edit:${params.ipHash}`;

  const result = await redis.eval<string[], EditScriptResult>(
    editScript,
    [V2_RECORDS_KEY, V2_BY_DEVICE_KEY, V2_BY_KEY_KEY, rateKey, V2_ORDER_KEY, V2_SIGNED_ORDER_KEY],
    [
      params.mode,
      params.targetId ?? "",
      params.value,
      params.cookieDeviceId ?? "",
      params.keyHash,
      updatedAt,
    ],
  );

  if (result[0] === "limited") {
    return { status: "limited", seconds: Math.max(1, Number(result[1]) || 60) };
  }
  if (result[0] === "forbidden") {
    return { status: "forbidden" };
  }
  if (result[0] === "not_found") {
    return { status: "not_found" };
  }
  if (result[0] === "already_signed") {
    return { status: "already_signed" };
  }

  const markId = String(result[1]);
  const slug = result[7] ? String(result[7]) : await ensureStoredSlug(markId);

  const mark: TraceMark = {
    id: markId,
    slug,
    message: String(result[3]),
    createdAt: String(result[4]),
    updatedAt: String(result[5]),
  };
  if (result[6]) {
    mark.signature = String(result[6]);
  }

  return {
    status: "updated",
    deviceId: result[2] ? String(result[2]) : null,
    mark,
  };
}

export async function editTrace(params: {
  targetId?: string;
  message: string;
  cookieDeviceId: string | null;
  keyHash: string;
  ipHash: string;
}): Promise<EditTraceResult> {
  const res = await runTraceUpdate({
    mode: "message",
    targetId: params.targetId,
    value: params.message,
    cookieDeviceId: params.cookieDeviceId,
    keyHash: params.keyHash,
    ipHash: params.ipHash,
  });
  return res as EditTraceResult;
}

export async function signTraceOnce(params: {
  targetId: string;
  signature: string;
  cookieDeviceId: string | null;
  keyHash: string;
  ipHash: string;
}): Promise<SignTraceOnceResult> {
  return runTraceUpdate({
    mode: "sign",
    targetId: params.targetId,
    value: params.signature,
    cookieDeviceId: params.cookieDeviceId,
    keyHash: params.keyHash,
    ipHash: params.ipHash,
  });
}
