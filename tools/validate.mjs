import { deriveRecordingSequences } from "../assets/record-sequences.js";
import {validateSelectedFrontAssets} from "./validate-selected-fronts.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { composeArchive } from "../assets/archive-layers.js";
import { validateCurrentRecordsPayload, validateRecordsPayload } from "../assets/data-loader.js";
import { getDisplayReference } from "../assets/reference-policy.js";
import { referencePreviewPath, SHARED_REFERENCE_PREVIEWS } from "../assets/reference-preview-paths.js";
import { CURRENT_SOURCE, renderNoticeBlock } from "../assets/source-notices.js";
import { STATIC_NOTICE_PAGES, staticNoticeProblems } from "./apply-static-notices.mjs";
import { CURRENT_RECORDS_PATH, V2_1_1_PIN, checkCurrentIndex } from "./build-current-index.mjs";
import { buildClarificationPage } from "./build-photograph-clarifications.mjs";
import {
  ANCHOR_STATUS_PATH,
  FROZEN_ANCHOR_MANIFEST_PATH,
  FROZEN_PREVIEW_MANIFEST_PATH,
  PREVIEW_STATUS_PATH,
  validateAnchorStatus,
  validatePreviewStatus,
} from "./current-media.mjs";
import {
  createValidationServer,
  currentMediaFileProblems,
  gatedNoticeProblems,
  gitBlobOid,
  hasRequiredSourceLinks,
  pageNoticeProblems,
  pendingMediaMessage,
  staticTextProblems,
  unregisteredMediaProblems,
} from "./validation-helpers.mjs";
import { buildRealTimeProjection, buildRealTimePage, loadRealTimePresentation } from "./build-real-time-recordings.mjs";
import {buildDrawingProcessPage, loadDrawingProcessInputs} from "./build-drawing-process.mjs";
import { pageNotices } from "./page-notices.mjs";
import { isCompletePreview } from "./preview-media.mjs";
import { assertRegistryMatchesDefinitions } from "./build-projection-registry.mjs";
import { loadRegistry, validateRegistry } from "./projection-registry.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
validateSelectedFrontAssets(root);
const requiredFiles = [
  "index.html",
  "assets/style.css",
  "assets/app.js",
  "assets/data-loader.js",
  "assets/reference-policy.js",
  "assets/reference-preview-paths.js",
  "assets/record-sequences.js",
  "assets/sequence-insertions.js",
  "tools/sync-sequence-insertions.mjs",
  "data/records.json",
  "tools/sync-records.mjs",
  "tools/generate-previews.mjs",
  "tests/data-loader.test.mjs",
  "tests/record-sequences.test.mjs",
  "tests/reference-policy.test.mjs",
  "REFERENCE_POLICY.md",
  ".github/workflows/generate-previews.yml",
  ".github/workflows/validate-site.yml",
  ".nojekyll",
  "data/projections.json",
  "data/current/records.json",
  "data/current/source-receipt.json",
  "assets/source-notices.js",
  "assets/archive-layers.js",
  "previews/current-manifest.json",
  "assets/record-anchors/current-manifest.json",
];

for (const path of requiredFiles) readFileSync(join(root, path));

// V1, V2, V11: every projection keeps its own pin and file bindings, the frozen
// historical roots equal the freeze base (only allowed additions are new), and
// the browser constants in assets/source-notices.js equal the registry. The
// committed registry is trusted only as an exact build from the DEFINITIONS in
// tools/build-projection-registry.mjs: editing data/projections.json alone can
// neither switch the freeze off for a path nor widen a projection's pins.
const registry = loadRegistry(root);
const registryResult = validateRegistry(root, registry);
assertRegistryMatchesDefinitions(root);
const freezeBase = registry.freeze.base;

// V7 (unconditional): the freeze admits any new previews/tla-*.mp4,
// assets/record-anchors/tla-*.webp and previews/provenance/*.txt, so each of
// them must belong to a historical record or a generated current record, and
// each provenance note must carry its preview run's name.
const payload = JSON.parse(readFileSync(join(root, "data/records.json"), "utf8"));
const previewStatus = JSON.parse(readFileSync(join(root, PREVIEW_STATUS_PATH), "utf8"));
const anchorStatus = JSON.parse(readFileSync(join(root, ANCHOR_STATUS_PATH), "utf8"));
const unregisteredMedia = unregisteredMediaProblems({
  root,
  historicalIds: (payload.records ?? []).map((record) => record.recordId),
  previewStatus,
  anchorStatus,
});
if (unregisteredMedia.length) throw new Error(unregisteredMedia.join("\n"));

function freezeBaseText(path) {
  try {
    return execFileSync("git", ["show", `${freezeBase}:${path}`], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024,
    }).toString("utf8");
  } catch {
    throw new Error(`Freeze base ${freezeBase} does not provide ${path}; fetch full history`);
  }
}

