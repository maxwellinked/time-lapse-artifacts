// Media status for the current recording layer (previews and record anchors).
//
// The frozen historical manifests (previews/manifest.json and
// assets/record-anchors/manifest.json) are never rewritten. For the current
// layer, each record is in exactly one of three states:
//   inherited  the frozen media was made from the same source identity;
//   generated  a current preview or anchor was made and is still valid;
//   pending    no media yet: the source requires approved Hugging Face access.
// Shared by tools/build-current-index.mjs, the preview and anchor generators
// and the validator, so that every writer and checker applies the same rules.
import { createHash } from "node:crypto";

export const PREVIEW_STATUS_CONTRACT = "tla-layered-preview-status/v1";
export const ANCHOR_STATUS_CONTRACT = "tla-layered-anchor-status/v1";
export const PREVIEW_STATUS_PATH = "previews/current-manifest.json";
export const ANCHOR_STATUS_PATH = "assets/record-anchors/current-manifest.json";
export const FROZEN_PREVIEW_MANIFEST_PATH = "previews/manifest.json";
export const FROZEN_ANCHOR_MANIFEST_PATH = "assets/record-anchors/manifest.json";
export const PENDING_REASON = "source_requires_approved_hf_access";

// The generation contract of the frozen preview pack, without its snapshot fields.
export const PREVIEW_SPEC = deepFreeze({
  generationVersion: 2,
  container: "mp4",
  videoCodec: "h264",
  sampleFractions: [0.82, 0.68, 0.52],
  maxDurationSeconds: 4,
  framesPerSecond: 12,
  longEdgePixels: 480,
  audio: false,
  preset: "veryfast",
  crf: 30,
  pixelFormat: "yuv420p",
});

const FROZEN_SNAPSHOT_FIELDS = new Set(["schemaVersion", "sourceRevision", "records", "recordIdentities"]);
const HF_RESOLVE_ROOT = "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/";
const SHA256 = /^[a-f0-9]{64}$/;
const REVISION = /^[a-f0-9]{40}$/;
const ANCHOR_SIZE = 48;

const PREVIEW_STATUS_KEYS = [
  "schemaVersion", "contract", "layer", "sourceRevision", "records", "spec", "inherits", "inherited", "generated", "pending",
];
const ANCHOR_STATUS_KEYS = [
  "schemaVersion", "contract", "layer", "sourceRevision", "records", "inherits", "processing", "inherited", "generated", "pending",
];

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export function serialize(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function ascending(ids) {
  return [...ids].sort();
}

function isAscending(ids) {
  return ids.every((id, index) => index === 0 || ids[index - 1] < id);
}

function fileBinding(path, bytes) {
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
    throw new Error(`The frozen manifest bytes for ${path} are required`);
  }
  return { path, sha256: sha256(bytes), bytes: bytes.length };
}

