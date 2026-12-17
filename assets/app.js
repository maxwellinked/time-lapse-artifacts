import { loadSequenceInsertions } from "./sequence-insertions.js?v=20261030-sequence-insertions";
import { loadSelectedFrontIndex, getSelectedFrontForRecord } from "./selected-fronts.js?v=photo-selections-c8a93d435ebd-dec020ec90d9-reviewed-access";
import { loadReviewedPhotographIndex, getReviewedPhotographForRecord } from "./reviewed-photographs.js?v=20261115-reviewed-access-growth";
import { loadCandidatePhotographIndex, getCandidatePhotographForRecord } from "./candidate-photographs.js?v=20261115-candidate-access-growth";
import { referencePreviewPath } from "./reference-preview-paths.js?v=20261025-master-fronts";
import { loadRecords, RecordsDataError, validateCurrentRecordsPayload } from "./data-loader.js?v=20261217-hf-v2.1.1";
import { composeArchive, loadPreviewStatus } from "./archive-layers.js?v=hf-v2.1.1-2ec2ff325edf";
import { UI_TEXTS, evidenceStateLabels, finishScopeLabel, startBasisLabel, confirmationLabel, recordingModeLabel } from "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";
import { loadRealTimeMetadata, createRelatedRecordingsController, realTimeStatusLabel, realTimeDisplayFilename } from "./real-time-recordings.js?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942";
import { getDisplayReference, referenceExclusion, describeReferenceLink, isOwnerConfirmedDisplayDerivative } from "./reference-policy.js?v=20261110-browser-photo-scope";
import { getPhotographDisplayRotation } from "./photograph-orientation.js?v=20261020-owner-rotation";
import { nativeInspectionUrl } from "./native-inspection-links.js?v=20261110-native-companions";
import {
  extendVisibleCount,
  getRecordingPart,
  sortRecordsForDisplay,
} from "./record-sequences.js?v=20261030-sequence-insertions";

const DATA_URL = "data/records.json?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942";
const PAGE_SIZE = 18;
const PREVIEW_DIRECTORY = "previews";
const REFERENCE_URL = "data/physical-references.json?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942";
// Current layer: Hugging Face release v2.1.1. DATA_URL above stays the frozen historical layer.
const CURRENT_DATA_URL = "data/current/records.json?v=hf-v2.1.1-2ec2ff325edffc171e942148c8123b00940f7a32";
const PREVIEW_STATUS_URL = "previews/current-manifest.json";
let referenceLookupPromise;
let selectedFrontLookupPromise;
let reviewedPhotographLookupPromise;
let candidatePhotographLookupPromise;
let referenceEvidencePromise;
let referenceGeneration = 0;
let filterGeneration = 0;
let realTimeLookupPromise;

// Initialize Dynamic Video Preview System
let dynamicPreview;
let previewIntegration;

const state = {
  ready: false,
  loadGeneration: 0,
  records: [],
  filtered: [],
  sequenceDetails: new Map(),
  visibleCount: PAGE_SIZE,
  activeRecord: null,
  // recordData and sourceRevision stay the historical index and its pin; the
  // photograph, real-time and sequence projections are checked against them.
  sourceRevision: null,
  recordData: null,
  currentData: null,
  currentRevision: null,
  recordLayers: new Map(),
  pendingMedia: new Set(),
};

const elements = {
  appearanceButtons: [...document.querySelectorAll("[data-appearance]")],
  featured: document.querySelector("#featured-recording"),
  featuredDate: document.querySelector("#featured-date"),
  featuredMeta: document.querySelector("#featured-meta"),
  openFeatured: document.querySelector("#open-featured"),
  recordCount: document.querySelector("#record-count"),
  dateCoverage: document.querySelector("#date-coverage"),
  filters: document.querySelector("#filters"),
  grid: document.querySelector("#record-grid"),
  resultCount: document.querySelector("#result-count"),
  showMore: document.querySelector("#show-more"),
  retryPhotoFilter: document.querySelector("#retry-photo-filter"),
  dataError: document.querySelector("#data-error"),
  dataErrorMessage: document.querySelector("#data-error-message"),
  retryData: document.querySelector("#retry-data"),
  cardTemplate: document.querySelector("#record-card-template"),
  dialog: document.querySelector("#record-dialog"),
  dialogRecordId: document.querySelector("#dialog-record-id"),
  dialogTitle: document.querySelector("#dialog-title"),
  dialogAnchor: document.querySelector("#dialog-record-anchor"),
  dialogMetadata: document.querySelector("#dialog-metadata"),
  dialogFilename: document.querySelector("#dialog-filename"),
  dialogHash: document.querySelector("#dialog-hash"),
  dialogSource: document.querySelector("#dialog-source"),
  dialogSourceTop: document.querySelector("#dialog-source-top"),
  dialogNativeInspection: document.querySelector("#dialog-native-inspection"),
  dialogPreview: document.querySelector(".dialog-preview"),
  dialogMediaRole: document.querySelector("#dialog-media-role"),
  dialogLayerNotice: document.querySelector("#dialog-layer-notice"),
  dialogMediaNotice: document.querySelector("#dialog-media-notice"),
  loadFullVideo: document.querySelector("#load-full-video"),
  fullVideo: document.querySelector("#full-video"),
  fullVideoStatus: document.querySelector("#full-video-status"),
  previousRecord: document.querySelector("#previous-record"),
  nextRecord: document.querySelector("#next-record"),
  referenceStage: document.querySelector("#dialog-reference-stage"),
  referenceStatus: document.querySelector("#dialog-reference-status"),
  referenceRole: document.querySelector("#dialog-reference-role"),
  referenceFull: document.querySelector("#dialog-reference-full"),
  referenceRepresentation: document.querySelector("#dialog-reference-representation"),
  referenceDetails: document.querySelector("#dialog-reference-details"),
  referenceWork: document.querySelector("#dialog-reference-work"),
  referenceEvidence: document.querySelector("#dialog-reference-evidence"),
  additionalReferences: document.querySelector("#dialog-additional-references"),
  referenceManifest: document.querySelector("#dialog-reference-manifest"),
  pairingClarification: document.querySelector("#dialog-pairing-clarification"),
  relatedRecordings: document.querySelector("#dialog-related-recordings"),
  retryRelated: document.querySelector("#retry-related-recordings"),
};

