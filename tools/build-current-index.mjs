// Builds the current recording layer from Hugging Face v2.1.1 input bytes.
//
//   node tools/build-current-index.mjs --write (--inputs DIR | --croissant P --metadata P --works P
//        --links P --sha256sums P --schema P) [--out-root DIR]
//   node tools/build-current-index.mjs --check [--inputs DIR | the six input paths] [--out-root DIR]
//
// Hugging Face is the authority. An input is accepted only when its SHA-256 and
// size equal the cr:FileObject that croissant.json publishes for it, and the
// croissant itself must equal the pinned hash authority (V2_1_1_PIN). Nothing is
// written until every check passes. The gated Hugging Face files are not
// copied into this repository; data/current/source-receipt.json records their
// hashes instead.
//
// Outputs, in write order:
//   data/current/source-receipt.json             derived from the pin alone
//   data/current/records.json                    the current index (29 fields per record)
//   previews/current-manifest.json               media status (see tools/current-media.mjs)
//   assets/record-anchors/current-manifest.json  anchor status
//
// --check without inputs runs offline: it checks the receipt against the pinned
// croissant hashes, the structure and rules of records.json and the media
// partition. It cannot reproduce the bytes of records.json, and says so. With
// inputs, it also rebuilds from the verified bytes and compares byte for byte.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { validateRecordsPayload } from "../assets/data-loader.js";
import {
  ANCHOR_STATUS_PATH,
  FROZEN_ANCHOR_MANIFEST_PATH,
  FROZEN_PREVIEW_MANIFEST_PATH,
  PREVIEW_STATUS_PATH,
  computeAnchorStatus,
  computePreviewStatus,
  serialize,
  validateAnchorStatus,
  validatePreviewStatus,
} from "./current-media.mjs";
import { parseCsv } from "./parse-csv.mjs";
import {
  COLLECTION,
  REPOSITORY,
  assertUniqueRecords,
  assertWritableOutput,
  compareNewestFirst,
  isCanonicalStandardRow,
  mapMetadataRow,
  pinnedVideoUrl,
} from "./record-index.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

export const CURRENT_RECORDS_PATH = "data/current/records.json";
export const SOURCE_RECEIPT_PATH = "data/current/source-receipt.json";
const RETAINED_SOURCE_DIRECTORY = "data/current/source";
const RECORDS_CONTRACT = "tla-current-recording-index/v1";
const RECEIPT_CONTRACT = "tla-current-source-receipt/v1";
const RECEIPT_ACCESS =
  "Hugging Face source files require approved Hugging Face access. They are not republished in this " +
  "repository; obtain them from Hugging Face at the pinned revision and verify them against these hashes.";

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

// Table 1.2 of the sync spec: every cr:FileObject that croissant.json (read at
// Hugging Face commit 98d913b) publishes for release v2.1.1 (commit 2ec2ff3).
// unboundFiles are referenced but not hash-bound by croissant: their SHA-256
// was computed from byte-exact connector reads and is not published by HF.
export const V2_1_1_PIN = deepFreeze({
  repository: REPOSITORY,
  revision: "2ec2ff325edffc171e942148c8123b00940f7a32",
  tag: "v2.1.1",
  croissant: {
    path: "croissant.json",
    revision: "98d913b7e143c6298c6581c9d13ea7239a5350ee",
    sha256: "1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134",
    bytes: 112649,
    version: "2.1.1",
  },
  retrievalMethod:
    "authenticated Hugging Face connector read, reassembled byte-exactly; accepted only on croissant sha256 match",
  fileObjects: [
    {
      id: "file-metadata-csv",
      path: "metadata.csv",
      sha256: "8cad3db1af4189fb90a9b3022f14ea6b129ee924d7c980054546a2e89d3d1a94",
      bytes: 1275836,
      use: "input",
      note: "One current record per row.",
    },
    {
      id: "file-works-csv",
      path: "Work_Identity/works.csv",
      sha256: "9b4892e659e04aa728c9416fa009b51f90891c13b33804c3de989c8f3d836698",
      bytes: 198161,
      use: "input",
      note: "Every linked work must be present and active.",
    },
    {
      id: "file-work-record-links-csv",
      path: "Work_Identity/work_record_links.csv",
      sha256: "7c8c50d06f2486b2f3f3a740768b50fad2b1a9e5afb9edb88010af7087bf99a3",
      bytes: 477799,
      use: "input",
      note: "The work link of each record, copied verbatim.",
    },
    {
      id: "file-sha256sums",
      path: "SHA256SUMS",
      sha256: "ad35d8202d911cf854ca607c885c088eb98ffffc4b90a0901863398543afebf1",
      bytes: 203191,
      use: "input",
      note: "The source SHA-256 of each record; must cover exactly the metadata paths.",
    },
    {
      id: "file-schema-md",
      path: "SCHEMA.md",
      sha256: "8bc996b00f26f09ccf359331e69a5e9b40ec710bcd0bf0f931c5da1b52dc6b58",
      bytes: 24135,
      use: "input",
      note:
        "Must declare every observed recording_mode, acquisition_protocol_version, recording_start_basis " +
        "and finish_label_scope value. It declares the notes, provenance_status and evidence_method columns " +
        "but no closed vocabulary for them. Not projected.",
    },
    {
      id: "file-license",
      path: "LICENSE",
      sha256: "016e921b68cc1b13ed7adf4c0f0cd648e0b6d65b43ef9ab71d3f937a6b900266",
      bytes: 5948,
      use: "recorded",
      note: "Recorded only, not an input: license terms for visual media, metadata files and code.",
    },
    {
      id: "file-additional-permissions",
      path: "ADDITIONAL_PERMISSIONS.md",
      sha256: "af99c4f820342a33cf1b8d18838cbd8d4554e9ea479446ea8bef579daa05640f",
      bytes: 11744,
      use: "recorded",
      note: "Recorded only, not an input: additional open-research permissions.",
    },
    {
      id: "file-curatorial-evolution",
      path: "CURATORIAL_EVOLUTION.md",
      sha256: "7da8b5226b2c9e8335f719e499140c1deb0aafb061f159409424074c1956fcf7",
      bytes: 40507,
      use: "recorded",
      note: "Recorded only, not an input: curatorial history of the dataset.",
    },
    {
      id: "file-ood-takes-v21-csv",
      path: "Manifests/ood_2012_2014_takes_v21.csv",
      sha256: "c1870b97e66e8f840bd5ece13a458116597b3839be30253ad8d056472eed6e76",
      bytes: 50603,
      use: "out_of_scope",
      note: "2012-2014 out-of-distribution cohort; not projected.",
    },
    {
      id: "file-ood-rt-windows-v21-csv",
      path: "Manifests/ood_2012_2014_rt_windows_v21.csv",
      sha256: "84abdb52945745a1b6bcaf5b3fb00e105341745fdc331f57c2bf7821956d24f8",
      bytes: 87138,
      use: "out_of_scope",
      note: "2012-2014 out-of-distribution cohort; not projected.",
    },
    {
      id: "file-ood-physical-refs-v21-csv",
      path: "Manifests/ood_2012_2014_physical_refs_v21.csv",
      sha256: "d6289d5fd19abbe2d5876264022cbe8fab64a2af0ac62186010515a44f548d79",
      bytes: 16761,
      use: "out_of_scope",
      note: "2012-2014 out-of-distribution cohort; not projected.",
    },
  ],
  unboundFiles: [
    {
      path: "Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv",
      sha256: "6efa6ce9e877d7f5a8621b000b5e3f203bcf2dde8913736249ac28893c6a289e",
      bytes: 15503,
      note:
        "Not parsed: explicit sequence evidence for the 24 recordings of two 14x17 drawings that are not in " +
        "this site's historical index (c8a93d435ebd3e32f6041611102df59e09c84942). They were ingested on " +
        "Hugging Face at v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014) and are in release v2.1.1. " +
        "Croissant does not hash-bind this file, so records.json carries no sequence fields from it.",
    },
    {
      path: "Work_Identity/README.md",
      sha256: "ebe021b2a560d54c51ae43bbfe6d071c782f3042275d4c1dd7c794ac377336cc",
      bytes: 43275,
      note:
        "Not parsed: the only definition of the evidence_state and owner_confirmation_state vocabularies " +
        "listed in records.json undeclaredVocabularies. Croissant does not hash-bind it.",
    },
  ],
  expectedCounts: { records: 1388, works: 442, links: 1388 },
});

