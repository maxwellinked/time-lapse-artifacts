import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CURRENT_SOURCE,
  HISTORICAL_LAYER_REVISION,
  NOTICE_TEXTS,
  SOURCE_EVENTS,
  renderNoticeBlock,
} from "../assets/source-notices.js";
import {
  DEFINITIONS,
  REGISTRY_DRIFT_MESSAGE,
  assertRegistryMatchesDefinitions,
  buildRegistry,
  resolveRevision,
  serializeRegistry,
} from "../tools/build-projection-registry.mjs";
import { pageNotices, renderPageNotices } from "../tools/page-notices.mjs";
import {
  freezeDiff,
  jsonPointer,
  loadRegistry,
  scanHfRevisions,
  validateRegistry,
} from "../tools/projection-registry.mjs";

const REPO = fileURLToPath(new URL("../", import.meta.url));
const MEM_ROOT = "/memory-repo";

const BASE = "7b03561c9c715d672bdbf2ace3437830da741366";
const CUR = "2ec2ff325edffc171e942148c8123b00940f7a32";
const HIST = "c8a93d435ebd3e32f6041611102df59e09c84942";
const EXTRA = "07df3064092099b5c97c8a4f54685b1a931d9f22";
const OTHER = "dcfe6cb22fe20bc6677464875f2333600f32bf64";
const DERIVED = "4b0870f45eac36c53b1084305934471ee8dd273b";
// Derived v2.0.0, published in full in ADDITIONAL_PERMISSIONS.md section 3(a) at
// 2ec2ff3 (croissant FileObject file-additional-permissions) and in the HF card.
const DERIVED_V2_0_0 = "f0e8021e8586016ea2cbace7a3c265d07adb396e";
const ADDITIONAL_PERMISSIONS = Object.freeze({
  path: "ADDITIONAL_PERMISSIONS.md",
  sha256: "af99c4f820342a33cf1b8d18838cbd8d4554e9ea479446ea8bef579daa05640f",
  bytes: 11744,
});

const SOURCE_URL = (revision, path) =>
  `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${revision}/${path}`;
const DERIVED_URL = (revision, path) =>
  `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts-derived/resolve/${revision}/${path}`;

