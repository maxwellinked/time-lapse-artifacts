import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const builderPath = fileURLToPath(new URL("../tools/build-current-index.mjs", import.meta.url));
const moduleUrl = new URL("../tools/build-current-index.mjs", import.meta.url).href;
const fixtureDirectory = fileURLToPath(new URL("./fixtures/current-index/", import.meta.url));
const load = () => import(moduleUrl);

const REPOSITORY = "maxwellinked/time-lapse-artifacts";
const FIXTURE_REVISION = "0123456789abcdef0123456789abcdef01234567";
const FIXTURE_CROISSANT_REVISION = "89abcdef0123456789abcdef0123456789abcdef";
const FROZEN_REVISION = "fedcba9876543210fedcba9876543210fedcba98";
const RESOLVE = `https://huggingface.co/datasets/${REPOSITORY}/resolve/${FIXTURE_REVISION}/`;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const serialized = (value) => `${JSON.stringify(value, null, 2)}\n`;

const INPUTS = [
  { flag: "metadata", id: "file-metadata-csv", path: "metadata.csv", fixture: "metadata.csv" },
  { flag: "works", id: "file-works-csv", path: "Work_Identity/works.csv", fixture: "works.csv" },
  { flag: "links", id: "file-work-record-links-csv", path: "Work_Identity/work_record_links.csv", fixture: "work_record_links.csv" },
  { flag: "sha256sums", id: "file-sha256sums", path: "SHA256SUMS", fixture: "SHA256SUMS" },
  { flag: "schema", id: "file-schema-md", path: "SCHEMA.md", fixture: "SCHEMA.md" },
];
const RECORDED = { id: "file-license", path: "LICENSE", bytes: Buffer.from("Synthetic license fixture.\n") };
const UNBOUND = { path: "Work_Identity/README.md", bytes: Buffer.from("# Synthetic vocabulary fixture\n") };
const OUTPUTS = [
  "data/current/source-receipt.json",
  "data/current/records.json",
  "previews/current-manifest.json",
  "assets/record-anchors/current-manifest.json",
];
const ID = (suffix) => `tla-000000000000${suffix}`;

function fixtureBytes() {
  return Object.fromEntries(INPUTS.map(({ flag, fixture }) => [flag, readFileSync(join(fixtureDirectory, fixture))]));
}

function fileObject(id, path, bytes, revision = FIXTURE_REVISION) {
  return {
    "@type": "cr:FileObject",
    "@id": id,
    name: path,
    contentUrl: `https://huggingface.co/datasets/${REPOSITORY}/resolve/${revision}/${path}`,
    contentSize: `${bytes.length} B`,
    encodingFormat: "text/plain",
    sha256: sha256(bytes),
  };
}

// A croissant that publishes the hashes of the given bytes, like HF's croissant.json.
function croissantFor(bytes, editCroissant = () => {}) {
  const croissant = {
    "@type": "sc:Dataset",
    name: "synthetic-current-index-fixture",
    version: "2.1.1",
    citeAs: `@misc{fixture, url = {https://huggingface.co/datasets/${REPOSITORY}/tree/${FIXTURE_REVISION}} }`,
    distribution: [
      ...INPUTS.map(({ flag, id, path }) => fileObject(id, path, bytes[flag])),
      fileObject(RECORDED.id, RECORDED.path, RECORDED.bytes),
      { "@type": "cr:FileSet", "@id": "fileset-fixture-mp4", includes: "Standard_Time_Lapses/*.mp4" },
    ],
  };
  editCroissant(croissant);
  return Buffer.from(serialized(croissant));
}

// A pin of the same shape as V2_1_1_PIN, computed from the fixture bytes.
function pinFor(bytes, croissantBytes, editPin = () => {}) {
  const pin = {
    repository: REPOSITORY,
    revision: FIXTURE_REVISION,
    tag: "v2.1.1",
    croissant: {
      path: "croissant.json",
      revision: FIXTURE_CROISSANT_REVISION,
      sha256: sha256(croissantBytes),
      bytes: croissantBytes.length,
      version: "2.1.1",
    },
    retrievalMethod: "synthetic test fixture written by tests/build-current-index.test.mjs",
    fileObjects: [
      ...INPUTS.map(({ flag, id, path }) => ({
        id,
        path,
        sha256: sha256(bytes[flag]),
        bytes: bytes[flag].length,
        use: "input",
        note: `Synthetic ${flag} input.`,
      })),
      {
        id: RECORDED.id,
        path: RECORDED.path,
        sha256: sha256(RECORDED.bytes),
        bytes: RECORDED.bytes.length,
        use: "recorded",
        note: "Synthetic recorded-only file.",
      },
    ],
    unboundFiles: [
      {
        path: UNBOUND.path,
        sha256: sha256(UNBOUND.bytes),
        bytes: UNBOUND.bytes.length,
        note: "Synthetic reference file without a croissant hash.",
      },
    ],
    expectedCounts: { records: 6, works: 2, links: 6 },
  };
  editPin(pin);
  return pin;
}

function temporaryDirectory(t, prefix = "tla-current-index-") {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function frozenManifests() {
  const preview = {
    schemaVersion: 1,
    generationVersion: 2,
    sourceRevision: FROZEN_REVISION,
    records: 4,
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
      [ID("c001")]: sha256("synthetic-xet-c001"),
      [ID("c002")]: sha256("synthetic-xet-c002"),
      [ID("c003")]: sha256("synthetic-xet-c003"),
      [ID("c004")]: sha256("an older source of c004"),
      [ID("f999")]: sha256("historical-only"),
    },
  };
  const anchor = (id, identity) => ({
    sourcePath: `previews/${id}.mp4`,
    sourceSha256: sha256(`frozen-preview-${id}`),
    sourceIntegrityReference: identity,
    sha256: sha256(`frozen-anchor-${id}`),
    width: 48,
    height: 48,
    sizeBytes: 180,
  });
  const anchors = {
    schemaVersion: 1,
    sourceRevision: FROZEN_REVISION,
    processing: {
      ffmpegVersion: "ffmpeg version fixture",
      frameIndex: 0,
      width: 48,
      height: 48,
      fit: "contain",
      quality: 45,
      audio: false,
      padding: "#1c2026",
    },
    records: Object.fromEntries(Object.entries(preview.recordIdentities).map(([id, identity]) => [id, anchor(id, identity)])),
  };
  return { preview, anchors };
}

function seedOutRoot(directory) {
  const { preview, anchors } = frozenManifests();
  mkdirSync(join(directory, "previews"), { recursive: true });
  mkdirSync(join(directory, "assets/record-anchors"), { recursive: true });
  writeFileSync(join(directory, "previews/manifest.json"), serialized(preview));
  writeFileSync(join(directory, "assets/record-anchors/manifest.json"), serialized(anchors));
  return directory;
}