const relatedRecordings = createRelatedRecordingsController({
  load: () => {
    realTimeLookupPromise ??= loadRealTimeMetadata(state.recordData).catch(error => {
      realTimeLookupPromise = null;
      throw error;
    });
    return realTimeLookupPromise;
  },
  show: result => {
    if (state.activeRecord?.recordId !== result.recordId) return;
    elements.relatedRecordings.replaceChildren();
    elements.relatedRecordings.dataset.state = result.state;
    elements.retryRelated.hidden = result.state !== "unavailable";
    if (result.state !== "ready") {
      elements.relatedRecordings.textContent = result.state === "loading"
        ? "Checking the published real-time index…"
        : "The related-recording index could not load. The real-time list below remains available.";
      return;
    }
    if (!result.records.length) {
      elements.relatedRecordings.textContent = UI_TEXTS.relatedNone;
      return;
    }
    for (const record of result.records) {
      const line = document.createElement("p"), link = document.createElement("a");
      link.href = `real-time-recordings.html#${record.record_id}`;
      link.textContent = realTimeDisplayFilename(record);
      line.append(link, ` — ${realTimeStatusLabel(record.pairing_status)}`);
      elements.relatedRecordings.append(line);
    }
  },
});
elements.retryRelated.addEventListener("click", () => {
  if (state.activeRecord) relatedRecordings.open(state.activeRecord.recordId);
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

function formatDate(date) {
  return dateFormatter.format(new Date(`${date}T12:00:00Z`));
}

function formatTime(time) {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return "Unknown time";
  const [hour, minute] = time.split(":").map(Number);
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function humanizeToken(value) {
  return value
    .split(";")
    .filter(Boolean)
    .map((token) => token.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .join(" + ");
}

function formatDimensions(value) {
  return value.replace("x", " × ");
}

function applyAppearance(appearance) {
  const choice = ["light", "dark", "system"].includes(appearance)
    ? appearance
    : "dark";
  const theme =
    choice === "system"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark"
      : choice;

  document.documentElement.dataset.theme = theme;
  elements.appearanceButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.appearance === choice));
  });
  localStorage.setItem("time-lapse-artifacts-appearance", choice);
}

elements.appearanceButtons.forEach((button) => {
  button.addEventListener("click", () => applyAppearance(button.dataset.appearance));
});

window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  if (localStorage.getItem("time-lapse-artifacts-appearance") === "system") {
    applyAppearance("system");
  }
});

applyAppearance(localStorage.getItem("time-lapse-artifacts-appearance") ?? "dark");

const previewQueue = [];
let activePreviewLoads = 0;
const MAX_ACTIVE_PREVIEW_LOADS = 2;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const previewObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      const shell = entry.target;
      shell.dataset.inView = String(entry.isIntersecting);
      if (entry.isIntersecting) queuePreview(shell, false);
      else pausePreview(shell);
    });
  },
  { rootMargin: "0px 0px 80px", threshold: 0.15 },
);

function preparePreview(shell, record, immediate = false) {
  const video = shell.querySelector("video");
  if (!video) return;

  shell.classList.toggle("landscape", record.orientation === "landscape");
  shell.classList.remove("is-ready", "is-error", "is-pending");
  shell.classList.add("is-loading");
  shell.dataset.previewGeneration = String(Number(shell.dataset.previewGeneration ?? 0) + 1);
  shell.dataset.previewUrl = `${PREVIEW_DIRECTORY}/${record.recordId}.mp4`;
  shell.dataset.recordId = record.recordId;
  shell.dataset.inView = String(immediate);
  delete shell.dataset.previewReady;
  delete shell.dataset.queued;
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.loop = true;
  video.preload = immediate ? "metadata" : "none";

  const status = shell.querySelector(".preview-fallback small, .load-state");
  if (status) status.textContent = "Loading live preview";

  previewObserver.observe(shell);
  if (immediate) queuePreview(shell, true);
}

// A record whose public preview is pending has no preview or anchor file, so
// nothing is requested for it. The shell may be reused (dialog, featured), so
// any earlier load on it is cancelled first; this never sets a video src. The
// shell keeps the record's frame shape, as a public preview would.
function markPreviewPending(shell, record) {
  previewObserver.unobserve(shell);
  const queued = previewQueue.indexOf(shell);
  if (queued >= 0) previewQueue.splice(queued, 1);
  shell.dataset.previewGeneration = String(Number(shell.dataset.previewGeneration ?? 0) + 1);
  delete shell.dataset.previewUrl;
  delete shell.dataset.previewReady;
  delete shell.dataset.queued;
  const video = shell.querySelector("video");
  if (video) {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
  shell.classList.toggle("landscape", record?.orientation === "landscape");
  shell.classList.remove("is-loading", "is-ready");
  shell.classList.add("is-error", "is-pending");
  const s = shell.querySelector(".preview-fallback small, .load-state");
  if (s) s.textContent = UI_TEXTS.pendingPreviewLabel;
}

function queuePreview(shell, priority) {
  if (!shell.isConnected) return;
  if (shell.dataset.previewReady === "true") {
    playPreview(shell);
    return;
  }
  if (shell.dataset.queued === "true") return;
  shell.dataset.queued = "true";
  if (priority) previewQueue.unshift(shell);
  else previewQueue.push(shell);
  processPreviewQueue();
}

function processPreviewQueue() {
  while (activePreviewLoads < MAX_ACTIVE_PREVIEW_LOADS && previewQueue.length) {
    const shell = previewQueue.shift();
    if (!shell?.isConnected) continue;
    loadPreview(shell);
  }
}

async function loadPreview(shell) {
  const video = shell.querySelector("video");
  const source = shell.dataset.previewUrl;
  if (!video || !source) return finishPreview(shell, false);

  activePreviewLoads += 1;
  const generation = shell.dataset.previewGeneration;
  let finished = false;
  let timeoutId;

  const finish = (success) => {
    if (finished) return;
    finished = true;
    clearTimeout(timeoutId);
    video.removeEventListener("canplay", onCanPlay);
    video.removeEventListener("error", onError);
    if (shell.dataset.previewGeneration !== generation) {
      activePreviewLoads = Math.max(0, activePreviewLoads - 1);
      processPreviewQueue();
      return;
    }
    finishPreview(shell, success);
  };

  const onCanPlay = () => finish(true);
  const onError = () => finish(false);

  // Try dynamic preview generation if available
  if (dynamicPreview && shell.dataset.recordId) {
    try {
      const record = state.records.find(r => r.recordId === shell.dataset.recordId);
      if (record && record.videoUrl) {
        const preview = await dynamicPreview.generatePreview(
          shell.dataset.recordId,
          record.videoUrl,
          {
            startTime: Math.max(0, (record.durationSeconds || 30) - 5),
            duration: 3000
          }
        );
        dynamicPreview.loadPreviewInElement(shell, preview);
        finish(true);
        return;
      }
    } catch (error) {
      console.warn("Dynamic preview generation failed, falling back to standard preview", error);
    }
  }

  // Fall back to standard preview loading
  video.addEventListener("canplay", onCanPlay, { once: true });
  video.addEventListener("error", onError, { once: true });
  video.preload = "auto";
  video.src = source;
  video.load();
  timeoutId = window.setTimeout(() => finish(false), 15000);
}

function finishPreview(shell, success) {
  shell.classList.remove("is-loading");
  shell.classList.toggle("is-ready", success);
  shell.classList.toggle("is-error", !success);
  shell.dataset.previewReady = String(success);
  const status = shell.querySelector(".preview-fallback small, .load-state");
  if (status && !success) status.textContent = "Preview unavailable";
  delete shell.dataset.queued;
  activePreviewLoads = Math.max(0, activePreviewLoads - 1);
  if (success) playPreview(shell);
  processPreviewQueue();
}

function playPreview(shell) {
  const video = shell.querySelector("video");
  if (
    !video ||
    shell.dataset.previewReady !== "true" ||
    shell.dataset.inView !== "true" ||
    reducedMotion.matches
  ) {
    return;
  }
  video.play().catch(() => {
    // The loaded frame remains visible if autoplay is unavailable.
  });
}

function pausePreview(shell) {
  shell.querySelector("video")?.pause();
}

reducedMotion.addEventListener("change", () => {
  document.querySelectorAll(".preview-shell").forEach((shell) => {
    if (reducedMotion.matches) pausePreview(shell);
    else playPreview(shell);
  });
});

function valuesFromRecords(field, split = false) {
  const values = state.records.flatMap((record) => {
    const value = record[field];
    return split ? value.split(";") : [value];
  });
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function fillSelect(name, values, labeler = humanizeToken) {
  const select = elements.filters.elements[name];
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = labeler(value);
    select.append(option);
  });
}

