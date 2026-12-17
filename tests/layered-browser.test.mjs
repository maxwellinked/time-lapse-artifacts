import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  HISTORICAL_LAYER_REVISION, NOTICE_TEXTS, SOURCE_EVENTS, UI_TEXTS, confirmationLabel, evidenceStateLabels, finishScopeLabel,
  recordingModeLabel, startBasisLabel,
} from "../assets/source-notices.js";
import { composeArchive } from "../assets/archive-layers.js";
import { extendVisibleCount, getRecordingPart } from "../assets/record-sequences.js";
import { getDisplayReference, referenceExclusion, describeReferenceLink, isOwnerConfirmedDisplayDerivative } from "../assets/reference-policy.js";
import { getPhotographDisplayRotation } from "../assets/photograph-orientation.js";
import { referencePreviewPath } from "../assets/reference-preview-paths.js";
import { hasRequiredSourceLinks } from "../tools/validation-helpers.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const json = (path) => JSON.parse(read(path));
const app = read("assets/app.js");
const html = read("index.html");
const css = read("assets/style.css");
const FREEZE_BASE = json("data/projections.json").freeze.base;
const freezeBase = (path) => execFileSync("git", ["show", `${FREEZE_BASE}:${path}`], { cwd: root, maxBuffer: 32 * 1024 * 1024 }).toString("utf8");

const historical = json("data/records.json");
const current = json("data/current/records.json");
const archive = composeArchive({
  historical, historicalProjection: json("data/sequence-insertions.json"), current, previewStatus: json("previews/current-manifest.json"),
});
// After a merge to main, the previews workflow generates the pending previews, so the live
// manifest lists the 24 new records as pending before that and as generated after it.
// Tests of the pending state build it without the manifest: the fallback marks exactly the
// current records that the historical index of this site lacks.
const staged = composeArchive({
  historical, historicalProjection: json("data/sequence-insertions.json"), current, previewStatus: null,
});
const pendingRecord = staged.records.find((record) => staged.pendingMedia.has(record.recordId));
const historicalRecord = archive.records.find((record) => archive.layers.get(record.recordId) === "historical");
const currentRecord = archive.records.find((record) => archive.layers.get(record.recordId) === "current" &&
  !staged.pendingMedia.has(record.recordId) && record.workLinkNotes !== null && record.recordingStartLocal !== null);
const plainCurrentRecord = archive.records.find((record) => archive.layers.get(record.recordId) === "current" &&
  !staged.pendingMedia.has(record.recordId) && record.workLinkNotes === null && record.recordingStartLocal === null);

function between(start, end) {
  const from = app.indexOf(start), to = app.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `assets/app.js contains ${start} before ${end}`);
  return app.slice(from, to);
}

function topLevelFunction(name) {
  const match = app.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  assert.ok(match, `assets/app.js defines ${name}`);
  return match[0];
}

class ClassList {
  constructor(...names) { this.names = new Set(names); }
  add(...names) { for (const name of names) this.names.add(name); }
  remove(...names) { for (const name of names) this.names.delete(name); }
  contains(name) { return this.names.has(name); }
  toggle(name, force) {
    const on = force === undefined ? !this.names.has(name) : Boolean(force);
    if (on) this.names.add(name); else this.names.delete(name);
    return on;
  }
}

// Minimal DOM node: querySelector returns one lazily created child per selector.
class Node {
  constructor(name = "node", { hidden = false, classes = [] } = {}) {
    Object.assign(this, { name, hidden, textContent: "", dataset: {}, attributes: {}, listeners: new Map(), children: new Map(), rows: [] });
    this.classList = new ClassList(...classes);
  }
  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new Node(selector));
    return this.children.get(selector);
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; delete this[name]; }
  addEventListener(name, handler) { this.listeners.set(name, handler); }
  removeEventListener(name) { this.listeners.delete(name); }
  replaceChildren(...rows) { this.rows = rows; }
  append() {}
  remove() {}
  pause() { this.paused = true; }
  load() { this.loads = (this.loads ?? 0) + 1; }
}

function previewShell() {
  const shell = new Node("preview", { classes: ["preview-shell", "is-loading"] });
  shell.isConnected = true;
  shell.querySelector(".preview-fallback small, .load-state").textContent = "Loading live preview";
  return shell;
}

function cardNode() {
  const card = new Node("card");
  card.querySelector(".record-part").hidden = true;
  card.querySelector(".record-layer").hidden = true;
  card.children.set(".record-preview", previewShell());
  return card;
}

const formatters = { formatDate: String, formatTime: String, humanizeToken: String, formatDimensions: String, formatDuration: String };

function gridHarness(records, { pending = staged.pendingMedia, layers = archive.layers } = {}) {
  const cards = [], prepared = [];
  const state = { ready: true, filtered: records, visibleCount: 18, sequenceDetails: new Map(), pendingMedia: pending, recordLayers: layers };
  const elements = {
    grid: new Node("grid"), resultCount: new Node("count"), showMore: new Node("more"),
    cardTemplate: { content: { firstElementChild: { cloneNode: () => { const card = cardNode(); cards.push(card); return card; } } } },
  };
  const context = {
    state, elements, extendVisibleCount, getRecordingPart, UI_TEXTS, ...formatters,
    document: { createDocumentFragment: () => new Node("fragment") },
    preparePreview: (shell, record) => prepared.push(record.recordId), openRecord() {},
    previewObserver: { observe() {}, unobserve() {} }, previewQueue: [],
  };
  const api = runInNewContext(`${topLevelFunction("markPreviewPending")}\n${between("function renderRecords()", "function renderFeatured()")}\n({renderRecords})`, context);
  api.renderRecords();
  return { cards, prepared };
}

