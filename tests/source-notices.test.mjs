import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import test from "node:test";

const MODULE_URL = new URL("../assets/source-notices.js", import.meta.url);

// Verbatim texts of SPEC sections 4.1-4.3, as amended by ADDENDUM A4
// (no "The exact PNGs remain usable"; derived files "require approved Hugging Face access")
// and by review fix FB: the current-index notice is scoped to current records,
// the derived v2.0.0 commit is named, the 24 pending records are not called new
// in v2.1.1 (Hugging Face ingested them at v1.0.0), native frames are named as
// historical, and the source file is a "source recording", not a "full recording".
const EXPECTED_NOTICE_TEXTS = {
  "current-index": "Current records follow Hugging Face release v2.1.1 (commit 2ec2ff325edffc171e942148c8123b00940f7a32). Records labelled Historical record keep their values pinned to c8a93d435ebd3e32f6041611102df59e09c84942.",
  "historical-views": "Photograph, real-time, sequence-insertion and drawing-process views are historical projections: those collections were removed from Hugging Face main at v2.0.0 on 2026-11-21 and keep their original pinned revisions here.",
  "historical-source": "Historical projection. This collection was removed from Hugging Face main at v2.0.0 on 2026-11-21 and is retained at tag v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014). Links and values here stay at their original pinned revisions, unchanged.",
  "historical-derived": "Historical derived files. They were removed from the Hugging Face derived repository main at its v2.0.0 release (commit f0e8021e8586016ea2cbace7a3c265d07adb396e; release date not recorded here) and are retained at commit 85f7583c79618794048faa58fb8259b589a50e39. Links here stay at their original pinned revisions, unchanged.",
  "pinned-snapshot": "Pinned snapshot. Frames, values and links on this page stay at the revisions recorded here and are not updated to Hugging Face release v2.1.1.",
  "gated-access": "Original recordings, photographs and other source and derived files on Hugging Face require approved Hugging Face access. Their links open only after you sign in with an account whose access request has been approved.",
  "historical-photographs": "Historical photograph projection: removed from Hugging Face main at v2.0.0 on 2026-11-21 and retained at tag v1.0.0. Links keep their original pinned revisions.",
  "historical-real-time": "Historical real-time projection: removed from Hugging Face main at v2.0.0 on 2026-11-21 and retained at tag v1.0.0. Links keep their original pinned revisions.",
};

const EXPECTED_UI_STRINGS = {
  // 4.2 notices, badges and labels
  historicalRecordNotice: "Historical record. This recording is not in the current Hugging Face index (v2.1.1). It was removed from Hugging Face main at v2.0.0 on 2026-11-21 and is retained at tag v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014). Its source link stays pinned to c8a93d435ebd3e32f6041611102df59e09c84942.",
  currentRecordNotice: "Current record: Hugging Face release v2.1.1 (commit 2ec2ff325edffc171e942148c8123b00940f7a32). Photograph, real-time and native-frame details shown with it come from historical projections pinned to earlier revisions.",
  pendingPreviewLabel: "Preview pending · source requires approved Hugging Face access",
  pendingMediaNotice: "No public preview yet. This recording was ingested on Hugging Face at v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014) and is in release v2.1.1, but it is not in the historical index of this site (c8a93d435ebd3e32f6041611102df59e09c84942) from which the earlier public previews were built. Its source file requires approved Hugging Face access; its public preview will be added by an access-approved build.",
  dialogRoleDefault: "Motion preview · source recording requires approved Hugging Face access",
  dialogRolePending: "No public preview yet · source recording requires approved Hugging Face access",
  nativeInspectionLink: "Inspect 21 historical native frames (pinned derived pack) →",
  historicalBadge: "Historical record",
  featuredEyebrow: "Newest Standard recording with a public preview",
  ariaHistorical: ", historical record",
  ariaPending: ", preview pending",
  // 4.2 related recordings and photograph errors
  relatedNone: "No real-time relationship is listed for this record in the historical real-time projection.",
  referencePreviewError: "The preview could not load. The full-resolution photograph link below requires approved Hugging Face access.",
  photographError: "The photograph could not load. Its Hugging Face link requires approved Hugging Face access.",
  // 4.2 source-recording errors
  fullVideoAccessError: "The source recording could not load. Hugging Face source files require approved Hugging Face access: sign in with an approved account, then use the source link.",
  fullVideoDecodeError: "This browser could not decode the source recording. Use the source link to download it.",
  // 4.2 dialog metadata row values
  indexLayerCurrent: "Current · Hugging Face v2.1.1",
  indexLayerHistorical: "Historical · removed from Hugging Face main at v2.0.0",
  recordingStartNotEstablished: "Not established",
  // 4.3 media players and inspection pages (ADDENDUM A4 applied)
  rtSourceNetwork: "The original source could not be loaded over the network. Hugging Face source files require approved Hugging Face access.",
  rtSourceDecode: "This browser could not decode the source codec.",
  rtSourceUnsupported: "The original source could not be opened. It requires approved Hugging Face access, or this browser does not support its format or codec.",
  rtSourceUnknown: "The original source could not be opened. Hugging Face source files require approved Hugging Face access.",
  inspectionSourceDecode: "This browser could not decode the source. Use the pinned original-source link with a compatible player; it requires approved Hugging Face access. No proxy was substituted.",
  inspectionSourceAccess: "The pinned original source could not load. Hugging Face source files require approved Hugging Face access: sign in with an approved account and retry. No proxy was substituted.",
  inspectionSampleError: "The exact sample could not load; its Hugging Face file requires approved Hugging Face access. No previous or substitute image is displayed.",
  nativeFrameError: "The selected native PNG could not load; its Hugging Face file requires approved Hugging Face access. No previous or substitute frame is displayed. Retry this frame or use its pinned PNG link.",
};