const html = readFileSync(join(root, "index.html"), "utf8");
if (!html.includes('href="drawing-process.html"') ||
    readFileSync(join(root, "drawing-process.html"), "utf8") !== buildDrawingProcessPage({...loadDrawingProcessInputs(), notices: pageNotices("drawing-process.html")})) {
  throw new Error("Drawing-process example is missing, unreachable or differs from its pinned source template");
}
const css = readFileSync(join(root, "assets/style.css"), "utf8");
const app = readFileSync(join(root, "assets/app.js"), "utf8");
const dataLoader = readFileSync(join(root, "assets/data-loader.js"), "utf8");
const recordSequences = readFileSync(join(root, "assets/record-sequences.js"), "utf8");
validateRecordsPayload(payload);

// V3: the current layer follows Hugging Face v2.1.1. This offline check verifies
// the source receipt against the pinned croissant hashes, the structure and row
// rules of data/current/records.json and both media-status files. It does not
// reproduce the bytes of records.json from the gated inputs; that needs them
// (node tools/build-current-index.mjs --check --inputs DIR, or the token-backed CI job).
const currentIndexCheck = checkCurrentIndex(root, V2_1_1_PIN);
const currentPayload = JSON.parse(readFileSync(join(root, CURRENT_RECORDS_PATH), "utf8"));
validateCurrentRecordsPayload(currentPayload);
if (currentPayload.sourceRevision !== registry.current.revision || registry.current.revision !== CURRENT_SOURCE.revision ||
    currentPayload.sourceTag !== registry.current.tag || currentIndexCheck.records !== currentPayload.records.length) {
  throw new Error("Current recording index is not pinned to the registry's current Hugging Face revision");
}
const invalidCurrent = currentPayload.records.filter(
  (record) =>
    !record.recordId ||
    !record.filename ||
    !record.date ||
    !record.videoUrl.startsWith(
      `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${currentPayload.sourceRevision}/`,
    ),
);
if (invalidCurrent.length) throw new Error(`${invalidCurrent.length} current records failed source validation`);

// V4: the historical layer keeps the exact bytes bound by the frozen
// physical-references projection (sha256, size and git blob id).
const HISTORICAL_RECORDS_BINDING = Object.freeze({
  path: "data/records.json",
  bytes: 1420733,
  sha256: "c8055a6595be15006e45a324eaea47d6b38884b0a2fab88d022f8ed3ae014caa",
  gitBlobOid: "fd1e02c9d37c12b3c5133d9d1bcfe164a7332a97",
});
const historicalRecordBytes = readFileSync(join(root, HISTORICAL_RECORDS_BINDING.path));
const historicalRecordBinding = JSON.parse(readFileSync(join(root, "data/physical-references.json"), "utf8")).currentRecords;
if (Object.entries(HISTORICAL_RECORDS_BINDING).some(([key, value]) => historicalRecordBinding?.[key] !== value) ||
    historicalRecordBytes.length !== HISTORICAL_RECORDS_BINDING.bytes ||
    createHash("sha256").update(historicalRecordBytes).digest("hex") !== HISTORICAL_RECORDS_BINDING.sha256 ||
    gitBlobOid(historicalRecordBytes) !== HISTORICAL_RECORDS_BINDING.gitBlobOid) {
  throw new Error("data/records.json differs from its frozen historical binding in data/physical-references.json");
}

const insertionPath = join(root, "data/sequence-insertions.json");
const insertions = existsSync(insertionPath) ? JSON.parse(readFileSync(insertionPath, "utf8")) : null;
deriveRecordingSequences(payload.records, insertions, payload.sourceRevision);

// V5: the browser publishes one merged snapshot: every current record plus the
// historical records absent from the current index. composeArchive throws when a
// historical sequence group straddles the two layers (K10).
// V6 (structure): each current media-status file partitions the current records
// into inherited, generated and pending, bound to the frozen manifests it inherits.
validatePreviewStatus(previewStatus, {
  current: currentPayload,
  frozenManifestBytes: readFileSync(join(root, FROZEN_PREVIEW_MANIFEST_PATH)),
});
validateAnchorStatus(anchorStatus, {
  current: currentPayload,
  previewStatus,
  frozenAnchorManifestBytes: readFileSync(join(root, FROZEN_ANCHOR_MANIFEST_PATH)),
});
const archive = composeArchive({ historical: payload, historicalProjection: insertions, current: currentPayload, previewStatus });
const currentIds = new Set(currentPayload.records.map((record) => record.recordId));
const historicalOnlyCount = payload.records.filter((record) => !currentIds.has(record.recordId)).length;
const archiveLayers = [...archive.layers.values()];
if (archive.counts.current !== currentPayload.records.length || archive.counts.historicalOnly !== historicalOnlyCount ||
    archive.counts.merged !== currentPayload.records.length + historicalOnlyCount ||
    archive.records.length !== archive.counts.merged ||
    new Set(archive.records.map((record) => record.recordId)).size !== archive.records.length ||
    archive.layers.size !== archive.records.length ||
    archiveLayers.filter((layer) => layer === "historical").length !== historicalOnlyCount ||
    archiveLayers.filter((layer) => layer === "current").length !== currentPayload.records.length ||
    JSON.stringify([...archive.pendingMedia].sort()) !== JSON.stringify(Object.keys(previewStatus.pending ?? {}).sort())) {
  throw new Error("Layered browse composition differs from the current and historical indexes");
}