test("the reference lookup checks its snapshot against the historical index, not the merged browse list", async () => {
  const raw = read("data/physical-references.json");
  const run = (state) => runInNewContext(`${between("async function loadReferenceLookup()", "async function loadSelectedFrontLookup()")}\nloadReferenceLookup()`, {
    referenceLookupPromise: undefined, REFERENCE_URL: "data/physical-references.json", state,
    AbortController, TextDecoder, Uint8Array, isOwnerConfirmedDisplayDerivative,
    window: { setTimeout, clearTimeout, crypto: webcrypto }, fetch: async () => new Response(raw),
  });
  assert.equal(archive.records.length, 1443);
  const loaded = await run({ sourceRevision: historical.sourceRevision, records: archive.records, recordData: historical });
  assert.equal(Object.keys(loaded.records).length, historical.records.length);
  const missing = { ...historical, records: historical.records.slice(1) };
  await assert.rejects(run({ sourceRevision: historical.sourceRevision, records: archive.records, recordData: missing }), /differs/);
  assert.ok(app.includes("const ids = new Set(state.recordData.records.map((record) => record.recordId));"));
});

test("a pending card requests no preview or anchor and states why its preview is missing", () => {
  const { cards, prepared } = gridHarness([pendingRecord, currentRecord]);
  const [pendingCard, currentCard] = cards;
  const shell = pendingCard.querySelector(".record-preview");
  assert.deepEqual(prepared, [currentRecord.recordId]);
  assert.equal(pendingCard.querySelector(".record-anchor-image").src, undefined);
  assert.equal(pendingCard.querySelector(".record-anchor-image").hidden, true);
  assert.equal(shell.classList.contains("is-pending"), true);
  assert.equal(shell.classList.contains("is-error"), true);
  assert.equal(shell.classList.contains("is-loading"), false);
  assert.equal(shell.querySelector(".preview-fallback small, .load-state").textContent, UI_TEXTS.pendingPreviewLabel);
  assert.equal(shell.querySelector("video").src, undefined);
  assert.ok(pendingCard.querySelector(".record-open").attributes["aria-label"].endsWith(UI_TEXTS.ariaPending));
  assert.equal(currentCard.querySelector(".record-anchor-image").src, `assets/record-anchors/${currentRecord.recordId}.webp`);
  assert.equal(currentCard.querySelector(".record-anchor-image").hidden, false);
  assert.equal(currentCard.querySelector(".record-preview").classList.contains("is-pending"), false);
});

test("a pending card keeps the frame shape of its record, like a public preview", () => {
  const pendingIds = [...staged.pendingMedia];
  const pendingRecords = staged.records.filter((record) => staged.pendingMedia.has(record.recordId));
  assert.equal(pendingRecords.length, pendingIds.length);
  assert.ok(pendingRecords.every((record) => record.orientation === "landscape"), "all pending recordings are landscape");
  const portrait = { ...pendingRecord, recordId: "tla-0000000000000000", orientation: "portrait" };
  const { cards } = gridHarness([pendingRecord, portrait], { pending: new Set([pendingRecord.recordId, portrait.recordId]) });
  const [landscapeShell, portraitShell] = cards.map((card) => card.querySelector(".record-preview"));
  assert.equal(landscapeShell.classList.contains("landscape"), true);
  assert.equal(landscapeShell.classList.contains("is-pending"), true);
  assert.equal(portraitShell.classList.contains("landscape"), false);
  assert.equal(portraitShell.classList.contains("is-pending"), true);
});

test("a historical-only card shows its badge and accessible suffix; current cards show neither", () => {
  const { cards, prepared } = gridHarness([historicalRecord, currentRecord]);
  const [historicalCard, currentCard] = cards;
  assert.deepEqual(prepared, [historicalRecord.recordId, currentRecord.recordId]);
  assert.equal(historicalCard.querySelector(".record-layer").textContent, UI_TEXTS.historicalBadge);
  assert.equal(historicalCard.querySelector(".record-layer").hidden, false);
  const label = historicalCard.querySelector(".record-open").attributes["aria-label"];
  assert.ok(label.endsWith(UI_TEXTS.ariaHistorical));
  assert.ok(!label.includes(UI_TEXTS.ariaPending));
  assert.equal(currentCard.querySelector(".record-layer").hidden, true);
  assert.equal(currentCard.querySelector(".record-layer").textContent, "");
  const currentLabel = currentCard.querySelector(".record-open").attributes["aria-label"];
  assert.ok(!currentLabel.includes(UI_TEXTS.ariaHistorical) && !currentLabel.includes(UI_TEXTS.ariaPending));
  assert.equal(historicalCard.querySelector(".record-anchor-image").src, `assets/record-anchors/${historicalRecord.recordId}.webp`);
});

function featuredHarness(records, pending) {
  const prepared = [], opened = [];
  const shell = previewShell();
  const elements = {
    featured: { querySelector: (selector) => (selector === ".preview-shell" ? shell : null) },
    featuredDate: new Node("date"), featuredMeta: new Node("meta"), openFeatured: new Node("open"),
  };
  const context = {
    state: { ready: true, records, pendingMedia: pending }, elements, UI_TEXTS, ...formatters,
    openRecord: (record) => opened.push(record.recordId),
    preparePreview: (target, record, immediate) => prepared.push([target, record.recordId, immediate]),
    previewObserver: { observe() {}, unobserve() {} }, previewQueue: [],
  };
  runInNewContext(`${topLevelFunction("markPreviewPending")}\n${topLevelFunction("renderFeatured")}\nrenderFeatured()`, context);
  elements.openFeatured.listeners.get("click")();
  return { prepared, opened, shell, elements };
}

