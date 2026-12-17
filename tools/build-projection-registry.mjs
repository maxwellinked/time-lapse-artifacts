// Builds data/projections.json from the static DEFINITIONS table below.
//
//   node tools/build-projection-registry.mjs --write
//   node tools/build-projection-registry.mjs --check
//
// --write computes each file's sha256, bytes and embedded Hugging Face URL
// revisions, resolves short revision prefixes against the projection's own
// files, validates the result (V1, V2, V11) and writes it. --check validates
// the committed registry and requires it to equal a fresh build.
//
// Hugging Face is authoritative. The registry only records which revision each
// GitHub projection follows. No Hugging Face request is made.
import * as nodeFs from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DERIVED_REPOSITORY,
  REGISTRY_CONTRACT,
  REGISTRY_PATH,
  ROOT,
  SOURCE_REPOSITORY,
  loadRegistry,
  scanHfRevisions,
  validateRegistry,
} from "./projection-registry.mjs";

const USAGE = "Usage: node tools/build-projection-registry.mjs --write | --check";

// Pins (spec sections 1.1-1.3 and 3.5).
const CURRENT = "2ec2ff325edffc171e942148c8123b00940f7a32"; // tag v2.1.1
const CROISSANT = "98d913b7e143c6298c6581c9d13ea7239a5350ee"; // hash authority (HF main)
const HISTORICAL = "c8a93d435ebd3e32f6041611102df59e09c84942"; // data/records.json
const SOURCE_REFRESH = "08cff299256b152828b69e261ad9d791dbc2376d";
const PHOTOGRAPH_MEDIA = "dcfe6cb22fe20bc6677464875f2333600f32bf64";
const REVIEWED_PHOTOGRAPHS = "202226b18431f67f879629d8f49d72883643f810";
const REAL_TIME_ORIENTATION = "1232661117dd1720b4ead54f41ec9e5d4a5c5e0b";
const REAL_TIME_ORIENTATION_SOURCE = "ebbcc105735d2f820cfdfa874610f60ecaf80aa6";
const DRAWING_PROCESS_SOURCE = "5d9defcf8bfeb24a60dda29a17b7072c6823ad6b";
const DRAWING_PROCESS_DERIVED = "63fe923cd4399f1612005c4f68dd2f29822de815";
const DRAWING_PROCESS_LICENSE = "da60db08fe5978322db92da7e0786bcd0cbe4675"; // LICENSE link in derivatives.json
const NATIVE_SOURCE = "46e0be60f606635ee2b627be911bc98ab46565d3";
const INSPECTION_DERIVED_FRAMES = "de8d9b7052d81ee8ce09ff6b1582c63158d78c77"; // derived links in inspection v1
// Hugging Face commits cited verbatim in work_record_links.csv notes
// ("Direct owner confirmation documented in .../blob/<rev>/Work_Identity/Confirmations/...").
const WORK_LINK_NOTE_REVISIONS = [
  "104b4eed258b3afa44c60fdbea139d9b2212d569",
  "8eb31edc68db53e2f54bbea3d8419d6f065483f3",
  "94e31831d1bdb4c7eec493faf695f02abd98dc8b",
  "e1181af54cb2d6f0417778da1f757d6fa53779be",
];

const SOURCE_V2_0_0 = "source-v2.0.0";
const DERIVED_V2_0_0 = "derived-v2.0.0";
// Derived v2.0.0, published in full by ADDITIONAL_PERMISSIONS.md section 3(a)
// at CURRENT (croissant FileObject file-additional-permissions) and by the
// Hugging Face dataset card. No file read for this sync states its date.
const DERIVED_V2_0_0_REVISION = "f0e8021e8586016ea2cbace7a3c265d07adb396e";
const ADDITIONAL_PERMISSIONS = Object.freeze({
  path: "ADDITIONAL_PERMISSIONS.md",
  sha256: "af99c4f820342a33cf1b8d18838cbd8d4554e9ea479446ea8bef579daa05640f",
  bytes: 11744,
});

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const pin = (pointer, revision) => ({ pointer, revision });
const file = (path, pointers = [], extra = {}) => ({ path, ...extra, pointers });