// CLI flag -> croissant FileObject, in verification order.
const INPUT_FLAGS = [
  ["metadata", "file-metadata-csv"],
  ["works", "file-works-csv"],
  ["links", "file-work-record-links-csv"],
  ["sha256sums", "file-sha256sums"],
  ["schema", "file-schema-md"],
];
const PATH_FLAGS = ["croissant", ...INPUT_FLAGS.map(([flag]) => flag)];
// records.json sourceInputs order (spec section 3.2).
const SOURCE_INPUT_ORDER = [
  "file-metadata-csv",
  "file-sha256sums",
  "file-works-csv",
  "file-work-record-links-csv",
  "file-schema-md",
];

const METADATA_COLUMNS = [
  "file_name", "record_id", "work_id", "recording_start_local", "recording_start_basis", "documented_finish_date",
  "documented_finish_time", "finish_label_scope", "collection_tier", "is_canonical", "acquisition_protocol_version",
  "date", "time", "tool", "medium", "support", "dimensions", "duration_seconds", "width_px", "height_px",
  "orientation", "encoded_frame_rate", "video_codec", "pixel_format", "container", "has_audio", "hub_xet_hash",
  "original_filename", "provenance_status", "legacy_provenance_path", "legacy_related_references",
  "evidence_method", "provenance_reference_duration_delta_seconds", "size_bytes", "notes", "recording_mode",
];
const WORKS_COLUMNS = [
  "work_id", "status", "superseded_by_work_id", "created_at_utc", "creation_evidence", "retirement_reason", "notes",
];
const LINKS_COLUMNS = [
  "work_id", "record_id", "surface_scope", "temporal_scope", "evidence_state", "owner_confirmation_state",
  "source_hub_revision", "notes",
];

const DEVICE_BASIS = "device_filename_interpreted_in_declared_timezone";
const START_BASES = [DEVICE_BASIS, "not_in_timing_snapshot", "unknown"];
const PROTOCOL_SCOPES = {
  "standard-2026-08-27": "complete_drawing_or_group",
  "standard-2025-07-13": "historical_scope_unspecified",
};
const EVIDENCE_TOKENS = new Set([
  "published_creator_confirmation",
  "canonical_record_join",
  "sequence_sidecar_join",
  "historical_relationship_join",
  "correction_ledger_join",
]);
const OWNER_CONFIRMED = "owner_confirmed";
const DECLARED_FIELDS = ["acquisition_protocol_version", "finish_label_scope", "recording_mode", "recording_start_basis"];
const VOCABULARY_DEFINITION_PATH = "Work_Identity/README.md";
// SCHEMA.md declares the provenance_status and evidence_method columns of
// metadata.csv ("Current relationship status", "Primary evidence used for the
// status") and names observed values in an open "include" list, but defines no
// value and declares no closed vocabulary for them.
const COLUMN_DECLARATION_PATH = "SCHEMA.md";
const RECORD_KEYS = [
  "recordId", "rowIndex", "videoUrl", "sourceUrl", "filename", "date", "time", "tool", "medium", "support",
  "dimensions", "durationSeconds", "orientation", "recordingMode", "captureType", "integrityReference",
  "sourceSha256", "sizeBytes", "workId", "workLinkConfirmation", "workLinkEvidenceState",
  "workLinkSourceHubRevision", "workLinkNotes", "finishLabelScope", "recordingStartLocal", "recordingStartBasis",
  "recordNotes", "provenanceStatus", "evidenceMethod",
];
const PAYLOAD_KEYS = [
  "schemaVersion", "contract", "layer", "sourceRepository", "sourceRevision", "sourceTag", "collection",
  "hashAuthority", "sourceReceipt", "sourceInputs", "schemaDeclaredValues", "undeclaredVocabularies", "counts",
  "records",
];

