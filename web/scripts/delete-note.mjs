// Local-only moderation. Credentials must be supplied explicitly by the operator.
import { Redis } from "@upstash/redis";
import { pathToFileURL } from "node:url";

const prefix = "leave-a-trace:v2";
const keys = ["records", "order", "signed-order", "signed-offset",
  "by-device", "by-key", "by-slug", "by-hwip"].map(name => `${prefix}:${name}`);

// Recheck all reverse mappings in the same transaction. Adjust the backfill
// cursor only if the removed note was already in its processed prefix.
const remove = `
local id = ARGV[1]
local raw = redis.call("HGET", KEYS[1], id)
if not raw then return 0 end
local rec = cjson.decode(raw)
local rank = redis.call("ZRANK", KEYS[2], id)
local offset = tonumber(redis.call("GET", KEYS[4]) or "0")
if rank and rank < offset then redis.call("DECR", KEYS[4]) end
local function unlinkOwner(key, field)
  if type(field) == "string" and redis.call("HGET", key, field) == id then
    redis.call("HDEL", key, field)
  end
end
unlinkOwner(KEYS[5], rec.ownerDeviceId)
unlinkOwner(KEYS[6], rec.ownerKeyHash)
unlinkOwner(KEYS[7], rec.slug)
for i=2,#ARGV do unlinkOwner(KEYS[8], ARGV[i]) end
redis.call("ZREM", KEYS[2], id)
redis.call("ZREM", KEYS[3], id)
return redis.call("HDEL", KEYS[1], id)
`;

export async function deleteNote(redis, id) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("Invalid note ID");
  // Legacy hardware/IP entries lack a reverse pointer. Scan in batches
  // outside the atomic script so Redis need not block for the entire scan.
  let cursor = "0";
  const legacy = [];
  do {
    const [next, fields] = await redis.hscan(keys[7], cursor, { count: 200 });
    for (let i = 0; i < fields.length; i += 2) {
      if (fields[i + 1] === id) legacy.push(fields[i]);
    }
    cursor = String(next);
  } while (cursor !== "0");
  return redis.eval(remove, keys, [id, ...legacy]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, flag, ...extra] = process.argv.slice(2);
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || flag !== "--confirm" || extra.length) {
    console.error("Usage: npm run note:delete -- <note-id> --confirm");
    process.exitCode = 2;
  } else {
    try {
      const removed = await deleteNote(Redis.fromEnv(), id);
      console.log(removed ? "Note deleted." : "Note not found.");
      if (!removed) process.exitCode = 1;
    } catch {
      console.error("Deletion failed. Check the configured Redis connection and permissions.");
      process.exitCode = 1;
    }
  }
}