export const DEFINITIONS = deepFreeze({
  schemaVersion: 1,
  contract: REGISTRY_CONTRACT,
  sourceRepository: SOURCE_REPOSITORY,
  derivedRepository: DERIVED_REPOSITORY,
  current: {
    tag: "v2.1.1",
    revision: CURRENT,
    hashAuthority: {
      path: "croissant.json",
      revision: CROISSANT,
      sha256: "1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134",
      bytes: 112649,
      version: "2.1.1",
    },
    // ADDENDUM A1: no public copies of gated Hugging Face files; a receipt instead.
    receipt: "data/current/source-receipt.json",
    retainedCopies: "none",
    fileObjects: {
      "file-metadata-csv": { path: "metadata.csv", sha256: "8cad3db1af4189fb90a9b3022f14ea6b129ee924d7c980054546a2e89d3d1a94", bytes: 1275836, use: "input", retainedPath: null },
      "file-works-csv": { path: "Work_Identity/works.csv", sha256: "9b4892e659e04aa728c9416fa009b51f90891c13b33804c3de989c8f3d836698", bytes: 198161, use: "input", retainedPath: null },
      "file-work-record-links-csv": { path: "Work_Identity/work_record_links.csv", sha256: "7c8c50d06f2486b2f3f3a740768b50fad2b1a9e5afb9edb88010af7087bf99a3", bytes: 477799, use: "input", retainedPath: null },
      "file-sha256sums": { path: "SHA256SUMS", sha256: "ad35d8202d911cf854ca607c885c088eb98ffffc4b90a0901863398543afebf1", bytes: 203191, use: "input", retainedPath: null },
      "file-schema-md": { path: "SCHEMA.md", sha256: "8bc996b00f26f09ccf359331e69a5e9b40ec710bcd0bf0f931c5da1b52dc6b58", bytes: 24135, use: "input", retainedPath: null },
      "file-license": { path: "LICENSE", sha256: "016e921b68cc1b13ed7adf4c0f0cd648e0b6d65b43ef9ab71d3f937a6b900266", bytes: 5948, use: "recorded", retainedPath: null },
      "file-additional-permissions": { ...ADDITIONAL_PERMISSIONS, use: "recorded", retainedPath: null },
      "file-curatorial-evolution": { path: "CURATORIAL_EVOLUTION.md", sha256: "7da8b5226b2c9e8335f719e499140c1deb0aafb061f159409424074c1956fcf7", bytes: 40507, use: "recorded", retainedPath: null },
      "file-ood-takes-v21-csv": { path: "Manifests/ood_2012_2014_takes_v21.csv", sha256: "c1870b97e66e8f840bd5ece13a458116597b3839be30253ad8d056472eed6e76", bytes: 50603, use: "out_of_scope", retainedPath: null },
      "file-ood-rt-windows-v21-csv": { path: "Manifests/ood_2012_2014_rt_windows_v21.csv", sha256: "84abdb52945745a1b6bcaf5b3fb00e105341745fdc331f57c2bf7821956d24f8", bytes: 87138, use: "out_of_scope", retainedPath: null },
      "file-ood-physical-refs-v21-csv": { path: "Manifests/ood_2012_2014_physical_refs_v21.csv", sha256: "d6289d5fd19abbe2d5876264022cbe8fab64a2af0ac62186010515a44f548d79", bytes: 16761, use: "out_of_scope", retainedPath: null },
    },
    notAccepted: [
      { path: "Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv", sha256: "6efa6ce9e877d7f5a8621b000b5e3f203bcf2dde8913736249ac28893c6a289e", bytes: 15503, reason: "not_bound_by_croissant" },
      { path: "Work_Identity/Confirmations/2026-11-19-two-14x17-drawings.json", sha256Prefix: "7fc6734f", reason: "not_bound_by_croissant" },
      { path: "releases/RELEASE_TRANSITION_V2.0.0.json", sha256: "188abc737abb495573f4ac1b81f7a929456b21804f13314b79506183741e5083", bytes: 3691, reason: "not_bound_by_croissant" },
      { path: "README.md", sha256: null, reason: "documentation_not_bound" },
      { path: "Standard_Time_Lapses/Provenance/README.md", sha256: null, reason: "documentation_not_bound" },
      { path: "Standard_Time_Lapses/Provenance/2026-11-19/README.md", sha256: null, reason: "documentation_not_bound" },
      { path: "Work_Identity/README.md", sha256: "ebe021b2a560d54c51ae43bbfe6d071c782f3042275d4c1dd7c794ac377336cc", bytes: 43275, reason: "documentation_not_bound" },
    ],
  },
  events: {
    [SOURCE_V2_0_0]: {
      repository: SOURCE_REPOSITORY,
      tag: "v2.0.0",
      revision: "1af2da013370104ca579485f5a28c51ee4c5c8cf",
      date: "2026-11-21",
      retainedTag: "v1.0.0",
      retainedRevision: "b87799a128b4e33a87b15c5ddffc0cf3823f6014",
      receipt: {
        path: "releases/RELEASE_TRANSITION_V2.0.0.json",
        sha256: "188abc737abb495573f4ac1b81f7a929456b21804f13314b79506183741e5083",
        bytes: 3691,
        status: "observed_unanchored",
      },
    },
    [DERIVED_V2_0_0]: {
      repository: DERIVED_REPOSITORY,
      tag: "v2.0.0",
      revision: DERIVED_V2_0_0_REVISION,
      date: null,
      retainedRevision: "85f7583c79618794048faa58fb8259b589a50e39",
      // Registry-only: the croissant-bound current file that states the revision.
      evidence: {
        repository: SOURCE_REPOSITORY,
        revision: CURRENT,
        path: ADDITIONAL_PERMISSIONS.path,
        section: "3(a)",
        croissantFileObject: "file-additional-permissions",
        sha256: ADDITIONAL_PERMISSIONS.sha256,
        bytes: ADDITIONAL_PERMISSIONS.bytes,
        states: ["revision"],
      },
    },
  },
  freeze: {
    base: "7b03561c9c715d672bdbf2ace3437830da741366",
    roots: [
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
      // Replay outputs of the frozen confirmed-work and photo-selection receipts
      // that this sync leaves unchanged (the historical drawings page loaders).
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
    ],
    allowedAdditions: [
      "previews/current-manifest.json",
      "previews/tla-*.mp4",
      "previews/provenance/*.txt",
      "assets/record-anchors/current-manifest.json",
      "assets/record-anchors/tla-*.webp",
    ],
  },
  // `allowed` lists revisions, beyond the pointer pins, that the projection's
  // files may embed in Hugging Face URLs. A value shorter than 40 hex digits is
  // a prefix that must resolve to exactly one revision found in those files.
  projections: [
    {
      id: "current-records",
      status: "current",
      disposition: "current_source",
      allowed: WORK_LINK_NOTE_REVISIONS,
      files: [
        file("data/current/records.json", [pin("/sourceRevision", CURRENT), pin("/hashAuthority/revision", CROISSANT)]),
        file("data/current/source-receipt.json", [
          pin("/sourceRevision", CURRENT),
          pin("/hashAuthority/revision", CROISSANT),
          pin("/hashAuthority/citesRevision", CURRENT),
        ]),
      ],
    },
    {
      id: "current-media-status",
      status: "current",
      disposition: "current_source",
      allowed: [],
      files: [
        file("previews/current-manifest.json", [pin("/sourceRevision", CURRENT)], { mutable: true }),
        file("assets/record-anchors/current-manifest.json", [pin("/sourceRevision", CURRENT)], { mutable: true }),
      ],
    },
    {
      id: "historical-records",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["55 blank-work_id Standard recordings"],
      allowed: [],
      files: [
        file("data/records.json", [pin("/sourceRevision", HISTORICAL)]),
        file("previews/manifest.json", [pin("/sourceRevision", HISTORICAL)]),
        file("assets/record-anchors/manifest.json", [pin("/sourceRevision", HISTORICAL)]),
        file("assets/visual-anchors/manifest.json", [pin("/sourceRevision", HISTORICAL)]),
        file("data/confirmed-work-refresh.json", [pin("/sourceRevision", HISTORICAL)]),
        file("data/source-refresh.json", [pin("/sourceRevision", SOURCE_REFRESH)]),
      ],
    },
    {
      id: "physical-references",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["reviewed and candidate photographs; reference previews"],
      allowed: [],
      files: [
        file("data/physical-references.json", [pin("/sourceRevision", HISTORICAL)]),
        file("data/reference-link-evidence.json", [pin("/sourceRevision", HISTORICAL)]),
        file("reference-previews/manifest.json", [pin("/sourceRevision", HISTORICAL)]),
      ],
    },
    {
      id: "photograph-selections",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["435 selected fronts, downloads, source-photo-selections and photo-selection-projection"],
      allowed: ["07df306", SOURCE_REFRESH],
      files: [
        file("data/selected-fronts.json", [pin("/recording_links/revision", HISTORICAL)]),
        file("data/photograph-downloads.json", [pin("/selection_registry/revision", HISTORICAL), pin("/media_revision", PHOTOGRAPH_MEDIA)]),
        file("data/photo-selection-projection.json", [pin("/selection_registry/revision", HISTORICAL)]),
        file("data/source-photo-selections.json"),
      ],
    },
    {
      id: "reviewed-candidate-photographs",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["reviewed and candidate photographs"],
      allowed: WORK_LINK_NOTE_REVISIONS,
      files: [
        file("data/reviewed-photographs.json", [pin("/sourceRevision", REVIEWED_PHOTOGRAPHS)]),
        file("data/candidate-photographs.json", [pin("/sourceRevision", REVIEWED_PHOTOGRAPHS)]),
        file("data/reviewed-photo-source/2026-10-31-photographs.json"),
        file("data/reviewed-photo-source/2026-11-10-photographs.json"),
        file("data/reviewed-photo-source/preview-receipts.json", [pin("/sourceRevision", REVIEWED_PHOTOGRAPHS)]),
        file("data/reviewed-photo-source/sources.json", [pin("/sourceRevision", REVIEWED_PHOTOGRAPHS)]),
        file("data/reviewed-photo-source/work_record_links.csv"),
        file("data/candidate-photo-source/cohort.json"),
        file("data/candidate-photo-source/ingest-authority.json"),
        file("data/candidate-photo-source/ingest-mapping.json"),
        file("data/candidate-photo-source/owner-confirmation.json"),
        file("data/candidate-photo-source/relationships.json"),
        file("data/candidate-photo-source/source-dispositions.json"),
        file("data/candidate-photo-source/sources.json", [pin("/sourceRevision", REVIEWED_PHOTOGRAPHS)]),
      ],
    },
    {
      id: "sequence-insertions",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["sequence insertions (19 record IDs)"],
      allowed: [],
      files: [file("data/sequence-insertions.json", [pin("/sourceHubRevision", HISTORICAL)])],
    },
    {
      id: "real-time",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["54 real-time MOVs plus orientation"],
      allowed: [],
      files: [
        file("data/real-time-recordings.json", [pin("/sourceRevision", HISTORICAL)]),
        file("data/real-time-source/manifest.json", [pin("/sourceRevision", HISTORICAL)]),
        file("data/real-time-source/metadata.csv"),
        file("data/real-time-source/SHA256SUMS"),
      ],
    },
    {
      id: "real-time-orientation",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["54 real-time MOVs plus orientation"],
      allowed: [],
      files: [
        file("data/real-time-orientation.json", [pin("/sourceRevision", REAL_TIME_ORIENTATION)]),
        file("data/real-time-orientation-source.json", [pin("/sourceRevision", REAL_TIME_ORIENTATION_SOURCE)]),
      ],
    },
    {
      // Its derived files (Drawing_Process/2026-11-13 at 63fe923) are still on
      // derived main: only the source event removed part of this projection.
      id: "drawing-process",
      status: "historical",
      events: [SOURCE_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["drawing-process source note"],
      allowed: [DRAWING_PROCESS_LICENSE],
      files: [
        file("data/drawing-process-source/source.json", [
          pin("/sourceRevision", DRAWING_PROCESS_SOURCE),
          pin("/derivedRevision", DRAWING_PROCESS_DERIVED),
        ]),
        file("data/drawing-process-source/manifest.json"),
        file("data/drawing-process-source/derivatives.json", [pin("/revision", DRAWING_PROCESS_DERIVED)]),
        file("data/drawing-process-source/presentation.html"),
      ],
    },
    {
      id: "native-companions",
      status: "historical",
      events: [SOURCE_V2_0_0, DERIVED_V2_0_0],
      disposition: "retained_unchanged",
      prunedCollections: ["Pre-Standard native companion tla-5fe34f800eee6bb4"],
      allowed: ["4b0870f", "a8de72f"],
      files: [
        file("inspection/native-source/manifest.json", [pin("/source_revision", NATIVE_SOURCE)]),
        file("inspection/native-data.json", [pin("/sourceRevision", NATIVE_SOURCE), pin("/derivedRevision", "4b0870f")]),
        file("assets/native-inspection-index.js"),
      ],
    },
    {
      id: "inspection-v1",
      status: "pinned",
      disposition: "retained_unchanged",
      allowed: ["07df306", INSPECTION_DERIVED_FRAMES],
      files: [
        file("inspection/manifest.json", [pin("/source_revision", "c3c45bc"), pin("/asset_revision", "29b90be")]),
        file("inspection/data.js"),
        file("inspection/recorded_checks.json", [pin("/source_revision", "c3c45bc")]),
        file("inspection/recorded_checks_data.js"),
      ],
    },
  ],
  pages: {
    "index.html": {
      notices: ["current-index", "historical-views", "gated-access", "historical-photographs", "historical-real-time"],
      stripToFreezeBase: false,
    },
    "drawings.html": { notices: ["historical-source", "gated-access"], stripToFreezeBase: true },
    "drawing-process.html": { notices: ["historical-source", "gated-access"], stripToFreezeBase: true },
    "photograph-clarifications.html": { notices: ["historical-source", "gated-access"], stripToFreezeBase: true },
    "real-time-recordings.html": { notices: ["historical-source", "gated-access"], stripToFreezeBase: true },
    "real-time-viewing.html": { notices: ["historical-source", "gated-access"], stripToFreezeBase: true },
    "inspection/index.html": { notices: ["pinned-snapshot", "gated-access"], stripToFreezeBase: true },
    "inspection/native.html": { notices: ["historical-source", "historical-derived", "gated-access"], stripToFreezeBase: true },
    "google64f28502e33b1552.html": { notices: [], stripToFreezeBase: false, exempt: "site-verification" },
  },
});

const plain = (value) => JSON.parse(JSON.stringify(value));

// A full 40-hex revision is returned unchanged. A prefix (7-39 lowercase hex
// digits) must match exactly one of the candidate revisions.
export function resolveRevision(value, candidates, context) {
  if (typeof value === "string" && /^[0-9a-f]{40}$/.test(value)) return value;
  if (typeof value !== "string" || !/^[0-9a-f]{7,39}$/.test(value)) {
    throw new Error(`${JSON.stringify(value)} in ${context} is not a revision or a revision prefix`);
  }
  const matches = [...new Set(candidates)].filter((candidate) => candidate.startsWith(value)).sort();
  if (matches.length === 0) throw new Error(`Revision prefix ${value} in ${context} matches no Hugging Face revision in its files`);
  if (matches.length > 1) throw new Error(`Revision prefix ${value} in ${context} is ambiguous: ${matches.join(", ")}`);
  return matches[0];
}

function readProjectionFile(root, path, fs, id) {
  const absolute = join(root, path);
  if (!fs.existsSync(absolute)) throw new Error(`Projection ${id} file ${path} is missing`);
  return fs.readFileSync(absolute);
}

function buildProjection(root, definition, fs) {
  const { id } = definition;
  const contents = definition.files.map((entry) => [entry, readProjectionFile(root, entry.path, fs, id)]);
  const candidates = [...new Set(contents.flatMap(([, bytes]) => scanHfRevisions(bytes.toString("utf8"))))].sort();
  const resolveIn = (value) => resolveRevision(value, candidates, `projection ${id}`);

  const files = contents.map(([entry, bytes]) => {
    const pointers = (entry.pointers ?? []).map(({ pointer, revision }) => ({ pointer, revision: resolveIn(revision) }));
    if (entry.mutable === true) {
      return { path: entry.path, sha256: null, bytes: null, mutable: true, pointers, urlRevisions: null };
    }
    return {
      path: entry.path,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
      pointers,
      urlRevisions: scanHfRevisions(bytes.toString("utf8")),
    };
  });
  const allowedRevisions = [...new Set([
    ...files.flatMap((entry) => entry.pointers.map((pointer) => pointer.revision)),
    ...(definition.allowed ?? []).map(resolveIn),
  ])].sort();

  const projection = { id, status: definition.status, events: [...(definition.events ?? [])], disposition: definition.disposition };
  if (definition.status === "historical") projection.prunedCollections = [...definition.prunedCollections];
  projection.allowedRevisions = allowedRevisions;
  projection.files = files;
  return projection;
}

export function buildRegistry(root = ROOT, definitions = DEFINITIONS, { fs = nodeFs } = {}) {
  return {
    schemaVersion: definitions.schemaVersion,
    contract: definitions.contract,
    sourceRepository: definitions.sourceRepository,
    derivedRepository: definitions.derivedRepository,
    current: plain(definitions.current),
    events: plain(definitions.events),
    freeze: plain(definitions.freeze),
    projections: definitions.projections.map((definition) => buildProjection(root, definition, fs)),
    pages: plain(definitions.pages),
  };
}

export function serializeRegistry(registry) {
  return JSON.stringify(registry, null, 2) + "\n";
}

export const REGISTRY_DRIFT_MESSAGE = `${REGISTRY_PATH} differs from the registry built from DEFINITIONS; ` +
  "review the change, then run node tools/build-projection-registry.mjs --write";

// The committed registry must be exactly a fresh build from DEFINITIONS, so an
// edit to data/projections.json alone cannot move a pin, widen allowedRevisions
// or switch the freeze off for a path. Validators call this after
// validateRegistry, which reports file-level differences more precisely.
export function assertRegistryMatchesDefinitions(root = ROOT, { fs = nodeFs, definitions = DEFINITIONS } = {}) {
  const path = join(root, REGISTRY_PATH);
  if (!fs.existsSync(path)) throw new Error(`${REGISTRY_PATH} is missing; run node tools/build-projection-registry.mjs --write`);
  const committed = fs.readFileSync(path, "utf8");
  if (committed !== serializeRegistry(buildRegistry(root, definitions, { fs }))) throw new Error(REGISTRY_DRIFT_MESSAGE);
}

export function main(argv = process.argv.slice(2), {
  root = ROOT,
  fs = nodeFs,
  git,
  log = console.log,
  error = console.error,
} = {}) {
  const mode = argv.length === 1 && (argv[0] === "--write" || argv[0] === "--check") ? argv[0] : null;
  if (!mode) {
    error(USAGE);
    return 1;
  }
  const options = git ? { fs, git } : { fs };
  try {
    if (mode === "--write") {
      const registry = buildRegistry(root, DEFINITIONS, { fs });
      const result = validateRegistry(root, registry, options);
      fs.writeFileSync(join(root, REGISTRY_PATH), serializeRegistry(registry));
      log(`WROTE ${REGISTRY_PATH}: ${result.projections} projections, ${result.frozenPaths} frozen paths`);
      return 0;
    }
    const committed = loadRegistry(root, { fs });
    const result = validateRegistry(root, committed, options);
    assertRegistryMatchesDefinitions(root, { fs });
    log(`CHECK PASS: projection registry matches ${result.projections} projections and the freeze base`);
    return 0;
  } catch (failure) {
    error(failure.message);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