const RECORD_ID = /^tla-[0-9a-f]{16}$/;
const WORK_ID = /^tlaw-[0-9a-f]{16}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const REVISION_HEX = /^[0-9a-f]{40}$/;
const COLLECTION_FILE = /^Standard_Time_Lapses\/[^/]+\.mp4$/;
const START_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
const SHA256SUMS_LINE = /^([0-9a-f]{64}) {2}(Standard_Time_Lapses\/[^\n]+\.mp4)$/;
const SIZE_BYTES = /^[1-9][0-9]*$/;
const DECIMAL = /^[0-9]+(?:\.[0-9]+)?$/;

// Keep a byte-order mark so that the exact header checks reject it.
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sortedUnique(values) {
  return [...new Set(values)].sort();
}

function decode(bytes, label) {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8`);
  }
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(decode(bytes, label));
  } catch (error) {
    if (error.message.endsWith("is not valid UTF-8")) throw error;
    throw new Error(`${label} is not valid JSON`);
  }
}

function fileObject(pin, id) {
  const entry = pin.fileObjects.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(`The pin has no FileObject ${id}`);
  return entry;
}

function resolveUrl(pin) {
  return `https://huggingface.co/datasets/${pin.repository}/resolve/${pin.revision}/`;
}

function mismatch(expectedSha256, expectedBytes, bytes) {
  return `expected sha256 ${expectedSha256} (${expectedBytes} B), got ${sha256(bytes)} (${bytes.length} B)`;
}

function matches(bytes, expected) {
  return bytes.length === expected.bytes && sha256(bytes) === expected.sha256;
}

// ----------------------------------------------------------- hash gate

// Steps 1 and 2: the croissant must be the pinned hash authority and must
// publish exactly the pinned FileObjects at the pinned revision.
export function verifyCroissant(croissantBytes, pin = V2_1_1_PIN) {
  if (!Buffer.isBuffer(croissantBytes)) throw new Error("Input --croissant is required");
  if (!matches(croissantBytes, pin.croissant)) {
    throw new Error(`Croissant hash authority mismatch: ${mismatch(pin.croissant.sha256, pin.croissant.bytes, croissantBytes)}`);
  }
  const croissant = parseJson(croissantBytes, "Croissant");
  if (croissant?.version !== pin.croissant.version) {
    throw new Error(`Croissant version is ${croissant?.version}; expected ${pin.croissant.version}`);
  }
  if (typeof croissant.citeAs !== "string" || !croissant.citeAs.includes(`/tree/${pin.revision}`)) {
    throw new Error(`Croissant citeAs does not cite /tree/${pin.revision}`);
  }
  const published = new Map();
  for (const entry of Array.isArray(croissant.distribution) ? croissant.distribution : []) {
    if (entry?.["@type"] !== "cr:FileObject") continue;
    if (published.has(entry["@id"])) throw new Error(`Croissant FileObject ${entry["@id"]} appears more than once`);
    published.set(entry["@id"], entry);
  }
  const root = resolveUrl(pin);
  for (const expected of pin.fileObjects) {
    const entry = published.get(expected.id);
    if (!entry) throw new Error(`Croissant FileObject ${expected.id} is missing`);
    if (typeof entry.contentUrl !== "string" || !entry.contentUrl.startsWith(root)) {
      throw new Error(`Croissant FileObject ${expected.id} is not pinned to ${pin.revision}`);
    }
    const size = /^(\d+) B$/.exec(typeof entry.contentSize === "string" ? entry.contentSize : "");
    if (
      entry.contentUrl !== `${root}${expected.path}` ||
      entry.sha256 !== expected.sha256 ||
      !size ||
      Number(size[1]) !== expected.bytes
    ) {
      throw new Error(`Croissant FileObject ${expected.id} differs from the pinned ${pin.tag} table`);
    }
  }
  return croissant;
}

// Step 3 for bytes already in memory. The croissant was verified to publish
// exactly the pinned FileObjects, so the pin values are the croissant values.
function verifyInputBytes(bytes, pin) {
  verifyCroissant(bytes.croissant, pin);
  for (const [flag, id] of INPUT_FLAGS) {
    const expected = fileObject(pin, id);
    const actual = bytes[flag];
    if (!Buffer.isBuffer(actual)) throw new Error(`Input --${flag} is required`);
    if (!matches(actual, expected)) {
      throw new Error(`Input --${flag} does not match croissant FileObject ${id}: ${mismatch(expected.sha256, expected.bytes, actual)}`);
    }
  }
}

function readInput(path, label) {
  if (typeof path !== "string" || !path) throw new Error(`Input ${label} is required`);
  try {
    return readFileSync(path);
  } catch {
    throw new Error(`Input ${label} could not be read: ${path}`);
  }
}

// Reads and verifies the inputs, the croissant first: no other input is read
// until the hash authority is established. Extra files found by --inputs
// (recorded FileObjects and unbound references) are verified as well.
export function verifyInputs(paths, pin = V2_1_1_PIN) {
  const bytes = { croissant: readInput(paths.croissant, "--croissant") };
  verifyCroissant(bytes.croissant, pin);
  for (const [flag] of INPUT_FLAGS) bytes[flag] = readInput(paths[flag], `--${flag}`);
  verifyInputBytes(bytes, pin);
  bytes.extras = [];
  for (const extra of paths.extras ?? []) {
    const actual = readInput(extra.file, extra.path);
    if (!matches(actual, extra.expected)) {
      const authority = extra.expected.id
        ? `croissant FileObject ${extra.expected.id}`
        : "its recorded unpublished hash";
      throw new Error(`Input ${extra.path} does not match ${authority}: ${mismatch(extra.expected.sha256, extra.expected.bytes, actual)}`);
    }
    bytes.extras.push(extra.path);
  }
  return bytes;
}