function populateFilters() {
  for (const name of ["year", "tool", "dimensions"]) {
    const select = elements.filters.elements[name];
    select.querySelectorAll("option:not(:first-child)").forEach((option) => option.remove());
  }
  fillSelect(
    "year",
    [...new Set(state.records.map((record) => record.date.slice(0, 4)))].sort(),
    (value) => value,
  );
  fillSelect("tool", valuesFromRecords("tool", true));
  fillSelect("dimensions", valuesFromRecords("dimensions"), formatDimensions);
}

function recordMatches(record, field, expected) {
  if (!expected) return true;
  if (field === "tool") {
    return record[field].split(";").includes(expected);
  }
  return record[field] === expected;
}

async function applyFilters() {
  if (!state.ready) return;
  const generation = ++filterGeneration;
  const loadGeneration = state.loadGeneration;
  const isCurrent = () => state.ready && state.loadGeneration === loadGeneration && generation === filterGeneration;
  const formData = new FormData(elements.filters);
  const query = String(formData.get("search") ?? "").trim().toLowerCase();
  const year = String(formData.get("year") ?? "");
  const order = String(formData.get("order") ?? "desc");
  const withPhotograph = formData.get("photograph") === "with";
  let photoLookup = null;
  let reviewedLookup = null;
  let photoFilterFailed = false;
  elements.retryPhotoFilter.hidden = true;

  if (withPhotograph) {
    elements.grid.setAttribute("aria-busy", "true");
    elements.showMore.disabled = true;
    elements.resultCount.textContent = "Loading photograph availability… Previous results remain below.";
    try {
      [photoLookup, reviewedLookup] = await Promise.all([loadSelectedFrontLookup(), loadReviewedPhotographLookup()]);
    } catch {
      if (!isCurrent()) return;
      // Preserve browsing when the optional lookup is unavailable.
      elements.filters.elements.photograph.value = "";
      photoFilterFailed = true;
    }
    if (!isCurrent()) return;
  }
  elements.grid.removeAttribute("aria-busy");
  elements.showMore.disabled = false;

  state.filtered = state.records.filter((record) => {
    const searchable = [
      record.recordId,
      record.filename,
      record.date,
      record.time,
      record.tool,
      record.medium,
      record.support,
      record.dimensions,
    ]
      .join(" ")
      .toLowerCase();

    return (
      (!query || searchable.includes(query)) &&
      (!year || record.date.startsWith(year)) &&
      (!photoLookup || Boolean(getSelectedFrontForRecord(photoLookup, record.recordId) ||
        getReviewedPhotographForRecord(reviewedLookup, record.recordId))) &&
      recordMatches(record, "tool", String(formData.get("tool") ?? "")) &&
      recordMatches(record, "dimensions", String(formData.get("dimensions") ?? ""))
    );
  });

  state.filtered = sortRecordsForDisplay(state.filtered, order, state.sequenceDetails);

  state.visibleCount = PAGE_SIZE;
  renderRecords();
  if (photoFilterFailed) {
    elements.resultCount.textContent += " Photograph filter unavailable; showing all matching recordings.";
    elements.retryPhotoFilter.hidden = false;
  }
}

