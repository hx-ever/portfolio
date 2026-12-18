"use client";

export interface DeviceProofPayload {
  pubKeyJwk: JsonWebKey;
  keyFingerprint: string;
  hardwareHash: string;
  coreHardwareHash: string;
  signature: string; // base64url IEEE P1363 ECDSA P-256 signature
  timestamp: number;
}

export interface DeviceIdentitySummary {
  keyFingerprint: string;
  hardwareHash: string;
  coreHardwareHash: string;
}

const VAULT_DB_NAME = "hxever-device-vault";
const VAULT_DB_VERSION = 1;
const VAULT_STORE_NAME = "keys";
const VAULT_KEY_NAME = "primary";

interface KeyState {
  privateKey: CryptoKey;
  pubKeyJwk: JsonWebKey;
  keyFingerprint: string;
}

interface HardwareEntropy {
  hardwareHash: string;
  coreHardwareHash: string;
}

let cachedKeyStatePromise: Promise<KeyState> | null = null;
let cachedHardwarePromise: Promise<HardwareEntropy> | null = null;

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis === "undefined" || !globalThis.crypto?.subtle) {
    throw new Error("Web Crypto API is unavailable in this browser context.");
  }
  return globalThis.crypto.subtle;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const subtle = getSubtleCrypto();
  let buf: ArrayBuffer;
  if (typeof input === "string") {
    const encoded = new TextEncoder().encode(input);
    buf = encoded.buffer.slice(
      encoded.byteOffset,
      encoded.byteOffset + encoded.byteLength,
    );
  } else {
    buf = new Uint8Array(input).buffer;
  }
  const digest = await subtle.digest("SHA-256", buf);
  return bytesToHex(new Uint8Array(digest));
}

function canonicalJwk(jwk: JsonWebKey): {
  publicJwk: JsonWebKey;
  canonicalJson: string;
} {
  if (
    jwk.kty !== "EC" ||
    jwk.crv !== "P-256" ||
    typeof jwk.x !== "string" ||
    typeof jwk.y !== "string"
  ) {
    throw new Error("Exported public key is not a valid P-256 JWK.");
  }
  const publicJwk: JsonWebKey = {
    kty: jwk.kty,
    crv: jwk.crv,
    x: jwk.x,
    y: jwk.y,
  };
  const canonicalJson = JSON.stringify({
    crv: publicJwk.crv,
    kty: publicJwk.kty,
    x: publicJwk.x,
    y: publicJwk.y,
  });
  return { publicJwk, canonicalJson };
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("IndexedDB open timed out"));
      }
    }, 2000);

    try {
      const request = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(request.result);
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(request.error ?? new Error("IndexedDB open failed"));
        }
      };
      request.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error("IndexedDB open blocked"));
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    }
  });
}

function isValidKeyPair(value: unknown): value is CryptoKeyPair {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<CryptoKeyPair>;
  return (
    typeof CryptoKey !== "undefined" &&
    candidate.privateKey instanceof CryptoKey &&
    candidate.publicKey instanceof CryptoKey &&
    candidate.privateKey.type === "private" &&
    candidate.publicKey.type === "public"
  );
}

async function readKeyPairFromVault(): Promise<CryptoKeyPair | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openVaultDb();
    return await new Promise<CryptoKeyPair | null>((resolve, reject) => {
      const tx = db!.transaction(VAULT_STORE_NAME, "readonly");
      const req = tx.objectStore(VAULT_STORE_NAME).get(VAULT_KEY_NAME);
      req.onsuccess = () => {
        resolve(isValidKeyPair(req.result) ? req.result : null);
      };
      req.onerror = () => reject(req.error ?? new Error("Vault read failed"));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function writeKeyPairToVault(pair: CryptoKeyPair): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(VAULT_STORE_NAME, "readwrite");
      tx.objectStore(VAULT_STORE_NAME).put(pair, VAULT_KEY_NAME);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Vault write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("Vault write aborted"));
    });
  } catch {
    // Gracefully fall back to in-memory keypair (e.g. private browsing / blocked IDB)
  } finally {
    db?.close();
  }
}

/**
 * Layer A — Hardware-Bound Non-Extractable ECDSA P-256 Key.
 */
async function loadOrCreateKeyState(): Promise<KeyState> {
  const subtle = getSubtleCrypto();
  let pair = await readKeyPairFromVault();

  if (!pair) {
    pair = await subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // privateKey is non-extractable
      ["sign", "verify"],
    );
    await writeKeyPairToVault(pair);
  }

  const exported = await subtle.exportKey("jwk", pair.publicKey);
  const { publicJwk, canonicalJson } = canonicalJwk(exported);
  const keyFingerprint = await sha256Hex(canonicalJson);

  return {
    privateKey: pair.privateKey,
    pubKeyJwk: publicJwk,
    keyFingerprint,
  };
}

function getKeyState(): Promise<KeyState> {
  if (!cachedKeyStatePromise) {
    cachedKeyStatePromise = loadOrCreateKeyState().catch((err) => {
      cachedKeyStatePromise = null;
      throw err;
    });
  }
  return cachedKeyStatePromise;
}

