import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { command, db } from "./isolated-redis.mjs";
import { deleteNote } from "../scripts/delete-note.mjs";

const { GET, POST, PUT, DELETE } = await import("../src/app/api/traces/route.ts");
const { POST: view } = await import("../src/app/api/analytics/pageview/route.ts");
const { POST: beat } = await import("../src/app/api/analytics/heartbeat/route.ts");
const { GET: stats } = await import("../src/app/api/analytics/stats/route.ts");
const { issueChallenge } = await import("../src/lib/deviceAuth.ts");
const namespace = "leave-a-trace:v2:";
const ip = "192.0.2.25";
const origin = "https://example.test";
const hash = text => createHash("sha256").update(text).digest("hex");
beforeEach(() => command("FLUSHDB")); // private test socket only

function device() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const { crv, kty, x, y } = publicKey.export({ format: "jwk" });
  const pubKeyJwk = { crv, kty, x, y };
  const keyFingerprint = hash(JSON.stringify(pubKeyJwk));
  const hardwareHash = hash("shared hardware");
  const coreHardwareHash = hash("shared core");
  return {
    keyFingerprint,
    proof(challenge, { id, message = "", signature = "" }) {
      const timestamp = Date.now();
      const text = [id ? "sign" : "create", challenge, timestamp, hardwareHash,
        coreHardwareHash, id ?? "", hash(message), hash(signature)].join("|");
      return { pubKeyJwk, keyFingerprint, hardwareHash, coreHardwareHash, timestamp,
        signature: sign("sha256", Buffer.from(text), {
          key: privateKey, dsaEncoding: "ieee-p1363",
        }).toString("base64url"),
      };
    },
  };
}

async function call(handler, data, headers = {}, query = "") {
  const method = handler === PUT ? "PUT" : data === undefined ? "GET" : "POST";
  const response = await handler(new Request(origin + "/" + query, {
    method, headers: { origin, "content-type": "application/json", "x-vercel-forwarded-for": ip, ...headers },
    body: JSON.stringify(data),
  }));
  return { ...await response.json(), status: response.status, headers: response.headers };
}
function submit(key, challenge, fields, headers) {
  return call(fields.id ? PUT : POST, { ...fields, challenge, device: key.proof(challenge, fields) }, headers);
}
async function create(key, message = "Hello 🐾") {
  const { challenge } = await call(GET);
  const result = await submit(key, challenge, { shape: "round", message });
  assert.equal(result.status, 201);
  return result;
}

test("post plain text, recover by key and add the one permitted signature", async () => {
  const key = device();
  const message = "<b>Hello</b> 🎡";
  const { mark } = await create(key, message);
  const { ownMarkId, challenge } = await call(GET, undefined, { "x-device-key": key.keyFingerprint });
  assert.equal(ownMarkId, mark.id);
  const fields = { id: mark.id, signature: "哲" };
  const signed = await submit(key, challenge, fields);
  assert.equal(signed.status, 200);
  const { marks } = await call(GET);
  assert.equal(marks[0].message, message);
  assert.equal(marks[0].signature, "哲");
  assert.equal("ownerKeyHash" in marks[0], false);
  assert.equal((await submit(key, signed.challenge, { ...fields, signature: "new" })).status, 403);
  assert.equal((await call(PUT, { ...fields, message: "replace" })).code, "COMMENTS_IMMUTABLE");
  const duplicate = await submit(key, (await call(GET)).challenge, { shape: "round", message });
  assert.equal(duplicate.status, 409);
});

test("a public ID and even a copied cookie cannot authorize a different signing key", async () => {
  const owner = device();
  const { mark, headers } = await create(owner);
  const cookie = headers.get("set-cookie").split(";")[0];
  const { challenge, ownMarkId } = await call(GET, undefined, { cookie });
  assert.equal(ownMarkId, mark.id);
  const result = await submit(device(), challenge, { id: mark.id, signature: "another" }, { cookie });
  assert.equal(result.status, 403);
  assert.match(result.error, /own note/);
  assert.equal((await call(GET)).marks[0].signature, undefined);
});