const realTime = buildRealTimeProjection(payload, {
  manifest: JSON.parse(readFileSync(join(root, "data/real-time-source/manifest.json"), "utf8")),
  csv: readFileSync(join(root, "data/real-time-source/metadata.csv")),
  sums: readFileSync(join(root, "data/real-time-source/SHA256SUMS")),
});
if (readFileSync(join(root, "data/real-time-recordings.json"), "utf8") !== JSON.stringify(realTime, null, 2) + "\n" ||
    readFileSync(join(root, "real-time-recordings.html"), "utf8") !== buildRealTimePage(realTime, payload, null, pageNotices("real-time-recordings.html")) ||
    readFileSync(join(root, "real-time-viewing.html"), "utf8") !== buildRealTimePage(realTime, payload, loadRealTimePresentation(realTime,payload), pageNotices("real-time-viewing.html")) ||
    !html.includes('href="real-time-recordings.html"') || !html.includes('id="dialog-related-recordings"')) {
  throw new Error("Real-time metadata or its public access page is missing, stale or unreachable");
}

// Display JPEGs are bound to the selected photograph bytes, never to video frames
// or a substitute photo of the same work. Validation is offline and dependency-free.
const references = JSON.parse(readFileSync(join(root, "data/physical-references.json"), "utf8"));
const linkEvidence = JSON.parse(readFileSync(join(root, "data/reference-link-evidence.json"), "utf8"));
if (!html.includes('href="photograph-clarifications.html"') ||
    readFileSync(join(root, "photograph-clarifications.html"), "utf8") !== buildClarificationPage(payload, references, linkEvidence, pageNotices("photograph-clarifications.html"))) {
  throw new Error("Photograph clarification list is missing, unreachable or stale");
}

// V8: every page carries exactly the notices data/projections.json lists for it.
// Removing the notice block from a historical or pinned page restores its
// freeze-base bytes; the three hand-written pages hold the block at its anchor.
const pageTexts = new Map();
const pageProblems = [];
for (const [page, entry] of Object.entries(registry.pages)) {
  const text = readFileSync(join(root, page), "utf8");
  pageTexts.set(page, text);
  const base = entry.stripToFreezeBase ? freezeBaseText(page) : null;
  const problems = pageNoticeProblems(page, text, entry, base);
  // The builders' pages are compared with their builders above; the hand-written
  // pages must also hold the block directly after their anchor (spec 4.4).
  if (!problems.length && base !== null && Object.hasOwn(STATIC_NOTICE_PAGES, page)) {
    problems.push(...staticNoticeProblems(page, text, base, renderNoticeBlock(entry.notices), STATIC_NOTICE_PAGES[page]));
  }
  pageProblems.push(...problems);
}
if (pageProblems.length) throw new Error(`Source notices differ from data/projections.json:\n${pageProblems.join("\n")}`);

// V9: any page at the root or in inspection/ that links a main-dataset file
// (resolve, blob or raw) carries the gated-access notice.
const htmlPages = [
  ...readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => entry.name),
  ...readdirSync(join(root, "inspection"), { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => `inspection/${entry.name}`),
];
const gatedProblems = gatedNoticeProblems(htmlPages.map((page) => [page, pageTexts.get(page) ?? readFileSync(join(root, page), "utf8")]));
if (gatedProblems.length) throw new Error(gatedProblems.join("\n"));
if (linkEvidence.schemaVersion !== 1 || linkEvidence.sourceRevision !== references.sourceRevision ||
    linkEvidence.lookupSha256 !== createHash("sha256").update(readFileSync(join(root, "data/physical-references.json"))).digest("hex")) {
  throw new Error("Qualified-link evidence snapshot mismatch");
}
for (const path of ["Work_Identity/works.csv", "Work_Identity/work_record_links.csv"]) {
  if (linkEvidence.sourceInputs?.[path]?.sha256 !== references.sourceInputs[path].sha256) {
    throw new Error("Qualified-link work-registry binding mismatch");
  }
}
const sourcePhotos = new Map(Object.values(references.records)
  .flatMap((entry) => [entry.mainImage, ...entry.additionalReferences]).filter(Boolean)
  .map((photo) => [photo.sha256, photo]));
