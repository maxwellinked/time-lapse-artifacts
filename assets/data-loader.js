import { CURRENT_SOURCE } from "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_RETRY_DELAY_MS = 200;

const RECORD_ID_PATTERN = /^tla-[a-f0-9]{16}$/;
const REVISION_PATTERN = /^[a-f0-9]{40}$/;
const INTEGRITY_PATTERN = /^[a-f0-9]{64}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;
const CANONICAL_SOURCE_ROOT =
  "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/";

const CURRENT_INDEX_SCHEMA_VERSION = 2;
const CURRENT_INDEX_CONTRACT = "tla-current-recording-index/v1";
const WORK_ID_PATTERN = /^tlaw-[0-9a-f]{16}$/;
const EVIDENCE_STATE_PATTERN = /^[a-z_]+(;[a-z_]+)*$/;
// A device-filename start is a local wall-clock time with its declared UTC offset.
const LOCAL_START_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const DEVICE_FILENAME_START_BASIS = "device_filename_interpreted_in_declared_timezone";
const FINISH_LABEL_SCOPES = new Set([
  "complete_drawing_or_group",
  "historical_scope_unspecified",
  "unknown",
]);
const RECORDING_START_BASES = new Set([
  DEVICE_FILENAME_START_BASIS,
  "not_in_timing_snapshot",
  "unknown",
]);

export class RecordsDataError extends Error {
  constructor(message, { code, retryable = false, status = null, cause } = {}) {
    super(message, { cause });
    this.name = "RecordsDataError";
    this.code = code ?? "unknown";
    this.retryable = retryable;
    this.status = status;
  }
}

function invalidPayload(message) {
  throw new RecordsDataError(message, { code: "invalid_payload" });
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

export function validateRecordsPayload(payload, { allowLegacyMode = false } = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    invalidPayload("The recording index must be a JSON object.");
  }
  if (!REVISION_PATTERN.test(payload.sourceRevision ?? "")) {
    invalidPayload("The recording index has an invalid source revision.");
  }
  if (!Array.isArray(payload.records) || payload.records.length === 0) {
    invalidPayload("The recording index does not contain any records.");
  }

  const expectedSourcePrefix =
    `${CANONICAL_SOURCE_ROOT}${payload.sourceRevision}/Standard_Time_Lapses/`;
  const recordIds = new Set();
  const rowIndexes = new Set();
  let previousDate = null;

  payload.records.forEach((record, index) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      invalidPayload(`Record ${index + 1} must be an object.`);
    }
    if (!RECORD_ID_PATTERN.test(record.recordId ?? "")) {
      invalidPayload(`Record ${index + 1} has an invalid record ID.`);
    }
    if (recordIds.has(record.recordId)) {
      invalidPayload(`Record ID ${record.recordId} appears more than once.`);
    }
    recordIds.add(record.recordId);
    if (record.recordingMode !== "time_lapse" && !(allowLegacyMode && record.recordingMode === undefined)) {
      invalidPayload(`Record ${record.recordId} has no valid documented time-lapse mode.`);
    }
    if (!Number.isInteger(record.rowIndex) || record.rowIndex < 0) {
      invalidPayload(`Record ${record.recordId} has an invalid source row index.`);
    }
    if (rowIndexes.has(record.rowIndex)) {
      invalidPayload(`Source row index ${record.rowIndex} appears more than once.`);
    }
    rowIndexes.add(record.rowIndex);

    for (const field of ["filename", "tool", "medium", "support", "dimensions"]) {
      if (!isNonEmptyString(record[field])) {
        invalidPayload(`Record ${record.recordId} has an invalid ${field}.`);
      }
    }
    if (!DATE_PATTERN.test(record.date ?? "")) {
      invalidPayload(`Record ${record.recordId} has an invalid date.`);
    }
    if (record.time !== null && record.time !== "" && !TIME_PATTERN.test(record.time ?? "")) {
      invalidPayload(`Record ${record.recordId} has an invalid time.`);
    }
    if (!Number.isFinite(record.durationSeconds) || record.durationSeconds < 0) {
      invalidPayload(`Record ${record.recordId} has an invalid duration.`);
    }
    if (!INTEGRITY_PATTERN.test(record.integrityReference ?? "")) {
      invalidPayload(`Record ${record.recordId} has an invalid integrity reference.`);
    }
    if (
      !isNonEmptyString(record.videoUrl) ||
      !record.videoUrl.startsWith(expectedSourcePrefix) ||
      !record.videoUrl.endsWith(".mp4") ||
      record.sourceUrl !== record.videoUrl
    ) {
      invalidPayload(`Record ${record.recordId} is not pinned to the declared source revision.`);
    }
    if (previousDate !== null && record.date > previousDate) {
      invalidPayload("The recording index must be ordered newest first.");
    }
    previousDate = record.date;
  });

  return payload;
}