test("single use for both actions, including simultaneous duplicate submissions", async () => {
  const key = device();
  const { challenge } = await call(GET);
  const fields = { message: "one", shape: "round" };
  const pair = await Promise.all([submit(key, challenge, fields), submit(key, challenge, fields)]);
  assert.deepEqual(pair.map(r => r.status).sort(), [201, 403]);
  assert.match(pair.find(r => r.status === 403).error, /already used/);
  const result = pair.find(r => r.status === 201);
  const edit = { id: result.mark.id, signature: "yes" };
  assert.equal((await submit(key, result.challenge, edit)).status, 200);
  assert.match((await submit(key, result.challenge, edit)).error, /already used/);
  assert.ok(command("TTL", namespace + "chal:" + challenge.split(".")[1]) >= 600);
});

test("a fresh proof cannot reuse an expired, other-action or other-note token", async t => {
  const key = device();
  const { mark, challenge } = await create(key);
  const edit = { id: mark.id, signature: "yes" };
  const old = Date.now() - 600_000;
  const clock = t.mock.method(Date, "now", () => old);
  const expired = issueChallenge(mark.id);
  clock.mock.restore();
  assert.match((await submit(key, expired, edit)).error, /expired/);
  for (const result of [
    await submit(key, (await call(GET)).challenge, edit),
    await submit(key, challenge, { ...edit, id: "b".repeat(32) }),
    await submit(key, challenge, { shape: "round", message: "new" }),
  ]) {
    assert.equal(result.status, 403, result.error);
    assert.match(result.error, /Invalid security challenge/);
  }
});

test("streamed byte caps, field types and UI character boundaries", async () => {
  const fields = { shape: "round", message: "a" };
  for (const handler of [POST, PUT]) {
    assert.equal((await call(handler, { message: "😀".repeat(2050) })).status, 413);
  }
  for (const change of [{ message: 1 }, { message: "😀".repeat(181) }, { signature: null },
    { signature: "x".repeat(41) }, { shape: ["round"] }]) {
    assert.equal((await call(POST, { ...fields, ...change })).status, 400);
  }
  for (const signature of [1, null, "😀".repeat(21), "x".repeat(41)]) {
    assert.equal((await call(PUT, { id: "abc123", signature })).status, 400);
  }
  const key = device();
  const { mark, challenge } = await create(key, "😀".repeat(180));
  assert.equal((await submit(key, challenge, { id: mark.id, signature: "😀".repeat(20) })).status, 200);
});

test("new device keys share an expiring network budget, other networks stay independent", async () => {
  await create(device());
  const [key] = command("KEYS", "rl:traces-create:*");
  assert.match(key, /^rl:traces-create:[a-f0-9]{64}$/);
  assert.ok(command("TTL", key) > 0);
  assert.equal(command("EXISTS", namespace + "by-hwip"), 0);
  command("SET", key, "60", "KEEPTTL");
  const other = device();
  const { challenge } = await call(GET);
  const fields = { message: "other", shape: "round" };
  const limited = await submit(other, challenge, fields, { "x-forwarded-for": "192.0.2.88" });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await submit(other, challenge, fields, { "x-vercel-forwarded-for": "192.0.2.88" })).status, 201);
});

test("unknown analytics paths and invalid session IDs cannot create any keys", async () => {
  for (const handler of [view, beat]) {
    for (const path of ["/unlisted", "/designs/unknown", "/?other", ["/"]]) {
      assert.equal((await call(handler, { path, sessionId: randomUUID() })).status, 400);
    }
    for (const sessionId of [1, "arbitrary", randomUUID() + "suffix", null]) {
      assert.equal((await call(handler, { path: "/", sessionId })).status, 400);
    }
  }
  assert.equal((await call(stats, undefined, {}, "?path=/wrong")).status, 400);
  assert.equal((await call(stats, undefined, {}, "?path=/&path=/contact")).status, 400);
  assert.equal(command("DBSIZE"), 0);
});

test("valid visits, expiring sessions, several tabs and the heartbeat limit", async () => {
  const sessionId = randomUUID();
  for (const path of ["/", "/experience", "/contact", "/designs/arx"]) {
    assert.equal((await call(view, { sessionId, path, isNewSession: false })).ok, true);
  }
  const payload = { sessionId, path: "/contact" };
  for (let i = 0; i < 18; i++) assert.equal((await call(beat, payload)).ok, true);
  const ttl = command("TTL", "session:" + sessionId);
  assert.ok(ttl > 0 && ttl <= 60);
  const result = await call(stats, undefined, {}, "?path=/contact");
  assert.deepEqual([result.online, result.totalViews, result.currentPageViews], [1, 4, 1]);
  const [key] = command("KEYS", "rl:analytics-hb:*");
  command("SET", key, "359", "KEEPTTL");
  assert.equal((await call(beat, payload)).status, 200);
  assert.equal((await call(beat, payload)).status, 429);
});