/**
 * Domain 1 — GPU / WebGL Shader Micro-Render (32×32 framebuffer).
 */
async function collectGpuDomain(): Promise<string> {
  try {
    if (typeof document === "undefined") {
      return await sha256Hex("gpu:ssr");
    }
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const gl = (canvas.getContext("webgl", {
      antialias: false,
      preserveDrawingBuffer: true,
    }) ??
      canvas.getContext("experimental-webgl", {
        antialias: false,
        preserveDrawingBuffer: true,
      })) as WebGLRenderingContext | null;

    if (!gl) {
      return await sha256Hex("gpu:no-webgl");
    }

    try {
      const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = debugExt
        ? String(gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL) ?? "")
        : String(gl.getParameter(gl.VENDOR) ?? "");
      const renderer = debugExt
        ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? "")
        : String(gl.getParameter(gl.RENDERER) ?? "");
      const maxTex = String(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0);
      const maxAttribs = String(gl.getParameter(gl.MAX_VERTEX_ATTRIBS) ?? 0);
      const maxUnits = String(
        gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) ?? 0,
      );

      const vsSource = `
        attribute vec2 a_pos;
        varying vec2 v_uv;
        void main() {
          v_uv = a_pos * 0.5 + 0.5;
          gl_Position = vec4(a_pos, 0.0, 1.0);
        }
      `;
      const fsSource = `
        precision mediump float;
        varying vec2 v_uv;
        void main() {
          float r = 0.5 + 0.5 * sin(v_uv.x * 12.9898 + v_uv.y * 78.233);
          float g = smoothstep(0.1, 0.9, v_uv.x * 0.7 + v_uv.y * 0.3);
          float b = fract(sin(dot(v_uv, vec2(17.13, 31.7))) * 437.585);
          gl_FragColor = vec4(r, g, b, 1.0);
        }
      `;

      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      const program = gl.createProgram();
      const buffer = gl.createBuffer();
      const pixels = new Uint8Array(32 * 32 * 4);

      if (vs && fs && program && buffer) {
        gl.shaderSource(vs, vsSource);
        gl.compileShader(vs);
        gl.shaderSource(fs, fsSource);
        gl.compileShader(fs);
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.useProgram(program);

        const verts = new Float32Array([
          -0.9, -0.85,
           0.95, -0.75,
          -0.1,  0.92,
        ]);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

        const loc = gl.getAttribLocation(program, "a_pos");
        if (loc >= 0) {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        }

        gl.viewport(0, 0, 32, 32);
        gl.clearColor(0.11, 0.22, 0.33, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.finish();
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }

      const metaBytes = new TextEncoder().encode(
        `gpu|${vendor}|${renderer}|${maxTex}|${maxAttribs}|${maxUnits}|`,
      );
      const combined = new Uint8Array(metaBytes.length + pixels.length);
      combined.set(metaBytes, 0);
      combined.set(pixels, metaBytes.length);
      return await sha256Hex(combined);
    } finally {
      // Immediately free the temporary WebGL context so Three.js scenes keep full budget.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    return await sha256Hex("gpu:fallback");
  }
}

/**
 * Domain 2 — Audio DSP Silicon Fingerprint via OfflineAudioContext(1, 2048, 44100).
 */
async function collectAudioDomain(): Promise<string> {
  try {
    if (typeof window === "undefined") {
      return await sha256Hex("audio:ssr");
    }
    const OfflineCtx =
      window.OfflineAudioContext ??
      (window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;

    if (!OfflineCtx) {
      return await sha256Hex("audio:unsupported");
    }

    const ctx = new OfflineCtx(1, 2048, 44100);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(10000, 0);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-50, 0);
    compressor.knee.setValueAtTime(40, 0);
    compressor.ratio.setValueAtTime(12, 0);
    compressor.attack.setValueAtTime(0, 0);
    compressor.release.setValueAtTime(0.25, 0);

    osc.connect(compressor);
    compressor.connect(ctx.destination);
    osc.start(0);

    const rendered = await Promise.race<AudioBuffer>([
      ctx.startRendering(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Audio render timeout")), 1500),
      ),
    ]);

    const channel = rendered.getChannelData(0);
    const tail = channel.subarray(1024, 2048);
    const tailBytes = new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength);
    return await sha256Hex(tailBytes);
  } catch {
    return await sha256Hex("audio:fallback");
  }
}

/**
 * Domain 3 — Canvas Subpixel / Font / Gradient Rasterization (180×40).
 */
async function collectCanvasDomain(): Promise<string> {
  try {
    if (typeof document === "undefined") {
      return await sha256Hex("canvas:ssr");
    }
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return await sha256Hex("canvas:unsupported");
    }

    const grad = ctx.createLinearGradient(0, 0, 180, 40);
    grad.addColorStop(0, "#102030");
    grad.addColorStop(0.5, "#784c9e");
    grad.addColorStop(1, "#e2a458");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 180, 40);

    ctx.beginPath();
    ctx.moveTo(6, 32);
    ctx.bezierCurveTo(45, 4, 120, 38, 174, 8);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.textBaseline = "alphabetic";
    ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = "rgba(250, 248, 240, 0.92)";
    ctx.fillText("HxStudio·αβγ", 10, 26);

    ctx.font = "11px monospace";
    ctx.fillStyle = "rgba(30, 210, 180, 0.65)";
    ctx.fillText("HxStudio·αβγ", 12, 28);

    const imageData = ctx.getImageData(0, 0, 180, 40).data;
    return await sha256Hex(
      new Uint8Array(imageData.buffer, imageData.byteOffset, imageData.byteLength),
    );
  } catch {
    return await sha256Hex("canvas:fallback");
  }
}

