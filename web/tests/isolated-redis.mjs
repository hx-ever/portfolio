import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { after } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { Redis } from "@upstash/redis";

// No env file, inherited Redis settings or TCP connections, even if the
// developer normally has a production database configured.
for (const key of Object.keys(process.env)) {
  if (/^(KV_|UPSTASH_|REDIS_)/.test(key)) delete process.env[key];
}
process.env.UPSTASH_REDIS_REST_URL = "http://127.0.0.1:1";
process.env.UPSTASH_REDIS_REST_TOKEN = randomUUID();
process.env.DEVICE_IDENTITY_SECRET = randomUUID();
process.env.VERCEL = "1";

const dir = mkdtempSync(join(tmpdir(), "hx-"));
const socket = join(dir, "test.sock");
const env = { PATH: process.env.PATH };
const server = spawn("redis-server", [
  "--port", "0", "--unixsocket", socket, "--unixsocketperm", "700",
  "--dir", dir, "--save", "", "--appendonly", "no",
], { env, stdio: "ignore" });
let startupError;
server.once("error", error => { startupError = error; });
const closed = new Promise(resolve => server.once("close", resolve));
async function cleanup() {
  server.kill();
  await closed;
  rmSync(dir, { recursive: true, force: true });
}
for (let i = 0; i < 200 && !existsSync(socket) && !startupError && server.exitCode === null; i++) {
  await pause(25);
}
if (!existsSync(socket)) {
  await cleanup();
  throw new Error("Could not start private Redis. Install redis-server and redis-cli 7+.", { cause: startupError });
}
after(cleanup);

export function command(...args) {
  const result = execFileSync("redis-cli", ["-s", socket, "--json", ...args.map(String)], {
    encoding: "utf8", env,
  });
  return JSON.parse(result);
}

// Adapt only the transport. The handlers run their production Lua scripts.
export const db = {
  async eval(script, keys, args) { return command("EVAL", script, keys.length, ...keys, ...args); },
  async get(key) { return command("GET", key); },
  async set(key, value, { nx, ex }) {
    return command("SET", key, value, ...(nx ? ["NX"] : []), "EX", ex);
  },
  async incr(key) { return command("INCR", key); },
  async scan(cursor, { match, count }) {
    return command("SCAN", cursor, "MATCH", match, "COUNT", count);
  },
  async hscan(key, cursor, { count }) {
    return command("HSCAN", key, cursor, "COUNT", count);
  },
};
Redis.fromEnv = () => db;

// Resolve the same aliases as Next while using Node's built-in TS support.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript,export {}" };
    if (specifier.startsWith("@/")) {
      return next(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    }
    if (context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !specifier.endsWith(".ts")) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
});