// Maps Hugging Face paths into an --inputs directory, either as a real tree
// (Work_Identity/works.csv) or flattened with "__" (Work_Identity__works.csv).
function locate(directory, hfPath) {
  for (const candidate of [join(directory, ...hfPath.split("/")), join(directory, hfPath.replaceAll("/", "__"))]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

// Flags given explicitly take precedence and need not exist in the directory.
function locateInputs(directory, pin, explicit) {
  const paths = {};
  const required = [["croissant", pin.croissant.path], ...INPUT_FLAGS.map(([flag, id]) => [flag, fileObject(pin, id).path])];
  for (const [flag, hfPath] of required) {
    if (explicit.has(flag)) continue;
    const found = locate(directory, hfPath);
    if (!found) throw new Error(`Input ${hfPath} was not found in --inputs ${directory}`);
    paths[flag] = found;
  }
  const inputIds = new Set(INPUT_FLAGS.map(([, id]) => id));
  const optional = [
    ...pin.fileObjects.filter(({ id, use }) => use !== "out_of_scope" && !inputIds.has(id)),
    ...pin.unboundFiles,
  ];
  paths.extras = optional
    .map((expected) => ({ path: expected.path, file: locate(directory, expected.path), expected }))
    .filter(({ file }) => file);
  return paths;
}

// ------------------------------------------------------------- parsing

function parseInput(flag, bytes, columns, pin) {
  const label = `Input --${flag}`;
  if (bytes.includes(0x0d)) throw new Error(`${label} contains CR bytes; expected LF line endings`);
  const text = decode(bytes, label);
  const newline = text.indexOf("\n");
  if ((newline < 0 ? text : text.slice(0, newline)) !== columns.join(",")) {
    throw new Error(`${label} header does not match the ${pin.tag} column list`);
  }
  try {
    return parseCsv(text);
  } catch (error) {
    throw new Error(`${label}: ${error.message}`);
  }
}

// --------------------------------------------------------- row rules

function finishScopeFollowsProtocol(date, time, protocol, scope) {
  if (!date && !time) return scope === "unknown";
  return Object.hasOwn(PROTOCOL_SCOPES, protocol) && PROTOCOL_SCOPES[protocol] === scope;
}

function startAgreesWithBasis(start, basis) {
  return START_BASES.includes(basis) && Boolean(start) === (basis === DEVICE_BASIS) && (!start || START_LOCAL.test(start));
}

function evidenceStateIsValid(value) {
  if (typeof value !== "string" || !value) return false;
  const tokens = value.split(";");
  return tokens.every((token) => EVIDENCE_TOKENS.has(token)) && new Set(tokens).size === tokens.length;
}

function checkRows(rows) {
  for (const { values } of rows) {
    if (
      values.is_canonical.toLowerCase() !== "true" ||
      values.collection_tier !== "standard" ||
      !COLLECTION_FILE.test(values.file_name) ||
      values.recording_mode !== "time_lapse" ||
      !isCanonicalStandardRow(values)
    ) {
      throw new Error(`K1 unexpected row: ${values.record_id}`);
    }
  }
  for (const { values } of rows) {
    if (values.date !== values.documented_finish_date || values.time !== values.documented_finish_time) {
      throw new Error(`K2 finish alias mismatch: ${values.record_id}`);
    }
  }
  for (const { values } of rows) {
    if (!finishScopeFollowsProtocol(values.date, values.time, values.acquisition_protocol_version, values.finish_label_scope)) {
      throw new Error(`K3 finish_label_scope does not follow acquisition protocol: ${values.record_id}`);
    }
  }
  for (const { values } of rows) {
    if (!startAgreesWithBasis(values.recording_start_local, values.recording_start_basis)) {
      throw new Error(`K4 recording start and basis disagree: ${values.record_id}`);
    }
  }
}

function checkIdentities(rows) {
  const seen = { record_id: new Set(), file_name: new Set(), hub_xet_hash: new Set() };
  for (const { values } of rows) {
    if (!RECORD_ID.test(values.record_id)) throw new Error(`K8 invalid record_id: ${values.record_id}`);
    for (const [kind, set] of Object.entries(seen)) {
      if (set.has(values[kind])) throw new Error(`K8 duplicate ${kind}: ${values[kind]}`);
      set.add(values[kind]);
    }
    const size = Number(values.size_bytes);
    const duration = Number(values.duration_seconds);
    if (
      !SIZE_BYTES.test(values.size_bytes) || !Number.isSafeInteger(size) || size <= 0 ||
      !DECIMAL.test(values.duration_seconds) || !Number.isFinite(duration) || duration <= 0
    ) {
      throw new Error(`K8 invalid number: ${values.record_id}`);
    }
  }
}

function checkSha256Sums(bytes, rows) {
  const fail = () => {
    throw new Error("K7 SHA256SUMS does not cover exactly the metadata paths");
  };
  const text = decode(bytes, "Input --sha256sums");
  if (!text.endsWith("\n")) fail();
  const byPath = new Map();
  for (const line of text.slice(0, -1).split("\n")) {
    const match = SHA256SUMS_LINE.exec(line);
    if (!match || byPath.has(match[2])) fail();
    byPath.set(match[2], match[1]);
  }
  if (byPath.size !== rows.length || rows.some(({ values }) => !byPath.has(values.file_name))) fail();
  return byPath;
}

function checkWorkLinks(rows, works, links) {
  const workById = new Map();
  for (const { values } of works) {
    if (workById.has(values.work_id)) throw new Error(`K5 duplicate work: ${values.work_id}`);
    workById.set(values.work_id, values);
  }
  const linksByRecord = new Map();
  for (const { values } of links) {
    const list = linksByRecord.get(values.record_id) ?? [];
    list.push(values);
    linksByRecord.set(values.record_id, list);
  }
  const recordIds = new Set();
  for (const { values } of rows) {
    recordIds.add(values.record_id);
    const list = linksByRecord.get(values.record_id) ?? [];
    const [link] = list;
    if (
      list.length !== 1 ||
      !WORK_ID.test(values.work_id) ||
      link.work_id !== values.work_id ||
      link.owner_confirmation_state !== OWNER_CONFIRMED ||
      !evidenceStateIsValid(link.evidence_state) ||
      link.surface_scope !== "" ||
      link.temporal_scope !== "" ||
      !REVISION_HEX.test(link.source_hub_revision)
    ) {
      throw new Error(`K5 work link mismatch: ${values.record_id}`);
    }
  }
  for (const { values } of links) {
    if (!recordIds.has(values.record_id)) throw new Error(`K5 work link mismatch: ${values.record_id}`);
  }
  for (const workId of sortedUnique(links.map(({ values }) => values.work_id))) {
    if (workById.get(workId)?.status !== "active") throw new Error(`K5 inactive or missing work: ${workId}`);
  }
  return new Map([...linksByRecord].map(([recordId, [link]]) => [recordId, link]));
}

function checkSchemaDeclarations(rows, schemaBytes) {
  const schema = decode(schemaBytes, "Input --schema");
  const declared = {};
  for (const field of DECLARED_FIELDS) {
    declared[field] = sortedUnique(rows.map(({ values }) => values[field]));
    for (const value of declared[field]) {
      if (!schema.includes(`\`${value}\``)) throw new Error(`K6 value not declared in SCHEMA.md: ${field}=${value}`);
    }
  }
  return declared;
}

function checkCounts(counts, expected) {
  for (const name of ["records", "works", "links"]) {
    if (counts[name] !== expected[name]) {
      throw new Error(`Count mismatch: ${name} expected ${expected[name]} got ${counts[name]}`);
    }
  }
}

// ------------------------------------------------------- payload shape

function expectedHashAuthority(pin) {
  return {
    path: pin.croissant.path,
    revision: pin.croissant.revision,
    sha256: pin.croissant.sha256,
    bytes: pin.croissant.bytes,
    version: pin.croissant.version,
  };
}

function expectedSourceInputs(pin) {
  return Object.fromEntries(
    SOURCE_INPUT_ORDER.map((id) => {
      const { path, sha256: hash, bytes } = fileObject(pin, id);
      return [path, { fileObject: id, sha256: hash, bytes }];
    }),
  );
}

// Records the observed values of vocabularies that no hash-bound file defines.
// Blank metadata cells (null in records.json) are not values.
function observedVocabularies(evidenceStates, confirmations, provenanceStatuses, evidenceMethods) {
  const present = (values) => sortedUnique(values.filter((value) => value !== null && value !== ""));
  return {
    "work_record_links.evidence_state": {
      observed: sortedUnique(evidenceStates.flatMap((value) => value.split(";"))),
      definitionPath: VOCABULARY_DEFINITION_PATH,
      hashBound: false,
    },
    "work_record_links.owner_confirmation_state": {
      observed: sortedUnique(confirmations),
      definitionPath: VOCABULARY_DEFINITION_PATH,
      hashBound: false,
    },
    "metadata.provenance_status": {
      observed: present(provenanceStatuses),
      definitionPath: COLUMN_DECLARATION_PATH,
      hashBound: false,
    },
    "metadata.evidence_method": {
      observed: present(evidenceMethods),
      definitionPath: COLUMN_DECLARATION_PATH,
      hashBound: false,
    },
  };
}

// The source receipt depends on the pin alone, so offline --check can compare
// it byte for byte.
export function buildSourceReceipt(pin = V2_1_1_PIN) {
  const bound = (use) =>
    pin.fileObjects
      .filter((entry) => entry.use === use)
      .map((entry) => ({
        path: entry.path,
        repository: pin.repository,
        revision: pin.revision,
        bytes: entry.bytes,
        sha256: entry.sha256,
        croissantFileObject: entry.id,
        hashAuthority: "croissant_file_object",
        use,
        note: entry.note,
      }));
  return {
    schemaVersion: 1,
    contract: RECEIPT_CONTRACT,
    layer: "current",
    sourceRepository: pin.repository,
    sourceRevision: pin.revision,
    sourceTag: pin.tag,
    retrievalMethod: pin.retrievalMethod,
    retainedCopies: "none",
    access: RECEIPT_ACCESS,
    hashAuthority: {
      repository: pin.repository,
      path: pin.croissant.path,
      revision: pin.croissant.revision,
      sha256: pin.croissant.sha256,
      bytes: pin.croissant.bytes,
      version: pin.croissant.version,
      citesRevision: pin.revision,
    },
    files: [
      ...bound("input"),
      ...bound("recorded"),
      ...pin.unboundFiles.map((entry) => ({
        path: entry.path,
        repository: pin.repository,
        revision: pin.revision,
        bytes: entry.bytes,
        sha256: entry.sha256,
        croissantFileObject: null,
        hashAuthority: "computed_unpublished",
        use: "reference",
        note: entry.note,
      })),
    ],
  };
}

// --------------------------------------------------------------- build

export function buildCurrentIndex(bytes, pin = V2_1_1_PIN) {
  verifyInputBytes(bytes, pin);
  const rows = parseInput("metadata", bytes.metadata, METADATA_COLUMNS, pin);
  const works = parseInput("works", bytes.works, WORKS_COLUMNS, pin);
  const links = parseInput("links", bytes.links, LINKS_COLUMNS, pin);

  checkRows(rows);
  checkIdentities(rows);
  const sourceSha256 = checkSha256Sums(bytes.sha256sums, rows);
  const linkByRecord = checkWorkLinks(rows, works, links);
  const schemaDeclaredValues = checkSchemaDeclarations(rows, bytes.schema);

  const records = rows.map(({ rowIndex, values }) => {
    const link = linkByRecord.get(values.record_id);
    return {
      ...mapMetadataRow(values, rowIndex, pin.revision),
      sourceSha256: sourceSha256.get(values.file_name),
      sizeBytes: Number(values.size_bytes),
      workId: values.work_id,
      workLinkConfirmation: link.owner_confirmation_state,
      workLinkEvidenceState: link.evidence_state,
      workLinkSourceHubRevision: link.source_hub_revision,
      workLinkNotes: link.notes || null,
      finishLabelScope: values.finish_label_scope,
      recordingStartLocal: values.recording_start_local || null,
      recordingStartBasis: values.recording_start_basis,
      // Record-level evidence and qualification, verbatim; a blank cell is null.
      recordNotes: values.notes || null,
      provenanceStatus: values.provenance_status || null,
      evidenceMethod: values.evidence_method || null,
    };
  });
  records.sort(compareNewestFirst);
  assertUniqueRecords(records);

  const counts = { records: rows.length, works: works.length, links: links.length };
  checkCounts(counts, pin.expectedCounts);
  const payload = {
    schemaVersion: 2,
    contract: RECORDS_CONTRACT,
    layer: "current",
    sourceRepository: pin.repository,
    sourceRevision: pin.revision,
    sourceTag: pin.tag,
    collection: COLLECTION,
    hashAuthority: expectedHashAuthority(pin),
    sourceReceipt: SOURCE_RECEIPT_PATH,
    sourceInputs: expectedSourceInputs(pin),
    schemaDeclaredValues,
    undeclaredVocabularies: observedVocabularies(
      links.map(({ values }) => values.evidence_state),
      links.map(({ values }) => values.owner_confirmation_state),
      rows.map(({ values }) => values.provenance_status),
      rows.map(({ values }) => values.evidence_method),
    ),
    counts,
    records,
  };
  validateRecordsPayload(payload);
  // The offline check must accept every build.
  validateCurrentIndexStructure(payload, pin);

  return {
    payload,
    outputs: new Map([
      [SOURCE_RECEIPT_PATH, Buffer.from(serialize(buildSourceReceipt(pin)))],
      [CURRENT_RECORDS_PATH, Buffer.from(serialize(payload))],
    ]),
  };
}

// ------------------------------------------------- offline structure

// Re-applies the K rules to the projected fields, so that a committed index
// that no longer follows them fails even without the input bytes.
export function validateCurrentIndexStructure(payload, pin = V2_1_1_PIN) {
  const label = CURRENT_RECORDS_PATH;
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !sameJson(Object.keys(payload), PAYLOAD_KEYS)) {
    throw new Error(`${label} does not have the expected keys in order`);
  }
  if (
    payload.schemaVersion !== 2 ||
    payload.contract !== RECORDS_CONTRACT ||
    payload.layer !== "current" ||
    payload.sourceRepository !== pin.repository ||
    payload.sourceRevision !== pin.revision ||
    payload.sourceTag !== pin.tag ||
    payload.collection !== COLLECTION ||
    payload.sourceReceipt !== SOURCE_RECEIPT_PATH
  ) {
    throw new Error(`${label} does not declare the pinned ${pin.tag} source`);
  }
  if (!sameJson(payload.hashAuthority, expectedHashAuthority(pin))) {
    throw new Error(`${label} hashAuthority differs from the pinned croissant`);
  }
  if (!sameJson(payload.sourceInputs, expectedSourceInputs(pin))) {
    throw new Error(`${label} sourceInputs differ from the pinned croissant FileObjects`);
  }
  if (!sameJson(payload.counts, pin.expectedCounts) || payload.records?.length !== pin.expectedCounts.records) {
    throw new Error(`${label} counts differ from the pinned ${pin.tag} counts`);
  }
  validateRecordsPayload(payload);

  const ids = new Set();
  const filenames = new Set();
  const identities = new Set();
  const rowIndexes = new Set();
  payload.records.forEach((record, index) => {
    const invalid = (field) => new Error(`${label} record ${record?.recordId ?? index} has an invalid ${field}`);
    if (!sameJson(Object.keys(record), RECORD_KEYS)) throw invalid("key order");
    if (typeof record.filename !== "string" || !COLLECTION_FILE.test(`${COLLECTION}/${record.filename}`)) {
      throw invalid("filename");
    }
    if (record.videoUrl !== pinnedVideoUrl(pin.revision, `${COLLECTION}/${record.filename}`) || record.sourceUrl !== record.videoUrl) {
      throw invalid("videoUrl");
    }
    if (typeof record.orientation !== "string" || !record.orientation) throw invalid("orientation");
    if (!Number.isFinite(record.durationSeconds) || record.durationSeconds <= 0) throw invalid("durationSeconds");
    if (!finishScopeFollowsProtocol(record.date, record.time ?? "", record.captureType, record.finishLabelScope)) {
      throw invalid("finishLabelScope");
    }
    if (!startAgreesWithBasis(record.recordingStartLocal ?? "", record.recordingStartBasis) || record.recordingStartLocal === "") {
      throw invalid("recordingStartLocal");
    }
    if (!SHA256_HEX.test(record.sourceSha256 ?? "")) throw invalid("sourceSha256");
    if (!Number.isSafeInteger(record.sizeBytes) || record.sizeBytes <= 0) throw invalid("sizeBytes");
    if (!WORK_ID.test(record.workId ?? "")) throw invalid("workId");
    if (record.workLinkConfirmation !== OWNER_CONFIRMED) throw invalid("workLinkConfirmation");
    if (!evidenceStateIsValid(record.workLinkEvidenceState)) throw invalid("workLinkEvidenceState");
    if (!REVISION_HEX.test(record.workLinkSourceHubRevision ?? "")) throw invalid("workLinkSourceHubRevision");
    for (const field of ["workLinkNotes", "recordNotes", "provenanceStatus", "evidenceMethod"]) {
      if (record[field] !== null && (typeof record[field] !== "string" || !record[field])) throw invalid(field);
    }
    if (record.time === "") throw invalid("time");
    for (const [set, value, field] of [
      [ids, record.recordId, "recordId"],
      [filenames, record.filename, "filename"],
      [identities, record.integrityReference, "integrityReference"],
      [rowIndexes, record.rowIndex, "rowIndex"],
    ]) {
      if (set.has(value)) throw invalid(`${field} (duplicate)`);
      set.add(value);
    }
    if (!Number.isInteger(record.rowIndex) || record.rowIndex >= payload.records.length) throw invalid("rowIndex");
    const previous = payload.records[index - 1];
    if (previous) {
      const order = compareNewestFirst(previous, record);
      if (order > 0 || (order === 0 && previous.rowIndex > record.rowIndex)) {
        throw new Error(`${label} is not in newest-first order with ties in metadata row order`);
      }
    }
  });

  const declared = {
    acquisition_protocol_version: sortedUnique(payload.records.map((record) => record.captureType)),
    finish_label_scope: sortedUnique(payload.records.map((record) => record.finishLabelScope)),
    recording_mode: sortedUnique(payload.records.map((record) => record.recordingMode)),
    recording_start_basis: sortedUnique(payload.records.map((record) => record.recordingStartBasis)),
  };
  if (!sameJson(payload.schemaDeclaredValues, declared)) {
    throw new Error(`${label} schemaDeclaredValues differ from the observed record values`);
  }
  const vocabularies = observedVocabularies(
    payload.records.map((record) => record.workLinkEvidenceState),
    payload.records.map((record) => record.workLinkConfirmation),
    payload.records.map((record) => record.provenanceStatus),
    payload.records.map((record) => record.evidenceMethod),
  );
  if (!sameJson(payload.undeclaredVocabularies, vocabularies)) {
    throw new Error(`${label} undeclaredVocabularies differ from the observed values`);
  }
  return payload;
}

// ------------------------------------------------------- media status

function readRequired(root, path, label = path) {
  const target = join(root, path);
  if (!existsSync(target)) throw new Error(`${label} is missing: ${path}`);
  return readFileSync(target);
}

function readPrevious(root, path) {
  const target = join(root, path);
  return existsSync(target) ? parseJson(readFileSync(target), path) : null;
}

function fileMatches(path, expectedSha256, expectedBytes) {
  if (!existsSync(path)) return false;
  const bytes = readFileSync(path);
  return bytes.length === expectedBytes && sha256(bytes) === expectedSha256;
}

// Recomputes both media-status files. A generated entry survives only while its
// source identity still matches and its file still has the recorded bytes.
function buildMediaStatus(root, payload) {
  const frozenManifestBytes = readRequired(root, FROZEN_PREVIEW_MANIFEST_PATH, "Frozen preview manifest");
  const frozenAnchorManifestBytes = readRequired(root, FROZEN_ANCHOR_MANIFEST_PATH, "Frozen anchor manifest");
  const frozenManifest = parseJson(frozenManifestBytes, FROZEN_PREVIEW_MANIFEST_PATH);
  const frozenAnchorManifest = parseJson(frozenAnchorManifestBytes, FROZEN_ANCHOR_MANIFEST_PATH);
  const previewStatus = computePreviewStatus({
    current: payload,
    frozenManifest,
    frozenManifestBytes,
    previous: readPrevious(root, PREVIEW_STATUS_PATH),
    previewIsValid: (id, entry) => fileMatches(join(root, "previews", `${id}.mp4`), entry.previewSha256, entry.previewBytes),
  });
  validatePreviewStatus(previewStatus, { current: payload, frozenManifest, frozenManifestBytes });
  const anchorStatus = computeAnchorStatus({
    current: payload,
    previewStatus,
    frozenAnchorManifest,
    frozenAnchorManifestBytes,
    previous: readPrevious(root, ANCHOR_STATUS_PATH),
    anchorIsValid: (id, entry) =>
      fileMatches(join(root, "assets/record-anchors", `${id}.webp`), entry.sha256, entry.sizeBytes),
  });
  validateAnchorStatus(anchorStatus, { current: payload, previewStatus, frozenAnchorManifest, frozenAnchorManifestBytes });
  return { previewStatus, anchorStatus };
}

// The media-status files are bot-mutable: check their structure, not their bytes.
function checkMediaStatus(root, payload) {
  const frozenManifestBytes = readRequired(root, FROZEN_PREVIEW_MANIFEST_PATH, "Frozen preview manifest");
  const frozenAnchorManifestBytes = readRequired(root, FROZEN_ANCHOR_MANIFEST_PATH, "Frozen anchor manifest");
  const previewStatus = parseJson(readRequired(root, PREVIEW_STATUS_PATH, "Preview status"), PREVIEW_STATUS_PATH);
  validatePreviewStatus(previewStatus, { current: payload, frozenManifestBytes });
  const anchorStatus = parseJson(readRequired(root, ANCHOR_STATUS_PATH, "Anchor status"), ANCHOR_STATUS_PATH);
  validateAnchorStatus(anchorStatus, { current: payload, previewStatus, frozenAnchorManifestBytes });
  return { previewStatus, anchorStatus };
}

function mediaSummary({ previewStatus, anchorStatus }) {
  return {
    inheritedPreviews: previewStatus.inherited.length,
    generatedPreviews: Object.keys(previewStatus.generated).length,
    pendingPreviews: Object.keys(previewStatus.pending).length,
    inheritedAnchors: anchorStatus.inherited.length,
    generatedAnchors: Object.keys(anchorStatus.generated).length,
    pendingAnchors: anchorStatus.pending.length,
  };
}

// ---------------------------------------------------------------- check

export function checkCurrentIndex(root, pin = V2_1_1_PIN, paths = null) {
  const bytes = paths ? verifyInputs(paths, pin) : null;
  if (existsSync(join(root, RETAINED_SOURCE_DIRECTORY))) {
    throw new Error(
      `${RETAINED_SOURCE_DIRECTORY}/ must not exist: gated Hugging Face files are not republished; ` +
        `${SOURCE_RECEIPT_PATH} records their hashes instead`,
    );
  }
  const receipt = readRequired(root, SOURCE_RECEIPT_PATH, "Source receipt");
  if (!receipt.equals(Buffer.from(serialize(buildSourceReceipt(pin))))) {
    throw new Error(`${SOURCE_RECEIPT_PATH} does not match the pinned ${pin.tag} croissant hashes`);
  }
  const recordBytes = readRequired(root, CURRENT_RECORDS_PATH, "Current index");
  const payload = parseJson(recordBytes, CURRENT_RECORDS_PATH);
  if (!recordBytes.equals(Buffer.from(serialize(payload)))) {
    throw new Error(`${CURRENT_RECORDS_PATH} is not in canonical JSON form`);
  }
  validateCurrentIndexStructure(payload, pin);
  if (bytes) {
    for (const [path, expected] of buildCurrentIndex(bytes, pin).outputs) {
      if (!readRequired(root, path).equals(expected)) {
        throw new Error(`${path} differs from the rebuild from the Hugging Face ${pin.tag} inputs`);
      }
    }
  }
  const media = mediaSummary(checkMediaStatus(root, payload));
  const records = payload.records.length;
  const mode = bytes ? "full" : "offline";
  const message = bytes
    ? `CHECK PASS: current index matches Hugging Face ${pin.tag} inputs (${records} records)`
    : `CHECK PASS (offline): current index structure and source receipt match the pinned Hugging Face ${pin.tag} ` +
      `croissant hashes (${records} records); byte reproduction was not performed because no inputs were given`;
  return { mode, records, message, media, verifiedExtraFiles: bytes?.extras ?? [] };
}

// ------------------------------------------------------------------ CLI

const USAGE =
  "Usage: node tools/build-current-index.mjs --write|--check [--inputs DIR | --croissant P --metadata P " +
  "--works P --links P --sha256sums P --schema P] [--out-root DIR]";
const ALL_INPUTS =
  "Give all six inputs (--croissant --metadata --works --links --sha256sums --schema) or --inputs DIR";
const VALUE_FLAGS = new Set([...PATH_FLAGS, "inputs", "out-root"]);

function parseArgs(argv) {
  let mode = null;
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--write" || argument === "--check") {
      if (mode) throw new Error(`Give exactly one of --write and --check. ${USAGE}`);
      mode = argument.slice(2);
      continue;
    }
    const name = argument.startsWith("--") ? argument.slice(2) : null;
    if (!name || !VALUE_FLAGS.has(name)) throw new Error(`Unknown argument: ${argument}. ${USAGE}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${argument} needs a path. ${USAGE}`);
    if (Object.hasOwn(values, name)) throw new Error(`${argument} is given more than once`);
    values[name] = value;
    index += 1;
  }
  if (!mode) throw new Error(USAGE);
  return { mode, values };
}