const EXPECTED_EXPORTS = [
  "CURRENT_SOURCE",
  "HISTORICAL_LAYER_REVISION",
  "NOTICE_TEXTS",
  "SOURCE_EVENTS",
  "UI_TEXTS",
  "confirmationLabel",
  "escapeHtml",
  "evidenceStateLabels",
  "finishScopeLabel",
  "recordingModeLabel",
  "renderNoticeBlock",
  "startBasisLabel",
  "stripNoticeBlock",
];

async function load() {
  return import(MODULE_URL.href);
}

function allTexts(m) {
  return [
    ...Object.values(m.NOTICE_TEXTS),
    ...Object.values(m.UI_TEXTS).filter((value) => typeof value === "string"),
    m.UI_TEXTS.recordCount(1388, 55),
  ];
}

function assertDeepFrozen(value, path, seen = new Set()) {
  if ((typeof value !== "object" && typeof value !== "function") || value === null || seen.has(value)) return;
  seen.add(value);
  assert.ok(Object.isFrozen(value), `${path} is frozen`);
  for (const key of Reflect.ownKeys(value)) assertDeepFrozen(value[key], `${path}.${String(key)}`, seen);
}

test("the module imports cleanly in Node and exports exactly the declared names", async () => {
  const m = await load();
  assert.deepEqual(Object.keys(m).sort(), EXPECTED_EXPORTS);
});

test("the module is DOM-free and has no imports", async () => {
  const source = await readFile(MODULE_URL, "utf8");
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /\bimport\s*\(/);
  assert.doesNotMatch(source, /\b(document|window|navigator|localStorage|HTMLElement)\b/);
});

test("every export and every nested object is frozen", async () => {
  const m = await load();
  for (const name of EXPECTED_EXPORTS) assertDeepFrozen(m[name], name);
  assert.ok(Object.isFrozen(m.CURRENT_SOURCE));
  assert.ok(Object.isFrozen(m.SOURCE_EVENTS["source-v2.0.0"]));
  assert.ok(Object.isFrozen(m.UI_TEXTS.recordCount));
  assert.ok(Object.isFrozen(m.renderNoticeBlock));
  assert.throws(() => { m.NOTICE_TEXTS["gated-access"] = "changed"; }, TypeError);
  assert.throws(() => { m.UI_TEXTS.extra = "added"; }, TypeError);
});

test("NOTICE_TEXTS equals the verbatim section 4.1 texts in table order", async () => {
  const m = await load();
  assert.deepEqual(Object.keys(m.NOTICE_TEXTS), Object.keys(EXPECTED_NOTICE_TEXTS));
  for (const [kind, text] of Object.entries(EXPECTED_NOTICE_TEXTS)) {
    assert.equal(m.NOTICE_TEXTS[kind], text, kind);
  }
});

