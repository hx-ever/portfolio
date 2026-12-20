import {
  allowsSameOrigin,
  checkRateLimit,
  getClientIpHash,
  jsonNoStore,
  readBoundedJson,
  sanitizeMessage,
  sanitizeSignature,
} from "@/lib/apiSecurity";
import {
  buildDeviceCookieHeader,
  issueChallenge,
  mintDeviceId,
  readDeviceIdFromRequest,
  readHeaderKeyHash,
  verifyDeviceProof,
} from "@/lib/deviceAuth";
import { NOTE_SLUG_RE } from "@/lib/noteSlug";
import {
  createTrace,
  readTraces,
  signTraceOnce,
  type SignTraceOnceResult,
} from "@/lib/trace-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8192;
const MARK_ID_RE = /^[0-9a-fA-Z_-]{1,64}$/;

function errorResponse(
  message: string,
  status: number,
  extra?: Record<string, unknown>,
  headers?: Record<string, string>,
) {
  return jsonNoStore({ error: message, ...extra }, status, headers);
}

export async function GET(request: Request) {
  if (!allowsSameOrigin(request)) {
    return errorResponse("Requests must originate from this site.", 403);
  }

  const { searchParams } = new URL(request.url);
  const limits = searchParams.getAll("limit");
  if (
    limits.length > 1 ||
    (limits.length === 1 && !/^(?:[1-9]|1[0-2])$/.test(limits[0]))
  ) {
    return errorResponse("Use a single integer limit from 1 to 12.", 400);
  }
  const limit = limits.length ? Number(limits[0]) : 12;
  const includeSignatures = searchParams.get("view") === "signatures";

  const notes = searchParams.getAll("note");
  if (notes.length > 1) {
    return errorResponse("Use a single note identifier.", 400);
  }
  const rawNote = notes.length === 1 ? notes[0] : null;

  try {
    const ipHash = getClientIpHash(request);
    const rate = await checkRateLimit("traces-get", ipHash, 600, 60);
    if (!rate.allowed) {
      return errorResponse("Too many requests. Try again shortly.", 429, undefined, {
        "Retry-After": String(rate.retryAfter),
      });
    }

    const cookieDeviceId = readDeviceIdFromRequest(request);
    const headerKeyHash = readHeaderKeyHash(request);
    const trimmedNote = rawNote !== null ? rawNote.trim() : null;
    const sharedMarkId =
      trimmedNote !== null &&
      trimmedNote.length > 0 &&
      (NOTE_SLUG_RE.test(trimmedNote.toLowerCase()) || MARK_ID_RE.test(trimmedNote))
        ? trimmedNote
        : null;

    const { marks, ownMarkId, ownMark, sharedMark, signatureSummary } = await readTraces({
      limit,
      cookieDeviceId,
      headerKeyHash,
      sharedMarkId,
      includeSignatures,
    });
    const challenge = issueChallenge(ownMarkId);

    if (rawNote !== null) {
      return jsonNoStore(
        {
          marks,
          ownMarkId,
          ownMark,
          challenge,
          signatureSummary,
          sharedMark,
          sharedNoteMissing: !sharedMark,
        },
        200,
      );
    }

    return jsonNoStore({ marks, ownMarkId, ownMark, challenge, signatureSummary }, 200);
  } catch {
    return errorResponse("Trace storage is temporarily unavailable.", 503);
  }
}

// Per-network budgets cover many devices behind a campus NAT. Count attempts
// before proof verification, including requests from newly generated keys.
async function limitMutation(request: Request, action: "create" | "sign") {
  const ip = getClientIpHash(request);
  const rate = await checkRateLimit(`traces-${action}`, ip, action === "create" ? 60 : 120, 60);
  if (rate.allowed) return null;
  return errorResponse(
    action === "create"
      ? "Too many notes submitted. Try again shortly."
      : "Too many signature attempts. Try again shortly.",
    429, undefined, { "Retry-After": String(rate.retryAfter) },
  );
}

