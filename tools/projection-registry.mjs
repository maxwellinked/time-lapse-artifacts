// Projection registry checks (validator rules V1, V2 and V11).
//
// data/projections.json gives every GitHub projection of the Hugging Face
// datasets its own pin and a status of current, historical or pinned. Hugging
// Face stays authoritative: the registry only records which revision each
// retained projection follows, binds the projection files byte-for-byte, and
// proves that the historical files equal the freeze base. The browser never
// loads it. Build it with tools/build-projection-registry.mjs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as nodeFs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import {
  CURRENT_SOURCE,
  HISTORICAL_LAYER_REVISION,
  NOTICE_TEXTS,
  SOURCE_EVENTS,
} from "../assets/source-notices.js";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const REGISTRY_PATH = "data/projections.json";
export const REGISTRY_CONTRACT = "tla-projection-registry/v1";
export const SOURCE_REPOSITORY = "maxwellinked/time-lapse-artifacts";
export const DERIVED_REPOSITORY = "maxwellinked/time-lapse-artifacts-derived";
export const PROJECTION_STATUSES = Object.freeze(["current", "historical", "pinned"]);
export const SOURCE_NOTICES_PATH = "assets/source-notices.js";

const REVISION = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const PAGE_PATH = /^(?:inspection\/)?[^/]+\.html$/;
const FILE_OBJECT_USES = new Set(["input", "recorded", "out_of_scope"]);
const NOT_ACCEPTED_REASONS = new Set(["not_bound_by_croissant", "documentation_not_bound"]);
const EVIDENCE_STATES = new Set(["revision", "date"]);
const HF_REVISION_URL =
  /https:\/\/huggingface\.co\/datasets\/maxwellinked\/time-lapse-artifacts(?:-derived)?\/(?:resolve|blob|tree|raw)\/([0-9a-f]{40})\//g;

const DEFAULT_SOURCE_NOTICES = Object.freeze({ CURRENT_SOURCE, HISTORICAL_LAYER_REVISION, NOTICE_TEXTS, SOURCE_EVENTS });