test("UI_TEXTS equals the verbatim section 4.2 and 4.3 texts", async () => {
  const m = await load();
  assert.deepEqual(
    Object.keys(m.UI_TEXTS).sort(),
    [...Object.keys(EXPECTED_UI_STRINGS), "recordCount"].sort(),
  );
  for (const [key, text] of Object.entries(EXPECTED_UI_STRINGS)) {
    assert.equal(m.UI_TEXTS[key], text, key);
  }
  assert.equal(typeof m.UI_TEXTS.recordCount, "function");
});

test("recordCount formats current and historical counts", async () => {
  const m = await load();
  assert.equal(m.UI_TEXTS.recordCount(1388, 55), "1,388 current · 55 historical");
  assert.equal(m.UI_TEXTS.recordCount(0, 0), "0 current · 0 historical");
  assert.equal(m.UI_TEXTS.recordCount(1443, 1000), "1,443 current · 1,000 historical");
  assert.doesNotMatch(readFileSync(new URL("../assets/source-notices.js", import.meta.url), "utf8"), /toLocaleString/);
});

test("no text contains HTML-special characters or the abbreviated CC BY 4.0 license", async () => {
  const m = await load();
  for (const text of allTexts(m)) {
    assert.doesNotMatch(text, /[&<>"']/, text);
    assert.ok(!text.includes("CC BY 4.0"), text);
    assert.equal(m.escapeHtml(text), text, "escaping is a no-op");
  }
});

test("addendum A4: no text claims the gated PNGs remain usable or that derived files only may need access", async () => {
  const m = await load();
  for (const text of allTexts(m)) {
    assert.ok(!text.includes("remain usable"), text);
    assert.ok(!text.includes("may require approved access"), text);
  }
  for (const key of ["inspectionSourceDecode", "inspectionSourceAccess", "inspectionSampleError", "nativeFrameError"]) {
    assert.match(m.UI_TEXTS[key], /requires? approved Hugging Face access/, key);
  }
});

test("escapeHtml escapes the five HTML-special characters", async () => {
  const m = await load();
  assert.equal(m.escapeHtml(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&#39;f");
  assert.equal(m.escapeHtml("plain · text"), "plain · text");
  assert.equal(m.escapeHtml(42), "42");
});

test("renderNoticeBlock emits the exact section 4.4 format, with an inline wrap rule for pages without the site stylesheet", async () => {
  const m = await load();
  const expected =
    "\n<section class=\"source-notices\" data-notice-block=\"v1\" aria-label=\"Source status\" style=\"overflow-wrap:anywhere\">" +
    "\n<p class=\"source-notice\" data-notice=\"historical-source\">Historical projection. This collection was removed from Hugging Face main at v2.0.0 on 2026-11-21 and is retained at tag v1.0.0 (commit b87799a128b4e33a87b15c5ddffc0cf3823f6014). Links and values here stay at their original pinned revisions, unchanged.</p>" +
    "\n<p class=\"source-notice\" data-notice=\"gated-access\">Original recordings, photographs and other source and derived files on Hugging Face require approved Hugging Face access. Their links open only after you sign in with an account whose access request has been approved.</p>" +
    "\n</section>";
  assert.equal(m.renderNoticeBlock(["historical-source", "gated-access"]), expected);
});

test("renderNoticeBlock rejects unknown kinds and non-array input", async () => {
  const m = await load();
  assert.throws(() => m.renderNoticeBlock(["no-such-kind"]), /Unknown source-notice kind: no-such-kind/);
  assert.throws(() => m.renderNoticeBlock(["constructor"]), /Unknown source-notice kind: constructor/);
  assert.throws(() => m.renderNoticeBlock("gated-access"), /array/);
});

test("stripNoticeBlock removes exactly the rendered block", async () => {
  const m = await load();
  const a = "<!doctype html>\n<main id=\"main\">\n<h1>Title</h1>";
  const b = "\n<section class=\"other\">\n<p>Kept.</p>\n</section>\n</main>\n";
  for (const kinds of [
    ["historical-source", "gated-access"],
    ["pinned-snapshot", "gated-access"],
    ["historical-source", "historical-derived", "gated-access"],
  ]) {
    assert.equal(m.stripNoticeBlock(a + m.renderNoticeBlock(kinds) + b), a + b);
  }
});

test("stripNoticeBlock throws for zero blocks and for two blocks", async () => {
  const m = await load();
  const block = m.renderNoticeBlock(["historical-source", "gated-access"]);
  const message = { message: "Expected exactly one source-notice block" };
  assert.throws(() => m.stripNoticeBlock("<main>\n<h1>Title</h1>\n</main>\n"), message);
  assert.throws(() => m.stripNoticeBlock(`<h1>Title</h1>${block}${block}\n`), message);
  assert.throws(() => m.stripNoticeBlock(`<h1>A</h1>${block}\n<p>between</p>${block}\n`), message);
});

test("evidenceStateLabels maps each token and keeps unknown tokens verbatim", async () => {
  const m = await load();
  assert.equal(m.evidenceStateLabels("published_creator_confirmation"), "Published creator confirmation");
  assert.equal(m.evidenceStateLabels("canonical_record_join"), "Canonical record join");
  assert.equal(m.evidenceStateLabels("sequence_sidecar_join"), "Sequence sidecar join");
  assert.equal(m.evidenceStateLabels("historical_relationship_join"), "Historical relationship join");
  assert.equal(m.evidenceStateLabels("correction_ledger_join"), "Correction ledger join");
  assert.equal(
    m.evidenceStateLabels("published_creator_confirmation;canonical_record_join;sequence_sidecar_join;correction_ledger_join"),
    "Published creator confirmation; Canonical record join; Sequence sidecar join; Correction ledger join",
  );
  assert.equal(
    m.evidenceStateLabels("published_creator_confirmation;new_future_token"),
    "Published creator confirmation; new_future_token",
  );
  assert.equal(m.evidenceStateLabels("constructor"), "constructor");
  assert.equal(m.evidenceStateLabels("unmapped"), "unmapped");
});

test("finishScopeLabel, startBasisLabel, confirmationLabel and recordingModeLabel map as in section 4.2", async () => {
  const m = await load();
  assert.equal(m.finishScopeLabel("complete_drawing_or_group"), "Complete drawing or recording group (not a per-file stop time)");
  assert.equal(m.finishScopeLabel("historical_scope_unspecified"), "Historical label; scope unspecified");
  assert.equal(m.finishScopeLabel("unknown"), "Unknown");
  assert.equal(m.finishScopeLabel("other_scope"), "other_scope");

  assert.equal(m.startBasisLabel("device_filename_interpreted_in_declared_timezone"), "Device filename, interpreted in the declared time zone");
  assert.equal(m.startBasisLabel("unknown"), "Reviewed; start unknown");
  assert.equal(m.startBasisLabel("not_in_timing_snapshot"), "Not in the registered timing evidence at this revision");
  assert.equal(m.startBasisLabel("other_basis"), "other_basis");

  assert.equal(m.confirmationLabel("owner_confirmed"), "Owner-confirmed");
  assert.equal(m.confirmationLabel("pending_owner_review"), "pending_owner_review");

  assert.equal(m.recordingModeLabel("time_lapse"), "Time-lapse");
  assert.equal(m.recordingModeLabel("real_time"), "real_time");

  for (const label of [m.finishScopeLabel, m.startBasisLabel, m.confirmationLabel, m.recordingModeLabel]) {
    assert.equal(label("toString"), "toString", "prototype keys are not mapped");
  }
});

test("CURRENT_SOURCE, HISTORICAL_LAYER_REVISION and SOURCE_EVENTS hold the section 1.1 values", async () => {
  const m = await load();
  assert.deepEqual(m.CURRENT_SOURCE, { tag: "v2.1.1", revision: "2ec2ff325edffc171e942148c8123b00940f7a32" });
  assert.equal(m.HISTORICAL_LAYER_REVISION, "c8a93d435ebd3e32f6041611102df59e09c84942");
  assert.deepEqual(m.SOURCE_EVENTS, {
    "source-v2.0.0": {
      tag: "v2.0.0",
      revision: "1af2da013370104ca579485f5a28c51ee4c5c8cf",
      date: "2026-11-21",
      retainedTag: "v1.0.0",
      retainedRevision: "b87799a128b4e33a87b15c5ddffc0cf3823f6014",
    },
    "derived-v2.0.0": {
      tag: "v2.0.0",
      // Published in full by ADDITIONAL_PERMISSIONS.md section 3(a) at v2.1.1 (croissant-bound).
      revision: "f0e8021e8586016ea2cbace7a3c265d07adb396e",
      date: null,
      retainedRevision: "85f7583c79618794048faa58fb8259b589a50e39",
    },
  });
  assert.deepEqual(Object.keys(m.SOURCE_EVENTS["source-v2.0.0"]), ["tag", "revision", "date", "retainedTag", "retainedRevision"]);
  assert.deepEqual(Object.keys(m.SOURCE_EVENTS["derived-v2.0.0"]), ["tag", "revision", "date", "retainedRevision"]);
});

test("notice texts agree with the pinned constants they quote", async () => {
  const m = await load();
  const source = m.SOURCE_EVENTS["source-v2.0.0"];
  const derived = m.SOURCE_EVENTS["derived-v2.0.0"];
  assert.ok(m.NOTICE_TEXTS["current-index"].includes(`release ${m.CURRENT_SOURCE.tag} (commit ${m.CURRENT_SOURCE.revision})`));
  assert.ok(m.NOTICE_TEXTS["historical-source"].includes(`at ${source.tag} on ${source.date}`));
  assert.ok(m.NOTICE_TEXTS["historical-source"].includes(`tag ${source.retainedTag} (commit ${source.retainedRevision})`));
  assert.ok(m.NOTICE_TEXTS["historical-derived"].includes(`retained at commit ${derived.retainedRevision}`));
  assert.ok(m.UI_TEXTS.historicalRecordNotice.includes(`stays pinned to ${m.HISTORICAL_LAYER_REVISION}`));
  assert.ok(m.UI_TEXTS.currentRecordNotice.includes(`(commit ${m.CURRENT_SOURCE.revision})`));
  // Review fix FB: the derived v2.0.0 commit is published in full, so the notice names it.
  assert.ok(m.NOTICE_TEXTS["historical-derived"].includes(`v2.0.0 release (commit ${derived.revision};`));
  assert.ok(!m.NOTICE_TEXTS["historical-derived"].includes("exact commit"));
  // The index notice covers current records only; the badge-labelled records keep the historical pin.
  assert.ok(m.NOTICE_TEXTS["current-index"].startsWith(`Current records follow Hugging Face release ${m.CURRENT_SOURCE.tag}`));
  assert.ok(m.NOTICE_TEXTS["current-index"].includes(`labelled ${m.UI_TEXTS.historicalBadge} keep their values pinned to ${m.HISTORICAL_LAYER_REVISION}`));
  // Pending records were ingested at v1.0.0 and are new only relative to the historical index of this site.
  assert.ok(m.UI_TEXTS.pendingMediaNotice.includes(`ingested on Hugging Face at ${source.retainedTag} (commit ${source.retainedRevision})`));
  assert.ok(m.UI_TEXTS.pendingMediaNotice.includes(`is in release ${m.CURRENT_SOURCE.tag}`));
  assert.ok(m.UI_TEXTS.pendingMediaNotice.includes(`historical index of this site (${m.HISTORICAL_LAYER_REVISION})`));
  assert.ok(m.UI_TEXTS.pendingMediaNotice.includes("Its source file requires approved Hugging Face access"));
  assert.ok(m.UI_TEXTS.currentRecordNotice.includes("native-frame details"));
});

test("no text says a recording was added in, or is new at, Hugging Face v2.1.1", async () => {
  const m = await load();
  for (const text of allTexts(m)) {
    assert.doesNotMatch(text, /\b(added|new|introduced|ingested)\b[^.]*\bv2\.1\.1\b/i, text);
  }
});

test("no text calls the Hugging Face source file a full recording: it may be a shortened derivative", async () => {
  const m = await load();
  for (const text of allTexts(m)) assert.doesNotMatch(text, /full recording|full-duration/i, text);
  for (const key of ["dialogRoleDefault", "dialogRolePending", "fullVideoAccessError", "fullVideoDecodeError"]) {
    assert.match(m.UI_TEXTS[key], /source recording/, key);
  }
});