test("Redis failure degrades analytics and fails closed for note writes", async t => {
  t.mock.method(db, "eval", async () => { throw new Error("offline"); });
  for (const handler of [view, beat, stats]) {
    const result = await call(handler, handler === stats ? undefined : { sessionId: randomUUID(), path: "/" });
    assert.equal(result.status, 200);
    assert.equal(result.error, true);
  }
  assert.equal((await call(POST, { shape: "round", message: "no write" })).status, 503);
});

test("local deletion removes only the selected note and its index entries", async () => {
  const owner = device();
  const { mark, challenge } = await create(owner);
  await submit(owner, challenge, { id: mark.id, signature: "yes" });
  const other = await create(device());
  await call(GET, undefined, {}, "?view=signatures");
  command("HSET", namespace + "by-hwip", "old", mark.id, "keep", other.mark.id);
  assert.equal((await DELETE()).status, 405);
  assert.equal(await deleteNote(db, mark.id), 1);
  assert.equal(await deleteNote(db, mark.id), 0);
  for (const index of ["records", "by-device", "by-key", "by-slug", "by-hwip"]) {
    assert.deepEqual(command("HVALS", namespace + index).map(v => index === "records" ? JSON.parse(v).message : v),
      [index === "records" ? other.mark.message : other.mark.id]);
  }
  assert.equal(command("ZCARD", namespace + "signed-order"), 0);
  assert.deepEqual(command("ZRANGE", namespace + "order", 0, -1), [other.mark.id]);
  assert.equal((await call(GET, undefined, {}, "?note=" + mark.slug)).sharedNoteMissing, true);
});

test("an existing v2 note remains discoverable and signable without rewriting legacy data", async () => {
  const owner = device();
  const { computeKeyHash } = await import("../src/lib/deviceAuth.ts");
  const id = "0123456789abcdef0123456789abcdef";
  const record = {
    shape: "round", slug: "quiet-wood", message: "existing note",
    createdAt: "2026-01-02T03:04:05.000Z", ownerDeviceId: "a".repeat(32),
    ownerKeyHash: computeKeyHash(owner.keyFingerprint),
  };
  command("HSET", namespace + "records", id, JSON.stringify(record));
  command("ZADD", namespace + "order", 1, id);
  command("HSET", namespace + "by-key", record.ownerKeyHash, id);
  command("HSET", namespace + "by-slug", record.slug, id);
  command("HSET", namespace + "by-hwip", "legacy", id);
  command("SET", "leave-a-trace:v1:order", "legacy");
  const original = await call(GET, undefined, { "x-device-key": owner.keyFingerprint }, "?note=quiet-wood");
  assert.equal(original.sharedMark.id, id);
  assert.equal(original.ownMarkId, id);
  assert.equal(command("HGET", namespace + "records", id), JSON.stringify(record));
  const result = await submit(owner, original.challenge, { id, signature: "Hank" });
  assert.equal(result.status, 200);
  assert.equal(result.mark.createdAt, record.createdAt);
  assert.equal(result.mark.message, record.message);
  assert.equal(command("HGET", namespace + "by-hwip", "legacy"), id);
  assert.equal(command("GET", "leave-a-trace:v1:order"), "legacy");
});

test("bad proofs count against the signing limit without consuming the owner's token", async () => {
  const key = device();
  const { mark, challenge } = await create(key);
  const edit = { id: mark.id, signature: "Hank" };
  const proof = key.proof(challenge, edit);
  const tampered = await call(PUT, { ...edit, signature: "changed", challenge, device: proof });
  assert.equal(tampered.status, 403);
  assert.match(tampered.error, /verification failed/);
  const [bucket] = command("KEYS", "rl:traces-sign:*");
  assert.equal(command("GET", bucket), "1");
  command("SET", bucket, "120", "KEEPTTL");
  assert.equal((await submit(key, challenge, edit)).status, 429);
  assert.equal((await submit(key, challenge, edit, { "x-vercel-forwarded-for": "192.0.2.90" })).status, 200);
});
