// Shared mapping from Hugging Face metadata.csv rows to the 16 browser record
// fields. Extracted unchanged from tools/sync-records.mjs so that every index
// builder publishes the same record shape, URL pinning and ordering.
import { lstatSync, readlinkSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const REPOSITORY = "maxwellinked/time-lapse-artifacts";
export const COLLECTION = "Standard_Time_Lapses";

const REPOSITORY_ROOT = fileURLToPath(new URL("../", import.meta.url));
const HISTORICAL_REVISION = "c8a93d435ebd3e32f6041611102df59e09c84942";
const FROZEN_OUTPUTS = ["data/records.json", "data/sequence-insertions.json"];
const FROZEN_OUTPUT_MESSAGE =
  `data/records.json is the frozen historical layer (${HISTORICAL_REVISION}); ` +
  "build the current layer with tools/build-current-index.mjs";

export function pinnedVideoUrl(revision, path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `https://huggingface.co/datasets/${REPOSITORY}/resolve/${revision}/${encodedPath}`;
}

export function isCanonicalStandardRow(values) {
  const canonical = values.is_canonical.toLowerCase() === "true";
  return (
    canonical &&
    values.collection_tier === "standard" &&
    values.file_name.startsWith(`${COLLECTION}/`) &&
    values.file_name.toLowerCase().endsWith(".mp4")
  );
}

export function mapMetadataRow(values, rowIndex, revision) {
  const required = [
    "file_name",
    "record_id",
    "date",
    "tool",
    "medium",
    "support",
    "dimensions",
    "duration_seconds",
    "orientation",
    "acquisition_protocol_version",
    "hub_xet_hash",
  ];
  for (const field of required) {
    if (!values[field]) throw new Error(`Canonical row ${rowIndex + 2} lacks ${field}`);
  }

  // Older pinned CSVs document this Standard collection without a mode column.
  const recordingMode = Object.hasOwn(values, "recording_mode")
    ? values.recording_mode
    : "time_lapse";
  if (recordingMode !== "time_lapse") {
    throw new Error(`Canonical row ${rowIndex + 2} has an invalid recording_mode`);
  }

  const durationSeconds = Number(values.duration_seconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error(`Canonical row ${rowIndex + 2} has an invalid duration`);
  }
  if (!/^tla-[a-f0-9]{16}$/.test(values.record_id)) {
    throw new Error(`Canonical row ${rowIndex + 2} has an invalid record_id`);
  }
  if (!/^[a-f0-9]{64}$/.test(values.hub_xet_hash)) {
    throw new Error(`Canonical row ${rowIndex + 2} has an invalid hub_xet_hash`);
  }

  const videoUrl = pinnedVideoUrl(revision, values.file_name);
  return {
    recordId: values.record_id,
    rowIndex,
    videoUrl,
    sourceUrl: videoUrl,
    filename: basename(values.file_name),
    date: values.date,
    time: values.time || null,
    tool: values.tool,
    medium: values.medium,
    support: values.support,
    dimensions: values.dimensions,
    durationSeconds,
    orientation: values.orientation,
    recordingMode,
    captureType: values.acquisition_protocol_version,
    integrityReference: values.hub_xet_hash,
  };
}

// Newest first; a blank time sorts as 00:00. Array.prototype.sort is stable,
// so equal keys keep metadata row order.
export function compareNewestFirst(left, right) {
  const rightDateTime = `${right.date}T${right.time ?? "00:00"}`;
  const leftDateTime = `${left.date}T${left.time ?? "00:00"}`;
  return rightDateTime.localeCompare(leftDateTime);
}

export function assertUniqueRecords(records) {
  const uniqueIds = new Set(records.map((record) => record.recordId));
  const uniquePaths = new Set(records.map((record) => record.sourceUrl));
  const uniqueHashes = new Set(records.map((record) => record.integrityReference));
  if (
    !records.length ||
    uniqueIds.size !== records.length ||
    uniquePaths.size !== records.length ||
    uniqueHashes.size !== records.length
  ) {
    throw new Error("Canonical records must have unique IDs, paths, and content identities");
  }
}

const SEPARATORS = sep === "\\" ? /[\\/]+/ : /\/+/;
const MAX_LINKS = 40;

// The location the kernel opens for `path`: every symbolic link is followed,
// including a final dangling one, and ".." is applied after the link it
// follows (path.resolve would apply it first). Missing components are kept, so
// a file that does not exist yet still has a canonical location.
function canonicalPath(path, budget = { links: MAX_LINKS }) {
  const text = String(path);
  const absolute = isAbsolute(text) ? text : `${process.cwd()}${sep}${text}`;
  const { root } = parse(absolute);
  let current = root;
  for (const part of absolute.slice(root.length).split(SEPARATORS)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      current = dirname(current);
      continue;
    }
    const next = join(current, part);
    let stats = null;
    try {
      stats = lstatSync(next);
    } catch {
      // Missing: keep the name; a write would create it here.
    }
    if (!stats?.isSymbolicLink()) {
      current = next;
      continue;
    }
    if (--budget.links < 0) throw new Error(`Too many symbolic links in ${text}`);
    const target = readlinkSync(next);
    current = canonicalPath(isAbsolute(target) ? target : `${current}${sep}${target}`, budget);
  }
  return current;
}

function fileIdentity(path) {
  try {
    const stats = statSync(path, { bigint: true });
    return `${stats.dev}:${stats.ino}`;
  } catch {
    return null;
  }
}

// The historical index and its sequence projection are frozen at
// HISTORICAL_REVISION. Call this before any network request or write. The
// target is compared by its canonical path (symbolic links to the files or to
// a directory above them are followed) and, when it exists, by its device and
// inode (hard links, case-insensitive names).
export function assertWritableOutput(path, root = REPOSITORY_ROOT) {
  const target = canonicalPath(path);
  const targetIdentity = fileIdentity(target);
  for (const frozen of FROZEN_OUTPUTS) {
    const protectedPath = canonicalPath(join(root, frozen));
    if (resolve(path) === resolve(root, frozen) || target === protectedPath ||
        (targetIdentity !== null && targetIdentity === fileIdentity(protectedPath))) {
      throw new Error(FROZEN_OUTPUT_MESSAGE);
    }
  }
}
