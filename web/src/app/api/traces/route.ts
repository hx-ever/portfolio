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
  computeHwIpLock,
  issueChallenge,
  mintDeviceId,
  readDeviceIdFromRequest,
  readHeaderKeyHash,
  verifyDeviceProof,
} from "@/lib/deviceAuth";
import { NOTE_SLUG_RE } from "@/lib/noteSlug";
import {
  createTrace,
  editTrace,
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
    const rate = await checkRateLimit("traces-get", ipHash, 120, 60);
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

    const { marks, ownMarkId, sharedMark, signatureSummary } = await readTraces({
      limit,
      cookieDeviceId,
      headerKeyHash,
      sharedMarkId,
      includeSignatures,
    });
    const challenge = issueChallenge();

    if (rawNote !== null) {
      return jsonNoStore(
        {
          marks,
          ownMarkId,
          challenge,
          signatureSummary,
          sharedMark,
          sharedNoteMissing: !sharedMark,
        },
        200,
      );
    }

    return jsonNoStore({ marks, ownMarkId, challenge, signatureSummary }, 200);
  } catch {
    return errorResponse("Trace storage is temporarily unavailable.", 503);
  }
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
  if (typeof message !== "string") {
    return errorResponse("Message must be 1–180 characters.", 400);
  }

  const sanitized = sanitizeMessage(message);
  if (!sanitized.ok) {
    return errorResponse("Message must be 1–180 characters.", 400);
  }

  const sanitizedSig = sanitizeSignature(signature);
  if (!sanitizedSig.ok) {
    if (sanitizedSig.reason === "too_long") {
      return errorResponse("Signature must be 40 characters or fewer.", 400);
    }
    return errorResponse("Invalid signature.", 400);
  }

  try {
    const proof = await verifyDeviceProof({
      action: "create",
      challenge,
      message,
      signature: typeof signature === "string" ? signature : undefined,
      device,
    });
    if (!proof.ok) {
      return errorResponse(proof.error, 403, { challenge: issueChallenge() });
    }

    const cookieDeviceId = readDeviceIdFromRequest(request);
    const newDeviceId = mintDeviceId();
    const ipHash = getClientIpHash(request);
    const hwIpLock = computeHwIpLock(proof.coreHardwareHash, ipHash);

    const result = await createTrace({
      message: sanitized.value,
      signature: sanitizedSig.value,
      shape: "round",
      cookieDeviceId,
      newDeviceId,
      keyHash: proof.keyHash,
      hwIpLock,
      ipHash,
    });

    if (result.status === "limited") {
      return errorResponse(
        "Too many notes submitted. Try again shortly.",
        429,
        { challenge: issueChallenge() },
        { "Retry-After": String(result.seconds) },
      );
    }

    if (result.status === "already_commented") {
      const headers: Record<string, string> = {};
      if (result.deviceId && !cookieDeviceId) {
        headers["Set-Cookie"] = buildDeviceCookieHeader(result.deviceId);
      }
      return jsonNoStore(
        {
          error:
            "This device has already left a note. You can edit your existing note instead.",
          code: "DEVICE_ALREADY_COMMENTED",
          ownMarkId: result.ownMarkId,
          challenge: issueChallenge(),
        },
        409,
        headers,
      );
    }

    const nextChallenge = issueChallenge();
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
  forbiddenMessage: string,
) {
  if (result.status === "limited") {
    return errorResponse(
      "Too many edits. Try again shortly.",
      429,
      { challenge: issueChallenge() },
      { "Retry-After": String(result.seconds) },
    );
  }

  if (result.status === "already_signed") {
    return errorResponse("Published signatures are immutable.", 403, {
      challenge: issueChallenge(),
    });
  }

  if (result.status === "forbidden") {
    return errorResponse(forbiddenMessage, 403, {
      challenge: issueChallenge(),
    });
  }

  if (result.status === "not_found") {
    return errorResponse("No note found for this device yet.", 404, {
      challenge: issueChallenge(),
    });
  }

  const nextChallenge = issueChallenge();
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
    return errorResponse("Edit a note from this site.", 403);
  }

  const parsed = await readBoundedJson(request, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return errorResponse("Send a JSON object.", 400);
  }

  const { id, message, signature, shape, challenge, device } = input as Record<
    string,
    unknown
  >;

  if (signature !== undefined && message !== undefined) {
    return errorResponse("Published signatures are immutable.", 403, {
      challenge: issueChallenge(),
    });
  }

  if (signature !== undefined && message === undefined) {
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
      const proof = await verifyDeviceProof({
        action: "sign",
        challenge,
        message: "",
        signature: signature as string,
        targetId: id,
        device,
      });
      if (!proof.ok) {
        return errorResponse(proof.error, 403, { challenge: issueChallenge() });
      }

      const cookieDeviceId = readDeviceIdFromRequest(request);
      const ipHash = getClientIpHash(request);

      const result = await signTraceOnce({
        targetId: id,
        signature: sanitizedSig.value,
        cookieDeviceId,
        keyHash: proof.keyHash,
        ipHash,
      });

      return formatTraceUpdateResponse(
        result,
        cookieDeviceId,
        "You can only sign your own note.",
      );
    } catch {
      return errorResponse("Trace storage is temporarily unavailable.", 503);
    }
  }

  if (id !== undefined && (typeof id !== "string" || !MARK_ID_RE.test(id))) {
    return errorResponse("Invalid note identifier.", 400);
  }
  if (shape !== "round") {
    return errorResponse("Choose a valid note shape.", 400);
  }

  const sanitized = sanitizeMessage(message);
  if (!sanitized.ok) {
    if (sanitized.reason === "too_long") {
      return errorResponse("Message must be 1–180 characters.", 400);
    }
    return errorResponse(
      "Your note can’t be empty — notes can be edited, not deleted.",
      400,
    );
  }

  try {
    const targetId = typeof id === "string" ? id : undefined;
    const proof = await verifyDeviceProof({
      action: "edit",
      challenge,
      message: message as string,
      targetId,
      device,
    });
    if (!proof.ok) {
      return errorResponse(proof.error, 403, { challenge: issueChallenge() });
    }

    const cookieDeviceId = readDeviceIdFromRequest(request);
    const ipHash = getClientIpHash(request);

    const result = await editTrace({
      targetId,
      message: sanitized.value,
      cookieDeviceId,
      keyHash: proof.keyHash,
      ipHash,
    });

    return formatTraceUpdateResponse(
      result,
      cookieDeviceId,
      "You can only edit your own note.",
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