test("the featured recording is the newest record with a public preview", () => {
  const firstPublic = staged.records.find((record) => !staged.pendingMedia.has(record.recordId));
  assert.ok(staged.pendingMedia.has(staged.records[0].recordId), "the newest merged records are pending");
  const ui = featuredHarness(staged.records, staged.pendingMedia);
  assert.deepEqual(ui.prepared, [[ui.shell, firstPublic.recordId, true]]);
  assert.deepEqual(ui.opened, [firstPublic.recordId]);
  assert.equal(ui.elements.featuredDate.textContent, firstPublic.date);
  assert.equal(ui.shell.classList.contains("is-pending"), false);

  const onlyPending = staged.records.filter((record) => staged.pendingMedia.has(record.recordId));
  const fallback = featuredHarness(onlyPending, staged.pendingMedia);
  assert.deepEqual(fallback.prepared, []);
  assert.deepEqual(fallback.opened, [onlyPending[0].recordId]);
  assert.equal(fallback.shell.classList.contains("is-pending"), true);
  assert.equal(fallback.shell.classList.contains("landscape"), onlyPending[0].orientation === "landscape");
  assert.equal(fallback.shell.classList.contains("landscape"), true);
  assert.equal(fallback.shell.querySelector(".preview-fallback small, .load-state").textContent, UI_TEXTS.pendingPreviewLabel);
});

function dialogHarness(record, { sequenceDetails = new Map(), anchorSrc, nativeUrl = null } = {}) {
  const calls = { prepared: [], pending: [], reset: 0, reference: [] };
  const names = ["dialogRecordId", "dialogAnchor", "dialogTitle", "dialogFilename", "dialogHash", "dialogSource", "dialogSourceTop",
    "dialogNativeInspection", "dialogMetadata", "previousRecord", "nextRecord", "dialogPreview", "dialogMediaRole",
    "dialogLayerNotice", "dialogMediaNotice"];
  const elements = Object.fromEntries(names.map((name) => [name, new Node(name)]));
  elements.dialogAnchor.hidden = false;
  if (anchorSrc) elements.dialogAnchor.src = anchorSrc;
  elements.dialogMediaNotice.hidden = true;
  const state = { ready: true, filtered: archive.records, sequenceDetails, pendingMedia: staged.pendingMedia, recordLayers: archive.layers };
  const context = {
    state, elements, UI_TEXTS, recordingModeLabel, confirmationLabel, evidenceStateLabels, finishScopeLabel, startBasisLabel,
    ...formatters, nativeInspectionUrl: () => nativeUrl, metadataRow: (name, value) => ({ name, value }),
    relatedRecordings: { open() {} }, resetDialogVideo: () => { calls.reset += 1; },
    preparePreview: (shell, target, immediate) => calls.prepared.push([shell, target.recordId, immediate]),
    markPreviewPending: (shell, target) => calls.pending.push([shell, target?.recordId]),
    renderReference: (target) => calls.reference.push(target.recordId),
  };
  runInNewContext(`${topLevelFunction("optionalRow")}\n${between("function renderDialog(record)", "function openRecord(record")}\nrenderDialog(record)`,
    { ...context, record });
  const rows = elements.dialogMetadata.rows;
  return { elements, calls, rows, names: rows.map((row) => row.name), value: (name) => rows.find((row) => row.name === name)?.value };
}

const SHARED_ROWS = ["Index layer", "Recording mode", "Acquisition protocol", "Finish date", "Finish time", "Instrument", "Medium",
  "Surface", "Dimensions", "Encoded video duration"];

// Rows for the metadata.csv record-level evidence of a current record, shown only when present.
const qualificationRows = (record) => [["Record qualification", "recordNotes"], ["Provenance status", "provenanceStatus"],
  ["Evidence method", "evidenceMethod"]].filter(([, key]) => typeof record[key] === "string").map(([name]) => name);