// Section 3.5 of the spec, plus the three replay outputs of the frozen
// confirmed-work and photo-selection receipts that are unchanged since the
// freeze base (review fix FA).
const SPEC_FREEZE_ROOTS = [
  "data/records.json",
  "data/physical-references.json",
  "data/reference-link-evidence.json",
  "data/selected-fronts.json",
  "data/photograph-downloads.json",
  "data/photo-selection-projection.json",
  "data/source-photo-selections.json",
  "data/reviewed-photographs.json",
  "data/candidate-photographs.json",
  "data/reviewed-photo-source/",
  "data/candidate-photo-source/",
  "data/sequence-insertions.json",
  "data/real-time-recordings.json",
  "data/real-time-source/",
  "data/real-time-orientation.json",
  "data/real-time-orientation-source.json",
  "data/drawing-process-source/",
  "data/confirmed-work-refresh.json",
  "data/source-refresh.json",
  "previews/",
  "assets/record-anchors/",
  "assets/visual-anchors/",
  "assets/native-inspection-index.js",
  "assets/drawing-archive.js",
  "assets/photograph-downloads.js",
  "assets/selected-fronts.js",
  "reference-previews/",
  "selected-fronts/",
  "reviewed-photographs/",
  "thumbnails/",
  "inspection/assets/",
  "inspection/evidence/",
  "inspection/native-source/",
  "inspection/manifest.json",
  "inspection/native-data.json",
  "inspection/data.js",
  "inspection/recorded_checks.json",
  "inspection/recorded_checks_data.js",
];
const SPEC_ALLOWED_ADDITIONS = [
  "previews/current-manifest.json",
  "previews/tla-*.mp4",
  "previews/provenance/*.txt",
  "assets/record-anchors/current-manifest.json",
  "assets/record-anchors/tla-*.webp",
];
const SPEC_PAGES = {
  "index.html": [["current-index", "historical-views", "gated-access", "historical-photographs", "historical-real-time"], false],
  "drawings.html": [["historical-source", "gated-access"], true],
  // Its derived links are Drawing_Process files at 63fe923, still on derived main:
  // the historical-derived notice (removed, retained at 85f7583c) is not true there.
  "drawing-process.html": [["historical-source", "gated-access"], true],
  "photograph-clarifications.html": [["historical-source", "gated-access"], true],
  "real-time-recordings.html": [["historical-source", "gated-access"], true],
  "real-time-viewing.html": [["historical-source", "gated-access"], true],
  "inspection/index.html": [["pinned-snapshot", "gated-access"], true],
  "inspection/native.html": [["historical-source", "historical-derived", "gated-access"], true],
  "google64f28502e33b1552.html": [[], false],
};
const SPEC_PROJECTIONS = {
  "current-records": ["current", []],
  "current-media-status": ["current", []],
  "historical-records": ["historical", ["source-v2.0.0"]],
  "physical-references": ["historical", ["source-v2.0.0"]],
  "photograph-selections": ["historical", ["source-v2.0.0"]],
  "reviewed-candidate-photographs": ["historical", ["source-v2.0.0"]],
  "sequence-insertions": ["historical", ["source-v2.0.0"]],
  "real-time": ["historical", ["source-v2.0.0"]],
  "real-time-orientation": ["historical", ["source-v2.0.0"]],
  "drawing-process": ["historical", ["source-v2.0.0"]],
  "native-companions": ["historical", ["source-v2.0.0", "derived-v2.0.0"]],
  "inspection-v1": ["pinned", []],
};
const SPEC_PRUNED = {
  "historical-records": "55 blank-work_id Standard recordings",
  "physical-references": "reviewed and candidate photographs; reference previews",
  "photograph-selections": "435 selected fronts, downloads, source-photo-selections and photo-selection-projection",
  "reviewed-candidate-photographs": "reviewed and candidate photographs",
  "sequence-insertions": "sequence insertions (19 record IDs)",
  "real-time": "54 real-time MOVs plus orientation",
  "real-time-orientation": "54 real-time MOVs plus orientation",
  "drawing-process": "drawing-process source note",
  "native-companions": "Pre-Standard native companion tla-5fe34f800eee6bb4",
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const clone = (value) => JSON.parse(JSON.stringify(value));

// ---------------------------------------------------------------- in-memory repository

function memoryFiles() {
  return new Map(Object.entries({
    "data/current/records.json": JSON.stringify({
      sourceRevision: CUR,
      records: [{ videoUrl: SOURCE_URL(CUR, "Standard_Time_Lapses/a.mp4") }],
    }, null, 2) + "\n",
    "data/records.json": JSON.stringify({
      sourceRevision: HIST,
      records: [{ videoUrl: SOURCE_URL(HIST, "Standard_Time_Lapses/a.mp4") }],
      photo: SOURCE_URL(EXTRA, "Physical_References/a.jpg"),
    }, null, 2) + "\n",
    "data/real-time-source/metadata.csv": "file_name,size\nReal_Time/a.mov,1\n",
    "data/projections.json": "{}\n",
    "previews/current-manifest.json": JSON.stringify({ sourceRevision: CUR, pending: {} }, null, 2) + "\n",
    "inspection/data.js": `window.INSPECTION={"asset":"${DERIVED_URL(DERIVED, "frames/a.png")}"};\n`,
    "index.html": "<!doctype html><title>index</title>\n",
    "inspection/index.html": "<!doctype html><title>inspection</title>\n",
    "google64f28502e33b1552.html": "google-site-verification\n",
    "assets/app.js": "export {};\n",
  }).map(([path, text]) => [path, Buffer.from(text)]));
}

function memoryFs(files) {
  const rel = (path) => {
    const prefix = `${MEM_ROOT}/`;
    if (!String(path).startsWith(prefix)) throw new Error(`outside memory root: ${path}`);
    return String(path).slice(prefix.length);
  };
  return {
    existsSync: (path) => files.has(rel(path)),
    readFileSync(path, encoding) {
      const key = rel(path);
      if (!files.has(key)) {
        const error = new Error(`ENOENT: no such file, open '${path}'`);
        error.code = "ENOENT";
        throw error;
      }
      const bytes = files.get(key);
      return encoding ? bytes.toString(encoding) : Buffer.from(bytes);
    },
  };
}

// A fake git that answers only the commands the registry tools may run.
function fakeGit({ files, hasBase = true, diff = [], untracked = [], baseTree = null, calls = [] }) {
  return (root, args) => {
    assert.equal(root, MEM_ROOT);
    calls.push(args);
    const [command] = args;
    if (command === "cat-file") {
      if (!hasBase) throw new Error("fatal: Not a valid object name");
      return "";
    }
    if (command === "diff") return diff.map((entry) => entry.join("\0") + "\0").join("");
    if (command === "ls-files" && args.includes("--cached")) return [...files.keys()].map((path) => `${path}\0`).join("");
    if (command === "ls-files") return untracked.map((path) => `${path}\0`).join("");
    if (command === "ls-tree") return (baseTree ?? ["data/records.json", "previews/manifest.json"]).map((path) => `${path}\0`).join("");
    throw new Error(`unexpected git command: ${args.join(" ")}`);
  };
}

const MEMORY_DEFINITIONS = {
  schemaVersion: 1,
  contract: "tla-projection-registry/v1",
  sourceRepository: "maxwellinked/time-lapse-artifacts",
  derivedRepository: "maxwellinked/time-lapse-artifacts-derived",
  current: { tag: CURRENT_SOURCE.tag, revision: CURRENT_SOURCE.revision },
  events: {
    "source-v2.0.0": {
      repository: "maxwellinked/time-lapse-artifacts",
      ...SOURCE_EVENTS["source-v2.0.0"],
    },
    "derived-v2.0.0": {
      repository: "maxwellinked/time-lapse-artifacts-derived",
      ...SOURCE_EVENTS["derived-v2.0.0"],
    },
  },
  freeze: {
    base: BASE,
    roots: ["data/records.json", "data/real-time-source/", "previews/", "inspection/data.js"],
    allowedAdditions: ["previews/current-manifest.json", "previews/tla-*.mp4"],
  },
  projections: [
    {
      id: "current-records",
      status: "current",
      disposition: "current_source",
      allowed: [],
      files: [{ path: "data/current/records.json", pointers: [{ pointer: "/sourceRevision", revision: CUR }] }],
    },
    {
      id: "current-media-status",
      status: "current",
      disposition: "current_source",
      allowed: [],
      files: [{ path: "previews/current-manifest.json", mutable: true, pointers: [{ pointer: "/sourceRevision", revision: CUR }] }],
    },
    {
      id: "historical-records",
      status: "historical",
      events: ["source-v2.0.0"],
      disposition: "retained_unchanged",
      prunedCollections: ["55 blank-work_id Standard recordings"],
      allowed: ["07df306"],
      files: [
        { path: "data/records.json", pointers: [{ pointer: "/sourceRevision", revision: HIST }] },
        { path: "data/real-time-source/metadata.csv" },
      ],
    },
    {
      id: "inspection-v1",
      status: "pinned",
      disposition: "retained_unchanged",
      allowed: ["4b0870f"],
      files: [{ path: "inspection/data.js" }],
    },
  ],
  pages: {
    "index.html": { notices: ["current-index", "gated-access"], stripToFreezeBase: false },
    "inspection/index.html": { notices: ["pinned-snapshot", "gated-access"], stripToFreezeBase: true },
    "google64f28502e33b1552.html": { notices: [], stripToFreezeBase: false, exempt: "site-verification" },
  },
};

function memoryCase({ mutateFiles, mutateRegistry, git: gitOptions = {}, sourceNotices } = {}) {
  const files = memoryFiles();
  const fs = memoryFs(files);
  const registry = buildRegistry(MEM_ROOT, MEMORY_DEFINITIONS, { fs });
  mutateFiles?.(files);
  mutateRegistry?.(registry);
  const git = fakeGit({ files, ...gitOptions });
  return () => validateRegistry(MEM_ROOT, registry, { git, fs, sourceNotices });
}

// ---------------------------------------------------------------- helpers

test("scanHfRevisions finds pinned source and derived revisions, sorted and unique", () => {
  const text = [
    SOURCE_URL(HIST, "a.mp4"),
    SOURCE_URL(HIST, "b.mp4"),
    DERIVED_URL(DERIVED, "c.png"),
    `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/${OTHER}/LICENSE`,
    `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/tree/${CUR}/`,
    `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/raw/${EXTRA}/README.md`,
    "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/main/metadata.csv",
    "https://huggingface.co/datasets/someone-else/time-lapse-artifacts/resolve/1111111111111111111111111111111111111111/x",
  ].join("\n");
  assert.deepEqual(scanHfRevisions(text), [EXTRA, CUR, DERIVED, HIST, OTHER].sort());
  assert.deepEqual(scanHfRevisions("no links"), []);
});

test("jsonPointer follows RFC 6901 escapes and reports missing members as undefined", () => {
  const value = { a: { "b/c": [1, { "d~e": "x" }] }, "": 5 };
  assert.equal(jsonPointer(value, "/a/b~1c/1/d~0e"), "x");
  assert.equal(jsonPointer(value, "/"), 5);
  assert.equal(jsonPointer(value, ""), value);
  assert.equal(jsonPointer(value, "/a/missing/x"), undefined);
  assert.throws(() => jsonPointer(value, "a"), /JSON pointer/);
});

test("a short revision prefix resolves to exactly one full revision found in the files", () => {
  assert.equal(resolveRevision("07df306", [EXTRA, HIST], "p"), EXTRA);
  assert.equal(resolveRevision(HIST, [], "p"), HIST, "a full revision needs no match");
  assert.throws(() => resolveRevision("07df306", [EXTRA, "07df306f00000000000000000000000000000000"], "p"), /ambiguous/);
  assert.throws(() => resolveRevision("deadbee", [EXTRA, HIST], "p"), /matches no Hugging Face revision/);
  assert.throws(() => resolveRevision("07df", [EXTRA], "p"), /not a revision or a revision prefix/);
  assert.throws(() => resolveRevision("07DF306", [EXTRA], "p"), /not a revision or a revision prefix/);
});

test("buildRegistry resolves prefixes within each projection's own files and computes file bindings", () => {
  const files = memoryFiles();
  const registry = buildRegistry(MEM_ROOT, MEMORY_DEFINITIONS, { fs: memoryFs(files) });
  const historical = registry.projections.find((projection) => projection.id === "historical-records");
  assert.deepEqual(historical.allowedRevisions, [EXTRA, HIST].sort());
  const records = historical.files.find((file) => file.path === "data/records.json");
  assert.equal(records.sha256, sha256(files.get("data/records.json")));
  assert.equal(records.bytes, files.get("data/records.json").length);
  assert.deepEqual(records.urlRevisions, [EXTRA, HIST].sort());
  assert.deepEqual(records.pointers, [{ pointer: "/sourceRevision", revision: HIST }]);
  const inspection = registry.projections.find((projection) => projection.id === "inspection-v1");
  assert.deepEqual(inspection.allowedRevisions, [DERIVED]);
  assert.deepEqual(inspection.events, []);
  assert.equal("prunedCollections" in inspection, false);
  const mutable = registry.projections.find((projection) => projection.id === "current-media-status").files[0];
  assert.deepEqual(mutable, {
    path: "previews/current-manifest.json",
    sha256: null,
    bytes: null,
    mutable: true,
    pointers: [{ pointer: "/sourceRevision", revision: CUR }],
    urlRevisions: null,
  });
  assert.equal(serializeRegistry(registry), JSON.stringify(registry, null, 2) + "\n");

  // A prefix only resolves against the files of its own projection.
  const misplaced = clone(MEMORY_DEFINITIONS);
  misplaced.projections.find((projection) => projection.id === "current-records").allowed = ["07df306"];
  assert.throws(() => buildRegistry(MEM_ROOT, misplaced, { fs: memoryFs(memoryFiles()) }),
    /07df306.*current-records.*matches no Hugging Face revision/);
  const ambiguous = memoryFiles();
  ambiguous.set("data/real-time-source/metadata.csv",
    Buffer.from(`${SOURCE_URL("07df306f00000000000000000000000000000000", "x")}\n`));
  assert.throws(() => buildRegistry(MEM_ROOT, MEMORY_DEFINITIONS, { fs: memoryFs(ambiguous) }), /ambiguous/);
});

// ---------------------------------------------------------------- V1

test("the in-memory registry validates and reports its counts", () => {
  const result = memoryCase()();
  assert.deepEqual(result, { projections: 4, frozenPaths: 2, additions: [] });
});

test("V1: a changed byte in a registered file fails with a sha256 error", () => {
  const run = memoryCase({
    mutateFiles(files) {
      const bytes = Buffer.from(files.get("data/records.json"));
      bytes[bytes.length - 2] ^= 1;
      files.set("data/records.json", bytes);
    },
  });
  assert.throws(run, /historical-records.*data\/records\.json.*sha256/);
});

test("V1: a changed length fails with a bytes error", () => {
  const run = memoryCase({
    mutateFiles(files) {
      files.set("data/real-time-source/metadata.csv", Buffer.concat([files.get("data/real-time-source/metadata.csv"), Buffer.from("x")]));
    },
  });
  assert.throws(run, /data\/real-time-source\/metadata\.csv.*bytes/);
});

test("V1: a JSON pointer whose revision differs fails", () => {
  const run = memoryCase({
    mutateRegistry(registry) {
      registry.projections[0].files[0].pointers[0].revision = HIST;
      registry.projections[0].allowedRevisions = [CUR, HIST].sort();
    },
  });
  assert.throws(run, /current-records.*data\/current\/records\.json.*\/sourceRevision/);
  const mutableRun = memoryCase({
    mutateFiles(files) {
      files.set("previews/current-manifest.json", Buffer.from(JSON.stringify({ sourceRevision: HIST }) + "\n"));
    },
  });
  assert.throws(mutableRun, /previews\/current-manifest\.json.*\/sourceRevision/);
});

test("V1: a pointer revision outside allowedRevisions fails", () => {
  const run = memoryCase({
    mutateRegistry(registry) {
      registry.projections[0].allowedRevisions = [HIST];
    },
  });
  assert.throws(run, /current-records.*outside allowedRevisions/);
});

test("V1: an unregistered data/ file is reported as not registered", () => {
  const run = memoryCase({
    mutateFiles(files) {
      files.set("data/new-collection.json", Buffer.from("{}\n"));
    },
  });
  assert.throws(run, /data\/new-collection\.json is not registered/);
});

test("V1: data/projections.json itself does not need to be registered", () => {
  const files = memoryFiles();
  assert.equal(files.has("data/projections.json"), true);
  assert.doesNotThrow(memoryCase());
  const run = memoryCase({
    mutateRegistry(registry) {
      registry.projections[2].files.push({ path: "data/projections.json", sha256: null, bytes: null, mutable: true, pointers: [], urlRevisions: null });
    },
  });
  assert.throws(run, /data\/projections\.json must not be registered/);
});

test("V1: a registered file must exist and appear in exactly one projection", () => {
  const missing = memoryCase({ mutateFiles(files) { files.delete("data/real-time-source/metadata.csv"); } });
  assert.throws(missing, /data\/real-time-source\/metadata\.csv is missing/);
  const twice = memoryCase({
    mutateRegistry(registry) {
      registry.projections[3].files.push(clone(registry.projections[2].files[1]));
    },
  });
  assert.throws(twice, /data\/real-time-source\/metadata\.csv appears in more than one projection/);
});

test("V1: an embedded Hugging Face URL revision outside allowedRevisions fails", () => {
  const run = memoryCase({
    mutateFiles(files) {
      files.set("inspection/data.js", Buffer.from(`${files.get("inspection/data.js")}// ${SOURCE_URL(OTHER, "x.png")}\n`));
    },
    mutateRegistry(registry) {
      const file = registry.projections[3].files[0];
      const bytes = Buffer.from(`${memoryFiles().get("inspection/data.js")}// ${SOURCE_URL(OTHER, "x.png")}\n`);
      file.sha256 = sha256(bytes);
      file.bytes = bytes.length;
      file.urlRevisions = [DERIVED, OTHER].sort();
    },
  });
  assert.throws(run, new RegExp(`inspection-v1.*inspection/data\\.js.*${OTHER}.*outside allowedRevisions`));
  const mutable = memoryCase({
    mutateFiles(files) {
      files.set("previews/current-manifest.json",
        Buffer.from(JSON.stringify({ sourceRevision: CUR, link: SOURCE_URL(HIST, "x.mp4") }) + "\n"));
    },
  });
  assert.throws(mutable, new RegExp(`previews/current-manifest\\.json.*${HIST}.*outside allowedRevisions`));
});

test("V1: recorded urlRevisions must equal the revisions embedded in an immutable file", () => {
  const run = memoryCase({
    mutateRegistry(registry) {
      registry.projections[2].files[0].urlRevisions = [HIST];
    },
  });
  assert.throws(run, /data\/records\.json urlRevisions/);
});

test("V1: an unknown status fails", () => {
  const run = memoryCase({ mutateRegistry(registry) { registry.projections[2].status = "archived"; } });
  assert.throws(run, /historical-records has unknown status archived/);
});

test("V1: a historical projection without events fails", () => {
  const none = memoryCase({ mutateRegistry(registry) { registry.projections[2].events = []; } });
  assert.throws(none, /Historical projection historical-records must list events/);
  const unknown = memoryCase({ mutateRegistry(registry) { registry.projections[2].events = ["source-v9"]; } });
  assert.throws(unknown, /historical-records lists unknown event source-v9/);
  const disposition = memoryCase({ mutateRegistry(registry) { registry.projections[2].disposition = "current_source"; } });
  assert.throws(disposition, /historical-records must have disposition retained_unchanged/);
  const pruned = memoryCase({ mutateRegistry(registry) { delete registry.projections[2].prunedCollections; } });
  assert.throws(pruned, /historical-records must list prunedCollections/);
});

test("V1: sha256 and bytes are null exactly for mutable files", () => {
  const immutableNull = memoryCase({ mutateRegistry(registry) { registry.projections[2].files[0].sha256 = null; } });
  assert.throws(immutableNull, /data\/records\.json must record sha256 and bytes/);
  const mutableHash = memoryCase({ mutateRegistry(registry) { registry.projections[1].files[0].sha256 = "0".repeat(64); } });
  assert.throws(mutableHash, /mutable file previews\/current-manifest\.json must record null sha256, bytes and urlRevisions/);
  const historicalMutable = memoryCase({
    mutateRegistry(registry) {
      Object.assign(registry.projections[2].files[1], { sha256: null, bytes: null, mutable: true, urlRevisions: null });
    },
  });
  assert.throws(historicalMutable, /only a current projection may hold mutable files/);
});

test("V1: every root and inspection HTML page must be listed in pages, with known notice kinds", () => {
  const unlisted = memoryCase({ mutateFiles(files) { files.set("drawings.html", Buffer.from("<h1>x</h1>\n")); } });
  assert.throws(unlisted, /drawings\.html is not listed in pages/);
  const nested = memoryCase({ mutateFiles(files) { files.set("docs/notes.html", Buffer.from("<p>x</p>\n")); } });
  assert.doesNotThrow(nested, "only root and inspection/ pages are required");
  const missingPage = memoryCase({
    mutateRegistry(registry) { registry.pages["photograph-clarifications.html"] = { notices: [], stripToFreezeBase: false }; },
  });
  assert.throws(missingPage, /page photograph-clarifications\.html does not exist/);
  const unknownKind = memoryCase({ mutateRegistry(registry) { registry.pages["index.html"].notices.push("bogus-kind"); } });
  assert.throws(unknownKind, /index\.html lists unknown notice kind bogus-kind/);
});

// ---------------------------------------------------------------- V2

test("V2: freezeDiff runs git diff --no-renames and ls-files --others on the roots without a shell", () => {
  const calls = [];
  const files = memoryFiles();
  const git = fakeGit({ files, calls });
  const roots = ["data/records.json", "previews/"];
  const result = freezeDiff(MEM_ROOT, BASE, roots, git, { allowedAdditions: [] });
  assert.deepEqual(result, { frozenPaths: 2, additions: [] });
  const diff = calls.find((args) => args[0] === "diff");
  assert.deepEqual(diff, ["diff", "--name-status", "--no-renames", "-z", BASE, "--", ...roots]);
  const others = calls.find((args) => args[0] === "ls-files");
  assert.deepEqual(others, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...roots]);
});

