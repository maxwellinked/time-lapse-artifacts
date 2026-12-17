import { deriveRecordingSequences } from "./record-sequences.js?v=20261030-sequence-insertions";

// Composes the browse list from two recording layers:
// - current: data/current/records.json, Hugging Face release v2.1.1;
// - historical: data/records.json, frozen at its original pin. Only records that
//   are absent from the current index are taken from it ("historical-only").
// Layer membership, sequence groups and media status stay distinct: nothing here
// promotes historical evidence to current evidence.

const PREVIEW_STATUS_CONTRACT = "tla-layered-preview-status/v1";
const PREVIEW_STATUS_TIMEOUT_MS = 5_000;
const HISTORICAL_GROUP_PREFIX = "historical:";

function timestamp(record) {
  return `${record.date}T${record.time ?? "00:00"}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Resolves to the parsed preview status, or to null on any failure. Never throws:
// a missing or unreadable status only selects the request-free fallback.
export async function loadPreviewStatus(
  url,
  fetchImpl = globalThis.fetch,
  { timeoutMs = PREVIEW_STATUS_TIMEOUT_MS } = {},
) {
  let timeoutId;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timedOut = new Promise((resolve) => {
    timeoutId = setTimeout(() => {
      controller?.abort();
      resolve(null);
    }, timeoutMs);
  });
  const loaded = (async () => {
    const response = await fetchImpl(url, { cache: "no-cache", signal: controller?.signal });
    if (!response?.ok) return null;
    return await response.json();
  })().catch(() => null);

  try {
    return await Promise.race([loaded, timedOut]);
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

// Light check only: the status names this current revision and partitions exactly
// the current record IDs into inherited, generated and pending.
function pendingFromPreviewStatus(previewStatus, sourceRevision, currentIds) {
  if (!isPlainObject(previewStatus)) return null;
  const { contract, inherited, generated, pending } = previewStatus;
  if (contract !== PREVIEW_STATUS_CONTRACT || previewStatus.sourceRevision !== sourceRevision) return null;
  if (!Array.isArray(inherited) || !isPlainObject(generated) || !isPlainObject(pending)) return null;

  const listed = [...inherited, ...Object.keys(generated), ...Object.keys(pending)];
  if (listed.length !== currentIds.size) return null;
  const distinct = new Set(listed);
  if (distinct.size !== listed.length) return null;
  for (const id of distinct) {
    if (!currentIds.has(id)) return null;
  }
  return new Set(Object.keys(pending));
}

// Fallback without the status file: a current record has no public preview yet
// unless the historical index holds the same recording identity. It issues no requests.
function pendingFromHistoricalIdentities(currentRecords, historicalRecords) {
  const identities = new Set(
    historicalRecords.map((record) => `${record.recordId}:${record.integrityReference}`),
  );
  return new Set(
    currentRecords
      .filter((record) => !identities.has(`${record.recordId}:${record.integrityReference}`))
      .map((record) => record.recordId),
  );
}

// K10: a historical sequence group must lie wholly in one layer.
function assertNoStraddlingSequences(historicalDetails, currentIds) {
  const groups = new Map();
  for (const [recordId, detail] of historicalDetails) {
    if (!detail?.groupId) continue;
    const layers = groups.get(detail.groupId) ?? { current: false, historical: false };
    if (currentIds.has(recordId)) layers.current = true;
    else layers.historical = true;
    groups.set(detail.groupId, layers);
  }
  for (const [groupId, layers] of groups) {
    if (layers.current && layers.historical) {
      throw new Error(`Historical sequence ${groupId} spans the current and historical layers`);
    }
  }
}

export function composeArchive({ historical, historicalProjection = null, current, previewStatus = null }) {
  const currentIds = new Set(current.records.map((record) => record.recordId));
  const historicalOnly = historical.records.filter((record) => !currentIds.has(record.recordId));

  const currentDetails = deriveRecordingSequences(current.records, null, current.sourceRevision);
  const historicalDetails = deriveRecordingSequences(
    historical.records,
    historicalProjection,
    historical.sourceRevision,
  );
  assertNoStraddlingSequences(historicalDetails, currentIds);

  const sequenceDetails = new Map(currentDetails);
  for (const record of historicalOnly) {
    const detail = historicalDetails.get(record.recordId);
    if (!detail) continue;
    sequenceDetails.set(record.recordId, {
      ...detail,
      groupId: detail.groupId ? `${HISTORICAL_GROUP_PREFIX}${detail.groupId}` : detail.groupId,
    });
  }

  // Stable sort: equal timestamps keep current records first, then historical order.
  const records = [...current.records, ...historicalOnly].sort((a, b) =>
    timestamp(b).localeCompare(timestamp(a)));

  const layers = new Map([
    ...current.records.map((record) => [record.recordId, "current"]),
    ...historicalOnly.map((record) => [record.recordId, "historical"]),
  ]);

  const pendingMedia =
    pendingFromPreviewStatus(previewStatus, current.sourceRevision, currentIds) ??
    pendingFromHistoricalIdentities(current.records, historical.records);

  return {
    records,
    sequenceDetails,
    layers,
    pendingMedia,
    counts: {
      current: current.records.length,
      historicalOnly: historicalOnly.length,
      merged: records.length,
    },
  };
}