test("a current record's dialog shows its layer, public preview and the current work and timing rows", () => {
  const ui = dialogHarness(currentRecord);
  assert.deepEqual(ui.names, [...SHARED_ROWS, ...qualificationRows(currentRecord), "Work identity", "Work link", "Work link evidence",
    "Work link qualification", "Finish label scope", "Recording start (device filename)", "Recording start basis"]);
  assert.equal(ui.value("Index layer"), UI_TEXTS.indexLayerCurrent);
  assert.equal(ui.value("Recording mode"), recordingModeLabel(currentRecord.recordingMode));
  assert.equal(ui.value("Recording mode"), "Time-lapse");
  assert.equal(ui.value("Work identity"), currentRecord.workId);
  assert.equal(ui.value("Work link"), confirmationLabel(currentRecord.workLinkConfirmation));
  assert.equal(ui.value("Work link"), "Owner-confirmed");
  assert.equal(ui.value("Work link evidence"), evidenceStateLabels(currentRecord.workLinkEvidenceState));
  assert.equal(ui.value("Work link qualification"), currentRecord.workLinkNotes);
  assert.equal(ui.value("Finish label scope"), finishScopeLabel(currentRecord.finishLabelScope));
  assert.equal(ui.value("Recording start (device filename)"), currentRecord.recordingStartLocal);
  assert.equal(ui.value("Recording start basis"), startBasisLabel(currentRecord.recordingStartBasis));
  assert.equal(ui.elements.dialogLayerNotice.textContent, UI_TEXTS.currentRecordNotice);
  assert.equal(ui.elements.dialogMediaRole.textContent, UI_TEXTS.dialogRoleDefault);
  assert.equal(ui.elements.dialogMediaNotice.hidden, true);
  assert.equal(ui.elements.dialogMediaNotice.textContent, "");
  assert.equal(ui.elements.dialogAnchor.hidden, false);
  assert.equal(ui.elements.dialogAnchor.src, `assets/record-anchors/${currentRecord.recordId}.webp`);
  assert.deepEqual(ui.calls.prepared, [[ui.elements.dialogPreview, currentRecord.recordId, true]]);
  assert.deepEqual(ui.calls.pending, []);
  assert.equal(ui.calls.reset, 1);

  const plain = dialogHarness(plainCurrentRecord);
  assert.ok(!plain.names.includes("Work link qualification"));
  assert.equal(plain.value("Recording start (device filename)"), UI_TEXTS.recordingStartNotEstablished);
  assert.equal(plain.value("Recording start basis"), startBasisLabel(plainCurrentRecord.recordingStartBasis));
});

test("a current record's dialog shows the record qualification and evidence verbatim, and hides them when absent", () => {
  const notes = "Synthetic shortened derivative; not represented as a full-duration master. confirmation_sha256=" + "a".repeat(64) + ";";
  const qualified = { ...currentRecord, recordNotes: notes, provenanceStatus: "synthetic_status_token", evidenceMethod: "synthetic_method_token" };
  const ui = dialogHarness(qualified);
  const at = ui.names.indexOf("Encoded video duration");
  assert.deepEqual(ui.names.slice(at, at + 5), ["Encoded video duration", "Record qualification", "Provenance status", "Evidence method", "Work identity"]);
  assert.equal(ui.value("Record qualification"), notes);
  assert.equal(ui.value("Provenance status"), "synthetic_status_token", "raw value, no invented label");
  assert.equal(ui.value("Evidence method"), "synthetic_method_token", "raw value, no invented label");

  const blank = dialogHarness({ ...currentRecord, recordNotes: null, provenanceStatus: null, evidenceMethod: null });
  const absentRecord = { ...currentRecord };
  for (const key of ["recordNotes", "provenanceStatus", "evidenceMethod"]) delete absentRecord[key];
  const absent = dialogHarness(absentRecord);
  for (const view of [blank, absent]) {
    for (const name of ["Record qualification", "Provenance status", "Evidence method"]) assert.ok(!view.names.includes(name), name);
    assert.ok(view.names.includes("Work identity"));
  }
  const onlyNotes = dialogHarness({ ...currentRecord, recordNotes: notes, provenanceStatus: null, evidenceMethod: null });
  assert.ok(onlyNotes.names.includes("Record qualification") && !onlyNotes.names.includes("Provenance status"));

  // Historical-only records have no current values, even if a field were present.
  const historicalView = dialogHarness({ ...historicalRecord, recordNotes: notes, provenanceStatus: "x", evidenceMethod: "y" });
  assert.deepEqual(historicalView.names, SHARED_ROWS);
});

test("a shortened derivative is shown with its Hugging Face qualification and is not called a full recording", () => {
  const derivative = archive.records.find((record) => record.recordId === "tla-c043b4f55b583c4e");
  assert.ok(derivative && archive.layers.get(derivative.recordId) === "current");
  assert.match(derivative.recordNotes, /not represented as a full-duration master/);
  const ui = dialogHarness(derivative);
  assert.equal(ui.value("Record qualification"), derivative.recordNotes);
  assert.equal(ui.value("Provenance status"), derivative.provenanceStatus);
  assert.equal(ui.value("Evidence method"), derivative.evidenceMethod);
  assert.doesNotMatch(ui.elements.dialogMediaRole.textContent, /full recording/);
});

test("the native-frame link of a dialog is labelled as a historical pinned derived pack", () => {
  const url = `inspection/native.html?record=${currentRecord.recordId}`;
  const linked = dialogHarness(currentRecord, { nativeUrl: url });
  assert.equal(linked.elements.dialogNativeInspection.hidden, false);
  assert.equal(linked.elements.dialogNativeInspection.href, url);
  assert.equal(linked.elements.dialogNativeInspection.textContent, UI_TEXTS.nativeInspectionLink);
  assert.match(UI_TEXTS.nativeInspectionLink, /historical/);
  assert.match(UI_TEXTS.nativeInspectionLink, /pinned derived pack/);
  assert.match(UI_TEXTS.currentRecordNotice, /native-frame details shown with it come from historical projections/);
  const unlinked = dialogHarness(currentRecord);
  assert.equal(unlinked.elements.dialogNativeInspection.hidden, true);
});

test("the recording-mode row comes from the record, not a fixed label", () => {
  const ui = dialogHarness({ ...currentRecord, recordingMode: "real_time" });
  assert.equal(ui.value("Recording mode"), "real_time");
});