test("V2: freezeDiff reports modified, deleted, renamed and disallowed untracked paths", () => {
  const files = memoryFiles();
  const roots = MEMORY_DEFINITIONS.freeze.roots;
  const allowedAdditions = MEMORY_DEFINITIONS.freeze.allowedAdditions;
  const cases = [
    [{ diff: [["M", "data/records.json"]] }, "M data/records.json"],
    [{ diff: [["D", "previews/tla-0123456789abcdef.mp4"]] }, "D previews/tla-0123456789abcdef.mp4"],
    [{ diff: [["R100", "previews/manifest.json", "previews/manifest-old.json"]] }, "R100 previews/manifest.json -> previews/manifest-old.json"],
    [{ diff: [["T", "inspection/data.js"]] }, "T inspection/data.js"],
    [{ diff: [["A", "previews/notes.json"]] }, "A previews/notes.json"],
    [{ untracked: ["previews/notes.txt"] }, "?? previews/notes.txt"],
    [{ untracked: ["previews/nested/tla-0123456789abcdef.mp4"] }, "?? previews/nested/tla-0123456789abcdef.mp4"],
    [{ diff: [["M", "previews/current-manifest.json"]] }, "M previews/current-manifest.json"],
  ];
  for (const [options, expected] of cases) {
    const git = fakeGit({ files, ...options });
    assert.throws(() => freezeDiff(MEM_ROOT, BASE, roots, git, { allowedAdditions }),
      (error) => error.message.includes(`Frozen historical file changed: ${expected}`), expected);
  }
  const several = fakeGit({ files, diff: [["M", "data/records.json"], ["D", "inspection/data.js"]], untracked: ["previews/x.bin"] });
  assert.throws(() => freezeDiff(MEM_ROOT, BASE, roots, several, { allowedAdditions }), (error) =>
    ["M data/records.json", "D inspection/data.js", "?? previews/x.bin"]
      .every((entry) => error.message.includes(`Frozen historical file changed: ${entry}`)));
});