function inputPaths(values, pin) {
  const explicit = new Set(PATH_FLAGS.filter((flag) => values[flag]));
  const paths = values.inputs ? locateInputs(resolve(values.inputs), pin, explicit) : { extras: [] };
  for (const flag of PATH_FLAGS) {
    if (values[flag]) paths[flag] = values[flag];
  }
  const given = PATH_FLAGS.filter((flag) => paths[flag]);
  if (!given.length) return null;
  if (given.length !== PATH_FLAGS.length) throw new Error(`${ALL_INPUTS}, or none for an offline --check`);
  return paths;
}

export function main(argv, { pin = V2_1_1_PIN, root = ROOT, log = console.log, error = console.error } = {}) {
  try {
    const { mode, values } = parseArgs(argv);
    const outRoot = resolve(values["out-root"] ?? root);
    const paths = inputPaths(values, pin);
    if (mode === "check") {
      log(checkCurrentIndex(outRoot, pin, paths).message);
      return 0;
    }
    if (!paths) throw new Error(`--write needs inputs. ${ALL_INPUTS}`);
    const bytes = verifyInputs(paths, pin);
    const { payload, outputs } = buildCurrentIndex(bytes, pin);
    const media = buildMediaStatus(outRoot, payload);
    outputs.set(PREVIEW_STATUS_PATH, Buffer.from(serialize(media.previewStatus)));
    outputs.set(ANCHOR_STATUS_PATH, Buffer.from(serialize(media.anchorStatus)));
    for (const path of outputs.keys()) {
      assertWritableOutput(join(outRoot, path), outRoot);
      assertWritableOutput(join(outRoot, path));
    }
    // Every check has passed; write in the fixed order.
    for (const [path, buffer] of outputs) {
      mkdirSync(dirname(join(outRoot, path)), { recursive: true });
      writeFileSync(join(outRoot, path), buffer);
    }
    log(JSON.stringify({
      written: [...outputs.keys()],
      sourceRevision: payload.sourceRevision,
      records: payload.records.length,
      ...mediaSummary(media),
      verifiedExtraFiles: bytes.extras,
    }));
    return 0;
  } catch (failure) {
    error(failure.message);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