test("a historical-only record's dialog adds only the index-layer row and the historical notice", () => {
  const ui = dialogHarness(historicalRecord);
  assert.deepEqual(ui.names, SHARED_ROWS);
  assert.equal(ui.value("Index layer"), UI_TEXTS.indexLayerHistorical);
  assert.equal(ui.value("Recording mode"), "Time-lapse");
  assert.equal(ui.elements.dialogLayerNotice.textContent, UI_TEXTS.historicalRecordNotice);
  assert.equal(ui.elements.dialogMediaRole.textContent, UI_TEXTS.dialogRoleDefault);
  assert.equal(ui.elements.dialogMediaNotice.hidden, true);
  assert.equal(ui.elements.dialogAnchor.src, `assets/record-anchors/${historicalRecord.recordId}.webp`);
  assert.deepEqual(ui.calls.prepared, [[ui.elements.dialogPreview, historicalRecord.recordId, true]]);
});

test("a pending record's dialog requests no preview or anchor and explains the missing preview", () => {
  const fresh = dialogHarness(pendingRecord);
  const reused = dialogHarness(pendingRecord, { anchorSrc: `assets/record-anchors/${currentRecord.recordId}.webp` });
  for (const view of [fresh, reused]) {
    assert.equal(view.elements.dialogAnchor.src, undefined);
    assert.equal(view.elements.dialogAnchor.hidden, true);
    assert.equal(view.elements.dialogMediaRole.textContent, UI_TEXTS.dialogRolePending);
    assert.equal(view.elements.dialogMediaNotice.hidden, false);
    assert.equal(view.elements.dialogMediaNotice.textContent, UI_TEXTS.pendingMediaNotice);
    assert.equal(view.elements.dialogLayerNotice.textContent, UI_TEXTS.currentRecordNotice);
    assert.deepEqual(view.calls.prepared, []);
    assert.deepEqual(view.calls.pending, [[view.elements.dialogPreview, pendingRecord.recordId]]);
    assert.equal(view.value("Index layer"), UI_TEXTS.indexLayerCurrent);
    assert.equal(view.value("Work identity"), pendingRecord.workId);
  }
});

test("the index-layer row follows any explicit recording-sequence rows", () => {
  const ui = dialogHarness(historicalRecord, { sequenceDetails: new Map([[historicalRecord.recordId, { explicit: true, label: "Position 1 of 2" }]]) });
  assert.deepEqual(ui.names.slice(0, 6), ["Recording sequence", "Sequence membership", "Order evidence", "Gapless capture", "Index layer", "Recording mode"]);
});

test("a current record outside the historical photograph projection is not reported as a failed lookup", async () => {
  const lookup = json("data/physical-references.json");
  assert.equal(lookup.records[pendingRecord.recordId], undefined);
  const elements = Object.fromEntries(["referenceStage", "referenceStatus", "referenceRole", "referenceFull", "referenceRepresentation",
    "referenceDetails", "referenceWork", "referenceEvidence", "additionalReferences", "referenceManifest", "pairingClarification"]
    .map((name) => [name, new Node(name, { hidden: true })]));
  const state = { sourceRevision: lookup.sourceRevision, activeRecord: pendingRecord };
  const render = runInNewContext(`${between("function referenceRole(", "async function loadReferenceEvidence(")}\n${between("function clearReference(", "function renderDialog(")}\nrenderReference`, {
    elements, state, referenceGeneration: 0, getDisplayReference, referenceExclusion, describeReferenceLink, getPhotographDisplayRotation,
    referencePreviewPath, loadReferenceLookup: async () => lookup, loadReferenceEvidence: async () => null,
    loadSelectedFrontLookup: async () => null, getSelectedFrontForRecord: () => null,
    loadReviewedPhotographLookup: async () => null, getReviewedPhotographForRecord: () => null,
    loadCandidatePhotographLookup: async () => null, getCandidatePhotographForRecord: () => null,
    document: { createElement: (tag) => new Node(tag) }, UI_TEXTS,
  });
  await render(pendingRecord);
  assert.deepEqual([elements.referenceRole.textContent, elements.referenceStatus.textContent],
    referenceExclusion({ workId: pendingRecord.workId, referenceCount: 0 }));
  assert.doesNotMatch(elements.referenceRole.textContent, /unavailable/i);
  assert.equal(elements.referenceFull.hidden, true);
  assert.equal(elements.referenceDetails.hidden, true);

  const unconfirmed = { ...pendingRecord, workLinkConfirmation: "proposed" };
  state.activeRecord = unconfirmed;
  await render(unconfirmed);
  assert.deepEqual([elements.referenceRole.textContent, elements.referenceStatus.textContent], referenceExclusion({ workId: null }));
});

test("the source-recording error states the access requirement, or the decode failure for code 3", () => {
  const listener = app.slice(app.indexOf('elements.fullVideo.addEventListener("error"'));
  const statement = listener.slice(0, listener.indexOf("\n});") + 4);
  assert.ok(statement.startsWith('elements.fullVideo.addEventListener("error"'));
  const fullVideo = new Node("full"), fullVideoStatus = new Node("status", { hidden: true }), state = { activeRecord: currentRecord };
  runInNewContext(statement, { elements: { fullVideo, fullVideoStatus }, state, UI_TEXTS });
  const fire = (error) => { fullVideo.error = error; fullVideo.listeners.get("error")(); return [fullVideoStatus.hidden, fullVideoStatus.textContent]; };
  assert.deepEqual(fire({ code: 2 }), [false, UI_TEXTS.fullVideoAccessError]);
  assert.deepEqual(fire({ code: 3 }), [false, UI_TEXTS.fullVideoDecodeError]);
  assert.deepEqual(fire({ code: 4 }), [false, UI_TEXTS.fullVideoAccessError]);
  assert.deepEqual(fire(null), [false, UI_TEXTS.fullVideoAccessError]);
  Object.assign(fullVideoStatus, { hidden: true, textContent: "" });
  state.activeRecord = null;
  assert.deepEqual(fire({ code: 3 }), [true, ""]);

  const reset = { fullVideo: new Node("full"), fullVideoStatus: new Node("status"), dialogPreview: previewShell(), loadFullVideo: new Node("load", { hidden: true }) };
  reset.fullVideoStatus.textContent = UI_TEXTS.fullVideoAccessError;
  runInNewContext(`${topLevelFunction("resetDialogVideo")}\nresetDialogVideo()`, { elements: reset, pausePreview() {} });
  assert.deepEqual([reset.fullVideoStatus.hidden, reset.fullVideoStatus.textContent], [true, ""]);
});