// Writes the (possibly edited) inputs and a croissant recomputed from them, so
// that a semantic edit reaches the K rules past the hash gate.
function makeCase(t, { edit = {}, editCroissant, editPin, croissantBytes: fixedCroissant } = {}) {
  const directory = temporaryDirectory(t);
  const bytes = fixtureBytes();
  for (const [flag, change] of Object.entries(edit)) {
    bytes[flag] = Buffer.from(change(bytes[flag].toString("utf8")));
  }
  const croissantBytes = fixedCroissant ?? croissantFor(bytes, editCroissant);
  const pin = pinFor(bytes, croissantBytes, editPin);
  const inputDirectory = join(directory, "inputs");
  mkdirSync(inputDirectory);
  const paths = { croissant: join(inputDirectory, "croissant.json") };
  writeFileSync(paths.croissant, croissantBytes);
  for (const { flag, path } of INPUTS) {
    paths[flag] = join(inputDirectory, path.replaceAll("/", "__"));
    writeFileSync(paths[flag], bytes[flag]);
  }
  const outRoot = seedOutRoot(join(directory, "out"));
  return { directory, inputDirectory, bytes, croissantBytes, pin, paths, outRoot };
}

function pathArgs(paths) {
  return ["croissant", ...INPUTS.map(({ flag }) => flag)].flatMap((flag) => [`--${flag}`, paths[flag]]);
}

async function run(argv, pin) {
  const { main } = await load();
  const out = [];
  const err = [];
  const code = await main(argv, { pin, log: (line) => out.push(String(line)), error: (line) => err.push(String(line)) });
  return { code, stdout: out.join("\n"), stderr: err.join("\n") };
}

function snapshot(directory) {
  const files = {};
  const walk = (current) => {
    if (!existsSync(current)) return;
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else files[relative(directory, path)] = sha256(readFileSync(path));
    }
  };
  walk(directory);
  return files;
}

async function writeCase(t, options) {
  const fixture = makeCase(t, options);
  const result = await run(["--write", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot], fixture.pin);
  return { ...fixture, result };
}

