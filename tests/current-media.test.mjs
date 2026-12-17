import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

const moduleUrl = new URL("../tools/current-media.mjs", import.meta.url).href;
const load = () => import(moduleUrl);

const REVISION = "0123456789abcdef0123456789abcdef01234567";
const FROZEN_REVISION = "fedcba9876543210fedcba9876543210fedcba98";
const RESOLVE = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${REVISION}/`;
const hex = (text) => createHash("sha256").update(text).digest("hex");
const serialized = (value) => `${JSON.stringify(value, null, 2)}\n`;
const clone = (value) => JSON.parse(JSON.stringify(value));

const ID = {
  inherited: "tla-00000000000000a1",
  changed: "tla-00000000000000a2",
  added: "tla-00000000000000a3",
  spaced: "tla-00000000000000a4",
  historicalOnly: "tla-00000000000000f9",
};

function record(id, fileName, sizeBytes) {
  const encoded = fileName.split("/").map(encodeURIComponent).join("/");
  return {
    recordId: id,
    integrityReference: hex(`xet-${id}`),
    videoUrl: `${RESOLVE}${encoded}`,
    sourceUrl: `${RESOLVE}${encoded}`,
    sourceSha256: hex(`source-${id}`),
    sizeBytes,
  };
}

// Newest-first order is irrelevant to media status; keep a deliberately unsorted list.
const current = {
  sourceRevision: REVISION,
  records: [
    record(ID.spaced, "Standard_Time_Lapses/2026-09-14 Rec03 #final.mp4", 4_000),
    record(ID.added, "Standard_Time_Lapses/2026-09-14.Rec02.mp4", 3_000),
    record(ID.inherited, "Standard_Time_Lapses/2025-07-20.mp4", 1_000),
    record(ID.changed, "Standard_Time_Lapses/2025-08-03.mp4", 2_000),
  ],
};
const byId = new Map(current.records.map((entry) => [entry.recordId, entry]));

const SPEC_FIELDS = {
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
};
const frozenManifest = {
  schemaVersion: 1,
  generationVersion: 2,
  sourceRevision: FROZEN_REVISION,
  records: 3,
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
  recordIdentities: {
    [ID.historicalOnly]: hex("xet-historical"),
    [ID.inherited]: hex(`xet-${ID.inherited}`),
    [ID.changed]: hex("xet-older-bytes"),
  },
};
const frozenManifestBytes = Buffer.from(serialized(frozenManifest));

const PROCESSING = {
  ffmpegVersion: "ffmpeg version fixture",
  frameIndex: 0,
  width: 48,
  height: 48,
  fit: "contain",
  quality: 45,
  audio: false,
  padding: "#1c2026",
};
function frozenAnchor(id, integrityReference) {
  return {
    sourcePath: `previews/${id}.mp4`,
    sourceSha256: hex(`frozen-preview-${id}`),
    sourceIntegrityReference: integrityReference,
    sha256: hex(`frozen-anchor-${id}`),
    width: 48,
    height: 48,
    sizeBytes: 200,
  };
}
const frozenAnchorManifest = {
  schemaVersion: 1,
  sourceRevision: FROZEN_REVISION,
  processing: PROCESSING,
  records: {
    [ID.historicalOnly]: frozenAnchor(ID.historicalOnly, hex("xet-historical")),
    [ID.inherited]: frozenAnchor(ID.inherited, hex(`xet-${ID.inherited}`)),
    [ID.changed]: frozenAnchor(ID.changed, hex("xet-older-bytes")),
  },
};
const frozenAnchorManifestBytes = Buffer.from(serialized(frozenAnchorManifest));

function generatedPreview(id, overrides = {}) {
  const source = byId.get(id);
  return {
    integrityReference: source.integrityReference,
    sourceSha256: source.sourceSha256,
    sourceSizeBytes: source.sizeBytes,
    previewSha256: hex(`preview-${id}`),
    previewBytes: 9_000,
    ffmpegVersion: "ffmpeg version fixture",
    ...overrides,
  };
}

function pendingPreview(id) {
  const source = byId.get(id);
  return {
    integrityReference: source.integrityReference,
    sourcePath: decodeURIComponent(source.videoUrl.slice(RESOLVE.length)),
    sourceSha256: source.sourceSha256,
    sourceSizeBytes: source.sizeBytes,
    reason: "source_requires_approved_hf_access",
  };
}

function generatedAnchor(id, previewSha256, overrides = {}) {
  return {
    sourcePath: `previews/${id}.mp4`,
    sourceIntegrityReference: byId.get(id).integrityReference,
    sourceSha256: previewSha256,
    sha256: hex(`anchor-${id}`),
    sizeBytes: 300,
    width: 48,
    height: 48,
    ffmpegVersion: "ffmpeg version fixture",
    ...overrides,
  };
}

async function initialPreviewStatus() {
  const { computePreviewStatus } = await load();
  return computePreviewStatus({ current, frozenManifest, frozenManifestBytes, previous: null });
}

async function previewStatusWithGenerated() {
  const { computePreviewStatus } = await load();
  const previous = clone(await initialPreviewStatus());
  delete previous.pending[ID.added];
  previous.generated[ID.added] = generatedPreview(ID.added);
  return computePreviewStatus({
    current,
    frozenManifest,
    frozenManifestBytes,
    previous,
    previewIsValid: () => true,
  });
}

test("PREVIEW_SPEC holds the frozen preview generation contract", async () => {
  const { PREVIEW_SPEC } = await load();
  assert.deepEqual(PREVIEW_SPEC, SPEC_FIELDS);
  assert.deepEqual(Object.keys(PREVIEW_SPEC), Object.keys(SPEC_FIELDS));
});

test("serialize writes two-space JSON with one trailing newline", async () => {
  const { serialize } = await load();
  assert.equal(serialize({ b: [1], a: null }), '{\n  "b": [\n    1\n  ],\n  "a": null\n}\n');
});

test("computePreviewStatus inherits by identity and marks every other record pending", async () => {
  const status = await initialPreviewStatus();
  assert.deepEqual(Object.keys(status), [
    "schemaVersion", "contract", "layer", "sourceRevision", "records", "spec", "inherits", "inherited", "generated", "pending",
  ]);
  assert.equal(status.schemaVersion, 1);
  assert.equal(status.contract, "tla-layered-preview-status/v1");
  assert.equal(status.layer, "current");
  assert.equal(status.sourceRevision, REVISION);
  assert.equal(status.records, 4);
  assert.deepEqual(status.spec, SPEC_FIELDS);
  assert.deepEqual(Object.keys(status.spec), Object.keys(SPEC_FIELDS));
  assert.deepEqual(status.inherits, {
    path: "previews/manifest.json",
    sha256: hex(frozenManifestBytes),
    bytes: frozenManifestBytes.length,
    sourceRevision: FROZEN_REVISION,
  });
  // The changed identity and the absent identity are not inherited; the
  // historical-only frozen identity is not a current record at all.
  assert.deepEqual(status.inherited, [ID.inherited]);
  assert.deepEqual(status.generated, {});
  assert.deepEqual(Object.keys(status.pending), [ID.changed, ID.added, ID.spaced]);
  assert.deepEqual(status.pending[ID.spaced], {
    integrityReference: hex(`xet-${ID.spaced}`),
    sourcePath: "Standard_Time_Lapses/2026-09-14 Rec03 #final.mp4",
    sourceSha256: hex(`source-${ID.spaced}`),
    sourceSizeBytes: 4_000,
    reason: "source_requires_approved_hf_access",
  });
  assert.deepEqual(Object.keys(status.pending[ID.spaced]), [
    "integrityReference", "sourcePath", "sourceSha256", "sourceSizeBytes", "reason",
  ]);
  assert.deepEqual(status.pending[ID.changed], pendingPreview(ID.changed));
});

test("computePreviewStatus carries generated entries over only while their identity and file hold", async () => {
  const { computePreviewStatus } = await load();
  const previous = {
    generated: {
      [ID.spaced]: generatedPreview(ID.spaced),
      [ID.added]: { ...generatedPreview(ID.added), extra: "dropped" },
      [ID.changed]: generatedPreview(ID.changed, { integrityReference: hex("xet-older-bytes") }),
      [ID.inherited]: generatedPreview(ID.inherited),
      "tla-00000000000000e1": generatedPreview(ID.added),
    },
  };
  const calls = [];
  const status = computePreviewStatus({
    current,
    frozenManifest,
    frozenManifestBytes,
    previous,
    previewIsValid: (id, entry) => {
      calls.push([id, entry.previewSha256]);
      return id !== ID.spaced;
    },
  });
  // Inherited wins over a stale generated entry; unknown IDs are dropped.
  assert.deepEqual(status.inherited, [ID.inherited]);
  assert.deepEqual(Object.keys(status.generated), [ID.added]);
  assert.deepEqual(status.generated[ID.added], generatedPreview(ID.added));
  assert.deepEqual(Object.keys(status.generated[ID.added]), [
    "integrityReference", "sourceSha256", "sourceSizeBytes", "previewSha256", "previewBytes", "ffmpegVersion",
  ]);
  // A changed source identity or an invalid preview file returns the record to pending.
  assert.deepEqual(Object.keys(status.pending), [ID.changed, ID.spaced]);
  assert.ok(calls.some(([id]) => id === ID.added));
  assert.ok(calls.some(([id]) => id === ID.spaced));
  assert.ok(!calls.some(([id]) => id === ID.changed), "an identity mismatch is rejected before the file check");
});

test("computePreviewStatus rejects a record whose URL is not pinned to the current revision", async () => {
  const { computePreviewStatus } = await load();
  const moved = clone(current);
  moved.records[0].videoUrl = moved.records[0].videoUrl.replace(REVISION, FROZEN_REVISION);
  assert.throws(
    () => computePreviewStatus({ current: moved, frozenManifest, frozenManifestBytes, previous: null }),
    /not pinned to/,
  );
});

test("validatePreviewStatus accepts computed statuses, with and without generated previews", async () => {
  const { validatePreviewStatus } = await load();
  const options = { current, frozenManifest, frozenManifestBytes };
  const initial = await initialPreviewStatus();
  assert.doesNotThrow(() => validatePreviewStatus(initial, options));
  const withGenerated = await previewStatusWithGenerated();
  assert.deepEqual(Object.keys(withGenerated.generated), [ID.added]);
  assert.doesNotThrow(() => validatePreviewStatus(withGenerated, options));
  // The frozen manifest may be supplied as bytes alone.
  assert.doesNotThrow(() => validatePreviewStatus(withGenerated, { current, frozenManifestBytes }));
});

test("validatePreviewStatus rejects partition, identity and header violations", async () => {
  const { validatePreviewStatus } = await load();
  const options = { current, frozenManifest, frozenManifestBytes };
  const base = await previewStatusWithGenerated();
  const cases = [
    ["an ID listed twice", (s) => { s.pending[ID.inherited] = pendingPreview(ID.inherited); }, /more than once/],
    ["an omitted ID", (s) => { delete s.pending[ID.spaced]; }, /omits/],
    ["an unknown ID", (s) => { s.pending["tla-00000000000000e1"] = pendingPreview(ID.spaced); }, /unknown record/],
    ["an inherited ID with a different frozen identity", (s) => {
      delete s.pending[ID.changed];
      s.inherited = [ID.inherited, ID.changed];
    }, /identity/],
    ["an inheritable ID left pending", (s) => {
      s.inherited = [];
      s.pending = { [ID.inherited]: pendingPreview(ID.inherited), ...s.pending };
    }, /identity/],
    ["a pending entry that differs from its record", (s) => {
      s.pending[ID.spaced].sourceSha256 = hex("other");
    }, /pending entry/],
    ["a pending entry with the wrong reason", (s) => {
      s.pending[ID.spaced].reason = "missing";
    }, /pending entry/],
    ["a generated entry for another source", (s) => {
      s.generated[ID.added].integrityReference = hex("xet-other");
    }, /generated entry/],
    ["a generated entry with a malformed preview hash", (s) => {
      s.generated[ID.added].previewSha256 = "abc";
    }, /generated entry/],
    ["the wrong source revision", (s) => { s.sourceRevision = FROZEN_REVISION; }, /contract or source revision/],
    ["the wrong contract", (s) => { s.contract = "tla-layered-preview-status/v0"; }, /contract or source revision/],
    ["the wrong record count", (s) => { s.records = 5; }, /record count/],
    ["a changed spec", (s) => { s.spec.crf = 28; }, /spec/],
    ["a stale frozen hash", (s) => { s.inherits.sha256 = hex("stale"); }, /inherits/],
    ["unsorted pending IDs", (s) => {
      s.pending = { [ID.spaced]: s.pending[ID.spaced], [ID.changed]: s.pending[ID.changed] };
    }, /ascending/],
  ];
  for (const [label, mutate, pattern] of cases) {
    const status = clone(base);
    mutate(status);
    assert.throws(() => validatePreviewStatus(status, options), pattern, label);
  }
});

test("computeAnchorStatus inherits only with the preview and pends the rest", async () => {
  const { computeAnchorStatus } = await load();
  const previewStatus = await previewStatusWithGenerated();
  const status = computeAnchorStatus({
    current,
    previewStatus,
    frozenAnchorManifest,
    frozenAnchorManifestBytes,
    previous: null,
  });
  assert.deepEqual(Object.keys(status), [
    "schemaVersion", "contract", "layer", "sourceRevision", "records", "inherits", "processing", "inherited", "generated", "pending",
  ]);
  assert.equal(status.contract, "tla-layered-anchor-status/v1");
  assert.equal(status.layer, "current");
  assert.equal(status.sourceRevision, REVISION);
  assert.equal(status.records, 4);
  assert.deepEqual(status.inherits, {
    path: "assets/record-anchors/manifest.json",
    sha256: hex(frozenAnchorManifestBytes),
    bytes: frozenAnchorManifestBytes.length,
  });
  const { ffmpegVersion, ...processing } = PROCESSING;
  assert.ok(ffmpegVersion);
  assert.deepEqual(status.processing, processing);
  assert.deepEqual(Object.keys(status.processing), Object.keys(processing));
  assert.deepEqual(status.inherited, [ID.inherited]);
  assert.deepEqual(status.generated, {});
  // A generated preview still needs its anchor rendered.
  assert.deepEqual(status.pending, [ID.changed, ID.added, ID.spaced]);
});

test("computeAnchorStatus carries generated anchors over only for their current preview", async () => {
  const { computeAnchorStatus } = await load();
  const previewStatus = await previewStatusWithGenerated();
  const previewSha256 = previewStatus.generated[ID.added].previewSha256;
  const run = (previous, anchorIsValid = () => true) => computeAnchorStatus({
    current, previewStatus, frozenAnchorManifest, frozenAnchorManifestBytes, previous, anchorIsValid,
  });

  const carried = run({ generated: { [ID.added]: generatedAnchor(ID.added, previewSha256) } });
  assert.deepEqual(carried.generated, { [ID.added]: generatedAnchor(ID.added, previewSha256) });
  assert.deepEqual(Object.keys(carried.generated[ID.added]), [
    "sourcePath", "sourceIntegrityReference", "sourceSha256", "sha256", "sizeBytes", "width", "height", "ffmpegVersion",
  ]);
  assert.deepEqual(carried.pending, [ID.changed, ID.spaced]);

  assert.deepEqual(run({ generated: { [ID.added]: generatedAnchor(ID.added, previewSha256) } }, () => false).generated, {});
  assert.deepEqual(run({ generated: { [ID.added]: generatedAnchor(ID.added, hex("older preview")) } }).generated, {});
  // A preview that is still pending cannot have a generated anchor.
  assert.deepEqual(run({ generated: { [ID.spaced]: generatedAnchor(ID.spaced, hex(`preview-${ID.spaced}`)) } }).generated, {});
});

test("validateAnchorStatus accepts computed statuses and rejects partition and identity violations", async () => {
  const { computeAnchorStatus, validateAnchorStatus } = await load();
  const previewStatus = await previewStatusWithGenerated();
  const previewSha256 = previewStatus.generated[ID.added].previewSha256;
  const base = computeAnchorStatus({
    current,
    previewStatus,
    frozenAnchorManifest,
    frozenAnchorManifestBytes,
    previous: { generated: { [ID.added]: generatedAnchor(ID.added, previewSha256) } },
    anchorIsValid: () => true,
  });
  const options = { current, previewStatus, frozenAnchorManifest, frozenAnchorManifestBytes };
  assert.doesNotThrow(() => validateAnchorStatus(base, options));
  assert.doesNotThrow(() => validateAnchorStatus(base, { current, previewStatus, frozenAnchorManifestBytes }));

  const cases = [
    ["an ID listed twice", (s) => { s.pending.unshift(ID.inherited); }, /more than once/],
    ["an omitted ID", (s) => { s.pending = s.pending.filter((id) => id !== ID.spaced); }, /omits/],
    ["an unknown ID", (s) => { s.pending.push("tla-00000000000000e1"); }, /unknown record/],
    ["an inherited anchor without a matching frozen anchor", (s) => {
      s.pending = s.pending.filter((id) => id !== ID.changed);
      s.inherited.push(ID.changed);
    }, /identity/],
    ["an inheritable anchor left pending", (s) => {
      s.inherited = [];
      s.pending.unshift(ID.inherited);
    }, /identity/],
    ["a generated anchor whose preview is pending", (s) => {
      s.pending = s.pending.filter((id) => id !== ID.spaced);
      s.generated[ID.spaced] = generatedAnchor(ID.spaced, hex(`preview-${ID.spaced}`));
    }, /generated entry/],
    ["a generated anchor rendered from another preview", (s) => {
      s.generated[ID.added].sourceSha256 = hex("older preview");
    }, /generated entry/],
    ["a generated anchor of the wrong size", (s) => { s.generated[ID.added].width = 64; }, /generated entry/],
    ["changed processing", (s) => { s.processing.quality = 50; }, /processing/],
    ["processing that keeps ffmpegVersion", (s) => { s.processing.ffmpegVersion = "x"; }, /processing/],
    ["a stale frozen hash", (s) => { s.inherits.bytes += 1; }, /inherits/],
    ["the wrong source revision", (s) => { s.sourceRevision = FROZEN_REVISION; }, /contract or source revision/],
    ["the wrong record count", (s) => { s.records = 3; }, /record count/],
    ["unsorted pending IDs", (s) => { s.pending.reverse(); }, /ascending/],
  ];
  for (const [label, mutate, pattern] of cases) {
    const status = clone(base);
    mutate(status);
    assert.throws(() => validateAnchorStatus(status, options), pattern, label);
  }
});

test("current-media.mjs contains no clock-derived token", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../tools/current-media.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date/);
});