test("V2: freezeDiff allows new previews, anchors, provenance notes and both current manifests", () => {
  const files = memoryFiles();
  const roots = ["previews/", "assets/record-anchors/"];
  const git = fakeGit({
    files,
    diff: [["A", "previews/tla-0123456789abcdef.mp4"], ["A", "previews/current-manifest.json"]],
    untracked: [
      "assets/record-anchors/tla-0123456789abcdef.webp",
      "assets/record-anchors/current-manifest.json",
      "previews/provenance/tla-0123456789abcdef.txt",
    ],
  });
  const result = freezeDiff(MEM_ROOT, BASE, roots, git, { allowedAdditions: SPEC_ALLOWED_ADDITIONS });
  assert.deepEqual(result.additions, [
    "assets/record-anchors/current-manifest.json",
    "assets/record-anchors/tla-0123456789abcdef.webp",
    "previews/current-manifest.json",
    "previews/provenance/tla-0123456789abcdef.txt",
    "previews/tla-0123456789abcdef.mp4",
  ]);
  const webm = fakeGit({ files, untracked: ["assets/record-anchors/tla-0123456789abcdef.webm"] });
  assert.throws(() => freezeDiff(MEM_ROOT, BASE, roots, webm, { allowedAdditions: SPEC_ALLOWED_ADDITIONS }),
    /Frozen historical file changed: \?\? assets\/record-anchors\/tla-0123456789abcdef\.webm/);
});