for (const [hash, proof] of Object.entries(linkEvidence.images)) {
  const photo = sourcePhotos.get(hash);
  if (!photo || photo.relationship_status !== "proposed" || photo.work_id !== proof.workId ||
      !photo.evidence_reference_id || photo.evidence_reference_id !== proof.referenceId ||
      !/^tla-[a-f0-9]{16}$/.test(proof.bridgeRecordId) || !/^[a-f0-9]{64}$/.test(proof.sourcePhotographSha256)) {
    throw new Error("Qualified-link support is not bound to the published photograph");
  }
}
const displayedReferences = Object.values(references.records).map(getDisplayReference).filter(Boolean);
if (!app.includes('getSelectedFrontForRecord(photoLookup, record.recordId)') ||
    !app.includes('getSelectedFrontForRecord(await loadSelectedFrontLookup(), record.recordId)') ||
    !app.includes('const image = getDisplayReference(entry)')) {
  throw new Error("Drawing-reference filters and dialogs must share the hash-bound selected-front map");
}
const photoPreviews = JSON.parse(readFileSync(join(root, "reference-previews/manifest.json"), "utf8"));
if (references.sourceRevision !== payload.sourceRevision || photoPreviews.sourceRevision !== payload.sourceRevision ||
    photoPreviews.schemaVersion !== 1 || photoPreviews.processing.longEdgePixels !== 1024) {
  throw new Error("Photograph preview snapshot mismatch");
}
const selectedPhotos = new Map(Object.values(references.records)
  .map((entry) => entry.mainImage).filter((image) => image &&
    !(Math.max(Number(image.width_px), Number(image.height_px)) <= 1024 && Number(image.size_bytes) <= 512 * 1024))
  .map((image) => [image.sha256, image]));
if (Object.keys(photoPreviews.images).length !== selectedPhotos.size) throw new Error("Photograph preview coverage mismatch");
const expectedPhotoFiles = new Set([...selectedPhotos.keys()].filter(hash=>referencePreviewPath(hash).startsWith('reference-previews/')).map((hash) => `${hash}.jpg`));
const obsoletePhotoFiles = readdirSync(join(root, "reference-previews"))
  .filter((name) => /\.jpe?g$/i.test(name) && !expectedPhotoFiles.has(name));