function renderRecords() {
  if (!state.ready) return;
  elements.grid.replaceChildren();
  state.visibleCount = extendVisibleCount(
    state.filtered,
    state.visibleCount,
    state.sequenceDetails,
  );
  const visible = state.filtered.slice(0, state.visibleCount);
  const fragment = document.createDocumentFragment();
  const previews = [];

  visible.forEach((record) => {
    const card = elements.cardTemplate.content.firstElementChild.cloneNode(true);
    const button = card.querySelector(".record-open");
    const preview = card.querySelector(".record-preview");
    const sequence = state.sequenceDetails.get(record.recordId);
    const recordingPart = sequence?.explicit ? sequence : getRecordingPart(record.filename);
    const accessiblePosition = sequence?.explicit
      ? `, ${sequence.label}, filename ${record.filename}`
      : recordingPart ? ` part ${recordingPart.number}` : "";
    const pending = state.pendingMedia.has(record.recordId);
    const historical = state.recordLayers.get(record.recordId) === "historical";

    button.setAttribute(
      "aria-label",
      `Open recording${accessiblePosition} from ${formatDate(
        record.date,
      )} at ${formatTime(record.time)}${historical ? UI_TEXTS.ariaHistorical : ""}${pending ? UI_TEXTS.ariaPending : ""}`,
    );
    card.querySelector(".preview-fallback strong").textContent = record.date.slice(0, 4);
    card.querySelector(".record-id").textContent = record.recordId;
    if (historical) {
      const layerLabel = card.querySelector(".record-layer");
      layerLabel.textContent = UI_TEXTS.historicalBadge;
      layerLabel.hidden = false;
    }
    if (!pending) {
      card.querySelector(".record-anchor-image").src = `assets/record-anchors/${record.recordId}.webp`;
    } else {
      card.querySelector(".record-anchor-image").hidden = true;
    }
    if (recordingPart) {
      const partLabel = card.querySelector(".record-part");
      partLabel.textContent = recordingPart.label;
      partLabel.hidden = false;
    }
    card.querySelector(".record-date").textContent = formatDate(record.date);
    card.querySelector(".record-facts").textContent = [
      formatTime(record.time),
      humanizeToken(record.tool),
      formatDimensions(record.dimensions),
      formatDuration(record.durationSeconds),
    ].join(" · ");
    button.addEventListener("click", () => openRecord(record));
    fragment.append(card);
    if (!pending) previews.push([preview, record]);
    else markPreviewPending(preview, record);
  });

  elements.grid.append(fragment);
  previews.forEach(([preview, record]) => preparePreview(preview, record));
  elements.resultCount.textContent = `${state.filtered.length.toLocaleString()} recording${
    state.filtered.length === 1 ? "" : "s"
  }`;
  elements.showMore.hidden = state.visibleCount >= state.filtered.length;
}

function renderFeatured() {
  if (!state.ready) return;
  // The newest record with a public preview; pending records have none yet.
  const record = state.records.find((r) => !state.pendingMedia.has(r.recordId)) ?? state.records[0];
  const shell = elements.featured.querySelector(".preview-shell");
  elements.featuredDate.textContent = formatDate(record.date);
  elements.featuredMeta.textContent = `${formatTime(record.time)} · ${humanizeToken(
    record.tool,
  )} · ${formatDimensions(record.dimensions)} · ${formatDuration(record.durationSeconds)}`;
  elements.openFeatured.addEventListener("click", () => openRecord(record));
  if (state.pendingMedia.has(record.recordId)) markPreviewPending(shell, record);
  else preparePreview(shell, record, true);
}

function metadataRow(term, description) {
  const wrapper = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = term;
  dd.textContent = description;
  wrapper.append(dt, dd);
  return wrapper;
}

// A row only for a non-empty string value; null or absent values show no row.
function optionalRow(term, description) {
  return typeof description === "string" && description !== "" ? [metadataRow(term, description)] : [];
}

function referenceRole(image) {
  if (image.view_purpose === "supplemental_documentation") return "Supplemental documentation only";
  if (image.inspection_resolution_class === "limited_resolution_full_drawing_reference") return "Full-drawing reference · limited resolution";
  if (image.inspection_resolution_class === "native_full_resolution_inspection") return "Full-drawing reference · native resolution";
  throw new Error("Unknown photograph resolution");
}

function referencePresentation(image, additional = false) {
  const sources = {
    exact_confirmed_source_bytes: "Source representation: exact confirmed source bytes.",
    owner_confirmed_display_derivative: "Source representation: owner-confirmed public display JPEG; limited derivative, not original source bytes.",
    inferred_same_capture_export_variant: additional
      ? "Source representation: inferred same capture export variant."
      : "Source representation: inferred same-capture export variant.",
    exact_historical_reference_bytes: "Source representation: exact historically bound reference bytes.",
    provenance_bound_review_derivative: "Source representation: provenance-bound review JPEG; original unavailable; limited representation.",
  };
  const source = sources[image.source_binding_method];
  if (!source) throw new Error("Unknown photograph source representation");
  return source;
}