test("a pending shell cancels an earlier preview load and a later preview clears the pending state", () => {
  const timers = [];
  const context = {
    state: { records: [currentRecord] }, UI_TEXTS, PREVIEW_DIRECTORY: "previews", previewQueue: [], activePreviewLoads: 0,
    MAX_ACTIVE_PREVIEW_LOADS: 2, reducedMotion: { matches: true }, dynamicPreview: undefined, console,
    previewObserver: { observed: new Set(), observe(shell) { this.observed.add(shell); }, unobserve(shell) { this.observed.delete(shell); } },
    window: { setTimeout: (fn) => timers.push(fn), clearTimeout() {} }, clearTimeout() {},
  };
  const api = runInNewContext(`${between("function preparePreview(", "function pausePreview(")}\n({preparePreview, markPreviewPending})`, context);
  const shell = previewShell(), video = shell.querySelector("video");
  api.preparePreview(shell, currentRecord, true);
  assert.equal(video.src, `previews/${currentRecord.recordId}.mp4`);
  const canplay = video.listeners.get("canplay");
  api.markPreviewPending(shell, pendingRecord);
  assert.equal(shell.classList.contains("landscape"), pendingRecord.orientation === "landscape");
  api.markPreviewPending(shell, { ...pendingRecord, orientation: "portrait" });
  assert.equal(shell.classList.contains("landscape"), false);
  assert.equal(video.src, undefined);
  assert.equal(context.previewObserver.observed.has(shell), false);
  assert.equal(shell.dataset.previewUrl, undefined);
  canplay();
  assert.equal(shell.classList.contains("is-ready"), false);
  assert.equal(shell.classList.contains("is-pending"), true);
  assert.equal(shell.querySelector(".preview-fallback small, .load-state").textContent, UI_TEXTS.pendingPreviewLabel);
  assert.equal(context.activePreviewLoads, 0);

  api.preparePreview(shell, currentRecord, false);
  assert.equal(shell.classList.contains("is-pending"), false);
  assert.equal(shell.classList.contains("is-error"), false);
  assert.equal(shell.classList.contains("is-loading"), true);
});

const NOTICE_LINE = (kind) => `<p class="source-notice" data-notice="${kind}">${NOTICE_TEXTS[kind]}</p>`;

test("index.html carries the registered notices with their exact texts at their places", () => {
  const listed = json("data/projections.json").pages["index.html"].notices;
  const present = [...html.matchAll(/data-notice="([^"]+)"/g)].map(([, kind]) => kind);
  assert.deepEqual([...new Set(present)].sort(), [...listed].sort());
  const counts = { "current-index": 1, "historical-views": 1, "gated-access": 2, "historical-photographs": 1, "historical-real-time": 1 };
  for (const [kind, count] of Object.entries(counts)) {
    assert.equal(html.split(NOTICE_LINE(kind)).length - 1, count, kind);
  }
  assert.equal(present.length, 6);
  const at = (needle, from = 0) => { const index = html.indexOf(needle, from); assert.ok(index >= 0, needle); return index; };
  const browse = at('id="browse-title"'), form = at('<form class="filter-panel" id="filters">');
  for (const kind of ["current-index", "historical-views", "gated-access"]) {
    const index = at(NOTICE_LINE(kind), browse);
    assert.ok(index < form, `${kind} precedes the filters`);
  }
  assert.ok(at(NOTICE_LINE("current-index"), browse) < at(NOTICE_LINE("historical-views"), browse));
  assert.ok(at(NOTICE_LINE("historical-views"), browse) < at(NOTICE_LINE("gated-access"), browse));
  const referenceHeading = at('id="dialog-reference-label"');
  assert.ok(at(NOTICE_LINE("historical-photographs")) > referenceHeading && at(NOTICE_LINE("historical-photographs")) < at('id="dialog-reference-status"'));
  const sourceDetails = at('<section class="source-details"');
  assert.ok(at(NOTICE_LINE("gated-access"), sourceDetails) < at('<div class="source-actions">', sourceDetails));
  assert.ok(at(NOTICE_LINE("historical-real-time")) > at('id="related-recordings-title"'));
  assert.ok(at(NOTICE_LINE("historical-real-time")) < at('id="dialog-related-recordings"'));
});