if (obsoletePhotoFiles.length) throw new Error(`Unexpected photograph previews: ${obsoletePhotoFiles.join(", ")}`);
for (const [sourceHash, image] of selectedPhotos) {
  const preview = photoPreviews.images[sourceHash];
  const expectedUrl = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${payload.sourceRevision}/${image.image_path}`;
  if (!/^[a-f0-9]{64}$/.test(sourceHash) || !preview || preview.sourceUrl !== expectedUrl ||
      image.fullResolutionUrl !== expectedUrl || !Number.isInteger(preview.width) || !Number.isInteger(preview.height) ||
      preview.width < 1 || preview.height < 1 || Math.max(preview.width, preview.height) > 1024 ||
      preview.width > Number(image.width_px) || preview.height > Number(image.height_px)) {
    throw new Error(`Invalid photograph preview binding: ${sourceHash}`);
  }
  const assetPath = referencePreviewPath(sourceHash);
  if ((preview.assetPath ?? `reference-previews/${sourceHash}.jpg`) !== assetPath) throw new Error('Photograph preview asset path differs from the validated reuse map');
  const bytes = readFileSync(join(root, assetPath));
  if (bytes.length !== preview.sizeBytes || createHash("sha256").update(bytes).digest("hex") !== preview.sha256) {
    throw new Error(`Photograph preview fixity mismatch: ${sourceHash}`);
  }
}
for (const [sourceHash, assetPath] of Object.entries(SHARED_REFERENCE_PREVIEWS)) {
  if (!selectedPhotos.has(sourceHash) || photoPreviews.images[sourceHash]?.assetPath !== assetPath ||
      !/^selected-fronts\/tlaw-[a-f0-9]{16}\.jpg$/.test(assetPath)) throw new Error('Shared photograph preview is unused or unsafe');
}
if (!app.includes('photograph.src = useSource ? image.fullResolutionUrl : referencePreviewPath(image.sha256)') ||
    !app.includes("elements.referenceFull.href = image.fullResolutionUrl") ||
    app.includes("photograph.src = image.fullResolutionUrl")) {
  throw new Error("Bounded photograph display or full-resolution access is missing");
}
const expectedPreviewManifest = {
  schemaVersion: 1,
  generationVersion: 2,
  sourceRevision: payload.sourceRevision,
  records: payload.records.length,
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
  recordIdentities: Object.fromEntries(
    payload.records.map((record) => [record.recordId, record.integrityReference]),
  ),
};

if (!payload.records.length) throw new Error("Recording index must not be empty");
if (new Set(payload.records.map((record) => record.recordId)).size !== payload.records.length) {
  throw new Error("Record IDs must be unique");
}
if (!html.includes('id="record-grid"') || !html.includes('id="record-dialog"')) {
  throw new Error("Primary browse or detail interface is missing");
}
if (
  !html.includes('<option value="desc">Newest first (REC forward)</option>') ||
  !html.includes('<option value="asc">Oldest first (REC forward)</option>') ||
  app.includes('elements.filters.querySelectorAll("select")')
) {
  throw new Error("Newest-first and oldest-first ordering must remain available");
}
if (
  !html.includes("CC BY-NC 4.0") ||
  !hasRequiredSourceLinks(html)
) {
  throw new Error("Dataset license notice or required link is missing");
}
if (/CC BY 4\.0/i.test(html)) {
  throw new Error("Dataset license notice is missing the NonCommercial restriction");
}
if (
  !app.includes('from "./data-loader.js?v=20261217-hf-v2.1.1"') ||
  !app.includes('from "./record-sequences.js?v=20261030-sequence-insertions"') ||
  !app.includes("loadRecords(DATA_URL)") ||
  !html.includes('id="retry-data"') ||
  !dataLoader.includes("AbortController") ||
  !dataLoader.includes('cache: attempt === 0 ? "default" : "reload"') ||
  !dataLoader.includes("validateRecordsPayload")
) {
  throw new Error("Resilient recording-index loading is missing");
}

// V10 (ADDENDUM A3, A4): superseded browser texts stay removed, the layered
// behaviour stays wired, and every importer of assets/source-notices.js uses its
// single URL token. Every browser script in assets/ and inspection/ and every
// page is scanned.
const staticTexts = Object.fromEntries(htmlPages.map((page) => [page, pageTexts.get(page) ?? readFileSync(join(root, page), "utf8")]));
for (const directory of ["assets", "inspection"]) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".js")) {
      staticTexts[`${directory}/${entry.name}`] = readFileSync(join(root, directory, entry.name), "utf8");
    }
  }
}
const staticProblems = staticTextProblems(staticTexts);
if (staticProblems.length) throw new Error(`Gated-access texts or layered loading are out of date:\n${staticProblems.join("\n")}`);

if (
  !html.includes('class="record-part"') ||
  !recordSequences.includes("deriveRecordingSequences") ||
  !recordSequences.includes("sortRecordsForDisplay") ||
  !recordSequences.includes("extendVisibleCount")
) {
  throw new Error("Recording-sequence presentation behavior is missing");
}
if (
  !app.includes("IntersectionObserver") ||
  !app.includes('const PREVIEW_DIRECTORY = "previews"') ||
  !app.includes("video.loop = true") ||
  !app.includes('addEventListener("canplay"') ||
  !app.includes("prefers-reduced-motion: reduce") ||
  !app.includes("video.play()") ||
  /thumbnails?\//i.test(app)
) {
  throw new Error("Dynamic motion previews are missing or static recording thumbnails remain active");
}

// Decorative hero anchors and source-less card/detail anchors are allowed.
// Recording cards and the featured recording retain dynamic motion previews.
const anchorBlocks = [...html.matchAll(/<div\b(?=[^>]*\bclass="visual-anchors")(?=[^>]*\baria-hidden="true")[^>]*>([\s\S]*?)<\/div>/g)];
const anchorBlock = anchorBlocks[0];
const anchorTags = [...(anchorBlock?.[1] ?? "").matchAll(/<img\b[^>]*>/g)].map(([tag]) => tag);
const cardTemplates = [...html.matchAll(/<template\b(?=[^>]*\bid="record-card-template")[^>]*>([\s\S]*?)<\/template>/g)];
const cardTemplate = cardTemplates[0];
const cardAnchorTags = [...(cardTemplate?.[1] ?? "").matchAll(/<img\b[^>]*>/g)].map(([tag]) => tag);
const cardAnchorTag = cardAnchorTags[0];
const dialogAnchorTags = [...html.matchAll(/<img\b(?=[^>]*\bid="dialog-record-anchor")[^>]*>/g)].map(([tag]) => tag);
const dialogAnchorTag = dialogAnchorTags[0];
const heroCopyStart = html.indexOf('<div class="hero-copy">');
const featuredStart = html.indexOf('<figure class="hero-recording"');
if (anchorBlocks.length !== 1 || anchorTags.length !== 3 ||
    cardTemplates.length !== 1 || cardAnchorTags.length !== 1 || dialogAnchorTags.length !== 1 ||
    heroCopyStart < 0 || anchorBlock.index < heroCopyStart || anchorBlock.index > featuredStart ||
    anchorBlock[1].replace(/<\/?span\b[^>]*>/g, "").replace(/<img\b[^>]*>/g, "").trim() ||
    /<img\b/i.test(html.replace(anchorBlock[0], "").replace(cardAnchorTag, "").replace(dialogAnchorTag, ""))) {
  throw new Error("Static images must be limited to three hero anchors and one card/detail anchor each");
}
const cardAnchorAttributes = Object.fromEntries([...cardAnchorTag.matchAll(/([\w-]+)="([^"]*)"/g)]
  .map(([, name, value]) => [name, value]));
const recordSummaryIndex = cardTemplate[1].indexOf('class="record-summary"');
if (recordSummaryIndex < 0 || cardTemplate[1].indexOf(cardAnchorTag) < recordSummaryIndex ||
    cardAnchorAttributes.class !== "record-anchor-image" || cardAnchorAttributes.alt !== "" ||
    cardAnchorAttributes["aria-hidden"] !== "true" || cardAnchorAttributes.loading !== "lazy" ||
    cardAnchorAttributes.decoding !== "async" || cardAnchorAttributes.width !== "48" ||
    cardAnchorAttributes.height !== "48" || "src" in cardAnchorAttributes ||
    "srcset" in cardAnchorAttributes || "sizes" in cardAnchorAttributes ||
    !app.includes('card.querySelector(".record-anchor-image").src = `assets/record-anchors/${record.recordId}.webp`;')) {
  throw new Error("Recording anchors must be decorative lazy-loaded images from the local derived record path");
}
const dialogAnchorAttributes = Object.fromEntries([...dialogAnchorTag.matchAll(/([\w-]+)="([^"]*)"/g)]
  .map(([, name, value]) => [name, value]));
const dialogHeaderStart = html.indexOf('<header class="dialog-header">');
const dialogHeaderEnd = html.indexOf("</header>", dialogHeaderStart);
const dialogAnchorIndex = html.indexOf(dialogAnchorTag);
if (dialogHeaderStart < 0 || dialogAnchorIndex < dialogHeaderStart || dialogAnchorIndex > dialogHeaderEnd ||
    dialogAnchorAttributes.class !== "dialog-record-anchor" || dialogAnchorAttributes.alt !== "" ||
    dialogAnchorAttributes["aria-hidden"] !== "true" || dialogAnchorAttributes.decoding !== "async" ||
    dialogAnchorAttributes.width !== "48" || dialogAnchorAttributes.height !== "48" ||
    "src" in dialogAnchorAttributes || "srcset" in dialogAnchorAttributes || "sizes" in dialogAnchorAttributes ||
    !app.includes('elements.dialogAnchor.src = `assets/record-anchors/${record.recordId}.webp`;')) {
  throw new Error("Detail anchors must be decorative 48-pixel images using the same local recording path");
}
const anchorManifest = JSON.parse(readFileSync(join(root, "assets/visual-anchors/manifest.json"), "utf8"));
if (anchorManifest.schemaVersion !== 1 || anchorManifest.sourceRevision !== payload.sourceRevision ||
    anchorManifest.processing?.longEdgePixels !== 48 || anchorManifest.processing?.withoutEnlargement !== true ||
    Object.keys(anchorManifest.images ?? {}).length !== 3) {
  throw new Error("Decorative hero anchor manifest has an invalid snapshot or size bound");
}
const anchorSources = new Set();
const eligibleAnchorPhotos = new Map(displayedReferences.map((photo) => [photo.sha256, photo]));
let anchorBytes = 0;
for (const tag of anchorTags) {
  const attributes = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)]
    .map(([, name, value]) => [name, value]));
  if (!/^assets\/visual-anchors\/[a-f0-9]{64}\.webp$/.test(attributes.src) ||
      attributes.alt !== "" || attributes.decoding !== "async" ||
      !/^\d+$/.test(attributes.width) || !/^\d+$/.test(attributes.height) ||
      Number(attributes.width) < 1 || Number(attributes.height) < 1 ||
      Math.max(Number(attributes.width), Number(attributes.height)) > 48 ||
      "srcset" in attributes || "sizes" in attributes) {
    throw new Error("Decorative hero anchors must have bounded local sources and explicit dimensions");
  }
  const sourceHash = attributes.src.match(/([a-f0-9]{64})\.webp$/)[1];
  const anchor = anchorManifest.images[sourceHash];
  const preview = photoPreviews.images[sourceHash];
  const photo = eligibleAnchorPhotos.get(sourceHash);
  const usesPreview = anchor && preview && anchor.sourcePath === referencePreviewPath(sourceHash) &&
    anchor.sourceSha256 === preview.sha256 && anchor.sourceUrl === preview.sourceUrl;
  const usesSmallPublicSource = anchor && photo && anchor.sourcePath === photo.fullResolutionUrl &&
    anchor.sourceSha256 === sourceHash && Math.max(Number(photo.width_px), Number(photo.height_px)) <= 1024 &&
    Number(photo.size_bytes) <= 512 * 1024;
  if (anchorSources.has(sourceHash) || !anchor || !photo || (!usesPreview && !usesSmallPublicSource) ||
      anchor.sourceUrl !== photo.fullResolutionUrl || anchor.workId !== photo.work_id ||
      !Number.isInteger(anchor.width) || !Number.isInteger(anchor.height) ||
      anchor.width !== Number(attributes.width) || anchor.height !== Number(attributes.height) ||
      !/^[a-f0-9]{64}$/.test(anchor.sha256)) {
    throw new Error(`Invalid decorative hero anchor binding: ${sourceHash}`);
  }
  const bytes = readFileSync(join(root, attributes.src));
  if (bytes.length > 4096 || bytes.length !== anchor.sizeBytes ||
      bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" ||
      createHash("sha256").update(bytes).digest("hex") !== anchor.sha256) {
    throw new Error(`Decorative hero anchor fixity or byte limit failed: ${sourceHash}`);
  }
  anchorSources.add(sourceHash);
  anchorBytes += bytes.length;
}
if (anchorBytes > 12 * 1024) throw new Error("Decorative hero anchors exceed the 12 KiB transfer limit");

const recordAnchorDirectory = join(root, "assets/record-anchors");
const recordAnchorManifest = JSON.parse(readFileSync(join(recordAnchorDirectory, "manifest.json"), "utf8"));
const recordAnchorProcessing = recordAnchorManifest.processing;
if (recordAnchorManifest.schemaVersion !== 1 || recordAnchorManifest.sourceRevision !== payload.sourceRevision ||
    Object.keys(recordAnchorManifest.records ?? {}).length !== payload.records.length ||
    recordAnchorProcessing?.frameIndex !== 0 || recordAnchorProcessing?.width !== 48 ||
    recordAnchorProcessing?.height !== 48 || recordAnchorProcessing?.fit !== "contain" ||
    recordAnchorProcessing?.quality !== 45 || recordAnchorProcessing?.audio !== false ||
    typeof recordAnchorProcessing?.ffmpegVersion !== "string" || !recordAnchorProcessing.ffmpegVersion.trim()) {
  throw new Error("Recording anchor manifest has an invalid snapshot, coverage or processing contract");
}
// V7: the frozen historical anchors plus the generated current anchors.
const expectedRecordAnchorFiles = new Set([
  ...payload.records.map(({ recordId }) => `${recordId}.webp`),
  ...Object.keys(anchorStatus.generated).map((recordId) => `${recordId}.webp`),
]);
const unexpectedRecordAnchors = readdirSync(recordAnchorDirectory)
  .filter((name) => /\.webp$/i.test(name) && !expectedRecordAnchorFiles.has(name));
if (unexpectedRecordAnchors.length) throw new Error(`Unexpected recording anchors: ${unexpectedRecordAnchors.join(", ")}`);
let recordAnchorBytes = 0;
for (const record of payload.records) {
  const anchor = recordAnchorManifest.records[record.recordId];
  if (!anchor || anchor.sourcePath !== `previews/${record.recordId}.mp4` ||
      anchor.sourceIntegrityReference !== record.integrityReference ||
      (Object.hasOwn(anchor, "ffmpegVersion") &&
        (typeof anchor.ffmpegVersion !== "string" || !anchor.ffmpegVersion.trim())) ||
      !/^[a-f0-9]{64}$/.test(anchor.sourceSha256) || !/^[a-f0-9]{64}$/.test(anchor.sha256) ||
      anchor.width !== 48 || anchor.height !== 48) {
    throw new Error(`Invalid recording anchor binding: ${record.recordId}`);
  }
  const source = readFileSync(join(root, anchor.sourcePath));
  const bytes = readFileSync(join(recordAnchorDirectory, `${record.recordId}.webp`));
  if (createHash("sha256").update(source).digest("hex") !== anchor.sourceSha256 ||
      bytes.length > 2048 || bytes.length !== anchor.sizeBytes ||
      bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" ||
      createHash("sha256").update(bytes).digest("hex") !== anchor.sha256) {
    throw new Error(`Recording anchor fixity or byte limit failed: ${record.recordId}`);
  }
  recordAnchorBytes += bytes.length;
}
if (recordAnchorBytes > 2 * 1024 * 1024) throw new Error("Recording anchors exceed the 2 MiB total transfer limit");
// V6 (files): every generated current preview and anchor exists with the hashes
// its status entry records; a pending record has no preview or anchor file.
const currentMedia = currentMediaFileProblems({ root, current: currentPayload, previewStatus, anchorStatus });
if (currentMedia.problems.length) throw new Error(currentMedia.problems.join("\n"));
if (recordAnchorBytes + currentMedia.generatedAnchorBytes > 2 * 1024 * 1024) {
  throw new Error("Recording anchors exceed the 2 MiB total transfer limit");
}
if (/bd5a3c|a54831|brown|rust/i.test(css)) {
  throw new Error("Warm brown accent remains in the stylesheet");
}

const invalid = payload.records.filter(
  (record) =>
    !record.recordId ||
    !record.filename ||
    !record.date ||
    !record.videoUrl.startsWith(
      `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${payload.sourceRevision}/`,
    ),
);
if (invalid.length) throw new Error(`${invalid.length} records failed source validation`);

const previewDirectory = join(root, "previews");
let previewFilenames = [];
let previewManifest = null;
try {
  // V7: from the merged list, so generated current previews are checked against their own record.
  const recordsById = new Map(archive.records.map((record) => [record.recordId, record]));
  previewFilenames = readdirSync(previewDirectory).filter(
    (name) =>
      /^tla-[a-f0-9]+\.mp4$/.test(name) &&
      isCompletePreview(recordsById.get(name.slice(0, -4)), join(previewDirectory, name)),
  );
  previewManifest = JSON.parse(readFileSync(join(previewDirectory, "manifest.json"), "utf8"));
} catch {
  previewFilenames = [];
  previewManifest = null;
}

const historicalPreviewNames = new Set(payload.records.map((record) => `${record.recordId}.mp4`));

if (process.env.REQUIRE_PREVIEWS === "1") {
  // V7: the frozen manifest still describes the historical pack exactly; the
  // committed previews are the historical pack plus the generated current previews.
  const expected = new Set([
    ...historicalPreviewNames,
    ...Object.keys(previewStatus.generated).map((recordId) => `${recordId}.mp4`),
  ]);
  const missing = [...expected].filter((name) => !previewFilenames.includes(name));
  const unexpected = previewFilenames.filter((name) => !expected.has(name));
  const manifestMatches =
    JSON.stringify(previewManifest) === JSON.stringify(expectedPreviewManifest);
  if (missing.length || unexpected.length || !manifestMatches) {
    throw new Error(
      `Preview pack mismatch: ${missing.length} missing, ${unexpected.length} unexpected, manifest ${manifestMatches ? "valid" : "invalid"}`,
    );
  }
  // With REQUIRE_NO_PENDING=1 as well (an access-approved build), no current
  // record may still wait for its preview or record anchor.
  if (process.env.REQUIRE_NO_PENDING === "1") {
    const pending = pendingMediaMessage(previewStatus, anchorStatus);
    if (pending) throw new Error(pending);
  }
}

const server = createValidationServer(root);

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const origin = `http://127.0.0.1:${address.port}`;

for (const path of [
  "/",
  "/assets/style.css",
  "/assets/app.js",
  "/assets/data-loader.js",
  "/assets/reference-policy.js",
  "/assets/record-sequences.js",
  "/data/records.json",
  // V13: resources of the layered browser.
  "/data/current/records.json",
  "/assets/archive-layers.js",
  "/assets/source-notices.js",
  "/previews/current-manifest.json",
]) {
  const response = await fetch(`${origin}${path}`);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
}

await new Promise((resolve, reject) =>
  server.close((error) => (error ? reject(error) : resolve())),
);

console.log(
  JSON.stringify(
    {
      status: "valid",
      records: payload.records.length,
      unknownFinishTimes: payload.records.filter((record) => !record.time).length,
      // Historical keys keep their historical meaning; the current layer is reported below.
      previews: previewFilenames.filter((name) => historicalPreviewNames.has(name)).length,
      recordAnchors: Object.keys(recordAnchorManifest.records).length,
      recordAnchorBytes,
      heroAnchorBytes: anchorBytes,
      photographPreviews: selectedPhotos.size,
      displayedDrawingReferences: displayedReferences.length,
      displayedDrawingPhotographs: new Set(displayedReferences.map((image) => image.sha256)).size,
      previewMode: "deterministic-motion-clips",
      sourceRevision: payload.sourceRevision,
      // V14: the current layer, the merged browse list and the projection registry.
      current: {
        records: currentPayload.records.length,
        sourceRevision: currentPayload.sourceRevision,
        inheritedPreviews: previewStatus.inherited.length,
        generatedPreviews: Object.keys(previewStatus.generated).length,
        pendingPreviews: Object.keys(previewStatus.pending).length,
        indexCheck: `${currentIndexCheck.mode}: source receipt and index structure; ` +
          (currentIndexCheck.mode === "full" ? "bytes reproduced" : "byte reproduction not performed"),
      },
      historicalOnly: archive.counts.historicalOnly,
      merged: archive.counts.merged,
      registry: { projections: registryResult.projections, frozenPaths: registryResult.frozenPaths },
    },
    null,
    2,
  ),
);