async function loadReferenceEvidence(lookupSha256) {
  if (!/^[a-f0-9]{64}$/.test(lookupSha256 ?? "")) return null;
  if (!referenceEvidencePromise) {
    referenceEvidencePromise = (async () => {
      const response = await fetch("data/reference-link-evidence.json?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("Qualified-link evidence unavailable");
      const evidence = await response.json();
      if (evidence.schemaVersion !== 1 || evidence.sourceRevision !== state.sourceRevision) {
        throw new Error("Qualified-link evidence snapshot differs");
      }
      return evidence;
    })().catch(() => { referenceEvidencePromise = null; return null; });
  }
  const evidence = await referenceEvidencePromise;
  if (evidence?.lookupSha256 !== lookupSha256) {
    referenceEvidencePromise = null;
    return null;
  }
  return evidence;
}

async function loadReferenceLookup() {
  if (!referenceLookupPromise) {
    referenceLookupPromise = (async () => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(REFERENCE_URL, { signal: controller.signal });
        if (!response.ok) throw new Error("Reference lookup unavailable");
        const bytes = await response.arrayBuffer();
        const payload = JSON.parse(new TextDecoder().decode(bytes));
        // The photograph projection is pinned to the historical index, not the merged browse list.
        const ids = new Set(state.recordData.records.map((record) => record.recordId));
        if (payload.sourceRevision !== state.sourceRevision || !payload.records ||
            Object.keys(payload.records).length !== ids.size) throw new Error("Reference snapshot differs from recording index");
        const prefix = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${state.sourceRevision}/Physical_References/Photographs/images/`;
        for (const [id, entry] of Object.entries(payload.records)) {
          if (!ids.has(id) || !entry || !Array.isArray(entry.additionalReferences)) throw new Error("Invalid reference entry");
          const images = [entry.mainImage, ...entry.additionalReferences].filter(Boolean);
          const primary = images.filter((image) => image.view_purpose === "primary_inspection");
          const expectedSelection = primary.length === 1 ? "primary_inspection"
            : !primary.length && images.length === 1 ? "single_supplemental"
              : images.length ? "selection_unresolved"
                : entry.workId ? "missing_public_photo" : "missing_work_link";
          const selected = expectedSelection === "primary_inspection" ? primary[0]
            : expectedSelection === "single_supplemental" ? images[0] : null;
          if (entry.referenceCount !== images.length || entry.primaryReferenceCount !== primary.length ||
              entry.selectionStatus !== expectedSelection || entry.mainImage !== selected ||
              entry.clarification !== (selected ? "Same registered work. The photograph does not establish this recording’s endpoint." : "")) {
            throw new Error("Inconsistent reference selection");
          }
          for (const image of images) {
            const relationship = [image.relationship_status, image.evidence_class,
              image.authority_class, image.derivation_method].join("|");
            const sourceBindings = relationship === "owner_confirmed|direct_owner_confirmed|owner_direct|direct_confirmation"
              ? ["exact_confirmed_source_bytes", "inferred_same_capture_export_variant", "owner_confirmed_display_derivative"]
              : relationship === "proposed|deterministic_transitive_bridge|derived_from_owner_confirmed_edges|transitive_closure"
                ? ["exact_historical_reference_bytes", "provenance_bound_review_derivative"] : [];
            const validRole = image.view_purpose === "primary_inspection"
              ? ["native_full_resolution_inspection", "limited_resolution_full_drawing_reference"].includes(image.inspection_resolution_class)
              : image.view_purpose === "supplemental_documentation" && image.inspection_resolution_class === "supplemental_documentation";
            const validReview = image.source_binding_method !== "provenance_bound_review_derivative" ||
              (image.inspection_resolution_class !== "native_full_resolution_inspection" &&
                image.processing_method === "jpeg_metadata_only_codestream_unchanged");
            const validDisplayDerivative = image.source_binding_method !== "owner_confirmed_display_derivative" ||
              isOwnerConfirmedDisplayDerivative(image);
            if (image.work_id !== entry.workId || image.image_role !== "drawing_reference" ||
                !/^[a-f0-9]{64}$/.test(image.sha256) ||
                !image.fullResolutionUrl?.startsWith(prefix + entry.workId + "/") ||
                !validRole || !validReview || !validDisplayDerivative || !sourceBindings.includes(image.source_binding_method) ||
                image.processing_spec !== "Physical_References/Photographs/PROCESSING.json" ||
                !(image.processing_method === "public_display_JPEG_bytes_unchanged" ? isOwnerConfirmedDisplayDerivative(image)
                  : ["jpeg_metadata_only_codestream_unchanged", "embedded_primary_JPEG_codestream_and_ICC_preserved"].includes(image.processing_method))) {
              throw new Error("Invalid reference relationship or source URL");
            }
          }
        }
        let lookupSha256 = null;
        try {
          const digest = await window.crypto.subtle.digest("SHA-256", bytes);
          lookupSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
        } catch {
          // Qualified links remain accessible when byte-bound support cannot be checked.
        }
        return { ...payload, lookupSha256 };
      } finally {
        window.clearTimeout(timeout);
      }
    })().catch((error) => {
      referenceLookupPromise = null;
      throw error;
    });
  }
  return referenceLookupPromise;
}

async function loadSelectedFrontLookup() {
  if (!selectedFrontLookupPromise) {
    selectedFrontLookupPromise = loadReferenceLookup()
      .then((references) => loadSelectedFrontIndex(state.recordData, references))
      .catch((error) => { selectedFrontLookupPromise = null; throw error; });
  }
  return selectedFrontLookupPromise;
}

async function loadReviewedPhotographLookup() {
  if (!reviewedPhotographLookupPromise) {
    reviewedPhotographLookupPromise = loadReferenceLookup()
      .then((references) => loadReviewedPhotographIndex(state.recordData, references))
      .catch((error) => { reviewedPhotographLookupPromise = null; throw error; });
  }
  return reviewedPhotographLookupPromise;
}

async function loadCandidatePhotographLookup() {
  if (!candidatePhotographLookupPromise) {
    candidatePhotographLookupPromise = loadReferenceLookup()
      .then((references) => loadCandidatePhotographIndex(state.recordData, references))
      .catch((error) => { candidatePhotographLookupPromise = null; throw error; });
  }
  return candidatePhotographLookupPromise;
}

function clearReference() {
  referenceGeneration += 1;
  elements.referenceStage.querySelector("img")?.remove();
  elements.referenceStage.hidden = true;
  elements.referenceStatus.hidden = false;
  elements.referenceFull.hidden = true;
  elements.referenceFull.removeAttribute("href");
  elements.referenceRepresentation.hidden = true;
  elements.referenceDetails.hidden = true;
  elements.referenceDetails.open = false;
  elements.additionalReferences.replaceChildren();
  elements.pairingClarification.hidden = true;
}

async function renderReference(record) {
  clearReference();
  const generation = referenceGeneration;
  const isCurrent = () => referenceGeneration === generation && state.activeRecord?.recordId === record.recordId;
  elements.referenceRole.textContent = "Loading reference…";
  elements.referenceStatus.textContent = "Loading physical reference…";
  try {
    const payload = await loadReferenceLookup();
    if (!isCurrent()) return;
    // Records added after the historical photograph projection have no entry in it:
    // no photograph is shown, and only an owner-confirmed current work link counts.
    const entry = payload.records[record.recordId] ?? {
      workId: record.workLinkConfirmation === "owner_confirmed" ? record.workId : null,
      referenceCount: 0, additionalReferences: [],
    };
    const selectedFront = getSelectedFrontForRecord(await loadSelectedFrontLookup(), record.recordId);
    if (!isCurrent()) return;
    const image = getDisplayReference(entry);
    const reviewed = entry.workId && !selectedFront && !image
      ? getReviewedPhotographForRecord(await loadReviewedPhotographLookup(), record.recordId) : null;
    const candidate = !entry.workId
      ? getCandidatePhotographForRecord(await loadCandidatePhotographLookup().catch(() => null), record.recordId) : null;
    if (!isCurrent()) return;
    if (selectedFront) {
      elements.referenceRole.textContent = "Owner-confirmed selected front";
      elements.referenceFull.href = selectedFront.downloadUrl ?? selectedFront.displayUrl;
      elements.referenceFull.textContent = selectedFront.downloadUrl ? `${selectedFront.downloadLabel} ↗` : "Open selected display photograph ↗";
      elements.referenceFull.hidden = false;
      elements.referenceRepresentation.textContent = selectedFront.downloadUrl ? `Small display preview. Download: ${selectedFront.downloadDimensions} JPEG; camera originals remain separate.` : "Limited display JPEG; original source files are not represented by this display.";
      elements.referenceRepresentation.hidden = false;
      elements.pairingClarification.textContent = "Owner-confirmed drawing. The photograph does not establish this recording’s endpoint.";
      elements.pairingClarification.hidden = false;
      const photograph = document.createElement("img");
      photograph.alt = "Selected front photograph of the registered drawing";
      photograph.decoding = "async";
      // Candidate pixels are normalized and hash-bound; do not apply legacy source rotation.
      photograph.addEventListener("load", () => { if (isCurrent()) elements.referenceStatus.hidden = true; }, {once:true});
      photograph.addEventListener("error", () => {
        if (!isCurrent()) return;
        photograph.remove(); elements.referenceStage.hidden = true; elements.referenceStatus.hidden = false;
        elements.referenceStatus.textContent = "The selected photograph could not load. Reference details remain available.";
      }, {once:true});
      elements.referenceStatus.textContent = "Loading photograph…";
      elements.referenceStage.append(photograph);
      elements.referenceStage.hidden = false;
      photograph.src = selectedFront.displayUrl;
    } else if (reviewed) {
      elements.referenceRole.textContent = reviewed.evidenceClass === "owner_confirmed_work_photo_association"
        ? "Owner-associated drawing photograph" : "Creator-supplied drawing photograph";
      elements.referenceFull.href = reviewed.fullResolutionUrl;
      elements.referenceFull.textContent = "Open full-resolution photograph ↗";
      elements.referenceFull.hidden = false;
      elements.referenceRepresentation.textContent = `Small display preview. Published photograph: ${reviewed.displayDimensions} JPEG.`;
      elements.referenceRepresentation.hidden = false;
      elements.pairingClarification.textContent = reviewed.qualification;
      elements.pairingClarification.hidden = false;
      const photograph = document.createElement("img");
      photograph.alt = "Published reference photograph of the associated drawing";
      photograph.decoding = "async";
      photograph.addEventListener("load", () => { if (isCurrent()) elements.referenceStatus.hidden = true; }, {once:true});
      photograph.addEventListener("error", () => {
        if (!isCurrent()) return;
        photograph.remove(); elements.referenceStage.hidden = true; elements.referenceStatus.hidden = false;
        elements.referenceStatus.textContent = UI_TEXTS.referencePreviewError;
      }, {once:true});
      elements.referenceStatus.textContent = "Loading photograph…";
      elements.referenceStage.append(photograph);
      elements.referenceStage.hidden = false;
      photograph.src = reviewed.displayUrl;
      elements.referenceWork.textContent = reviewed.workId;
      elements.referenceEvidence.textContent = reviewed.evidenceBasis;
      elements.referenceManifest.href = reviewed.sourceMetadataUrl;
      elements.referenceDetails.hidden = false;
    } else if (!image) {
      [elements.referenceRole.textContent, elements.referenceStatus.textContent] = referenceExclusion(entry);
      if (candidate) {
        elements.referenceRole.textContent = "Candidate photograph available";
        elements.referenceStatus.textContent = candidate.qualification;
        elements.referenceFull.textContent = `Download candidate photograph (DNG, ${(candidate.sizeBytes / 1000000).toFixed(1)} MB) ↗`;
        elements.referenceFull.href = candidate.downloadUrl;
        elements.referenceFull.hidden = false;
        elements.referenceWork.textContent = "No assigned work ID";
        elements.referenceEvidence.textContent = candidate.associationBasis;
        elements.referenceManifest.href = candidate.sourceMetadataUrl;
        elements.referenceDetails.hidden = false;
      }
    } else {
      const useSource = Math.max(Number(image.width_px), Number(image.height_px)) <= 1024 &&
        Number(image.size_bytes) <= 512 * 1024;
      elements.referenceRole.textContent = referenceRole(image);
      elements.referenceFull.href = image.fullResolutionUrl;
      elements.referenceFull.textContent = image.source_binding_method === "owner_confirmed_display_derivative"
        ? "Open published display photograph ↗" : "Open full-resolution photograph ↗";
      elements.referenceFull.hidden = false;
      elements.referenceRepresentation.textContent = `${useSource ? "" : "Display-sized preview. "}${referencePresentation(image)}`;
      elements.referenceRepresentation.hidden = false;
      elements.pairingClarification.textContent = "Owner-confirmed drawing. The photograph does not establish this recording’s endpoint.";
      elements.pairingClarification.hidden = false;
      const photograph = document.createElement("img");
      photograph.alt = `${useSource ? "Physical reference photograph" : "Display-sized physical reference photograph"} — ${referenceRole(image)}`;
      photograph.decoding = "async";
      if (getPhotographDisplayRotation(image) === 90) photograph.classList.add("owner-rotation-clockwise");
      photograph.addEventListener("load", () => {
        if (isCurrent()) elements.referenceStatus.hidden = true;
      }, { once: true });
      photograph.addEventListener("error", () => {
        if (!isCurrent()) return;
        photograph.remove();
        elements.referenceStage.hidden = true;
        elements.referenceStatus.hidden = false;
        elements.referenceStatus.textContent = UI_TEXTS.photographError;
      }, { once: true });
      elements.referenceStatus.textContent = "Loading photograph…";
      elements.referenceStage.append(photograph);
      elements.referenceStage.hidden = false;
      photograph.src = useSource ? image.fullResolutionUrl : referencePreviewPath(image.sha256);
    }
    if (entry.referenceCount) {
      const photographs = [entry.mainImage, ...entry.additionalReferences].filter(Boolean);
      const evidence = photographs.some((photo) => photo.relationship_status === "proposed")
        ? await loadReferenceEvidence(payload.lookupSha256) : null;
      if (!isCurrent()) return;
      elements.referenceWork.textContent = `Recording belongs to registered work: ${entry.workId}`;
      elements.referenceEvidence.textContent = selectedFront
        ? "Earlier reference records retain their recorded evidence and qualifications. These are separate from the selected front above and do not establish this recording’s endpoint."
        : "Links below retain their own identification and source limits. They do not establish this recording’s endpoint or photograph-to-video alignment.";
      for (const photo of photographs) {
        if (!selectedFront && photo === image) continue;
        const description = describeReferenceLink(entry, photo, evidence, state.sourceRevision);
        const paragraph = document.createElement("p");
        const link = document.createElement("a");
        link.href = photo.fullResolutionUrl;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = `${description.title} ↗`;
        const detail = document.createElement("small");
        detail.textContent = `${referenceRole(photo)}. ${description.detail} ${referencePresentation(photo, true)}${description.surfaceScope ? ` Recorded surface scope: ${description.surfaceScope.replaceAll("_", " ")}.` : ""}${description.caution ? ` Source caution: ${description.caution}` : ""}`;
        paragraph.append(link, document.createElement("br"), detail);
        elements.additionalReferences.append(paragraph);
        if (!selectedFront && !image && photo === entry.mainImage && description.supportedIndirect) {
          elements.referenceRole.textContent = "Supported indirect reference";
          elements.referenceStatus.textContent = "An indirect photograph-to-work link is supported by public premises. Its status remains proposed, so no primary photograph is displayed. The qualified link is in Reference details.";
        }
      }
      elements.referenceManifest.href = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/${state.sourceRevision}/Physical_References/Photographs/manifest.csv`;
      elements.referenceDetails.hidden = false;
    }
  } catch {
    if (!isCurrent()) return;
    elements.referenceRole.textContent = "Reference lookup unavailable";
    elements.referenceStatus.textContent = "The reference lookup could not load. Recording playback remains available.";
  }
}

function renderDialog(record) {
  if (!state.ready) return;
  state.activeRecord = record;
  const pending = state.pendingMedia.has(record.recordId);
  const historical = state.recordLayers.get(record.recordId) === "historical";
  elements.dialogRecordId.textContent = `Standard Time Lapse · ${record.recordId}`;
  if (pending) {
    elements.dialogAnchor.removeAttribute("src");
    elements.dialogAnchor.hidden = true;
  } else {
    elements.dialogAnchor.hidden = false;
    elements.dialogAnchor.src = `assets/record-anchors/${record.recordId}.webp`;
  }
  elements.dialogTitle.textContent = `${formatDate(record.date)} — ${formatTime(record.time)}`;
  elements.dialogLayerNotice.textContent = historical ? UI_TEXTS.historicalRecordNotice : UI_TEXTS.currentRecordNotice;
  elements.dialogMediaRole.textContent = pending ? UI_TEXTS.dialogRolePending : UI_TEXTS.dialogRoleDefault;
  elements.dialogMediaNotice.hidden = !pending;
  elements.dialogMediaNotice.textContent = pending ? UI_TEXTS.pendingMediaNotice : "";
  elements.dialogFilename.textContent = record.filename;
  elements.dialogHash.textContent = record.integrityReference;
  elements.dialogSource.href = record.sourceUrl;
  elements.dialogSourceTop.href = record.sourceUrl;
  const nativeUrl = nativeInspectionUrl(record);
  elements.dialogNativeInspection.hidden = !nativeUrl;
  if (nativeUrl) {
    elements.dialogNativeInspection.href = nativeUrl;
    // The native frames come from a historical derived pack, not the current index.
    elements.dialogNativeInspection.textContent = UI_TEXTS.nativeInspectionLink;
  } else elements.dialogNativeInspection.removeAttribute("href");
  const sequence = state.sequenceDetails.get(record.recordId);
  elements.dialogMetadata.replaceChildren(
    ...(sequence?.explicit ? [
      metadataRow("Recording sequence", sequence.label),
      metadataRow("Sequence membership", "Owner-confirmed"),
      metadataRow("Order evidence", "Visual inference with device metadata corroboration"),
      metadataRow("Gapless capture", "Not established"),
    ] : []),
    metadataRow("Index layer", historical ? UI_TEXTS.indexLayerHistorical : UI_TEXTS.indexLayerCurrent),
    metadataRow("Recording mode", recordingModeLabel(record.recordingMode)),
    metadataRow("Acquisition protocol", record.captureType),
    metadataRow("Finish date", record.date),
    metadataRow(
      "Finish time",
      record.time ? `${formatTime(record.time)} (documented local time)` : "Unknown time",
    ),
    metadataRow("Instrument", humanizeToken(record.tool)),
    metadataRow("Medium", humanizeToken(record.medium)),
    metadataRow("Surface", humanizeToken(record.support)),
    metadataRow("Dimensions", formatDimensions(record.dimensions)),
    metadataRow("Encoded video duration", formatDuration(record.durationSeconds)),
    // Record evidence, work identity and timing evidence from the current
    // Hugging Face index; historical-only records have no current values to show.
    // The metadata.csv notes, provenance_status and evidence_method values are
    // shown verbatim (Hugging Face declares no vocabulary for the last two).
    ...(historical ? [] : [
      ...optionalRow("Record qualification", record.recordNotes),
      ...optionalRow("Provenance status", record.provenanceStatus),
      ...optionalRow("Evidence method", record.evidenceMethod),
      metadataRow("Work identity", record.workId),
      metadataRow("Work link", confirmationLabel(record.workLinkConfirmation)),
      metadataRow("Work link evidence", evidenceStateLabels(record.workLinkEvidenceState)),
      ...optionalRow("Work link qualification", record.workLinkNotes),
      metadataRow("Finish label scope", finishScopeLabel(record.finishLabelScope)),
      metadataRow("Recording start (device filename)", record.recordingStartLocal ?? UI_TEXTS.recordingStartNotEstablished),
      metadataRow("Recording start basis", startBasisLabel(record.recordingStartBasis)),
    ]),
  );

  relatedRecordings.open(record.recordId);

  resetDialogVideo();
  if (pending) markPreviewPending(elements.dialogPreview, record);
  else preparePreview(elements.dialogPreview, record, true);
  renderReference(record);

  const currentIndex = state.filtered.findIndex((item) => item.recordId === record.recordId);
  elements.previousRecord.disabled = currentIndex <= 0;
  elements.nextRecord.disabled = currentIndex < 0 || currentIndex >= state.filtered.length - 1;
  elements.previousRecord.dataset.index = String(currentIndex - 1);
  elements.nextRecord.dataset.index = String(currentIndex + 1);
}

function openRecord(record, updateHash = true) {
  if (!state.ready || !state.records.includes(record)) return;
  renderDialog(record);
  if (!elements.dialog.open) elements.dialog.showModal();
  if (updateHash) history.replaceState(null, "", `#record=${record.recordId}`);
}

function resetDialogVideo() {
  elements.fullVideo.pause();
  elements.fullVideo.removeAttribute("src");
  elements.fullVideo.load();
  elements.fullVideo.hidden = true;
  elements.fullVideoStatus.hidden = true;
  elements.fullVideoStatus.textContent = "";
  elements.dialogPreview.hidden = false;
  pausePreview(elements.dialogPreview);
  elements.loadFullVideo.hidden = false;
}

elements.loadFullVideo.addEventListener("click", async () => {
  if (!state.ready || !state.activeRecord) return;
  pausePreview(elements.dialogPreview);
  elements.dialogPreview.hidden = true;
  elements.loadFullVideo.hidden = true;
  elements.fullVideo.hidden = false;
  elements.fullVideo.src = state.activeRecord.videoUrl;
  elements.fullVideo.preload = "metadata";
  elements.fullVideo.load();
  try {
    await elements.fullVideo.play();
  } catch {
    // Native controls remain available when a browser blocks programmatic playback.
  }
});

// Source files on Hugging Face require approved access; code 3 is a decode failure.
elements.fullVideo.addEventListener("error", () => {
  if (!state.activeRecord) return;
  elements.fullVideoStatus.hidden = false;
  elements.fullVideoStatus.textContent = elements.fullVideo.error?.code === 3
    ? UI_TEXTS.fullVideoDecodeError
    : UI_TEXTS.fullVideoAccessError;
});

function navigateDialog(button) {
  if (!state.ready) return;
  const index = Number(button.dataset.index);
  const record = state.filtered[index];
  if (record) openRecord(record);
}

elements.previousRecord.addEventListener("click", () => navigateDialog(elements.previousRecord));
elements.nextRecord.addEventListener("click", () => navigateDialog(elements.nextRecord));

elements.dialog.addEventListener("close", () => {
  if (elements.dialog.open) return;
  relatedRecordings.clear();
  clearReference();
  resetDialogVideo();
  state.activeRecord = null;
  if (location.hash.startsWith("#record=")) {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
  }
});

elements.showMore.addEventListener("click", () => {
  if (!state.ready) return;
  state.visibleCount += PAGE_SIZE;
  renderRecords();
});

elements.filters.addEventListener("input", applyFilters);
elements.filters.addEventListener("change", (event) => {
  // Search already updates on input; rerendering on blur would discard a card click.
  if (event.target !== elements.filters.elements.search) applyFilters();
});
elements.filters.addEventListener("reset", () => window.setTimeout(applyFilters));
elements.retryPhotoFilter.addEventListener("click", () => {
  elements.filters.elements.photograph.value = "with";
  applyFilters();
});

function openHashRecord() {
  if (!state.ready) return;
  const match = location.hash.match(/^#record=(tla-[a-f0-9]+)$/);
  if (!match) {
    if (elements.dialog.open) elements.dialog.close();
    return;
  }
  if (!state.records.length) return;
  const record = state.records.find((item) => item.recordId === match[1]);
  if (record) openRecord(record, false);
}

window.addEventListener("hashchange", openHashRecord);

// Cleanup on page unload
window.addEventListener("beforeunload", () => {
  if (previewIntegration) {
    previewIntegration.cleanup();
  }
  if (dynamicPreview) {
    dynamicPreview.clearCache();
  }
});

async function initialize() {
  const generation = (state.loadGeneration ?? 0) + 1;
  state.loadGeneration = generation;
  const isCurrent = () => generation === state.loadGeneration;
  const clearState = () => Object.assign(state, {
    ready: false, records: [], filtered: [], sourceRevision: null,
    recordData: null, sequenceDetails: new Map(), activeRecord: null,
    currentData: null, currentRevision: null, recordLayers: new Map(), pendingMedia: new Set(),
  });
  // A retry revokes every prior filter callback before starting any request.
  filterGeneration += 1;
  clearState();
  if (elements.dialog?.open) elements.dialog.close();
  elements.showMore.disabled = true;
  elements.grid.removeAttribute("aria-busy");
  elements.retryData.disabled = true;
  elements.dataError.hidden = true;
  elements.resultCount.textContent = "Loading records…";

  try {
    // Initialize Dynamic Preview System
    if (typeof DynamicVideoPreview !== 'undefined') {
      dynamicPreview = new DynamicVideoPreview({
        outputQuality: 'medium',
        previewDuration: 3000,
        frameRate: 24
      });
      previewIntegration = new PreviewShellIntegration(dynamicPreview);
      console.log('Dynamic preview system initialized');
    }

    const [payload, currentPayload, previewStatus] = await Promise.all([
      loadRecords(DATA_URL),
      loadRecords(CURRENT_DATA_URL, { validate: validateCurrentRecordsPayload }),
      loadPreviewStatus(PREVIEW_STATUS_URL),
    ]);
    if (!isCurrent()) return;
    // Historical sequence insertions stay bound to the historical index and its pin.
    const projection = await loadSequenceInsertions(
      `data/sequence-insertions.json?v=${payload.sourceRevision}`, payload.records, payload.sourceRevision,
    );
    if (!isCurrent()) return;
    const archive = composeArchive({ historical: payload, historicalProjection: projection, current: currentPayload, previewStatus });
    // Publish one validated snapshot; pending and failed loads expose no records.
    Object.assign(state, {
      records: archive.records, recordData: payload, sourceRevision: payload.sourceRevision,
      currentData: currentPayload, currentRevision: currentPayload.sourceRevision,
      sequenceDetails: archive.sequenceDetails, recordLayers: archive.layers, pendingMedia: archive.pendingMedia, ready: true,
    });

    elements.recordCount.textContent = UI_TEXTS.recordCount(archive.counts.current, archive.counts.historicalOnly);
    const oldest = state.records.at(-1);
    const newest = state.records[0];
    elements.dateCoverage.textContent = `${oldest.date.slice(0, 4)}–${newest.date.slice(0, 4)}`;

    populateFilters();
    if (new URLSearchParams(location.search).get("photograph") === "with") {
      elements.filters.elements.photograph.value = "with";
    }
    renderFeatured();
    await applyFilters();
    if (!isCurrent() || !state.ready) return;
    openHashRecord();
  } catch (error) {
    if (!isCurrent()) return;
    clearState();
    const code = error instanceof RecordsDataError ? error.code : "unexpected";
    console.error("Recording index initialization failed", {
      code,
      status: error instanceof RecordsDataError ? error.status : null,
      error,
    });
    elements.resultCount.textContent = "Recording index unavailable";
    elements.dataErrorMessage.textContent =
      code === "timeout"
        ? "The recording index took too long to load."
        : code === "invalid_payload" || code === "invalid_json"
          ? "The published recording index could not be validated."
          : navigator.onLine === false
            ? "The recording index is unavailable while this device is offline."
            : "The recording index could not be loaded.";
    elements.dataError.hidden = false;
  } finally {
    if (isCurrent()) elements.retryData.disabled = false;
  }
}

elements.retryData.addEventListener("click", initialize);
initialize();