function isLocalStartTime(value) {
  return typeof value === "string" && LOCAL_START_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

// The current layer (data/current/records.json) is built only from Hugging Face
// release files verified against croissant.json. It must pass the strict base
// contract and carry its work-link and timing qualifications unchanged.
export function validateCurrentRecordsPayload(payload) {
  validateRecordsPayload(payload);
  if (payload.schemaVersion !== CURRENT_INDEX_SCHEMA_VERSION) {
    invalidPayload("The current recording index has an unsupported schema version.");
  }
  if (payload.contract !== CURRENT_INDEX_CONTRACT) {
    invalidPayload("The current recording index has an unexpected contract.");
  }
  if (payload.layer !== "current") {
    invalidPayload("The recording index is not marked as the current layer.");
  }
  if (payload.sourceRevision !== CURRENT_SOURCE.revision) {
    invalidPayload(
      `The current recording index is not pinned to Hugging Face release ${CURRENT_SOURCE.tag}.`,
    );
  }

  for (const record of payload.records) {
    const id = record.recordId;
    if (!WORK_ID_PATTERN.test(record.workId ?? "")) {
      invalidPayload(`Record ${id} has an invalid work identity.`);
    }
    if (!isNonEmptyString(record.workLinkConfirmation)) {
      invalidPayload(`Record ${id} has no work link confirmation state.`);
    }
    if (!EVIDENCE_STATE_PATTERN.test(record.workLinkEvidenceState ?? "")) {
      invalidPayload(`Record ${id} has an invalid work link evidence state.`);
    }
    if (!REVISION_PATTERN.test(record.workLinkSourceHubRevision ?? "")) {
      invalidPayload(`Record ${id} has an invalid work link source revision.`);
    }
    if (record.workLinkNotes !== null && !isNonEmptyString(record.workLinkNotes)) {
      invalidPayload(`Record ${id} has an invalid work link qualification.`);
    }
    // metadata.csv notes, provenance_status and evidence_method, verbatim; null when
    // blank. Their vocabularies are not closed, so any non-empty string is kept.
    if (record.recordNotes !== null && !isNonEmptyString(record.recordNotes)) {
      invalidPayload(`Record ${id} has an invalid record qualification.`);
    }
    if (record.provenanceStatus !== null && !isNonEmptyString(record.provenanceStatus)) {
      invalidPayload(`Record ${id} has an invalid provenance status.`);
    }
    if (record.evidenceMethod !== null && !isNonEmptyString(record.evidenceMethod)) {
      invalidPayload(`Record ${id} has an invalid evidence method.`);
    }
    if (!FINISH_LABEL_SCOPES.has(record.finishLabelScope)) {
      invalidPayload(`Record ${id} has an invalid finish label scope.`);
    }
    if (!RECORDING_START_BASES.has(record.recordingStartBasis)) {
      invalidPayload(`Record ${id} has an invalid recording start basis.`);
    }
    if (record.recordingStartLocal !== null && !isLocalStartTime(record.recordingStartLocal)) {
      invalidPayload(`Record ${id} has an invalid recording start time.`);
    }
    if (
      (record.recordingStartLocal !== null) !==
      (record.recordingStartBasis === DEVICE_FILENAME_START_BASIS)
    ) {
      invalidPayload(`Record ${id} has a recording start that contradicts its start basis.`);
    }
    if (!INTEGRITY_PATTERN.test(record.sourceSha256 ?? "")) {
      invalidPayload(`Record ${id} has an invalid source SHA-256.`);
    }
    if (!Number.isSafeInteger(record.sizeBytes) || record.sizeBytes <= 0) {
      invalidPayload(`Record ${id} has an invalid source size.`);
    }
  }

  return payload;
}

function retryableStatus(status) {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function retryDelay(attempt, baseDelayMs, random) {
  const jitter = 0.75 + random() * 0.5;
  return Math.round(baseDelayMs * 2 ** attempt * jitter);
}

function wait(delayMs) {
  return new Promise((resolve) => globalThis.setTimeout(resolve, delayMs));
}

function normalizeRequestError(error, { timedOut, externallyAborted }) {
  if (error instanceof RecordsDataError) return error;
  if (timedOut) {
    return new RecordsDataError("The recording index request timed out.", {
      code: "timeout",
      retryable: true,
      cause: error,
    });
  }
  if (externallyAborted) {
    return new RecordsDataError("The recording index request was cancelled.", {
      code: "aborted",
      cause: error,
    });
  }
  return new RecordsDataError("The recording index request failed.", {
    code: "network",
    retryable: true,
    cause: error,
  });
}

export async function loadRecords(
  url,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    sleep = wait,
    random = Math.random,
    signal,
    // Previously cached Standard indexes predate recordingMode. Keep their exact
    // Standard source contract usable; current publication validation is strict.
    validate = (value) => validateRecordsPayload(value, { allowLegacyMode: true }),
  } = {},
) {
  if (typeof fetchImpl !== "function") {
    throw new TypeError("A fetch implementation is required.");
  }
  if (typeof validate !== "function") {
    throw new TypeError("validate must be a function.");
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new TypeError("maxAttempts must be a positive integer.");
  }

  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal?.aborted) {
      throw new RecordsDataError("The recording index request was cancelled.", {
        code: "aborted",
      });
    }

    const controller = new AbortController();
    let timedOut = false;
    const abortFromSignal = () => controller.abort(signal.reason);
    signal?.addEventListener("abort", abortFromSignal, { once: true });
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(url, {
        cache: attempt === 0 ? "default" : "reload",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new RecordsDataError(`The recording index returned HTTP ${response.status}.`, {
          code: "http",
          retryable: retryableStatus(response.status),
          status: response.status,
        });
      }

      let payload;
      try {
        payload = await response.json();
      } catch (error) {
        throw new RecordsDataError("The recording index returned invalid JSON.", {
          code: "invalid_json",
          retryable: true,
          cause: error,
        });
      }
      return validate(payload);
    } catch (error) {
      lastError = normalizeRequestError(error, {
        timedOut,
        externallyAborted: signal?.aborted ?? false,
      });
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", abortFromSignal);
    }

    if (!lastError.retryable || attempt === maxAttempts - 1) throw lastError;
    await sleep(retryDelay(attempt, retryDelayMs, random));
  }

  throw lastError;
}