test("V2: a missing freeze base fails with a fetch-full-history message", () => {
  const files = memoryFiles();
  const git = fakeGit({ files, hasBase: false });
  assert.throws(() => freezeDiff(MEM_ROOT, BASE, ["previews/"], git),
    new RegExp(`Freeze base ${BASE} is not available; fetch full history`));
  assert.throws(memoryCase({ git: { hasBase: false } }), /Freeze base .* is not available/);
});

test("V2: validateRegistry applies the freeze check with the registry roots and additions", () => {
  const modified = memoryCase({ git: { diff: [["M", "data/records.json"]] } });
  assert.throws(modified, /Frozen historical file changed: M data\/records\.json/);
  const allowed = memoryCase({ git: { untracked: ["previews/current-manifest.json"] } });
  assert.deepEqual(allowed().additions, ["previews/current-manifest.json"]);
});

// ---------------------------------------------------------------- V11

test("V11: SOURCE_EVENTS and CURRENT_SOURCE must equal the registry", () => {
  const good = { CURRENT_SOURCE, SOURCE_EVENTS, HISTORICAL_LAYER_REVISION, NOTICE_TEXTS };
  assert.doesNotThrow(memoryCase({ sourceNotices: good }));

  const events = clone(SOURCE_EVENTS);
  events["source-v2.0.0"].date = "2026-11-22";
  assert.throws(memoryCase({ sourceNotices: { ...good, SOURCE_EVENTS: events } }),
    /SOURCE_EVENTS in assets\/source-notices\.js differs from data\/projections\.json events \(source-v2\.0\.0\)/);

  const extraEvent = { ...clone(SOURCE_EVENTS), "source-v3": { tag: "v3" } };
  assert.throws(memoryCase({ sourceNotices: { ...good, SOURCE_EVENTS: extraEvent } }), /SOURCE_EVENTS .*differs/);

  const derivedRepository = memoryCase({
    mutateRegistry(registry) { registry.events["derived-v2.0.0"].retainedRevision = HIST; },
  });
  assert.throws(derivedRepository, /SOURCE_EVENTS .*derived-v2\.0\.0/);

  assert.throws(memoryCase({ sourceNotices: { ...good, CURRENT_SOURCE: { tag: "v2.1.1", revision: HIST } } }),
    /CURRENT_SOURCE in assets\/source-notices\.js differs from data\/projections\.json current/);
  assert.throws(memoryCase({ mutateRegistry(registry) { registry.current.tag = "v2.1.0"; } }), /CURRENT_SOURCE .*differs/);
  assert.throws(memoryCase({ sourceNotices: { ...good, HISTORICAL_LAYER_REVISION: CUR } }),
    /HISTORICAL_LAYER_REVISION .*differs from the historical-records pin of data\/records\.json/);
});