test("index.html adds the dialog, media and card elements the browser fills in", () => {
  for (const element of [
    '<p class="dialog-layer-notice" id="dialog-layer-notice"></p>',
    `<p class="paired-media-role" id="dialog-media-role">${UI_TEXTS.dialogRoleDefault}</p>`,
    '<p class="media-notice" id="dialog-media-notice" role="status" hidden></p>',
    '<p class="full-video-status" id="full-video-status" role="status" hidden></p>',
    `<span class="eyebrow">${UI_TEXTS.featuredEyebrow}</span>`,
    '<link rel="stylesheet" href="assets/style.css?v=20261217-source-notices" />',
    '<script src="assets/app.js?v=photo-selections-c8a93d435ebd-dec020ec90d9-reviewed-access&amp;native=20261110&amp;layers=20261217-2ec2ff325edf" type="module"></script>',
  ]) assert.equal(html.split(element).length - 1, 1, element);
  const template = html.slice(html.indexOf('<template id="record-card-template">'), html.indexOf("</template>"));
  assert.match(template, /<span class="record-identity">\s*<span class="record-id"><\/span>\s*<span class="record-part" hidden><\/span>\s*<span class="record-layer" hidden><\/span>\s*<\/span>/);
  const heading = html.slice(html.indexOf('<div class="dialog-heading-copy">'), html.indexOf("</header>", html.indexOf('<header class="dialog-header">')));
  assert.ok(heading.includes('id="dialog-finish-label"') && heading.includes('id="dialog-layer-notice"'));
  const stage = html.slice(html.indexOf('<div class="dialog-video-shell paired-media-stage">'), html.indexOf("</section>", html.indexOf('<div class="dialog-video-shell')));
  assert.ok(stage.indexOf('id="full-video-status"') > stage.indexOf('id="full-video"'));
  const recordingHeader = html.slice(html.indexOf('<h3 id="dialog-recording-label">'), html.indexOf("</header>", html.indexOf('<h3 id="dialog-recording-label">')));
  assert.ok(recordingHeader.indexOf('id="dialog-media-notice"') > recordingHeader.indexOf('id="dialog-media-role"'));
});

test("index.html drops the old media role and adds no image", () => {
  assert.ok(!html.includes("Motion preview · full recording available"));
  // The Hugging Face file may be a shortened derivative, so it is the source recording.
  assert.doesNotMatch(html, /full recording/i);
  assert.match(html, /<button type="button" class="load-video-button" id="load-full-video">\s*Load source recording <span aria-hidden="true">▶<\/span>\s*<\/button>/);
  assert.equal(html.split(`<a id="dialog-native-inspection" hidden>${UI_TEXTS.nativeInspectionLink}</a>`).length - 1, 1);
  const images = (text) => text.split("<img").length - 1;
  assert.equal(images(html), images(freezeBase("index.html")));
});

test("index.html states the split license and links the pinned license file", () => {
  const sentence = "Visual media are licensed under CC BY-NC 4.0; metadata files under the Creative Commons Attribution 4.0 International license; code under the MIT License.";
  assert.equal(html.split(sentence).length - 1, 1);
  assert.doesNotMatch(html.replace(/\s+/g, " "), /The dataset is licensed under CC BY-NC 4\.0/);
  assert.ok(html.includes('href="https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/LICENSE"'));
  assert.ok(html.includes("CC BY-NC 4.0") && hasRequiredSourceLinks(html));
  assert.doesNotMatch(html, /CC BY 4\.0/i);
  const footer = html.slice(html.indexOf('<footer class="site-footer shell">'), html.indexOf("</footer>"));
  assert.ok(footer.includes(sentence));
  assert.ok(footer.includes("Active construction release. The website is a pinned index snapshot and may\n          be refreshed as documented recordings are added."));
});

test("app.js replaces the old texts and keeps the historical pins and literal anchors", () => {
  for (const old of ["listed for this record in the source snapshot.", "Open the full-resolution photograph using the link below.", "Try its published photograph link."]) {
    assert.ok(!app.includes(old), old);
  }
  for (const literal of [
    'const DATA_URL = "data/records.json?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942";',
    'const REFERENCE_URL = "data/physical-references.json?v=confirmed-work-c8a93d435ebd3e32f6041611102df59e09c84942";',
    'const CURRENT_DATA_URL = "data/current/records.json?v=hf-v2.1.1-2ec2ff325edffc171e942148c8123b00940f7a32";',
    'const PREVIEW_STATUS_URL = "previews/current-manifest.json";',
    'card.querySelector(".record-anchor-image").src = `assets/record-anchors/${record.recordId}.webp`;',
    'elements.dialogAnchor.src = `assets/record-anchors/${record.recordId}.webp`;',
    'from "./data-loader.js?v=20261217-hf-v2.1.1"',
    'import { composeArchive, loadPreviewStatus } from "./archive-layers.js?v=hf-v2.1.1-2ec2ff325edf";',
    'from "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";',
    "loadRecords(DATA_URL)", "loadRecords(CURRENT_DATA_URL, { validate: validateCurrentRecordsPayload })",
    "UI_TEXTS.relatedNone", "UI_TEXTS.referencePreviewError", "UI_TEXTS.photographError",
    'metadataRow("Recording mode", recordingModeLabel(record.recordingMode))',
  ]) assert.equal(app.split(literal).length - 1, 1, literal);
  assert.ok(!app.includes('metadataRow("Recording mode", "Time-lapse")'));
  for (const [line, base] of [[app, freezeBase("assets/app.js")]].flatMap(([now, then]) =>
    ["const DATA_URL", "const REFERENCE_URL"].map((name) => [now.split("\n").find((l) => l.startsWith(name)), then.split("\n").find((l) => l.startsWith(name))]))) {
    assert.equal(line, base);
  }
});

