import "server-only";

import { createPublicKey, randomBytes, verify } from "node:crypto";
import { getRedis } from "@/lib/redis";
import {
  hmacHex,
  sha256Hex,
  timingSafeEqualStrings,
} from "@/lib/apiSecurity";

const CHALLENGE_TTL_SECONDS = 600; // 10 minutes
const CHALLENGE_TTL_MS = CHALLENGE_TTL_SECONDS * 1000;
const CLOCK_SKEW_MS = 300_000; // ±5 minutes
const COOKIE_MAX_AGE_SECONDS = 31_536_000; // 1 year

const HEX_64_RE = /^[0-9a-f]{64}$/;
const HEX_32_RE = /^[0-9a-f]{32}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const DECIMAL_TS_RE = /^\d{10,16}$/;
const NONCE_RE = /^[A-Za-z0-9_-]{16,48}$/;

export function getDeviceCookieName(): string {
  return process.env.VERCEL === "1" ? "__Host-hx_dev" : "hx_dev";
}

export function mintDeviceId(): string {
  return randomBytes(16).toString("hex");
}

export function buildDeviceCookieHeader(deviceId: string): string {
  const issuedAt = String(Date.now());
  const sig = hmacHex("device-cookie", `${deviceId}.${issuedAt}`);
  const token = `dev.${deviceId}.${issuedAt}.${sig}`;
  const name = getDeviceCookieName();
  const secure = process.env.VERCEL === "1" ? "; Secure" : "";
  return `${name}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}${secure}`;
}

function parseCookieHeader(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key && !cookies.has(key)) {
      cookies.set(key, val);
    }
  }
  return cookies;
}

/**
 * Read and cryptographically verify the signed `HttpOnly` device cookie.
 */
export function readDeviceIdFromRequest(request: Request): string | null {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const raw = cookies.get(getDeviceCookieName());
  if (!raw) return null;

  const parts = raw.split(".");
  if (parts.length !== 4) return null;

  const [prefix, deviceId, issuedAt, sig] = parts;
  if (
    prefix !== "dev" ||
    !HEX_32_RE.test(deviceId) ||
    !DECIMAL_TS_RE.test(issuedAt) ||
    !HEX_64_RE.test(sig)
  ) {
    return null;
  }

  const age = Date.now() - Number(issuedAt);
  if (age < -CLOCK_SKEW_MS || age >= COOKIE_MAX_AGE_SECONDS * 1000) return null;

  const expectedSig = hmacHex("device-cookie", `${deviceId}.${issuedAt}`);
  if (!timingSafeEqualStrings(sig, expectedSig)) {
    return null;
  }

  return deviceId;
}

/**
 * Hash an optional `X-Device-Key` header (64-char hex public-key fingerprint)
 * for read-only own-note discovery on GET requests.
 */
export function readHeaderKeyHash(request: Request): string | null {
  const raw = request.headers.get("x-device-key")?.trim().toLowerCase();
  if (!raw || !HEX_64_RE.test(raw)) return null;
  return hmacHex("key", raw);
}

export function computeKeyHash(keyFingerprint: string): string {
  return hmacHex("key", keyFingerprint);
}

// The client treats the token as opaque. A create token has no target;
// a sign token authorizes exactly one operation on the specified note.
// Possession of a token alone never establishes ownership.
function challengeMac(ts: string, nonce: string, target: string | null) {
  const scope = target === null ? "create" : `sign:${target}`;
  return hmacHex("trace-challenge", `${scope}|${ts}.${nonce}`);
}

export function issueChallenge(target: string | null): string {
  const ts = String(Date.now());
  const nonce = randomBytes(16).toString("base64url");
  const sig = challengeMac(ts, nonce, target);
  return `${ts}.${nonce}.${sig}`;
}

type ChallengeValidation =
  | { ok: true; nonce: string }
  | { ok: false; error: string };

function validateChallengeToken(challenge: unknown, target: string | null): ChallengeValidation {
  if (typeof challenge !== "string") {
    return { ok: false, error: "Missing security challenge." };
  }

  const parts = challenge.split(".");
  if (parts.length !== 3) {
    return { ok: false, error: "Invalid security challenge." };
  }

  const [tsStr, nonce, sig] = parts;
  if (
    !DECIMAL_TS_RE.test(tsStr) ||
    !NONCE_RE.test(nonce) ||
    !HEX_64_RE.test(sig)
  ) {
    return { ok: false, error: "Invalid security challenge." };
  }

  const ts = Number(tsStr);
  const age = Date.now() - ts;
  if (!Number.isFinite(ts) || age < -30_000 || age >= CHALLENGE_TTL_MS) {
    return { ok: false, error: "Security challenge expired. Please try again." };
  }

  const expectedSig = challengeMac(tsStr, nonce, target);
  if (!timingSafeEqualStrings(sig, expectedSig)) {
    return { ok: false, error: "Invalid security challenge." };
  }

  return { ok: true, nonce };
}