/**
 * Domain 4 — Hardware Topology (orientation-invariant screen, CPU/memory/touch/DPR).
 */
async function collectTopologyDomain(): Promise<string> {
  try {
    const nav = typeof navigator !== "undefined" ? navigator : null;
    const scr = typeof screen !== "undefined" ? screen : null;
    const win = typeof window !== "undefined" ? window : null;

    const cores = nav?.hardwareConcurrency ?? 0;
    const memory =
      (nav as (Navigator & { deviceMemory?: number }) | null)?.deviceMemory ?? 0;
    const touch = nav?.maxTouchPoints ?? 0;
    const sw = scr?.width ?? 0;
    const sh = scr?.height ?? 0;
    const maxDim = Math.max(sw, sh);
    const minDim = Math.min(sw, sh);
    const colorDepth = scr?.colorDepth ?? 0;
    const dpr = Math.round((win?.devicePixelRatio ?? 1) * 100) / 100;

    return await sha256Hex(
      `topo|${cores}|${memory}|${touch}|${maxDim}x${minDim}|${colorDepth}|${dpr}`,
    );
  } catch {
    return await sha256Hex("topo:fallback");
  }
}

/**
 * Domain 5 — Locale / Platform Profile.
 */
async function collectLocaleDomain(): Promise<{
  localeDomain: string;
  timeZone: string;
}> {
  let timeZone = "UTC";
  let platform = "";
  let language = "";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    timeZone = "UTC";
  }
  try {
    if (typeof navigator !== "undefined") {
      platform = navigator.platform || "";
      language = navigator.language || "";
    }
  } catch {
    // ignore
  }

  const localeDomain = await sha256Hex(`locale|${timeZone}|${platform}|${language}`);
  return { localeDomain, timeZone };
}

/**
 * Layer B — 5-Domain Deterministic Hardware Entropy (cached for page lifetime).
 */
async function computeHardwareEntropy(): Promise<HardwareEntropy> {
  const [gpuDomain, audioDomain, canvasDomain, topologyCore, locale] =
    await Promise.all([
      collectGpuDomain(),
      collectAudioDomain(),
      collectCanvasDomain(),
      collectTopologyDomain(),
      collectLocaleDomain(),
    ]);

  const [hardwareHash, coreHardwareHash] = await Promise.all([
    sha256Hex(
      `${gpuDomain}|${audioDomain}|${canvasDomain}|${topologyCore}|${locale.localeDomain}`,
    ),
    sha256Hex(`${gpuDomain}|${audioDomain}|${topologyCore}|${locale.timeZone}`),
  ]);

  return { hardwareHash, coreHardwareHash };
}

function getHardwareEntropy(): Promise<HardwareEntropy> {
  if (!cachedHardwarePromise) {
    cachedHardwarePromise = computeHardwareEntropy().catch((err) => {
      cachedHardwarePromise = null;
      throw err;
    });
  }
  return cachedHardwarePromise;
}

export async function getDeviceSummary(): Promise<DeviceIdentitySummary> {
  const [keyState, hw] = await Promise.all([
    getKeyState(),
    getHardwareEntropy(),
  ]);
  return {
    keyFingerprint: keyState.keyFingerprint,
    hardwareHash: hw.hardwareHash,
    coreHardwareHash: hw.coreHardwareHash,
  };
}

export async function signTraceRequest(params: {
  action: "create" | "sign";
  challenge: string;
  message: string;
  signature?: string;
  targetId?: string;
}): Promise<DeviceProofPayload> {
  if (params.action !== "create" && params.action !== "sign") {
    throw new Error("Invalid device proof action.");
  }

  const subtle = getSubtleCrypto();
  const [keyState, hw, msgHash, sigHash] = await Promise.all([
    getKeyState(),
    getHardwareEntropy(),
    sha256Hex(params.message),
    sha256Hex(params.signature ?? ""),
  ]);

  const timestamp = Date.now();
  const canonical = `${params.action}|${params.challenge}|${timestamp}|${hw.hardwareHash}|${hw.coreHardwareHash}|${params.targetId ?? ""}|${msgHash}|${sigHash}`;
  const payloadBytes = new TextEncoder().encode(canonical);

  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyState.privateKey,
    payloadBytes,
  );

  return {
    pubKeyJwk: keyState.pubKeyJwk,
    keyFingerprint: keyState.keyFingerprint,
    hardwareHash: hw.hardwareHash,
    coreHardwareHash: hw.coreHardwareHash,
    signature: bytesToBase64Url(new Uint8Array(signatureBuffer)),
    timestamp,
  };
}