test("V1: every event names a full 40-hex revision; a prefix alone is refused", () => {
  assert.doesNotThrow(memoryCase());
  const prefixOnly = memoryCase({
    mutateRegistry(registry) {
      Object.assign(registry.events["derived-v2.0.0"], { revision: null, revisionPrefix: "f0e8021e" });
    },
    sourceNotices: { CURRENT_SOURCE, HISTORICAL_LAYER_REVISION, NOTICE_TEXTS,
      SOURCE_EVENTS: { ...clone(SOURCE_EVENTS), "derived-v2.0.0": { ...clone(SOURCE_EVENTS["derived-v2.0.0"]), revision: null, revisionPrefix: "f0e8021e" } } },
  });
  assert.throws(prefixOnly, /Registry event derived-v2\.0\.0 must hold a repository, tag, 40-hex revision, date and retainedRevision/);
  const short = memoryCase({ mutateRegistry(registry) { registry.events["derived-v2.0.0"].revision = "f0e8021e"; } });
  assert.throws(short, /Registry event derived-v2\.0\.0 must hold a repository, tag, 40-hex revision/);
});

test("V1: event evidence must be a croissant-bound file of the current source revision", () => {
  const evidence = {
    repository: "maxwellinked/time-lapse-artifacts",
    revision: CUR,
    path: ADDITIONAL_PERMISSIONS.path,
    section: "3(a)",
    croissantFileObject: "file-additional-permissions",
    sha256: ADDITIONAL_PERMISSIONS.sha256,
    bytes: ADDITIONAL_PERMISSIONS.bytes,
    states: ["revision"],
  };
  const withEvidence = (change) => memoryCase({
    mutateRegistry(registry) {
      registry.current.fileObjects = {
        "file-additional-permissions": { ...ADDITIONAL_PERMISSIONS, use: "recorded", retainedPath: null },
      };
      registry.events["derived-v2.0.0"].evidence = clone(evidence);
      change?.(registry.events["derived-v2.0.0"], registry);
    },
  });
  assert.doesNotThrow(withEvidence(), "evidence is registry-only: the browser constants do not carry it");
  const cases = [
    [(event) => { event.evidence.sha256 = "0".repeat(64); }, /event derived-v2\.0\.0 evidence ADDITIONAL_PERMISSIONS\.md differs from registry current\.fileObjects\.file-additional-permissions/],
    [(event) => { event.evidence.bytes += 1; }, /evidence ADDITIONAL_PERMISSIONS\.md differs from registry current\.fileObjects/],
    [(event) => { event.evidence.croissantFileObject = "file-license"; }, /evidence ADDITIONAL_PERMISSIONS\.md differs from registry current\.fileObjects\.file-license/],
    [(event) => { event.evidence.revision = HIST; }, /event derived-v2\.0\.0 evidence must be read at the current source revision/],
    [(event) => { event.evidence.repository = "maxwellinked/time-lapse-artifacts-derived"; }, /event derived-v2\.0\.0 evidence must be read at the current source revision/],
    [(event) => { event.evidence.states = []; }, /event derived-v2\.0\.0 evidence must state the revision/],
    [(event) => { event.evidence.states = ["revision", "date"]; }, /event derived-v2\.0\.0 evidence states a date, but the event date is null/],
    [(event) => { event.evidence.states = ["revision", "author"]; }, /event derived-v2\.0\.0 evidence must state the revision/],
  ];
  for (const [change, pattern] of cases) assert.throws(withEvidence(change), pattern, String(pattern));
});

test("registry drift: the committed data/projections.json must equal a fresh build from DEFINITIONS", () => {
  const files = memoryFiles();
  const fs = memoryFs(files);
  files.set("data/projections.json", Buffer.from(serializeRegistry(buildRegistry(MEM_ROOT, MEMORY_DEFINITIONS, { fs }))));
  assert.doesNotThrow(() => assertRegistryMatchesDefinitions(MEM_ROOT, { fs, definitions: MEMORY_DEFINITIONS }));

  // Dropping a freeze root in the JSON alone would switch the freeze off for it.
  const edited = JSON.parse(files.get("data/projections.json"));
  edited.freeze.roots = edited.freeze.roots.filter((entry) => entry !== "previews/");
  files.set("data/projections.json", Buffer.from(serializeRegistry(edited)));
  assert.throws(() => assertRegistryMatchesDefinitions(MEM_ROOT, { fs, definitions: MEMORY_DEFINITIONS }),
    { message: REGISTRY_DRIFT_MESSAGE });
  assert.match(REGISTRY_DRIFT_MESSAGE,
    /^data\/projections\.json differs from the registry built from DEFINITIONS; review the change, then run node tools\/build-projection-registry\.mjs --write$/);

  // A widened allowedRevisions list or a changed status is drift too.
  const widened = JSON.parse(serializeRegistry(buildRegistry(MEM_ROOT, MEMORY_DEFINITIONS, { fs })));
  widened.projections[2].allowedRevisions = [...widened.projections[2].allowedRevisions, OTHER].sort();
  files.set("data/projections.json", Buffer.from(serializeRegistry(widened)));
  assert.throws(() => assertRegistryMatchesDefinitions(MEM_ROOT, { fs, definitions: MEMORY_DEFINITIONS }), { message: REGISTRY_DRIFT_MESSAGE });

  files.delete("data/projections.json");
  assert.throws(() => assertRegistryMatchesDefinitions(MEM_ROOT, { fs, definitions: MEMORY_DEFINITIONS }), /data\/projections\.json is missing/);
});

// ---------------------------------------------------------------- the real registry