async function assertRefused(t, options, message) {
  const fixture = makeCase(t, options);
  const before = snapshot(fixture.outRoot);
  const result = await run(["--write", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(result.code, 1, `${message}: exit code`);
  assert.ok(result.stderr.includes(message), `expected "${message}" in:\n${result.stderr}`);
  assert.deepEqual(snapshot(fixture.outRoot), before, `${message}: nothing may be written`);
  return result;
}

const replaceRow = (recordSuffix, change) => (text) =>
  text.split("\n").map((line) => (line.includes(ID(recordSuffix)) ? change(line) : line)).join("\n");

function setColumn(header, column, value) {
  const names = header.split(",");
  const index = names.indexOf(column);
  return (line) => {
    // Fixture metadata rows contain one quoted field with a comma (notes, near the end).
    const parts = line.split(",");
    parts[index] = value;
    return parts.join(",");
  };
}
const METADATA_HEADER = readFileSync(join(fixtureDirectory, "metadata.csv"), "utf8").split("\n")[0];
const metadataCell = (recordSuffix, column, value) => ({
  metadata: replaceRow(recordSuffix, setColumn(METADATA_HEADER, column, value)),
});

// ---------------------------------------------------------------- pin table

test("V2_1_1_PIN holds the full croissant table 1.2 and the expected counts", async () => {
  const { V2_1_1_PIN } = await load();
  assert.equal(V2_1_1_PIN.repository, REPOSITORY);
  assert.equal(V2_1_1_PIN.revision, "2ec2ff325edffc171e942148c8123b00940f7a32");
  assert.equal(V2_1_1_PIN.tag, "v2.1.1");
  assert.deepEqual(V2_1_1_PIN.croissant, {
    path: "croissant.json",
    revision: "98d913b7e143c6298c6581c9d13ea7239a5350ee",
    sha256: "1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134",
    bytes: 112649,
    version: "2.1.1",
  });
  assert.equal(
    V2_1_1_PIN.retrievalMethod,
    "authenticated Hugging Face connector read, reassembled byte-exactly; accepted only on croissant sha256 match",
  );
  assert.deepEqual(
    V2_1_1_PIN.fileObjects.map(({ id, path, sha256: hash, bytes, use }) => [id, path, hash, bytes, use]),
    [
      ["file-metadata-csv", "metadata.csv", "8cad3db1af4189fb90a9b3022f14ea6b129ee924d7c980054546a2e89d3d1a94", 1275836, "input"],
      ["file-works-csv", "Work_Identity/works.csv", "9b4892e659e04aa728c9416fa009b51f90891c13b33804c3de989c8f3d836698", 198161, "input"],
      ["file-work-record-links-csv", "Work_Identity/work_record_links.csv", "7c8c50d06f2486b2f3f3a740768b50fad2b1a9e5afb9edb88010af7087bf99a3", 477799, "input"],
      ["file-sha256sums", "SHA256SUMS", "ad35d8202d911cf854ca607c885c088eb98ffffc4b90a0901863398543afebf1", 203191, "input"],
      ["file-schema-md", "SCHEMA.md", "8bc996b00f26f09ccf359331e69a5e9b40ec710bcd0bf0f931c5da1b52dc6b58", 24135, "input"],
      ["file-license", "LICENSE", "016e921b68cc1b13ed7adf4c0f0cd648e0b6d65b43ef9ab71d3f937a6b900266", 5948, "recorded"],
      ["file-additional-permissions", "ADDITIONAL_PERMISSIONS.md", "af99c4f820342a33cf1b8d18838cbd8d4554e9ea479446ea8bef579daa05640f", 11744, "recorded"],
      ["file-curatorial-evolution", "CURATORIAL_EVOLUTION.md", "7da8b5226b2c9e8335f719e499140c1deb0aafb061f159409424074c1956fcf7", 40507, "recorded"],
      ["file-ood-takes-v21-csv", "Manifests/ood_2012_2014_takes_v21.csv", "c1870b97e66e8f840bd5ece13a458116597b3839be30253ad8d056472eed6e76", 50603, "out_of_scope"],
      ["file-ood-rt-windows-v21-csv", "Manifests/ood_2012_2014_rt_windows_v21.csv", "84abdb52945745a1b6bcaf5b3fb00e105341745fdc331f57c2bf7821956d24f8", 87138, "out_of_scope"],
      ["file-ood-physical-refs-v21-csv", "Manifests/ood_2012_2014_physical_refs_v21.csv", "d6289d5fd19abbe2d5876264022cbe8fab64a2af0ac62186010515a44f548d79", 16761, "out_of_scope"],
    ],
  );
  assert.ok(
    V2_1_1_PIN.unboundFiles.some(
      ({ path, sha256: hash }) =>
        path === "Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv" &&
        hash === "6efa6ce9e877d7f5a8621b000b5e3f203bcf2dde8913736249ac28893c6a289e",
    ),
  );
  assert.deepEqual(V2_1_1_PIN.expectedCounts, { records: 1388, works: 442, links: 1388 });
  assert.ok(Object.isFrozen(V2_1_1_PIN) && Object.isFrozen(V2_1_1_PIN.fileObjects[0]));
});

test("the receipt notes date the 24 two-drawing recordings to Hugging Face v1.0.0, not v2.1.1", async () => {
  const { V2_1_1_PIN, buildSourceReceipt } = await load();
  const notes = [...V2_1_1_PIN.fileObjects, ...V2_1_1_PIN.unboundFiles].map(({ note }) => note);
  for (const note of notes) assert.doesNotMatch(note, /new (?:at|in) v2\.1\.1/, note);
  const sidecar = V2_1_1_PIN.unboundFiles.find(({ path }) => path.endsWith("/fragment_sequence_relationships.csv"));
  // Work_Identity/work_record_links.csv source_hub_revision, the packet README and the
  // v2.0.0 release transition receipt (parent_commit, tag v1.0.0) all name b87799a.
  assert.match(sidecar.note, /ingested on Hugging Face at v1\.0\.0 \(commit b87799a128b4e33a87b15c5ddffc0cf3823f6014\)/);
  assert.match(sidecar.note, /historical index \(c8a93d435ebd3e32f6041611102df59e09c84942\)/);
  assert.match(sidecar.note, /release v2\.1\.1/);
  const committed = readFileSync(join(root, "data/current/source-receipt.json"), "utf8");
  assert.equal(committed, serialized(buildSourceReceipt()));
  assert.doesNotMatch(committed, /new (?:at|in) v2\.1\.1/);
});

test("the committed current index projects notes, provenance_status and evidence_method for every record", async () => {
  const { V2_1_1_PIN, validateCurrentIndexStructure } = await load();
  const payload = JSON.parse(readFileSync(join(root, "data/current/records.json"), "utf8"));
  validateCurrentIndexStructure(payload, V2_1_1_PIN);
  const present = (field) => payload.records.filter((record) => record[field] !== null).length;
  // metadata.csv at 2ec2ff3: notes is blank on 14 rows; provenance_status and evidence_method on 20.
  assert.equal(present("recordNotes"), 1374);
  assert.equal(present("provenanceStatus"), 1368);
  assert.equal(present("evidenceMethod"), 1368);
  for (const record of payload.records) {
    assert.equal(record.provenanceStatus === null, record.evidenceMethod === null, record.recordId);
  }
  assert.deepEqual(payload.undeclaredVocabularies["metadata.provenance_status"], {
    observed: [
      "direct_root_upload", "legacy_aliases_verified", "legacy_candidates_rejected", "legacy_duplicate_removed",
      "legacy_match_verified", "tier_promotion_verified",
    ],
    definitionPath: "SCHEMA.md",
    hashBound: false,
  });
  assert.deepEqual(payload.undeclaredVocabularies["metadata.evidence_method"], {
    observed: [
      "blob_identity", "blob_identity_and_physical_date", "commit_history", "manual_confirmation",
      "visual_comparison", "visual_continuity",
    ],
    definitionPath: "SCHEMA.md",
    hashBound: false,
  });
  // HF discloses a shortened derivative's limitation in notes (SCHEMA.md, canonical status).
  const shortened = payload.records.find((record) => record.recordId === "tla-c043b4f55b583c4e");
  assert.match(shortened.recordNotes, /This file is not represented as a full-duration master\./);
});

test("the fixture pin has the same shape as V2_1_1_PIN", async (t) => {
  const { V2_1_1_PIN } = await load();
  const { pin } = makeCase(t);
  assert.deepEqual(Object.keys(pin), Object.keys(V2_1_1_PIN));
  assert.deepEqual(Object.keys(pin.croissant), Object.keys(V2_1_1_PIN.croissant));
  assert.deepEqual(Object.keys(pin.fileObjects[0]), Object.keys(V2_1_1_PIN.fileObjects[0]));
  assert.deepEqual(Object.keys(pin.unboundFiles[0]), Object.keys(V2_1_1_PIN.unboundFiles[0]));
  assert.deepEqual(Object.keys(pin.expectedCounts), Object.keys(V2_1_1_PIN.expectedCounts));
});

// ------------------------------------------------------------ (a) croissant

test("(a) the real CLI refuses a croissant that is not the pinned hash authority and writes nothing", (t) => {
  const { paths } = makeCase(t);
  const outRoot = temporaryDirectory(t, "tla-current-index-empty-");
  const result = spawnSync(process.execPath, [builderPath, "--write", ...pathArgs(paths), "--out-root", outRoot], {
    cwd: root,
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stderr,
    /Croissant hash authority mismatch: expected sha256 1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134 \(112649 B\), got [0-9a-f]{64} \(\d+ B\)/,
  );
  assert.deepEqual(readdirSync(outRoot), []);
});

test("(a) a croissant with one changed byte is refused before any input is read", async (t) => {
  const fixture = makeCase(t);
  writeFileSync(fixture.paths.croissant, Buffer.concat([fixture.croissantBytes, Buffer.from(" ")]));
  rmSync(fixture.paths.metadata);
  const before = snapshot(fixture.outRoot);
  const result = await run(["--write", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /^Croissant hash authority mismatch: expected sha256 [0-9a-f]{64} \(\d+ B\), got [0-9a-f]{64} \(\d+ B\)$/m);
  assert.deepEqual(snapshot(fixture.outRoot), before);
});

// ---------------------------------------------------------------- (b) inputs

for (const { flag, id } of INPUTS) {
  test(`(b) one changed byte in --${flag} is refused against croissant FileObject ${id}`, async (t) => {
    const fixture = makeCase(t);
    const changed = Buffer.from(fixture.bytes[flag]);
    changed[changed.length - 2] ^= 0x01;
    writeFileSync(fixture.paths[flag], changed);
    const before = snapshot(fixture.outRoot);
    const refused = await run(["--write", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot], fixture.pin);
    assert.equal(refused.code, 1);
    assert.equal(
      refused.stderr,
      `Input --${flag} does not match croissant FileObject ${id}: expected sha256 ${sha256(fixture.bytes[flag])} ` +
        `(${fixture.bytes[flag].length} B), got ${sha256(changed)} (${changed.length} B)`,
    );
    assert.deepEqual(snapshot(fixture.outRoot), before);
  });
}

// ------------------------------------------------------------- (c) pinning

test("(c) a croissant contentUrl that is not pinned to the revision is refused", async (t) => {
  await assertRefused(
    t,
    {
      editCroissant: (croissant) => {
        croissant.distribution[0].contentUrl = `https://huggingface.co/datasets/${REPOSITORY}/resolve/main/metadata.csv`;
      },
    },
    `Croissant FileObject file-metadata-csv is not pinned to ${FIXTURE_REVISION}`,
  );
});

test("(c) a croissant FileObject that differs from the pinned table is refused", async (t) => {
  await assertRefused(
    t,
    { editCroissant: (croissant) => { croissant.distribution[1].contentSize = "1 B"; } },
    "Croissant FileObject file-works-csv differs from the pinned v2.1.1 table",
  );
  await assertRefused(
    t,
    { editCroissant: (croissant) => { croissant.distribution.splice(5, 1); } },
    "Croissant FileObject file-license is missing",
  );
});

test("(c) a croissant with another version or citation revision is refused", async (t) => {
  await assertRefused(
    t,
    { editCroissant: (croissant) => { croissant.version = "2.1.0"; } },
    "Croissant version is 2.1.0; expected 2.1.1",
  );
  await assertRefused(
    t,
    { editCroissant: (croissant) => { croissant.citeAs = croissant.citeAs.replace(FIXTURE_REVISION, "main"); } },
    `Croissant citeAs does not cite /tree/${FIXTURE_REVISION}`,
  );
});

// --------------------------------------------------------- (d) K1-K9 rules

test("the unmodified fixture builds", async (t) => {
  const { result } = await writeCase(t);
  assert.equal(result.code, 0, result.stderr);
});

test("input profile: exact headers and LF-only metadata are required", async (t) => {
  await assertRefused(
    t,
    { edit: { works: (text) => text.replace("status,", "state,") } },
    "Input --works header does not match the v2.1.1 column list",
  );
  await assertRefused(
    t,
    { edit: { metadata: (text) => text.replace(",notes,recording_mode", ",recording_mode,notes") } },
    "Input --metadata header does not match the v2.1.1 column list",
  );
  await assertRefused(
    t,
    { edit: { metadata: (text) => text.replaceAll("\n", "\r\n") } },
    "Input --metadata contains CR bytes",
  );
  await assertRefused(
    t,
    { edit: { links: (text) => `\uFEFF${text}` } },
    "Input --links header does not match the v2.1.1 column list",
  );
});

test("(d) K1 refuses a row that is not a canonical Standard time-lapse", async (t) => {
  await assertRefused(t, { edit: metadataCell("c003", "collection_tier", "pilot") }, `K1 unexpected row: ${ID("c003")}`);
  await assertRefused(t, { edit: metadataCell("c004", "is_canonical", "false") }, `K1 unexpected row: ${ID("c004")}`);
  await assertRefused(t, { edit: metadataCell("c006", "recording_mode", "real_time") }, `K1 unexpected row: ${ID("c006")}`);
});

test("(d) K2 refuses a documented finish label that is not an exact alias", async (t) => {
  await assertRefused(t, { edit: metadataCell("c002", "documented_finish_time", "21:16") }, `K2 finish alias mismatch: ${ID("c002")}`);
});

test("(d) K3 refuses a finish_label_scope that does not follow the acquisition protocol", async (t) => {
  await assertRefused(
    t,
    { edit: metadataCell("c003", "finish_label_scope", "historical_scope_unspecified") },
    `K3 finish_label_scope does not follow acquisition protocol: ${ID("c003")}`,
  );
  await assertRefused(
    t,
    { edit: metadataCell("c001", "finish_label_scope", "unknown") },
    `K3 finish_label_scope does not follow acquisition protocol: ${ID("c001")}`,
  );
});

test("(d) K4 refuses a recording start that disagrees with its basis", async (t) => {
  const message = (suffix) => `K4 recording start and basis disagree: ${ID(suffix)}`;
  await assertRefused(t, { edit: metadataCell("c006", "recording_start_local", "2025-07-20T17:00:00-07:00") }, message("c006"));
  await assertRefused(t, { edit: metadataCell("c002", "recording_start_local", "") }, message("c002"));
  await assertRefused(t, { edit: metadataCell("c002", "recording_start_local", "2025-08-03 20:41") }, message("c002"));
  await assertRefused(t, { edit: metadataCell("c003", "recording_start_basis", "estimated") }, message("c003"));
});

test("(d) K5 refuses work links that do not join exactly", async (t) => {
  const mismatch = (suffix) => `K5 work link mismatch: ${ID(suffix)}`;
  const links = (change) => ({ edit: { links: change } });
  const linkRow = (suffix, change) => links(replaceRow(suffix, change));
  await assertRefused(t, linkRow("c001", (line) => line.replace("tlaw-0000000000000b02", "tlaw-0000000000000a01")), mismatch("c001"));
  await assertRefused(t, linkRow("c002", (line) => line.replace("owner_confirmed", "owner_pending")), mismatch("c002"));
  await assertRefused(t, linkRow("c006", (line) => line.replace("canonical_record_join", "canonical_record_join;rumoured_join")), mismatch("c006"));
  await assertRefused(t, linkRow("c006", (line) => line.replace(",,,canonical", ",front,,canonical")), mismatch("c006"));
  await assertRefused(t, linkRow("c006", (line) => line.replace("2222222222222222222222222222222222222222", "main")), mismatch("c006"));
  await assertRefused(t, links((text) => text.split("\n").filter((line) => !line.includes(ID("c004"))).join("\n")), mismatch("c004"));
  await assertRefused(
    t,
    links((text) => `${text}tlaw-0000000000000a01,${ID("c0ff")},,,canonical_record_join,owner_confirmed,${"4".repeat(40)},\n`),
    mismatch("c0ff"),
  );
  await assertRefused(
    t,
    { edit: { works: (text) => text.replace("tlaw-0000000000000a01,active", "tlaw-0000000000000a01,superseded") } },
    "K5 inactive or missing work: tlaw-0000000000000a01",
  );
  await assertRefused(
    t,
    { edit: { works: (text) => text.split("\n").filter((line) => !line.startsWith("tlaw-0000000000000b02")).join("\n") } },
    "K5 inactive or missing work: tlaw-0000000000000b02",
  );
});

test("(d) K6 refuses an observed value that SCHEMA.md does not declare", async (t) => {
  await assertRefused(
    t,
    { edit: { schema: (text) => text.replace("`time_lapse`", "time_lapse") } },
    "K6 value not declared in SCHEMA.md: recording_mode=time_lapse",
  );
});

test("(e) K6 refuses an undeclared enum value even when the other rules hold", async (t) => {
  await assertRefused(
    t,
    { edit: { schema: (text) => text.replace("`not_in_timing_snapshot`", "not_in_timing_snapshot") } },
    "K6 value not declared in SCHEMA.md: recording_start_basis=not_in_timing_snapshot",
  );
  await assertRefused(
    t,
    { edit: { schema: (text) => text.replace("`standard-2025-07-13`", "standard-2025-07-13") } },
    "K6 value not declared in SCHEMA.md: acquisition_protocol_version=standard-2025-07-13",
  );
});

test("(d) K7 refuses SHA256SUMS that do not cover exactly the metadata paths", async (t) => {
  const message = "K7 SHA256SUMS does not cover exactly the metadata paths";
  const sums = (change) => ({ edit: { sha256sums: change } });
  await assertRefused(t, sums((text) => text.split("\n").slice(1).join("\n")), message);
  await assertRefused(t, sums((text) => `${text}${"0".repeat(64)}  Standard_Time_Lapses/extra.mp4\n`), message);
  await assertRefused(t, sums((text) => { const [first] = text.split("\n"); return `${text}${first}\n`; }), message);
  await assertRefused(t, sums((text) => text.replace("  Standard_Time_Lapses/2025-08-03", " Standard_Time_Lapses/2025-08-03")), message);
});

test("(d) K8 refuses duplicate identities and invalid numbers", async (t) => {
  await assertRefused(
    t,
    { edit: metadataCell("c004", "hub_xet_hash", sha256("synthetic-xet-c003")) },
    `K8 duplicate hub_xet_hash: ${sha256("synthetic-xet-c003")}`,
  );
  await assertRefused(t, { edit: metadataCell("c005", "size_bytes", "0") }, `K8 invalid number: ${ID("c005")}`);
  await assertRefused(t, { edit: metadataCell("c001", "duration_seconds", "NaN") }, `K8 invalid number: ${ID("c001")}`);
  await assertRefused(t, { edit: metadataCell("c002", "size_bytes", "2.5") }, `K8 invalid number: ${ID("c002")}`);
});

test("(d) K9 refuses counts that differ from the pin", async (t) => {
  await assertRefused(
    t,
    { editPin: (pin) => { pin.expectedCounts.records = 7; } },
    "Count mismatch: records expected 7 got 6",
  );
  await assertRefused(
    t,
    { editPin: (pin) => { pin.expectedCounts.works = 3; } },
    "Count mismatch: works expected 3 got 2",
  );
});

// ----------------------------------------------------------- (f) golden

const URL_FOR = (name) => `${RESOLVE}Standard_Time_Lapses/${name.split("/").map(encodeURIComponent).join("/")}`;

test("(f) records.json has the exact header blocks, key order, 29 fields and null handling", async (t) => {
  const { result, outRoot, bytes, pin } = await writeCase(t);
  assert.equal(result.code, 0, result.stderr);
  const text = readFileSync(join(outRoot, "data/current/records.json"), "utf8");
  const payload = JSON.parse(text);
  assert.equal(text, serialized(payload));
  assert.doesNotMatch(text, /generatedAt/);
  assert.deepEqual(Object.keys(payload), [
    "schemaVersion", "contract", "layer", "sourceRepository", "sourceRevision", "sourceTag", "collection",
    "hashAuthority", "sourceReceipt", "sourceInputs", "schemaDeclaredValues", "undeclaredVocabularies", "counts", "records",
  ]);
  assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.contract, "tla-current-recording-index/v1");
  assert.equal(payload.layer, "current");
  assert.equal(payload.sourceRepository, REPOSITORY);
  assert.equal(payload.sourceRevision, FIXTURE_REVISION);
  assert.equal(payload.sourceTag, "v2.1.1");
  assert.equal(payload.collection, "Standard_Time_Lapses");
  assert.deepEqual(payload.hashAuthority, {
    path: "croissant.json",
    revision: FIXTURE_CROISSANT_REVISION,
    sha256: pin.croissant.sha256,
    bytes: pin.croissant.bytes,
    version: "2.1.1",
  });
  assert.equal(payload.sourceReceipt, "data/current/source-receipt.json");
  const input = (flag, id) => ({ fileObject: id, sha256: sha256(bytes[flag]), bytes: bytes[flag].length });
  assert.deepEqual(payload.sourceInputs, {
    "metadata.csv": input("metadata", "file-metadata-csv"),
    SHA256SUMS: input("sha256sums", "file-sha256sums"),
    "Work_Identity/works.csv": input("works", "file-works-csv"),
    "Work_Identity/work_record_links.csv": input("links", "file-work-record-links-csv"),
    "SCHEMA.md": input("schema", "file-schema-md"),
  });
  assert.deepEqual(Object.keys(payload.sourceInputs), [
    "metadata.csv", "SHA256SUMS", "Work_Identity/works.csv", "Work_Identity/work_record_links.csv", "SCHEMA.md",
  ]);
  assert.deepEqual(payload.schemaDeclaredValues, {
    acquisition_protocol_version: ["standard-2025-07-13", "standard-2026-08-27"],
    finish_label_scope: ["complete_drawing_or_group", "historical_scope_unspecified"],
    recording_mode: ["time_lapse"],
    recording_start_basis: ["device_filename_interpreted_in_declared_timezone", "not_in_timing_snapshot", "unknown"],
  });
  assert.deepEqual(Object.keys(payload.schemaDeclaredValues), [
    "acquisition_protocol_version", "finish_label_scope", "recording_mode", "recording_start_basis",
  ]);
  assert.deepEqual(payload.undeclaredVocabularies, {
    "work_record_links.evidence_state": {
      observed: [
        "canonical_record_join", "correction_ledger_join", "historical_relationship_join",
        "published_creator_confirmation", "sequence_sidecar_join",
      ],
      definitionPath: "Work_Identity/README.md",
      hashBound: false,
    },
    "work_record_links.owner_confirmation_state": {
      observed: ["owner_confirmed"],
      definitionPath: "Work_Identity/README.md",
      hashBound: false,
    },
    // SCHEMA.md declares these metadata.csv columns but defines no closed vocabulary for them;
    // the fixture SCHEMA.md does not even list synthetic_status_b, and the build still passes.
    "metadata.provenance_status": {
      observed: ["synthetic_fixture", "synthetic_status_b"],
      definitionPath: "SCHEMA.md",
      hashBound: false,
    },
    "metadata.evidence_method": {
      observed: ["synthetic_fixture", "synthetic_method_b"],
      definitionPath: "SCHEMA.md",
      hashBound: false,
    },
  });
  assert.deepEqual(payload.counts, { records: 6, works: 2, links: 6 });

  // Newest first; the three 2026-09-14 09:30 recordings keep metadata row order,
  // and the blank time sorts as 00:00 after 18:05 on the same date.
  assert.deepEqual(payload.records.map(({ recordId }) => recordId), ["c003", "c004", "c005", "c002", "c006", "c001"].map(ID));
  const keys = [
    "recordId", "rowIndex", "videoUrl", "sourceUrl", "filename", "date", "time", "tool", "medium", "support",
    "dimensions", "durationSeconds", "orientation", "recordingMode", "captureType", "integrityReference",
    "sourceSha256", "sizeBytes", "workId", "workLinkConfirmation", "workLinkEvidenceState",
    "workLinkSourceHubRevision", "workLinkNotes", "finishLabelScope", "recordingStartLocal", "recordingStartBasis",
    "recordNotes", "provenanceStatus", "evidenceMethod",
  ];
  assert.equal(keys.length, 29);
  for (const record of payload.records) assert.deepEqual(Object.keys(record), keys);

  const rec03 = "2026-09-14.0930.Fixture.Pencil.Graphite.Paper.14x17.Rec03 final.mp4";
  assert.deepEqual(payload.records[2], {
    recordId: ID("c005"),
    rowIndex: 4,
    videoUrl: URL_FOR(rec03),
    sourceUrl: URL_FOR(rec03),
    filename: rec03,
    date: "2026-09-14",
    time: "09:30",
    tool: "Pencil",
    medium: "Graphite",
    support: "Paper",
    dimensions: "14x17",
    durationSeconds: 95.5,
    orientation: "portrait",
    recordingMode: "time_lapse",
    captureType: "standard-2026-08-27",
    integrityReference: sha256("synthetic-xet-c005"),
    sourceSha256: sha256("synthetic-source-c005"),
    sizeBytes: 5242880,
    workId: "tlaw-0000000000000a01",
    workLinkConfirmation: "owner_confirmed",
    workLinkEvidenceState: "published_creator_confirmation;canonical_record_join;sequence_sidecar_join",
    workLinkSourceHubRevision: "1".repeat(40),
    workLinkNotes: null,
    finishLabelScope: "complete_drawing_or_group",
    recordingStartLocal: "2026-09-14T08:58:00-07:00",
    recordingStartBasis: "device_filename_interpreted_in_declared_timezone",
    recordNotes: null,
    provenanceStatus: "synthetic_fixture",
    evidenceMethod: "synthetic_method_b",
  });
  assert.ok(payload.records[2].videoUrl.endsWith("Rec03%20final.mp4"));

  const c002 = payload.records[3];
  assert.equal(c002.workLinkNotes, "Synthetic link note, with a comma");
  assert.equal(c002.workLinkEvidenceState, "published_creator_confirmation;correction_ledger_join");
  assert.equal(c002.recordingStartLocal, "2025-08-03T20:41:07-07:00");
  assert.equal(c002.durationSeconds, 120);
  // metadata.csv notes, provenance_status and evidence_method are copied verbatim.
  assert.equal(c002.recordNotes, "Synthetic fixture row, with a comma");
  assert.equal(c002.provenanceStatus, "synthetic_fixture");
  assert.equal(c002.evidenceMethod, "synthetic_fixture");

  const c003 = payload.records[0];
  assert.equal(c003.recordId, ID("c003"));
  assert.equal(c003.recordNotes, 'Synthetic shortened derivative; "not" a full-duration master.');
  assert.equal(c003.provenanceStatus, "synthetic_status_b");
  assert.equal(c003.evidenceMethod, "synthetic_method_b");
  // A blank notes cell is null, independently of the other two columns.
  assert.deepEqual(
    [payload.records[1].recordNotes, payload.records[1].provenanceStatus, payload.records[1].evidenceMethod],
    [null, "synthetic_fixture", "synthetic_fixture"],
  );

  const c001 = payload.records[5];
  assert.equal(c001.rowIndex, 0);
  assert.equal(c001.time, null);
  assert.equal(c001.recordingStartLocal, null);
  assert.equal(c001.recordingStartBasis, "unknown");
  assert.equal(c001.finishLabelScope, "historical_scope_unspecified");
  assert.equal(c001.workLinkNotes, null);
  assert.equal(c001.captureType, "standard-2025-07-13");
  // Blank provenance cells stay blank (null): a blank is never promoted to a relationship.
  assert.equal(c001.recordNotes, "Synthetic note on a row without a relationship status.");
  assert.equal(c001.provenanceStatus, null);
  assert.equal(c001.evidenceMethod, null);
});

test("the offline structure check refuses invalid record qualification and evidence fields", async (t) => {
  const { validateCurrentIndexStructure } = await load();
  const { result, outRoot, pin } = await writeCase(t);
  assert.equal(result.code, 0, result.stderr);
  const payload = JSON.parse(readFileSync(join(outRoot, "data/current/records.json"), "utf8"));
  assert.equal(validateCurrentIndexStructure(payload, pin), payload);
  const patched = (index, patch) => ({
    ...payload,
    records: payload.records.map((record, position) => (position === index ? { ...record, ...patch } : record)),
  });
  for (const [field, values] of [
    ["recordNotes", ["", 7, false]],
    ["provenanceStatus", ["", 7, ["synthetic_fixture"]]],
    ["evidenceMethod", ["", 0, {}]],
  ]) {
    for (const value of values) {
      assert.throws(
        () => validateCurrentIndexStructure(patched(2, { [field]: value }), pin),
        new RegExp(`has an invalid ${field}$`),
        `${field}=${JSON.stringify(value)}`,
      );
    }
    const { [field]: _omitted, ...withoutField } = payload.records[2];
    const missing = { ...payload, records: payload.records.map((record, position) => (position === 2 ? withoutField : record)) };
    assert.throws(() => validateCurrentIndexStructure(missing, pin), /has an invalid key order$/, `${field} missing`);
  }
  // The observed vocabularies are recomputed from the records.
  assert.throws(
    () => validateCurrentIndexStructure(patched(2, { provenanceStatus: "synthetic_status_c" }), pin),
    /undeclaredVocabularies differ from the observed values/,
  );
  // c003 (position 0) holds the only synthetic_status_b; a null is not an observed value.
  assert.equal(payload.records[0].provenanceStatus, "synthetic_status_b");
  assert.throws(
    () => validateCurrentIndexStructure(patched(0, { provenanceStatus: null }), pin),
    /undeclaredVocabularies differ from the observed values/,
  );
  // c002 (position 3) shares its evidence method with other records, so a null keeps the set.
  assert.doesNotThrow(() => validateCurrentIndexStructure(patched(3, { evidenceMethod: null }), pin));
});

test("(f) the source receipt records every input hash and states that no copies are retained", async (t) => {
  const { result, outRoot, bytes, pin } = await writeCase(t);
  assert.equal(result.code, 0, result.stderr);
  const text = readFileSync(join(outRoot, "data/current/source-receipt.json"), "utf8");
  const file = (path, flag, id, note) => ({
    path,
    repository: REPOSITORY,
    revision: FIXTURE_REVISION,
    bytes: bytes[flag].length,
    sha256: sha256(bytes[flag]),
    croissantFileObject: id,
    hashAuthority: "croissant_file_object",
    use: "input",
    note,
  });
  const expected = {
    schemaVersion: 1,
    contract: "tla-current-source-receipt/v1",
    layer: "current",
    sourceRepository: REPOSITORY,
    sourceRevision: FIXTURE_REVISION,
    sourceTag: "v2.1.1",
    retrievalMethod: "synthetic test fixture written by tests/build-current-index.test.mjs",
    retainedCopies: "none",
    access:
      "Hugging Face source files require approved Hugging Face access. They are not republished in this " +
      "repository; obtain them from Hugging Face at the pinned revision and verify them against these hashes.",
    hashAuthority: {
      repository: REPOSITORY,
      path: "croissant.json",
      revision: FIXTURE_CROISSANT_REVISION,
      sha256: pin.croissant.sha256,
      bytes: pin.croissant.bytes,
      version: "2.1.1",
      citesRevision: FIXTURE_REVISION,
    },
    files: [
      file("metadata.csv", "metadata", "file-metadata-csv", "Synthetic metadata input."),
      file("Work_Identity/works.csv", "works", "file-works-csv", "Synthetic works input."),
      file("Work_Identity/work_record_links.csv", "links", "file-work-record-links-csv", "Synthetic links input."),
      file("SHA256SUMS", "sha256sums", "file-sha256sums", "Synthetic sha256sums input."),
      file("SCHEMA.md", "schema", "file-schema-md", "Synthetic schema input."),
      {
        path: "LICENSE",
        repository: REPOSITORY,
        revision: FIXTURE_REVISION,
        bytes: RECORDED.bytes.length,
        sha256: sha256(RECORDED.bytes),
        croissantFileObject: "file-license",
        hashAuthority: "croissant_file_object",
        use: "recorded",
        note: "Synthetic recorded-only file.",
      },
      {
        path: "Work_Identity/README.md",
        repository: REPOSITORY,
        revision: FIXTURE_REVISION,
        bytes: UNBOUND.bytes.length,
        sha256: sha256(UNBOUND.bytes),
        croissantFileObject: null,
        hashAuthority: "computed_unpublished",
        use: "reference",
        note: "Synthetic reference file without a croissant hash.",
      },
    ],
  };
  assert.equal(text, serialized(expected));
  assert.ok(!existsSync(join(outRoot, "data/current/source")), "no copies of Hugging Face files are written");
});

test("(f) the media-status files inherit by identity and leave the rest pending", async (t) => {
  const { result, outRoot } = await writeCase(t);
  assert.equal(result.code, 0, result.stderr);
  const previews = JSON.parse(readFileSync(join(outRoot, "previews/current-manifest.json"), "utf8"));
  assert.deepEqual(previews.inherited, ["c001", "c002", "c003"].map(ID));
  assert.deepEqual(previews.generated, {});
  assert.deepEqual(Object.keys(previews.pending), ["c004", "c005", "c006"].map(ID));
  assert.equal(
    previews.pending[ID("c005")].sourcePath,
    "Standard_Time_Lapses/2026-09-14.0930.Fixture.Pencil.Graphite.Paper.14x17.Rec03 final.mp4",
  );
  assert.equal(previews.pending[ID("c005")].sourceSizeBytes, 5242880);
  const anchors = JSON.parse(readFileSync(join(outRoot, "assets/record-anchors/current-manifest.json"), "utf8"));
  assert.deepEqual(anchors.inherited, ["c001", "c002", "c003"].map(ID));
  assert.deepEqual(anchors.pending, ["c004", "c005", "c006"].map(ID));
  // The frozen manifests are read, never written.
  const { preview, anchors: frozenAnchors } = frozenManifests();
  assert.equal(readFileSync(join(outRoot, "previews/manifest.json"), "utf8"), serialized(preview));
  assert.equal(readFileSync(join(outRoot, "assets/record-anchors/manifest.json"), "utf8"), serialized(frozenAnchors));
});

test("--write keeps a generated preview while its file and identity still match", async (t) => {
  const fixture = await writeCase(t);
  const statusPath = join(fixture.outRoot, "previews/current-manifest.json");
  const status = JSON.parse(readFileSync(statusPath, "utf8"));
  const id = ID("c004");
  const preview = Buffer.from("synthetic preview bytes");
  writeFileSync(join(fixture.outRoot, `previews/${id}.mp4`), preview);
  const pending = status.pending[id];
  delete status.pending[id];
  status.generated[id] = {
    integrityReference: pending.integrityReference,
    sourceSha256: pending.sourceSha256,
    sourceSizeBytes: pending.sourceSizeBytes,
    previewSha256: sha256(preview),
    previewBytes: preview.length,
    ffmpegVersion: "ffmpeg version fixture",
  };
  writeFileSync(statusPath, serialized(status));
  const args = ["--write", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot];

  assert.equal((await run(args, fixture.pin)).code, 0);
  const kept = JSON.parse(readFileSync(statusPath, "utf8"));
  assert.deepEqual(Object.keys(kept.generated), [id]);
  assert.deepEqual(Object.keys(kept.pending), ["c005", "c006"].map(ID));
  assert.equal(readFileSync(statusPath, "utf8"), serialized(status));

  writeFileSync(join(fixture.outRoot, `previews/${id}.mp4`), Buffer.from("other bytes"));
  assert.equal((await run(args, fixture.pin)).code, 0);
  const reverted = JSON.parse(readFileSync(statusPath, "utf8"));
  assert.deepEqual(reverted.generated, {});
  assert.deepEqual(Object.keys(reverted.pending), ["c004", "c005", "c006"].map(ID));
});

// -------------------------------------------------- (g) determinism (K11)

test("(g) two builds give byte-identical outputs and the builder has no clock token", async (t) => {
  const first = await writeCase(t);
  const second = await writeCase(t);
  assert.equal(first.result.code, 0, first.result.stderr);
  assert.equal(second.result.code, 0, second.result.stderr);
  for (const path of OUTPUTS) {
    assert.ok(readFileSync(join(first.outRoot, path)).equals(readFileSync(join(second.outRoot, path))), path);
  }
  const { buildCurrentIndex } = await load();
  const bytes = { ...first.bytes, croissant: first.croissantBytes };
  const a = buildCurrentIndex(bytes, first.pin);
  const b = buildCurrentIndex(bytes, first.pin);
  assert.deepEqual([...a.outputs.keys()], ["data/current/source-receipt.json", "data/current/records.json"]);
  for (const [path, buffer] of a.outputs) {
    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.equals(b.outputs.get(path)), path);
    assert.ok(buffer.equals(readFileSync(join(first.outRoot, path))), path);
  }
  const source = readFileSync(builderPath, "utf8");
  assert.doesNotMatch(source, /\bDate\b/);
  assert.doesNotMatch(source, /Date/);
  assert.doesNotMatch(source, /\/tmp\b/);
});

test("buildCurrentIndex refuses bytes that the croissant does not bind", async (t) => {
  const { buildCurrentIndex } = await load();
  const fixture = makeCase(t);
  const bytes = { ...fixture.bytes, croissant: fixture.croissantBytes };
  bytes.works = Buffer.concat([bytes.works, Buffer.from("\n")]);
  assert.throws(() => buildCurrentIndex(bytes, fixture.pin), /Input --works does not match croissant FileObject file-works-csv/);
});

// ------------------------------------------------------------- (h) --check

function flipFirst(buffer, needle) {
  const changed = Buffer.from(buffer);
  const index = changed.indexOf(Buffer.from(needle));
  assert.ok(index >= 0, `fixture output lacks ${needle}`);
  changed[index] = changed[index] === 0x61 ? 0x62 : 0x61;
  return changed;
}

test("(h) --check passes offline and with inputs, and fails after one changed byte", async (t) => {
  const fixture = await writeCase(t);
  assert.equal(fixture.result.code, 0, fixture.result.stderr);
  const offline = ["--check", "--out-root", fixture.outRoot];
  const full = ["--check", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot];

  const passOffline = await run(offline, fixture.pin);
  assert.equal(passOffline.code, 0, passOffline.stderr);
  assert.match(passOffline.stdout, /^CHECK PASS \(offline\): .*\(6 records\).*byte reproduction was not performed/m);
  const passFull = await run(full, fixture.pin);
  assert.equal(passFull.code, 0, passFull.stderr);
  assert.match(passFull.stdout, /^CHECK PASS: current index matches Hugging Face v2\.1\.1 inputs \(6 records\)$/m);

  const recordsPath = "data/current/records.json";
  const receiptPath = "data/current/source-receipt.json";
  const schemaHash = sha256(fixture.bytes.schema);
  // Offline mode checks structure and pins; only a rebuild from inputs reproduces every byte.
  const cases = [
    [recordsPath, (bytes) => flipFirst(bytes, schemaHash), [offline, full]],
    [recordsPath, (bytes) => flipFirst(bytes, ID("c003")), [offline, full]],
    [recordsPath, (bytes) => Buffer.from(JSON.stringify(JSON.parse(bytes.toString("utf8")))), [offline, full]],
    [recordsPath, (bytes) => flipFirst(bytes, "Fountain pen"), [full]],
    [receiptPath, (bytes) => flipFirst(bytes, schemaHash), [offline, full]],
    [receiptPath, (bytes) => flipFirst(bytes, "Synthetic recorded-only"), [offline, full]],
  ];
  for (const [path, change, modes] of cases) {
    const target = join(fixture.outRoot, path);
    const original = readFileSync(target);
    writeFileSync(target, change(original));
    for (const argv of modes) {
      const failed = await run(argv, fixture.pin);
      assert.equal(failed.code, 1, `${path} ${argv === offline ? "offline" : "full"}`);
      assert.doesNotMatch(failed.stdout, /CHECK PASS/);
      assert.ok(failed.stderr.length > 0);
    }
    writeFileSync(target, original);
  }
  assert.equal((await run(offline, fixture.pin)).code, 0);
  assert.equal((await run(full, fixture.pin)).code, 0);
});

test("(h) --check fails on a media-status partition error, a retained copy or a changed input", async (t) => {
  const fixture = await writeCase(t);
  const offline = ["--check", "--out-root", fixture.outRoot];
  const statusPath = join(fixture.outRoot, "previews/current-manifest.json");
  const original = readFileSync(statusPath);
  const status = JSON.parse(original.toString("utf8"));
  delete status.pending[ID("c006")];
  writeFileSync(statusPath, serialized(status));
  const partition = await run(offline, fixture.pin);
  assert.equal(partition.code, 1);
  assert.match(partition.stderr, /omits/);
  writeFileSync(statusPath, original);

  const copy = join(fixture.outRoot, "data/current/source/metadata.csv");
  mkdirSync(dirname(copy), { recursive: true });
  writeFileSync(copy, fixture.bytes.metadata);
  const retained = await run(offline, fixture.pin);
  assert.equal(retained.code, 1);
  assert.match(retained.stderr, /data\/current\/source\/ must not exist/);
  rmSync(join(fixture.outRoot, "data/current/source"), { recursive: true });

  writeFileSync(fixture.paths.links, Buffer.concat([fixture.bytes.links, Buffer.from("\n")]));
  const changedInput = await run(["--check", ...pathArgs(fixture.paths), "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(changedInput.code, 1);
  assert.match(changedInput.stderr, /Input --links does not match croissant FileObject file-work-record-links-csv/);
  assert.equal((await run(offline, fixture.pin)).code, 0);
});

test("(h) checkCurrentIndex reports the mode it ran", async (t) => {
  const { checkCurrentIndex } = await load();
  const fixture = await writeCase(t);
  const offline = checkCurrentIndex(fixture.outRoot, fixture.pin);
  assert.deepEqual([offline.mode, offline.records], ["offline", 6]);
  assert.match(offline.message, /byte reproduction was not performed/);
  const full = checkCurrentIndex(fixture.outRoot, fixture.pin, fixture.paths);
  assert.deepEqual([full.mode, full.records], ["full", 6]);
  assert.equal(full.message, "CHECK PASS: current index matches Hugging Face v2.1.1 inputs (6 records)");
  assert.throws(() => checkCurrentIndex(temporaryDirectory(t), fixture.pin), /is missing: data\/current\//);
});

// ------------------------------------------------------------- --inputs

test("--inputs accepts flattened and tree layouts and verifies the extra files it finds", async (t) => {
  const fixture = makeCase(t);
  writeFileSync(join(fixture.inputDirectory, "LICENSE"), RECORDED.bytes);
  writeFileSync(join(fixture.inputDirectory, "Work_Identity__README.md"), UNBOUND.bytes);
  const flattened = await run(["--write", "--inputs", fixture.inputDirectory, "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(flattened.code, 0, flattened.stderr);
  assert.match(flattened.stdout, /Work_Identity\/README\.md/);

  const tree = join(fixture.directory, "tree");
  for (const { flag, path } of INPUTS) {
    mkdirSync(dirname(join(tree, path)), { recursive: true });
    writeFileSync(join(tree, path), fixture.bytes[flag]);
  }
  writeFileSync(join(tree, "croissant.json"), fixture.croissantBytes);
  const treeRun = await run(["--check", "--inputs", tree, "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(treeRun.code, 0, treeRun.stderr);
  assert.match(treeRun.stdout, /^CHECK PASS: /m);

  writeFileSync(join(fixture.inputDirectory, "LICENSE"), Buffer.from("changed\n"));
  const recorded = await run(["--check", "--inputs", fixture.inputDirectory, "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(recorded.code, 1);
  assert.match(recorded.stderr, /^Input LICENSE does not match croissant FileObject file-license/m);
  writeFileSync(join(fixture.inputDirectory, "LICENSE"), RECORDED.bytes);

  writeFileSync(join(fixture.inputDirectory, "Work_Identity__README.md"), Buffer.from("changed\n"));
  const unbound = await run(["--check", "--inputs", fixture.inputDirectory, "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(unbound.code, 1);
  assert.match(unbound.stderr, /^Input Work_Identity\/README\.md does not match its recorded unpublished hash/m);
});

test("explicit path flags take precedence over --inputs and need not exist in it", async (t) => {
  const fixture = makeCase(t);
  const elsewhere = join(fixture.directory, "croissant-elsewhere.json");
  writeFileSync(elsewhere, fixture.croissantBytes);
  rmSync(fixture.paths.croissant);
  const args = ["--inputs", fixture.inputDirectory, "--croissant", elsewhere, "--out-root", fixture.outRoot];
  const written = await run(["--write", ...args], fixture.pin);
  assert.equal(written.code, 0, written.stderr);
  const checked = await run(["--check", ...args], fixture.pin);
  assert.equal(checked.code, 0, checked.stderr);
  assert.match(checked.stdout, /^CHECK PASS: /m);

  // An explicit flag replaces the file --inputs would have found.
  const changed = join(fixture.directory, "metadata-elsewhere.csv");
  writeFileSync(changed, Buffer.concat([fixture.bytes.metadata, Buffer.from("\n")]));
  const refused = await run(["--check", ...args, "--metadata", changed], fixture.pin);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /^Input --metadata does not match croissant FileObject file-metadata-csv/);
});

test("the CLI rejects incomplete or unknown arguments", async (t) => {
  const fixture = makeCase(t);
  const partial = await run(["--check", "--metadata", fixture.paths.metadata, "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(partial.code, 1);
  assert.match(partial.stderr, /all six inputs/);
  const missing = await run(["--write", "--out-root", fixture.outRoot], fixture.pin);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /all six inputs/);
  assert.equal((await run(["--write", "--check"], fixture.pin)).code, 1);
  assert.equal((await run(["--write", "--bogus", "x"], fixture.pin)).code, 1);
  assert.equal((await run([], fixture.pin)).code, 1);
});