export async function POST(request: Request) {
  if (!allowsSameOrigin(request, { requireOrigin: true })) {
    return errorResponse("Submit a note from this site.", 403);
  }

  const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return errorResponse("Send a JSON object.", 400);
  }

  const { message, signature, shape, challenge, device } = input as Record<
    string,
    unknown
  >;

  if (shape !== "round") {
    return errorResponse("Choose a valid note shape.", 400);
  }
  if (typeof message !== "string" || [...message].length > 180) {
    return errorResponse("Message must be 1–180 characters.", 400);
  }

  const sanitized = sanitizeMessage(message);
  if (!sanitized.ok) {
    return errorResponse("Message must be 1–180 characters.", 400);
  }

  if (signature !== undefined && typeof signature !== "string") {
    return errorResponse("Invalid signature.", 400);
  }
  const sanitizedSig = sanitizeSignature(signature);
  if (!sanitizedSig.ok) {
    if (sanitizedSig.reason === "too_long") {
      return errorResponse("Signature must be 40 characters or fewer.", 400);
    }
    return errorResponse("Invalid signature.", 400);
  }

  try {
    const limited = await limitMutation(request, "create");
    if (limited) return limited;

    const proof = await verifyDeviceProof({
      action: "create",
      challenge,
      message,
      signature: typeof signature === "string" ? signature : undefined,
      device,
    });
    if (!proof.ok) {
      return errorResponse(proof.error, 403, { challenge: issueChallenge(null) });
    }

    const cookieDeviceId = readDeviceIdFromRequest(request);
    const newDeviceId = mintDeviceId();
    const result = await createTrace({
      message: sanitized.value,
      signature: sanitizedSig.value,
      shape: "round",
      cookieDeviceId,
      newDeviceId,
      keyHash: proof.keyHash,
    });

    if (result.status === "already_commented") {
      const headers: Record<string, string> = {};
      if (result.deviceId && !cookieDeviceId) {
        headers["Set-Cookie"] = buildDeviceCookieHeader(result.deviceId);
      }
      return jsonNoStore(
        {
          error:
            "This device has already left a comment. Comments cannot be edited once sent.",
          code: "DEVICE_ALREADY_COMMENTED",
          ownMarkId: result.ownMarkId,
          challenge: issueChallenge(result.ownMarkId),
        },
        409,
        headers,
      );
    }

    const nextChallenge = issueChallenge(result.mark.id);
    return jsonNoStore(
      {
        mark: result.mark,
        ownMarkId: result.mark.id,
        challenge: nextChallenge,
      },
      201,
      { "Set-Cookie": buildDeviceCookieHeader(result.deviceId) },
    );
  } catch {
    return errorResponse("Trace storage is temporarily unavailable.", 503);
  }
}

function formatTraceUpdateResponse(
  result: SignTraceOnceResult,
  cookieDeviceId: string | null,
  targetId: string,
) {
  if (result.status === "already_signed") {
    return errorResponse("Published signatures are immutable.", 403, {
      challenge: issueChallenge(targetId),
    });
  }

  if (result.status === "forbidden") {
    return errorResponse("You can only sign your own note.", 403, {
      challenge: issueChallenge(targetId),
    });
  }

  if (result.status === "not_found") {
    return errorResponse("No note found for this device yet.", 404, {
      challenge: issueChallenge(targetId),
    });
  }

  const nextChallenge = issueChallenge(result.mark.id);
  const headers: Record<string, string> = {};
  if (result.deviceId && !cookieDeviceId) {
    headers["Set-Cookie"] = buildDeviceCookieHeader(result.deviceId);
  }

  return jsonNoStore(
    {
      mark: result.mark,
      ownMarkId: result.mark.id,
      challenge: nextChallenge,
    },
    200,
    headers,
  );
}

export async function PUT(request: Request) {
  if (!allowsSameOrigin(request, { requireOrigin: true })) {
    return errorResponse("Sign a note from this site.", 403);
  }

  const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return errorResponse("Send a JSON object.", 400);
  }

  const { id, message, signature, challenge, device } = input as Record<
    string,
    unknown
  >;

  if (message !== undefined || signature === undefined) {
    return errorResponse("Comments cannot be edited once sent.", 403, {
      code: "COMMENTS_IMMUTABLE",
    });
  }

  if (typeof signature !== "string") return errorResponse("Invalid signature.", 400);

  if (typeof id !== "string" || !MARK_ID_RE.test(id)) {
    return errorResponse("Invalid note identifier.", 400);
  }

  const sanitizedSig = sanitizeSignature(signature);
  if (!sanitizedSig.ok) {
    if (sanitizedSig.reason === "too_long") {
      return errorResponse("Signature must be 40 characters or fewer.", 400);
    }
    return errorResponse("Invalid signature.", 400);
  }
  if (sanitizedSig.value === null) {
    return errorResponse("Enter a signature before locking.", 400);
  }

  try {
    const limited = await limitMutation(request, "sign");
    if (limited) return limited;

    const proof = await verifyDeviceProof({
      action: "sign",
      challenge,
      message: "",
      signature,
      targetId: id,
      device,
    });
    if (!proof.ok) {
      return errorResponse(proof.error, 403, { challenge: issueChallenge(id) });
    }

    const cookieDeviceId = readDeviceIdFromRequest(request);
    const result = await signTraceOnce({
      targetId: id,
      signature: sanitizedSig.value,
      cookieDeviceId,
      keyHash: proof.keyHash,
    });

    return formatTraceUpdateResponse(
      result,
      cookieDeviceId,
      id,
    );
  } catch {
    return errorResponse("Trace storage is temporarily unavailable.", 503);
  }
}

export async function DELETE() {
  return jsonNoStore(
    { error: "Comments cannot be deleted." },
    405,
    { Allow: "GET, POST, PUT" },
  );
}
