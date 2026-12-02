import "server-only";

import { randomBytes } from "node:crypto";
import { getRedis } from "@/lib/redis";

export type TraceShape = "round";

export interface TraceMark {
  id: string;
  message: string;
  signature?: string;
  createdAt: string;
  updatedAt?: string;
}

interface StoredTraceRecord {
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

function toPublicMark(id: string, record: StoredTraceRecord): TraceMark {
  const mark: TraceMark = {
    id,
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

const readScript = `
local limit = tonumber(ARGV[1])
local deviceId = ARGV[2]
local keyHash = ARGV[3]
local sharedMarkId = ARGV[4]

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
    if sharedMarkId ~= "" and id == sharedMarkId then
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
        if sharedMarkId == "" or rows[i][1] ~= sharedMarkId then
          rows[i] = {ownMarkId, ownRaw}
          replaced = true
          break
        end
      end
      if not replaced then
        rows[#rows] = {ownMarkId, ownRaw}
        if sharedMarkId ~= "" then
          sharedIncluded = false
        end
      end
    end
    if sharedMarkId ~= "" and ownMarkId == sharedMarkId then
      sharedIncluded = true
    end
  end
end

local sharedRaw = false
if sharedMarkId ~= "" then
  local fetched = redis.call("HGET", KEYS[2], sharedMarkId)
  if fetched then
    sharedRaw = fetched
    if not sharedIncluded and limit > 0 then
      if #rows < limit then
        rows[#rows + 1] = {sharedMarkId, fetched}
      else
        local replaced = false
        for i = #rows, 1, -1 do
          if not ownMarkId or rows[i][1] ~= ownMarkId then
            rows[i] = {sharedMarkId, fetched}
            replaced = true
            break
          end
        end
        if not replaced then
          rows[#rows] = {sharedMarkId, fetched}
        end
      end
    end
  end
end

return {ownMarkId or "", rows, sharedRaw or ""}
`;

type ReadScriptResult = [
  ownMarkId: string,
  rows: Array<[id: string, raw: unknown]>,
  sharedRaw: unknown,
];

export async function readTraces(params: {
  limit?: number;
  cookieDeviceId?: string | null;
  headerKeyHash?: string | null;
  sharedMarkId?: string | null;
}): Promise<{
  marks: TraceMark[];
  ownMarkId: string | null;
  sharedMark: TraceMark | null;
}> {
  const limit = params.limit ?? 12;
  await ensureV1Purged();

  const redis = getTraceRedis();
  const sharedMarkId = params.sharedMarkId ?? "";
  const [ownMarkIdRaw, rows, sharedRaw] = await redis.eval<string[], ReadScriptResult>(
    readScript,
    [V2_ORDER_KEY, V2_RECORDS_KEY, V2_BY_DEVICE_KEY, V2_BY_KEY_KEY],
    [
      String(limit),
      params.cookieDeviceId ?? "",
      params.headerKeyHash ?? "",
      sharedMarkId,
    ],
  );

  const marks = (rows ?? []).map(([id, raw]) =>
    toPublicMark(id, parseStoredRecord(raw)),
  );

  const sharedMark =
    sharedMarkId && sharedRaw
      ? toPublicMark(sharedMarkId, parseStoredRecord(sharedRaw))
      : null;

  return {
    marks,
    ownMarkId: ownMarkIdRaw ? String(ownMarkIdRaw) : null,
    sharedMark,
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

local record = cjson.encode({
  message = message,
  shape = shape,
  createdAt = createdAt,
  ownerDeviceId = deviceId,
  ownerKeyHash = keyHash,
})

redis.call("HSET", KEYS[2], markId, record)
redis.call("ZADD", KEYS[1], score, markId)
redis.call("HSET", KEYS[3], deviceId, markId)
redis.call("HSET", KEYS[4], keyHash, markId)
redis.call("HSET", KEYS[5], hwIpLock, markId)

return {"created", markId, deviceId, createdAt}
`;

type CreateScriptResult =
  | ["limited", seconds: number]
  | ["already_commented", existingMarkId: string, deviceId: string]
  | ["created", markId: string, deviceId: string, createdAt: string];

export type CreateTraceResult =
  | { status: "limited"; seconds: number }
  | { status: "already_commented"; ownMarkId: string; deviceId: string | null }
  | { status: "created"; mark: TraceMark; deviceId: string };

export async function createTrace(params: {
  message: string;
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

  const result = await redis.eval<string[], CreateScriptResult>(
    createScript,
    [
      V2_ORDER_KEY,
      V2_RECORDS_KEY,
      V2_BY_DEVICE_KEY,
      V2_BY_KEY_KEY,
      V2_BY_HWIP_KEY,
      rateKey,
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

  return {
    status: "created",
    deviceId: String(result[2]),
    mark: {
      id: String(result[1]),
      message: params.message,
      createdAt: String(result[3]),
    },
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

if mode == "signature" then
  if value ~= "" then
    rec.signature = value
  else
    rec.signature = nil
  end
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
return {"updated", ownedMarkId, effectiveDeviceId, rec.message or "", rec.createdAt or updatedAt, updatedAt, sig}
`;

type EditScriptResult =
  | ["limited", seconds: number]
  | ["forbidden"]
  | ["not_found"]
  | [
      "updated",
      markId: string,
      deviceId: string,
      message: string,
      createdAt: string,
      updatedAt: string,
      signature: string,
    ];

export type EditTraceResult =
  | { status: "limited"; seconds: number }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "updated"; mark: TraceMark; deviceId: string | null };

async function runTraceUpdate(params: {
  mode: "message" | "signature";
  targetId?: string;
  value: string;
  cookieDeviceId: string | null;
  keyHash: string;
  ipHash: string;
}): Promise<EditTraceResult> {
  await ensureV1Purged();

  const redis = getTraceRedis();
  const updatedAt = new Date().toISOString();
  const rateKey = `${V2_NAMESPACE}:rate:edit:${params.ipHash}`;

  const result = await redis.eval<string[], EditScriptResult>(
    editScript,
    [V2_RECORDS_KEY, V2_BY_DEVICE_KEY, V2_BY_KEY_KEY, rateKey],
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

  const mark: TraceMark = {
    id: String(result[1]),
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
  return runTraceUpdate({
    mode: "message",
    targetId: params.targetId,
    value: params.message,
    cookieDeviceId: params.cookieDeviceId,
    keyHash: params.keyHash,
    ipHash: params.ipHash,
  });
}

export async function updateTraceSignature(params: {
  targetId: string;
  signature: string | null;
  cookieDeviceId: string | null;
  keyHash: string;
  ipHash: string;
}): Promise<EditTraceResult> {
  return runTraceUpdate({
    mode: "signature",
    targetId: params.targetId,
    value: params.signature ?? "",
    cookieDeviceId: params.cookieDeviceId,
    keyHash: params.keyHash,
    ipHash: params.ipHash,
  });
}