function parseFrozen(manifest, bytes, path) {
  if (manifest) return manifest;
  if (!bytes) throw new Error(`The frozen manifest ${path} is required`);
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

function currentRecords(current) {
  if (!isObject(current) || !REVISION.test(current.sourceRevision ?? "") || !Array.isArray(current.records)) {
    throw new Error("The current recording index is missing or invalid");
  }
  const byId = new Map();
  for (const record of current.records) {
    if (byId.has(record.recordId)) throw new Error(`The current recording index repeats ${record.recordId}`);
    byId.set(record.recordId, record);
  }
  return byId;
}

// The Hugging Face path of a current record's source, URL-decoded.
export function sourcePathFromVideoUrl(videoUrl, revision) {
  const prefix = `${HF_RESOLVE_ROOT}${revision}/`;
  if (typeof videoUrl !== "string" || !videoUrl.startsWith(prefix)) {
    throw new Error(`Source URL is not pinned to ${revision}: ${videoUrl}`);
  }
  return videoUrl.slice(prefix.length).split("/").map(decodeURIComponent).join("/");
}

export function previewSpecFromFrozen(frozenManifest) {
  return Object.fromEntries(Object.entries(frozenManifest).filter(([key]) => !FROZEN_SNAPSHOT_FIELDS.has(key)));
}

export function anchorProcessingFromFrozen(frozenAnchorManifest) {
  const { ffmpegVersion, ...processing } = frozenAnchorManifest.processing ?? {};
  return JSON.parse(JSON.stringify(processing));
}

function pendingPreviewEntry(record, revision) {
  return {
    integrityReference: record.integrityReference,
    sourcePath: sourcePathFromVideoUrl(record.videoUrl, revision),
    sourceSha256: record.sourceSha256,
    sourceSizeBytes: record.sizeBytes,
    reason: PENDING_REASON,
  };
}

// A generated preview stays bound to the exact source identity it was made from.
function generatedPreviewEntry(entry, record) {
  if (
    !isObject(entry) ||
    entry.integrityReference !== record.integrityReference ||
    entry.sourceSha256 !== record.sourceSha256 ||
    entry.sourceSizeBytes !== record.sizeBytes ||
    !SHA256.test(entry.previewSha256 ?? "") ||
    !isPositiveInteger(entry.previewBytes) ||
    !isNonEmptyString(entry.ffmpegVersion)
  ) {
    return null;
  }
  return {
    integrityReference: entry.integrityReference,
    sourceSha256: entry.sourceSha256,
    sourceSizeBytes: entry.sourceSizeBytes,
    previewSha256: entry.previewSha256,
    previewBytes: entry.previewBytes,
    ffmpegVersion: entry.ffmpegVersion,
  };
}

// An anchor is rendered from its record's current generated preview.
function generatedAnchorEntry(entry, id, record, preview) {
  if (
    !preview ||
    !isObject(entry) ||
    entry.sourcePath !== `previews/${id}.mp4` ||
    entry.sourceIntegrityReference !== record.integrityReference ||
    entry.sourceSha256 !== preview.previewSha256 ||
    !SHA256.test(entry.sha256 ?? "") ||
    !isPositiveInteger(entry.sizeBytes) ||
    entry.width !== ANCHOR_SIZE ||
    entry.height !== ANCHOR_SIZE ||
    !isNonEmptyString(entry.ffmpegVersion)
  ) {
    return null;
  }
  return {
    sourcePath: entry.sourcePath,
    sourceIntegrityReference: entry.sourceIntegrityReference,
    sourceSha256: entry.sourceSha256,
    sha256: entry.sha256,
    sizeBytes: entry.sizeBytes,
    width: entry.width,
    height: entry.height,
    ffmpegVersion: entry.ffmpegVersion,
  };
}

function inheritsPreview(frozenManifest, record) {
  return Object.hasOwn(frozenManifest.recordIdentities ?? {}, record.recordId) &&
    frozenManifest.recordIdentities[record.recordId] === record.integrityReference;
}

function inheritsAnchor(frozenAnchorManifest, inheritedPreviews, record) {
  const frozen = Object.hasOwn(frozenAnchorManifest.records ?? {}, record.recordId)
    ? frozenAnchorManifest.records[record.recordId]
    : null;
  return inheritedPreviews.has(record.recordId) &&
    frozen?.sourceIntegrityReference === record.integrityReference &&
    frozen?.sourcePath === `previews/${record.recordId}.mp4`;
}

export function computePreviewStatus({
  current,
  frozenManifest,
  frozenManifestBytes,
  previous = null,
  previewIsValid = () => false,
}) {
  const records = currentRecords(current);
  const frozen = parseFrozen(frozenManifest, frozenManifestBytes, FROZEN_PREVIEW_MANIFEST_PATH);
  const previousGenerated = isObject(previous?.generated) ? previous.generated : {};
  const inherited = [];
  const generated = {};
  const pending = {};
  for (const id of ascending(records.keys())) {
    const record = records.get(id);
    if (inheritsPreview(frozen, record)) {
      inherited.push(id);
      continue;
    }
    const carried = Object.hasOwn(previousGenerated, id)
      ? generatedPreviewEntry(previousGenerated[id], record)
      : null;
    if (carried && previewIsValid(id, carried)) {
      generated[id] = carried;
    } else {
      pending[id] = pendingPreviewEntry(record, current.sourceRevision);
    }
  }
  return {
    schemaVersion: 1,
    contract: PREVIEW_STATUS_CONTRACT,
    layer: "current",
    sourceRevision: current.sourceRevision,
    records: records.size,
    spec: previewSpecFromFrozen(frozen),
    inherits: {
      ...fileBinding(FROZEN_PREVIEW_MANIFEST_PATH, frozenManifestBytes),
      sourceRevision: frozen.sourceRevision,
    },
    inherited,
    generated,
    pending,
  };
}

export function computeAnchorStatus({
  current,
  previewStatus,
  frozenAnchorManifest,
  frozenAnchorManifestBytes,
  previous = null,
  anchorIsValid = () => false,
}) {
  const records = currentRecords(current);
  const frozen = parseFrozen(frozenAnchorManifest, frozenAnchorManifestBytes, FROZEN_ANCHOR_MANIFEST_PATH);
  const inheritedPreviews = new Set(previewStatus?.inherited ?? []);
  const generatedPreviews = isObject(previewStatus?.generated) ? previewStatus.generated : {};
  const previousGenerated = isObject(previous?.generated) ? previous.generated : {};
  const inherited = [];
  const generated = {};
  const pending = [];
  for (const id of ascending(records.keys())) {
    const record = records.get(id);
    if (inheritsAnchor(frozen, inheritedPreviews, record)) {
      inherited.push(id);
      continue;
    }
    const preview = Object.hasOwn(generatedPreviews, id) ? generatedPreviews[id] : null;
    const carried = Object.hasOwn(previousGenerated, id)
      ? generatedAnchorEntry(previousGenerated[id], id, record, preview)
      : null;
    if (carried && anchorIsValid(id, carried)) {
      generated[id] = carried;
    } else {
      pending.push(id);
    }
  }
  return {
    schemaVersion: 1,
    contract: ANCHOR_STATUS_CONTRACT,
    layer: "current",
    sourceRevision: current.sourceRevision,
    records: records.size,
    inherits: fileBinding(FROZEN_ANCHOR_MANIFEST_PATH, frozenAnchorManifestBytes),
    processing: anchorProcessingFromFrozen(frozen),
    inherited,
    generated,
    pending,
  };
}

// Shared partition checks: every current ID in exactly one section, each
// section in ascending ID order, and no ID that is not a current record.
function checkPartition(label, records, sections) {
  const seen = new Set();
  for (const [name, ids] of sections) {
    for (const id of ids) {
      if (!records.has(id)) throw new Error(`${label} lists an unknown record: ${id}`);
      if (seen.has(id)) throw new Error(`${label} lists ${id} more than once`);
      seen.add(id);
    }
  }
  for (const id of records.keys()) {
    if (!seen.has(id)) throw new Error(`${label} omits ${id}`);
  }
  for (const [name, ids] of sections) {
    if (!isAscending(ids)) throw new Error(`${label} ${name} is not in ascending ID order`);
  }
}

function checkHeader(label, status, keys, contract, current, records) {
  if (!isObject(status)) throw new Error(`${label} must be a JSON object`);
  if (
    status.schemaVersion !== 1 ||
    status.contract !== contract ||
    status.layer !== "current" ||
    status.sourceRevision !== current.sourceRevision
  ) {
    throw new Error(`${label} has an invalid contract or source revision`);
  }
  if (status.records !== records.size) {
    throw new Error(`${label} records ${status.records} does not equal the current record count ${records.size}`);
  }
  if (!sameJson(Object.keys(status), keys)) throw new Error(`${label} does not have the expected keys in order`);
  if (!Array.isArray(status.inherited) || !isObject(status.generated)) {
    throw new Error(`${label} has malformed inherited or generated sections`);
  }
}

export function validatePreviewStatus(status, { current, frozenManifest, frozenManifestBytes }) {
  const label = "Preview status";
  const records = currentRecords(current);
  const frozen = parseFrozen(frozenManifest, frozenManifestBytes, FROZEN_PREVIEW_MANIFEST_PATH);
  checkHeader(label, status, PREVIEW_STATUS_KEYS, PREVIEW_STATUS_CONTRACT, current, records);
  if (!isObject(status.pending)) throw new Error(`${label} has a malformed pending section`);

  const frozenSpec = previewSpecFromFrozen(frozen);
  if (!sameJson(status.spec, frozenSpec) || !sameJson(frozenSpec, PREVIEW_SPEC)) {
    throw new Error(`${label} spec differs from the frozen preview manifest`);
  }
  const inherits = { ...fileBinding(FROZEN_PREVIEW_MANIFEST_PATH, frozenManifestBytes), sourceRevision: frozen.sourceRevision };
  if (!sameJson(status.inherits, inherits)) {
    throw new Error(`${label} inherits does not match ${FROZEN_PREVIEW_MANIFEST_PATH}`);
  }

  checkPartition(label, records, [
    ["inherited", status.inherited],
    ["generated", Object.keys(status.generated)],
    ["pending", Object.keys(status.pending)],
  ]);

  const inherited = new Set(status.inherited);
  for (const [id, record] of records) {
    const matches = inheritsPreview(frozen, record);
    if (inherited.has(id) && !matches) {
      throw new Error(`${label} inherits ${id} without a matching frozen identity`);
    }
    if (!inherited.has(id) && matches) {
      throw new Error(`${label} does not inherit ${id} although its frozen identity matches`);
    }
  }
  for (const [id, entry] of Object.entries(status.generated)) {
    const expected = generatedPreviewEntry(entry, records.get(id));
    if (!expected || !sameJson(entry, expected)) {
      throw new Error(`${label} generated entry ${id} does not match its record`);
    }
  }
  for (const [id, entry] of Object.entries(status.pending)) {
    if (!sameJson(entry, pendingPreviewEntry(records.get(id), current.sourceRevision))) {
      throw new Error(`${label} pending entry ${id} does not match its record`);
    }
  }
  return status;
}

export function validateAnchorStatus(status, { current, previewStatus, frozenAnchorManifest, frozenAnchorManifestBytes }) {
  const label = "Anchor status";
  const records = currentRecords(current);
  const frozen = parseFrozen(frozenAnchorManifest, frozenAnchorManifestBytes, FROZEN_ANCHOR_MANIFEST_PATH);
  checkHeader(label, status, ANCHOR_STATUS_KEYS, ANCHOR_STATUS_CONTRACT, current, records);
  if (!Array.isArray(status.pending)) throw new Error(`${label} has a malformed pending section`);

  if (!sameJson(status.inherits, fileBinding(FROZEN_ANCHOR_MANIFEST_PATH, frozenAnchorManifestBytes))) {
    throw new Error(`${label} inherits does not match ${FROZEN_ANCHOR_MANIFEST_PATH}`);
  }
  if (!sameJson(status.processing, anchorProcessingFromFrozen(frozen))) {
    throw new Error(`${label} processing differs from the frozen anchor processing without ffmpegVersion`);
  }

  checkPartition(label, records, [
    ["inherited", status.inherited],
    ["generated", Object.keys(status.generated)],
    ["pending", status.pending],
  ]);

  const inheritedPreviews = new Set(previewStatus?.inherited ?? []);
  const generatedPreviews = isObject(previewStatus?.generated) ? previewStatus.generated : {};
  const inherited = new Set(status.inherited);
  for (const [id, record] of records) {
    const matches = inheritsAnchor(frozen, inheritedPreviews, record);
    if (inherited.has(id) && !matches) {
      throw new Error(`${label} inherits ${id} without a matching frozen identity and inherited preview`);
    }
    if (!inherited.has(id) && matches) {
      throw new Error(`${label} does not inherit ${id} although its frozen identity and preview match`);
    }
  }
  for (const [id, entry] of Object.entries(status.generated)) {
    const preview = Object.hasOwn(generatedPreviews, id) ? generatedPreviews[id] : null;
    const expected = generatedAnchorEntry(entry, id, records.get(id), preview);
    if (!expected || !sameJson(entry, expected)) {
      throw new Error(`${label} generated entry ${id} does not match its record and generated preview`);
    }
  }
  return status;
}