test("DEFINITIONS hold exactly the section 3.5 freeze roots, additions, pages and projections", () => {
  assert.deepEqual([...DEFINITIONS.freeze.roots], SPEC_FREEZE_ROOTS);
  assert.deepEqual([...DEFINITIONS.freeze.allowedAdditions], SPEC_ALLOWED_ADDITIONS);
  assert.equal(DEFINITIONS.freeze.base, BASE);
  assert.deepEqual(Object.keys(DEFINITIONS.pages), Object.keys(SPEC_PAGES));
  for (const [page, [notices, strip]] of Object.entries(SPEC_PAGES)) {
    assert.deepEqual([...DEFINITIONS.pages[page].notices], notices, page);
    assert.equal(DEFINITIONS.pages[page].stripToFreezeBase, strip, page);
  }
  assert.equal(DEFINITIONS.pages["google64f28502e33b1552.html"].exempt, "site-verification");
  assert.deepEqual(DEFINITIONS.projections.map((projection) => projection.id), Object.keys(SPEC_PROJECTIONS));
  for (const projection of DEFINITIONS.projections) {
    const [status, events] = SPEC_PROJECTIONS[projection.id];
    assert.equal(projection.status, status, projection.id);
    assert.deepEqual([...(projection.events ?? [])], events, projection.id);
    if (status === "historical") assert.deepEqual([...projection.prunedCollections], [SPEC_PRUNED[projection.id]], projection.id);
    else assert.equal(projection.prunedCollections, undefined, projection.id);
  }
  assert.deepEqual({ tag: DEFINITIONS.current.tag, revision: DEFINITIONS.current.revision }, { ...CURRENT_SOURCE });
  assert.equal(DEFINITIONS.events["source-v2.0.0"].receipt.status, "observed_unanchored");
  assert.ok(Object.isFrozen(DEFINITIONS) && Object.isFrozen(DEFINITIONS.projections[0].files));
});

test("the derived v2.0.0 event records the full commit Hugging Face publishes, with croissant-bound evidence", () => {
  const event = DEFINITIONS.events["derived-v2.0.0"];
  assert.deepEqual(Object.keys(event), ["repository", "tag", "revision", "date", "retainedRevision", "evidence"]);
  assert.equal(event.repository, "maxwellinked/time-lapse-artifacts-derived");
  assert.equal(event.tag, "v2.0.0");
  assert.equal(event.revision, DERIVED_V2_0_0);
  assert.equal(event.date, null, "no Hugging Face file read for this sync states the derived release date");
  assert.equal(event.retainedRevision, "85f7583c79618794048faa58fb8259b589a50e39");
  assert.deepEqual(JSON.parse(JSON.stringify(event.evidence)), {
    repository: "maxwellinked/time-lapse-artifacts",
    revision: CUR,
    path: "ADDITIONAL_PERMISSIONS.md",
    section: "3(a)",
    croissantFileObject: "file-additional-permissions",
    sha256: ADDITIONAL_PERMISSIONS.sha256,
    bytes: ADDITIONAL_PERMISSIONS.bytes,
    states: ["revision"],
  });
  // The evidence is the croissant FileObject the registry already records.
  const fileObject = DEFINITIONS.current.fileObjects["file-additional-permissions"];
  assert.deepEqual([fileObject.path, fileObject.sha256, fileObject.bytes],
    [ADDITIONAL_PERMISSIONS.path, ADDITIONAL_PERMISSIONS.sha256, ADDITIONAL_PERMISSIONS.bytes]);
  // The browser constant carries the same event without the registry-only evidence.
  assert.deepEqual({ ...SOURCE_EVENTS["derived-v2.0.0"] }, {
    tag: "v2.0.0",
    revision: DERIVED_V2_0_0,
    date: null,
    retainedRevision: "85f7583c79618794048faa58fb8259b589a50e39",
  });
  const committed = loadRegistry(REPO).events["derived-v2.0.0"];
  assert.equal(committed.revision, DERIVED_V2_0_0);
  assert.equal("revisionPrefix" in committed, false);
});

test("drawing-process: only inspection/native.html carries the historical-derived notice", () => {
  // Drawing_Process/2026-11-13 at derived 63fe923 is still on derived main, so
  // neither the page nor its projection is tied to the derived v2.0.0 removal.
  assert.deepEqual([...DEFINITIONS.pages["drawing-process.html"].notices], ["historical-source", "gated-access"]);
  assert.deepEqual([...DEFINITIONS.projections.find((projection) => projection.id === "drawing-process").events], ["source-v2.0.0"]);
  assert.deepEqual([...DEFINITIONS.pages["inspection/native.html"].notices], ["historical-source", "historical-derived", "gated-access"]);
  assert.deepEqual([...DEFINITIONS.projections.find((projection) => projection.id === "native-companions").events],
    ["source-v2.0.0", "derived-v2.0.0"]);
  const committed = loadRegistry(REPO);
  assert.deepEqual(committed.pages["drawing-process.html"].notices, ["historical-source", "gated-access"]);
  assert.deepEqual(committed.projections.find((projection) => projection.id === "drawing-process").events, ["source-v2.0.0"]);
});

test("every replay output of the frozen receipts is frozen, unless the sync legitimately changed it", () => {
  // Pages this sync changed on purpose: the layered browser and the pages that
  // carry a notice block (each strips back to its freeze base, checked by V8).
  const changedOnPurpose = new Set(["index.html", "assets/app.js", "assets/style.css", "assets/data-loader.js",
    ...Object.entries(DEFINITIONS.pages).filter(([, entry]) => entry.stripToFreezeBase).map(([page]) => page)]);
  const outputs = new Set();
  for (const receipt of ["data/confirmed-work-refresh.json", "data/photo-selection-projection.json"]) {
    for (const path of Object.keys(JSON.parse(readFileSync(join(REPO, receipt), "utf8")).outputs)) outputs.add(path);
  }
  const roots = DEFINITIONS.freeze.roots;
  const frozen = (path) => roots.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry));
  const uncovered = [...outputs].filter((path) => !frozen(path) && !changedOnPurpose.has(path)).sort();
  assert.deepEqual(uncovered, []);
  for (const path of ["assets/drawing-archive.js", "assets/photograph-downloads.js", "assets/selected-fronts.js"]) {
    assert.ok(outputs.has(path) && roots.includes(path), path);
    const base = execFileSync("git", ["show", `${BASE}:${path}`], { cwd: REPO, maxBuffer: 16 * 1024 * 1024 });
    assert.ok(base.equals(readFileSync(join(REPO, path))), `${path} equals its freeze-base bytes`);
  }
});