test("the stylesheet styles the new elements without the removed warm accent", () => {
  for (const selector of [".source-notice", ".source-notices", ".record-layer", ".dialog-layer-notice", ".media-notice", ".full-video-status", ".preview-shell.is-pending"]) {
    assert.match(css, new RegExp(`(^|\\n|,\\s*)${selector.replaceAll(".", "\\.")}\\s*[{,]`), selector);
  }
  assert.doesNotMatch(css, /bd5a3c|a54831|brown|rust/i);
  // The anchors set display: block, which overrides the user-agent [hidden] rule.
  assert.match(css, /\.record-anchor-image,\s*\.dialog-record-anchor \{[^}]*display: block;/);
  assert.match(css, /\.record-anchor-image\[hidden\] \{\s*visibility: hidden;\s*\}/);
  assert.match(css, /\.dialog-record-anchor\[hidden\] \{\s*display: none;\s*\}/);
});

test("the pending notice matches the data: Hugging Face v1.0.0 records that the historical index of this site lacks", () => {
  const source = SOURCE_EVENTS["source-v2.0.0"];
  const historicalIds = new Set(historical.records.map((record) => record.recordId));
  // Pending under the live manifest (before the previews workflow runs) or under the fallback.
  const pending = current.records.filter((record) => staged.pendingMedia.has(record.recordId));
  assert.equal(pending.length, staged.pendingMedia.size);
  assert.equal(pending.length, 24);
  assert.ok([...archive.pendingMedia].every((recordId) => staged.pendingMedia.has(recordId)));
  for (const record of pending) {
    assert.equal(record.workLinkSourceHubRevision, source.retainedRevision, `${record.recordId} links at the v1.0.0 commit`);
    assert.equal(historicalIds.has(record.recordId), false, `${record.recordId} is not in the historical index`);
  }
  assert.equal(historical.sourceRevision, HISTORICAL_LAYER_REVISION);
  assert.equal(source.retainedTag, "v1.0.0");
  assert.ok(UI_TEXTS.pendingMediaNotice.includes(source.retainedRevision) && UI_TEXTS.pendingMediaNotice.includes(HISTORICAL_LAYER_REVISION));
  assert.doesNotMatch(UI_TEXTS.pendingMediaNotice, /added in Hugging Face v2\.1\.1/);
});

// CSS helpers: declarations of every rule whose selector list contains `selector`.
function cssRules(selector) {
  const bodies = [];
  for (const match of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2]);
  }
  return bodies;
}
function mediaBlock(query) {
  const start = css.indexOf(`@media ${query} {`);
  assert.ok(start >= 0, query);
  let depth = 0;
  for (let index = css.indexOf("{", start); index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}" && --depth === 0) return css.slice(start, index + 1);
  }
  throw new Error(`unterminated ${query}`);
}
const declares = (selector, property, value) => cssRules(selector).some((body) =>
  new RegExp(`(^|;|\\n)\\s*${property}:\\s*${value.replace(/[()]/g, "\\$&")}\\s*(;|$)`).test(body));

test("dialog metadata values wrap inside their column at every width", () => {
  assert.ok(declares(".metadata-list dd", "min-width", "0"));
  assert.ok(declares(".metadata-list dd", "overflow-wrap", "anywhere"));
  assert.ok(declares(".metadata-list div", "grid-template-columns", "140px minmax(0, 1fr)"));
  assert.match(mediaBlock("(max-width: 540px)"), /\.metadata-list div \{\s*grid-template-columns: 116px minmax\(0, 1fr\);\s*\}/);
  assert.doesNotMatch(css, /grid-template-columns: (140|116)px 1fr/);
  assert.ok(declares(".dialog-information", "grid-template-columns", "minmax(0, 1fr) minmax(0, 1fr)"));
  assert.match(mediaBlock("(max-width: 760px)"), /\.dialog-information \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  assert.ok(cssRules(".dialog-information").every((body) => !/grid-template-columns: 1fr/.test(body)));
  assert.ok(declares(".media-notice", "overflow-wrap", "anywhere"), "the pending notice quotes full commits");
});

test("a card's identity row wraps, so the Historical record badge stays inside the card", () => {
  assert.ok(declares(".record-identity", "flex-wrap", "wrap"));
  assert.ok(declares(".record-part", "min-width", "0"));
  assert.ok(declares(".record-layer", "white-space", "nowrap"));
});

function themeColors(selector) {
  const body = cssRules(selector)[0];
  assert.ok(body, selector);
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]));
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("the Historical record badge and the pending stripes stay legible in both themes", () => {
  assert.ok(declares(".record-layer", "color", "var(--muted)"));
  const stripes = cssRules(".preview-shell.is-pending").join("\n");
  assert.match(stripes, /repeating-linear-gradient\(135deg, var\(--surface\) 0 14px, var\(--surface-raised\) 14px 28px\)/);
  assert.doesNotMatch(stripes, /--video/);
  assert.ok(declares(".preview-shell.is-pending .preview-fallback strong", "color", "var(--ink)"));
  for (const theme of [":root", 'html[data-theme="light"]']) {
    const colors = themeColors(theme);
    assert.ok(contrast(colors.muted, colors.paper) >= 4.5, `${theme} badge contrast ${contrast(colors.muted, colors.paper).toFixed(2)}`);
    assert.ok(contrast(colors.surface, colors["surface-raised"]) < 1.2, `${theme} stripes are two close tones`);
    for (const tone of ["surface", "surface-raised"]) {
      assert.ok(contrast(colors.ink, colors[tone]) >= 4.5, `${theme} year label on --${tone}`);
    }
  }
});