export type VerifiedDeviceProof =
  | {
      ok: true;
      keyFingerprint: string;
      keyHash: string;
      hardwareHash: string;
      coreHardwareHash: string;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Verify a signed Layer A + B + C device proof and atomically consume its
 * one-time challenge nonce in Redis so replays are rejected.
 */
export async function verifyDeviceProof(params: {
  action: "create" | "sign";
  challenge: unknown;
  message: string;
  signature?: string;
  targetId?: string;
  device: unknown;
  namespace?: string;
}): Promise<VerifiedDeviceProof> {
  const {
    action,
    challenge,
    message,
    signature: traceSignature,
    targetId,
    device,
    namespace = "leave-a-trace:v2",
  } = params;

  if (action !== "create" && action !== "sign") {
    return { ok: false, error: "Invalid device proof action." };
  }

  if (action === "sign" ? !targetId : targetId !== undefined) {
    return { ok: false, error: "Invalid security challenge." };
  }
  const chalCheck = validateChallengeToken(challenge, targetId ?? null);
  if (!chalCheck.ok) {
    return chalCheck;
  }

  if (typeof device !== "object" || device === null || Array.isArray(device)) {
    return { ok: false, error: "Missing device proof." };
  }

  const {
    pubKeyJwk,
    keyFingerprint,
    hardwareHash,
    coreHardwareHash,
    signature,
    timestamp,
  } = device as Record<string, unknown>;

  if (
    typeof timestamp !== "number" ||
    !Number.isFinite(timestamp) ||
    !Number.isInteger(timestamp) ||
    Math.abs(Date.now() - timestamp) > CLOCK_SKEW_MS
  ) {
    return { ok: false, error: "Device signature timestamp out of range." };
  }

  if (
    typeof hardwareHash !== "string" ||
    !HEX_64_RE.test(hardwareHash) ||
    typeof coreHardwareHash !== "string" ||
    !HEX_64_RE.test(coreHardwareHash)
  ) {
    return { ok: false, error: "Invalid device hardware attestation." };
  }

  if (typeof keyFingerprint !== "string" || !HEX_64_RE.test(keyFingerprint)) {
    return { ok: false, error: "Invalid device key fingerprint." };
  }

  if (
    typeof pubKeyJwk !== "object" ||
    pubKeyJwk === null ||
    Array.isArray(pubKeyJwk)
  ) {
    return { ok: false, error: "Invalid device public key." };
  }

  const jwk = pubKeyJwk as Record<string, unknown>;
  if (
    jwk.kty !== "EC" ||
    jwk.crv !== "P-256" ||
    typeof jwk.x !== "string" ||
    typeof jwk.y !== "string" ||
    !BASE64URL_RE.test(jwk.x) ||
    !BASE64URL_RE.test(jwk.y)
  ) {
    return { ok: false, error: "Unsupported device public key." };
  }

  const xBuf = Buffer.from(jwk.x, "base64url");
  const yBuf = Buffer.from(jwk.y, "base64url");
  if (xBuf.length !== 32 || yBuf.length !== 32 ||
      xBuf.toString("base64url") !== jwk.x || yBuf.toString("base64url") !== jwk.y) {
    return { ok: false, error: "Invalid P-256 public key coordinates." };
  }

  const canonicalJwk = JSON.stringify({
    crv: jwk.crv,
    kty: jwk.kty,
    x: jwk.x,
    y: jwk.y,
  });
  const computedFingerprint = sha256Hex(canonicalJwk);
  if (!timingSafeEqualStrings(computedFingerprint, keyFingerprint)) {
    return { ok: false, error: "Device key fingerprint mismatch." };
  }

  if (typeof signature !== "string" || !BASE64URL_RE.test(signature)) {
    return { ok: false, error: "Invalid device signature encoding." };
  }

  const sigBuf = Buffer.from(signature, "base64url");
  if (sigBuf.length !== 64) {
    return { ok: false, error: "Invalid ECDSA P-256 signature length." };
  }

  let publicKey;
  try {
    publicKey = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
      format: "jwk",
    });
  } catch {
    return { ok: false, error: "Invalid ECDSA P-256 public key." };
  }

  const msgHash = sha256Hex(message);
  const sigHash = sha256Hex(traceSignature ?? "");
  const canonical = `${action}|${challenge as string}|${timestamp}|${hardwareHash}|${coreHardwareHash}|${targetId ?? ""}|${msgHash}|${sigHash}`;

  let sigValid = false;
  try {
    sigValid = verify(
      "sha256",
      Buffer.from(canonical, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sigBuf,
    );
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return { ok: false, error: "Device signature verification failed." };
  }

  // Consume the one-time challenge atomically in Redis so replays fail.
  const redis = getRedis();
  const consumed = await redis.set(`${namespace}:chal:${chalCheck.nonce}`, "1", {
    nx: true,
    ex: CHALLENGE_TTL_SECONDS + 30, // also cover the accepted future clock skew
  });
  if (consumed !== "OK") {
    return { ok: false, error: "Security challenge already used. Please retry." };
  }

  return {
    ok: true,
    keyFingerprint,
    keyHash: computeKeyHash(keyFingerprint),
    hardwareHash,
    coreHardwareHash,
  };
}