// Runs git with an argument array and no shell.
export function realGit(root, args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

export function loadRegistry(root = ROOT, { fs = nodeFs } = {}) {
  const path = join(root, REGISTRY_PATH);
  if (!fs.existsSync(path)) {
    throw new Error(`${REGISTRY_PATH} is missing; run node tools/build-projection-registry.mjs --write`);
  }
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

// RFC 6901. Returns undefined when a member is missing.
export function jsonPointer(value, pointer) {
  if (typeof pointer !== "string" || (pointer !== "" && !pointer.startsWith("/"))) {
    throw new Error(`Invalid JSON pointer: ${pointer}`);
  }
  if (pointer === "") return value;
  let current = value;
  for (const token of pointer.slice(1).split("/")) {
    const key = token.replace(/~1/g, "/").replace(/~0/g, "~");
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return current;
}

// Every revision pinned in a main-dataset or derived-dataset Hugging Face URL.
export function scanHfRevisions(text) {
  return [...new Set([...String(text).matchAll(HF_REVISION_URL)].map((match) => match[1]))].sort();
}

// "*" matches within one path segment; everything else is literal.
export function matchesPathPattern(path, pattern) {
  const source = String(pattern).split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*");
  return new RegExp(`^${source}$`).test(path);
}

function underRoot(path, root) {
  return root.endsWith("/") ? path.startsWith(root) : path === root;
}

function splitNul(output) {
  return String(output).split("\0").filter((entry) => entry !== "");
}

function parseNameStatus(output) {
  const tokens = String(output).split("\0");
  const entries = [];
  for (let index = 0; index < tokens.length;) {
    const status = tokens[index++];
    if (!status) continue;
    const count = /^[RC]/.test(status) ? 2 : 1;
    entries.push({ status, paths: tokens.slice(index, index + count) });
    index += count;
  }
  return entries;
}

// V2. Fails when any file under the frozen roots differs from the freeze base,
// except for paths added under allowedAdditions (new previews, record anchors,
// preview provenance notes and the two current-layer media-status manifests).
export function freezeDiff(root, base, roots, git = realGit, { allowedAdditions = [] } = {}) {
  if (typeof base !== "string" || !REVISION.test(base)) throw new Error(`Freeze base ${base} is not a full commit id`);
  if (!Array.isArray(roots) || roots.length === 0 || roots.some((entry) => typeof entry !== "string" || entry === "")) {
    throw new Error("Freeze roots must be a non-empty list of repository paths");
  }
  try {
    git(root, ["cat-file", "-e", `${base}^{commit}`]);
  } catch {
    throw new Error(`Freeze base ${base} is not available; fetch full history`);
  }
  const allowed = (path) => allowedAdditions.some((pattern) => matchesPathPattern(path, pattern));
  const violations = [];
  const additions = [];
  for (const { status, paths } of parseNameStatus(git(root, ["diff", "--name-status", "--no-renames", "-z", base, "--", ...roots]))) {
    if (status === "A" && allowed(paths[0])) additions.push(paths[0]);
    else violations.push(`${status} ${paths.join(" -> ")}`);
  }
  for (const path of splitNul(git(root, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...roots]))) {
    if (allowed(path)) additions.push(path);
    else violations.push(`?? ${path}`);
  }
  if (violations.length) {
    throw new Error(violations.map((entry) => `Frozen historical file changed: ${entry}`).join("\n"));
  }
  const frozenPaths = splitNul(git(root, ["ls-tree", "-r", "--name-only", "-z", base, "--", ...roots])).length;
  return { frozenPaths, additions: [...new Set(additions)].sort() };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSortedUnique(values) {
  return values.every((value, index) => index === 0 || values[index - 1] < value);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// The browser constants carry an event without its registry-only receipt,
// repository and evidence.
function stripEventForBrowser(event) {
  if (!isObject(event)) return event;
  const { receipt: _receipt, repository: _repository, evidence: _evidence, ...rest } = event;
  return rest;
}

// An event's evidence is a croissant-bound file of the current source revision
// that states the event's revision (and its date, when one is recorded).
function validateEventEvidence(registry, id, event, fail) {
  if (event.evidence === undefined) return;
  const evidence = event.evidence;
  if (!isObject(evidence)) {
    fail(`Registry event ${id} evidence must be an object`);
    return;
  }
  if (evidence.repository !== registry.sourceRepository || evidence.revision !== registry.current?.revision) {
    fail(`Registry event ${id} evidence must be read at the current source revision ${registry.current?.revision}`);
  }
  const fileObject = registry.current?.fileObjects?.[evidence.croissantFileObject];
  if (!isObject(fileObject) || fileObject.path !== evidence.path || fileObject.sha256 !== evidence.sha256 ||
      fileObject.bytes !== evidence.bytes || typeof evidence.section !== "string" || evidence.section === "") {
    fail(`Registry event ${id} evidence ${evidence.path} differs from registry current.fileObjects.${evidence.croissantFileObject}`);
  }
  const states = evidence.states;
  if (!Array.isArray(states) || !states.includes("revision") || states.some((state) => !EVIDENCE_STATES.has(state)) ||
      new Set(states).size !== states.length) {
    fail(`Registry event ${id} evidence must state the revision (states: "revision", optionally "date")`);
  } else if (states.includes("date") !== (event.date !== null)) {
    fail(event.date === null
      ? `Registry event ${id} evidence states a date, but the event date is null`
      : `Registry event ${id} records a date that its evidence does not state`);
  }
}

function validateTopLevel(registry, fail) {
  if (registry.schemaVersion !== 1) fail(`${REGISTRY_PATH} schemaVersion must be 1`);
  if (registry.contract !== REGISTRY_CONTRACT) fail(`${REGISTRY_PATH} contract must be ${REGISTRY_CONTRACT}`);
  if (registry.sourceRepository !== SOURCE_REPOSITORY) fail(`${REGISTRY_PATH} sourceRepository must be ${SOURCE_REPOSITORY}`);
  if (registry.derivedRepository !== DERIVED_REPOSITORY) fail(`${REGISTRY_PATH} derivedRepository must be ${DERIVED_REPOSITORY}`);

  const current = registry.current;
  if (!isObject(current) || typeof current.tag !== "string" || !REVISION.test(current.revision ?? "")) {
    fail("Registry current must hold a tag and a 40-hex revision");
  }
  if (isObject(current?.fileObjects)) {
    for (const [id, entry] of Object.entries(current.fileObjects)) {
      if (!/^file-[a-z0-9-]+$/.test(id) || !isObject(entry) || typeof entry.path !== "string" ||
          !SHA256.test(entry.sha256 ?? "") || !Number.isSafeInteger(entry.bytes) || !FILE_OBJECT_USES.has(entry.use)) {
        fail(`Registry current.fileObjects.${id} must hold a path, sha256, bytes and use`);
      } else if (entry.retainedPath !== null) {
        fail(`Registry current.fileObjects.${id}.retainedPath must be null: gated Hugging Face files are not republished here`);
      }
    }
  }
  for (const entry of current?.notAccepted ?? []) {
    const hashed = entry?.sha256 === null || SHA256.test(entry?.sha256 ?? "") || /^[0-9a-f]{8,63}$/.test(entry?.sha256Prefix ?? "");
    if (!isObject(entry) || typeof entry.path !== "string" || !hashed || !NOT_ACCEPTED_REASONS.has(entry.reason)) {
      fail(`Registry current.notAccepted entry ${entry?.path} must hold a path, a sha256 (or sha256Prefix) and a known reason`);
    }
  }

  if (!isObject(registry.events)) fail("Registry events must be an object");
  for (const [id, event] of Object.entries(registry.events ?? {})) {
    // Hugging Face publishes the full commit of each release event; a prefix
    // alone is not a revision pin.
    if (!isObject(event) || ![SOURCE_REPOSITORY, DERIVED_REPOSITORY].includes(event.repository) || typeof event.tag !== "string" ||
        !REVISION.test(event.revision ?? "") || Object.hasOwn(event, "revisionPrefix") ||
        !(event.date === null || /^\d{4}-\d{2}-\d{2}$/.test(event.date ?? "")) ||
        !REVISION.test(event.retainedRevision ?? "")) {
      fail(`Registry event ${id} must hold a repository, tag, 40-hex revision, date and retainedRevision`);
      continue;
    }
    validateEventEvidence(registry, id, event, fail);
  }

  const freeze = registry.freeze;
  if (!isObject(freeze) || !REVISION.test(freeze.base ?? "") || !Array.isArray(freeze.roots) || freeze.roots.length === 0 ||
      freeze.roots.some((entry) => typeof entry !== "string" || entry === "") || new Set(freeze.roots).size !== freeze.roots.length ||
      !Array.isArray(freeze.allowedAdditions) || freeze.allowedAdditions.some((entry) => typeof entry !== "string" || entry === "")) {
    throw new Error(`${REGISTRY_PATH} freeze must hold a 40-hex base, unique roots and allowedAdditions`);
  }
  if (!Array.isArray(registry.projections) || registry.projections.length === 0) {
    throw new Error(`${REGISTRY_PATH} must list projections`);
  }
  if (!isObject(registry.pages)) throw new Error(`${REGISTRY_PATH} pages must be an object`);
}

function validateProjectionShape(registry, projection, fail) {
  const id = projection.id;
  if (!PROJECTION_STATUSES.includes(projection.status)) fail(`Projection ${id} has unknown status ${projection.status}`);
  if (!Array.isArray(projection.events)) {
    fail(`Projection ${id} must have an events array`);
  } else {
    for (const event of projection.events) {
      if (!Object.hasOwn(registry.events ?? {}, event)) fail(`Projection ${id} lists unknown event ${event}`);
    }
  }
  if (projection.status === "historical") {
    if (!projection.events?.length) fail(`Historical projection ${id} must list events`);
    if (projection.disposition !== "retained_unchanged") fail(`Historical projection ${id} must have disposition retained_unchanged`);
    const pruned = projection.prunedCollections;
    if (!Array.isArray(pruned) || pruned.length === 0 || pruned.some((entry) => typeof entry !== "string" || entry === "")) {
      fail(`Historical projection ${id} must list prunedCollections`);
    }
  } else if (PROJECTION_STATUSES.includes(projection.status)) {
    const disposition = projection.status === "current" ? "current_source" : "retained_unchanged";
    if (projection.disposition !== disposition) fail(`Projection ${id} must have disposition ${disposition}`);
    if (projection.events?.length) fail(`Projection ${id} is not historical and must not list events`);
    if (projection.prunedCollections !== undefined) fail(`Projection ${id} is not historical and must not list prunedCollections`);
  }
  const allowed = projection.allowedRevisions;
  if (!Array.isArray(allowed) || allowed.some((revision) => !REVISION.test(revision)) || !isSortedUnique(allowed)) {
    fail(`Projection ${id} allowedRevisions must be sorted, unique 40-hex revisions`);
  }
  if (!Array.isArray(projection.files) || projection.files.length === 0) fail(`Projection ${id} must list files`);
}

function validateProjectionFile(root, registry, projection, file, { fs, fail, owners }) {
  const id = projection.id;
  const path = file?.path;
  if (typeof path !== "string" || path === "" || path.startsWith("/") || path.includes("\\") ||
      path.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
    fail(`Projection ${id} lists an invalid file path ${path}`);
    return;
  }
  if (path === REGISTRY_PATH) {
    fail(`${REGISTRY_PATH} must not be registered in a projection (${id})`);
    return;
  }
  if (path.startsWith("data/current/source/")) {
    fail(`Projection ${id} file ${path}: gated Hugging Face files are not republished here`);
  }
  if (owners.has(path)) fail(`${path} appears in more than one projection (${owners.get(path)}, ${id})`);
  else owners.set(path, id);

  const { roots, allowedAdditions } = registry.freeze;
  const frozen = roots.some((entry) => underRoot(path, entry));
  if (projection.status === "current") {
    if (frozen && !allowedAdditions.some((pattern) => matchesPathPattern(path, pattern))) {
      fail(`Projection ${id} file ${path} is under a freeze root but is not an allowed addition`);
    }
  } else if (!frozen) {
    fail(`Projection ${id} file ${path} is not under a freeze root`);
  }

  const absolute = join(root, path);
  if (!fs.existsSync(absolute)) {
    fail(`Projection ${id} file ${path} is missing`);
    return;
  }
  const bytes = fs.readFileSync(absolute);
  const allowed = new Set(Array.isArray(projection.allowedRevisions) ? projection.allowedRevisions : []);
  if (file.mutable === true) {
    if (projection.status !== "current") fail(`Projection ${id} file ${path}: only a current projection may hold mutable files`);
    if (file.sha256 !== null || file.bytes !== null || file.urlRevisions !== null) {
      fail(`Projection ${id} mutable file ${path} must record null sha256, bytes and urlRevisions`);
    }
  } else {
    if (file.mutable !== undefined) fail(`Projection ${id} file ${path}: mutable must be true or absent`);
    if (!SHA256.test(file.sha256 ?? "") || !Number.isSafeInteger(file.bytes)) {
      fail(`Projection ${id} file ${path} must record sha256 and bytes`);
    } else {
      const actual = sha256(bytes);
      if (actual !== file.sha256) fail(`Projection ${id} file ${path} sha256 mismatch: registry ${file.sha256}, file ${actual}`);
      if (bytes.length !== file.bytes) fail(`Projection ${id} file ${path} bytes mismatch: registry ${file.bytes}, file ${bytes.length}`);
    }
  }

  const text = bytes.toString("utf8");
  const embedded = scanHfRevisions(text);
  if (file.mutable !== true && !isDeepStrictEqual(file.urlRevisions, embedded)) {
    fail(`Projection ${id} file ${path} urlRevisions ${JSON.stringify(file.urlRevisions)} differ from the embedded revisions ${JSON.stringify(embedded)}`);
  }
  for (const revision of embedded) {
    if (!allowed.has(revision)) fail(`Projection ${id} file ${path} embeds Hugging Face revision ${revision} outside allowedRevisions`);
  }

  if (!Array.isArray(file.pointers)) {
    fail(`Projection ${id} file ${path} must have a pointers array`);
    return;
  }
  if (file.pointers.length === 0) return;
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail(`Projection ${id} file ${path} has pointers but is not JSON`);
    return;
  }
  for (const entry of file.pointers) {
    const { pointer, revision } = entry ?? {};
    if (!REVISION.test(revision ?? "")) {
      fail(`Projection ${id} file ${path} pointer ${pointer} must name a 40-hex revision`);
      continue;
    }
    if (!allowed.has(revision)) fail(`Projection ${id} file ${path} pointer ${pointer} revision ${revision} is outside allowedRevisions`);
    let value;
    try {
      value = jsonPointer(parsed, pointer);
    } catch (error) {
      fail(`Projection ${id} file ${path}: ${error.message}`);
      continue;
    }
    if (value !== revision) fail(`Projection ${id} file ${path} pointer ${pointer} is ${JSON.stringify(value)}, expected ${revision}`);
  }
}

function validatePages(root, registry, { fs, fail, notices }) {
  for (const [page, entry] of Object.entries(registry.pages)) {
    if (!PAGE_PATH.test(page)) fail(`Registry page ${page} must be an HTML file at the repository root or in inspection/`);
    else if (!fs.existsSync(join(root, page))) fail(`Registry page ${page} does not exist`);
    if (!isObject(entry) || !Array.isArray(entry.notices) || typeof entry.stripToFreezeBase !== "boolean") {
      fail(`Registry page ${page} must hold a notices array and a boolean stripToFreezeBase`);
      continue;
    }
    for (const kind of entry.notices) {
      if (typeof kind !== "string" || !Object.hasOwn(notices, kind)) fail(`Registry page ${page} lists unknown notice kind ${kind}`);
    }
    if (new Set(entry.notices).size !== entry.notices.length) fail(`Registry page ${page} lists a notice kind twice`);
    if (entry.notices.length === 0 && typeof entry.exempt !== "string") fail(`Registry page ${page} lists no notices and no exemption`);
    if (entry.notices.length === 0 && entry.stripToFreezeBase) fail(`Registry page ${page} cannot strip to the freeze base without notices`);
  }
}

function validateCompleteness(root, registry, { git, fs, fail, owners }) {
  const listed = splitNul(git(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "data/", "*.html"]));
  for (const path of [...new Set(listed)].sort()) {
    if (path.startsWith("data/") && path !== REGISTRY_PATH && !owners.has(path) && fs.existsSync(join(root, path))) {
      fail(`${path} is not registered in ${REGISTRY_PATH}`);
    }
    if (PAGE_PATH.test(path) && !Object.hasOwn(registry.pages, path) && fs.existsSync(join(root, path))) {
      fail(`${path} is not listed in pages of ${REGISTRY_PATH}`);
    }
  }
}

// The registry's current block must agree with the committed source receipt
// that tools/build-current-index.mjs wrote from the croissant-verified inputs.
function validateCurrentReceipt(root, registry, { fs, fail, owners }) {
  const current = registry.current;
  if (current?.receipt === undefined) return;
  const path = current.receipt;
  const owner = registry.projections.find((projection) => projection.id === owners.get(path));
  if (owner?.status !== "current") {
    fail(`Registry current.receipt ${path} must be registered in a current projection`);
    return;
  }
  if (!fs.existsSync(join(root, path))) return;
  let receipt;
  try {
    receipt = JSON.parse(fs.readFileSync(join(root, path), "utf8"));
  } catch {
    fail(`Registry current.receipt ${path} is not JSON`);
    return;
  }
  if (receipt.sourceRevision !== current.revision || receipt.sourceTag !== current.tag ||
      receipt.sourceRepository !== registry.sourceRepository || receipt.retainedCopies !== "none") {
    fail(`Source receipt ${path} does not match the registry current revision, tag and repository`);
  }
  const authority = current.hashAuthority ?? {};
  for (const key of ["path", "revision", "sha256", "bytes", "version"]) {
    if (receipt.hashAuthority?.[key] !== authority[key]) fail(`Source receipt ${path} hashAuthority.${key} differs from the registry`);
  }
  const notAccepted = new Map((current.notAccepted ?? []).map((entry) => [entry?.path, entry]));
  for (const file of Array.isArray(receipt.files) ? receipt.files : []) {
    if (file.hashAuthority === "croissant_file_object") {
      const entry = current.fileObjects?.[file.croissantFileObject];
      if (!entry || entry.path !== file.path || entry.sha256 !== file.sha256 || entry.bytes !== file.bytes) {
        fail(`Source receipt ${path} file ${file.path} differs from registry current.fileObjects.${file.croissantFileObject}`);
      }
    } else {
      const entry = notAccepted.get(file.path);
      if (!entry || (entry.sha256 && entry.sha256 !== file.sha256) || (entry.bytes !== undefined && entry.bytes !== file.bytes)) {
        fail(`Source receipt ${path} file ${file.path} is not recorded in registry current.notAccepted with the same hash`);
      }
    }
  }
}

// V11: the browser-side constants in assets/source-notices.js equal the registry.
function validateSourceNotices(registry, notices, fail) {
  const registryEvents = Object.fromEntries(Object.entries(registry.events ?? {}).map(([id, event]) => [id, stripEventForBrowser(event)]));
  const browserEvents = notices.SOURCE_EVENTS ?? {};
  for (const id of [...new Set([...Object.keys(registryEvents), ...Object.keys(browserEvents)])].sort()) {
    const browser = isObject(browserEvents[id]) ? { ...browserEvents[id] } : browserEvents[id];
    if (!isDeepStrictEqual(browser, registryEvents[id])) {
      fail(`SOURCE_EVENTS in ${SOURCE_NOTICES_PATH} differs from ${REGISTRY_PATH} events (${id})`);
    }
  }
  const current = isObject(notices.CURRENT_SOURCE) ? { ...notices.CURRENT_SOURCE } : notices.CURRENT_SOURCE;
  if (!isDeepStrictEqual(current, { tag: registry.current?.tag, revision: registry.current?.revision })) {
    fail(`CURRENT_SOURCE in ${SOURCE_NOTICES_PATH} differs from ${REGISTRY_PATH} current`);
  }
  const historical = registry.projections.find((projection) => projection.id === "historical-records");
  const pin = historical?.files?.find((file) => file?.path === "data/records.json")
    ?.pointers?.find((entry) => entry?.pointer === "/sourceRevision")?.revision;
  if (notices.HISTORICAL_LAYER_REVISION !== pin) {
    fail(`HISTORICAL_LAYER_REVISION in ${SOURCE_NOTICES_PATH} differs from the historical-records pin of data/records.json`);
  }
}

// V1, V2 and V11. Throws one error listing every failure.
export function validateRegistry(root, registry, { git = realGit, fs = nodeFs, sourceNotices = DEFAULT_SOURCE_NOTICES } = {}) {
  if (!isObject(registry)) throw new Error(`${REGISTRY_PATH} must hold a JSON object`);
  const errors = [];
  const fail = (message) => errors.push(message);
  validateTopLevel(registry, fail);

  const owners = new Map();
  const ids = new Set();
  for (const projection of registry.projections) {
    if (!isObject(projection) || typeof projection.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(projection.id)) {
      fail(`Projection id ${JSON.stringify(projection?.id)} is invalid`);
      continue;
    }
    if (ids.has(projection.id)) fail(`Projection ${projection.id} is listed twice`);
    ids.add(projection.id);
    validateProjectionShape(registry, projection, fail);
    for (const file of Array.isArray(projection.files) ? projection.files : []) {
      validateProjectionFile(root, registry, projection, file, { fs, fail, owners });
    }
  }
  validatePages(root, registry, { fs, fail, notices: sourceNotices.NOTICE_TEXTS ?? {} });
  validateCompleteness(root, registry, { git, fs, fail, owners });
  validateCurrentReceipt(root, registry, { fs, fail, owners });
  validateSourceNotices(registry, sourceNotices, fail);

  let freeze = { frozenPaths: 0, additions: [] };
  try {
    freeze = freezeDiff(root, registry.freeze.base, registry.freeze.roots, git, { allowedAdditions: registry.freeze.allowedAdditions });
  } catch (error) {
    fail(error.message);
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return { projections: registry.projections.length, frozenPaths: freeze.frozenPaths, additions: freeze.additions };
}