test("the committed registry pins every data/ file and every page, with no retained Hugging Face copies", () => {
  const registry = loadRegistry(REPO);
  const registered = registry.projections.flatMap((projection) => projection.files.map((file) => file.path));
  assert.equal(new Set(registered).size, registered.length);
  const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "data/"],
    { cwd: REPO, encoding: "utf8" }).split("\0").filter(Boolean).filter((path) => existsSync(join(REPO, path)));
  const dataFiles = listed.filter((path) => path !== "data/projections.json").sort();
  assert.deepEqual(registered.filter((path) => path.startsWith("data/")).sort(), dataFiles);
  assert.ok(dataFiles.includes("data/current/records.json") && dataFiles.includes("data/current/source-receipt.json"));
  assert.equal(registered.some((path) => path.startsWith("data/current/source/")), false, "ADDENDUM A1: no copies");
  assert.deepEqual(Object.keys(registry.pages).sort(), Object.keys(SPEC_PAGES).sort());

  const records = registry.projections.find((projection) => projection.id === "historical-records")
    .files.find((file) => file.path === "data/records.json");
  assert.equal(records.sha256, "c8055a6595be15006e45a324eaea47d6b38884b0a2fab88d022f8ed3ae014caa");
  assert.equal(records.bytes, 1420733);
  assert.deepEqual(records.pointers, [{ pointer: "/sourceRevision", revision: HIST }]);

  const inspection = registry.projections.find((projection) => projection.id === "inspection-v1");
  const manifest = inspection.files.find((file) => file.path === "inspection/manifest.json");
  assert.deepEqual(manifest.pointers, [
    { pointer: "/source_revision", revision: "c3c45bc69b3ecd3f4c2e690710a5a06d55b851b3" },
    { pointer: "/asset_revision", revision: "29b90be21baf6adbae1e03b3d6e2362ed028053a" },
  ]);
  assert.ok(inspection.allowedRevisions.includes(EXTRA));
  const native = registry.projections.find((projection) => projection.id === "native-companions");
  assert.ok(native.allowedRevisions.includes(DERIVED));
  assert.ok(native.allowedRevisions.includes("a8de72f00be897f055f9290c5b366238656520f0"));

  const mutable = registry.projections.flatMap((projection) => projection.files).filter((file) => file.mutable);
  assert.deepEqual(mutable.map((file) => file.path), ["previews/current-manifest.json", "assets/record-anchors/current-manifest.json"]);
  assert.equal(registry.current.revision, CUR);
  assert.equal(registry.current.receipt, "data/current/source-receipt.json");
  assert.equal(Object.keys(registry.current.fileObjects).length, 11);
  assert.equal(registry.events["source-v2.0.0"].receipt.sha256, "188abc737abb495573f4ac1b81f7a929456b21804f13314b79506183741e5083");
});

test("V1: the registry current block must agree with the committed source receipt and retain no copies", () => {
  const registry = loadRegistry(REPO);
  assert.deepEqual(validateRegistry(REPO, registry).projections, 12);
  const mutate = (change) => {
    const copy = clone(registry);
    change(copy);
    return () => validateRegistry(REPO, copy);
  };
  assert.throws(mutate((copy) => { copy.current.fileObjects["file-metadata-csv"].sha256 = "0".repeat(64); }),
    /Source receipt data\/current\/source-receipt\.json file metadata\.csv differs from registry current\.fileObjects\.file-metadata-csv/);
  assert.throws(mutate((copy) => { copy.current.hashAuthority.sha256 = "0".repeat(64); }),
    /Source receipt data\/current\/source-receipt\.json hashAuthority\.sha256 differs from the registry/);
  assert.throws(mutate((copy) => { copy.current.notAccepted = copy.current.notAccepted.filter((entry) => entry.path !== "Work_Identity/README.md"); }),
    /file Work_Identity\/README\.md is not recorded in registry current\.notAccepted/);
  assert.throws(mutate((copy) => { copy.current.fileObjects["file-works-csv"].retainedPath = "data/current/source/Work_Identity/works.csv"; }),
    /retainedPath must be null: gated Hugging Face files are not republished here/);
  assert.throws(mutate((copy) => {
    copy.projections[0].files.push({ ...clone(copy.projections[0].files[0]), path: "data/current/source/metadata.csv" });
  }), /data\/current\/source\/metadata\.csv: gated Hugging Face files are not republished here/);
  assert.throws(mutate((copy) => { copy.projections.find((projection) => projection.id === "real-time").status = "current"; }),
    /data\/real-time-recordings\.json is under a freeze root but is not an allowed addition/);
});

test("the real repository passes build-projection-registry --check", () => {
  const result = spawnSync(process.execPath, ["tools/build-projection-registry.mjs", "--check"], { cwd: REPO, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "CHECK PASS: projection registry matches 12 projections and the freeze base\n");
  const committed = readFileSync(join(REPO, "data/projections.json"), "utf8");
  assert.equal(serializeRegistry(buildRegistry(REPO)), committed);
});

test("build-projection-registry rejects unknown arguments", () => {
  const result = spawnSync(process.execPath, ["tools/build-projection-registry.mjs", "--sync"], { cwd: REPO, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage: node tools\/build-projection-registry\.mjs --write \| --check/);
});

// ---------------------------------------------------------------- page notices

test("pageNotices returns the section 3.5 lists and throws for unknown pages", () => {
  for (const [page, [notices]] of Object.entries(SPEC_PAGES)) {
    assert.deepEqual(pageNotices(page), notices, page);
    assert.deepEqual(pageNotices(page, REPO), notices, page);
  }
  assert.equal(renderPageNotices("drawings.html"), renderNoticeBlock(["historical-source", "gated-access"]));
  assert.equal(renderPageNotices("inspection/index.html", REPO), renderNoticeBlock(["pinned-snapshot", "gated-access"]));
  assert.throws(() => pageNotices("missing.html"), /Unknown page missing\.html: it is not listed in data\/projections\.json pages/);
  assert.throws(() => pageNotices("toString"), /Unknown page toString/);
  const notices = pageNotices("index.html");
  notices.push("x");
  assert.equal(pageNotices("index.html").length, 5, "callers get a copy");
});
