import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const moduleUrl = new URL("../tools/record-index.mjs", import.meta.url).href;
const syncRecords = fileURLToPath(new URL("../tools/sync-records.mjs", import.meta.url));
const FROZEN_MESSAGE =
  "data/records.json is the frozen historical layer (c8a93d435ebd3e32f6041611102df59e09c84942); " +
  "build the current layer with tools/build-current-index.mjs";
const revision = "0123456789abcdef0123456789abcdef01234567";
const resolvePrefix = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${revision}/`;

// Every child process gets a fetch that fails loudly, so these tests never reach the network.
const NETWORK_BLOCKED = "RECORD_INDEX_TEST_NETWORK_BLOCKED";
const blockFetch = `data:text/javascript,${encodeURIComponent(
  `globalThis.fetch = async (url) => { throw new Error(${JSON.stringify(NETWORK_BLOCKED)} + " " + url); };`,
)}`;

const load = () => import(moduleUrl);

const row = {
  is_canonical: "true",
  collection_tier: "standard",
  file_name: "Standard_Time_Lapses/2026-10/Rec01 & detail #2.mp4",
  record_id: "tla-00000000000000a1",
  work_id: "tlaw-00000000000000b1",
  date: "2026-10-20",
  time: "",
  tool: "pen",
  medium: "ink",
  support: "paper",
  dimensions: "21 x 29.7 cm",
  duration_seconds: "12.5",
  orientation: "portrait",
  acquisition_protocol_version: "standard-2026-08-27",
  hub_xet_hash: "c".repeat(64),
  size_bytes: "1048576",
  notes: "unprojected column",
  recording_mode: "time_lapse",
};

function temporaryDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), "tla-record-index-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function runSync(args) {
  return spawnSync(process.execPath, ["--import", blockFetch, syncRecords, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 5000,
  });
}

test("assertWritableOutput refuses the frozen historical index and its sequence projection", async (t) => {
  const { assertWritableOutput } = await load();
  for (const path of ["data/records.json", "data/sequence-insertions.json"]) {
    assert.throws(() => assertWritableOutput(join(root, path), root), { message: FROZEN_MESSAGE }, path);
    assert.throws(() => assertWritableOutput(join(root, "data", "..", path), root), { message: FROZEN_MESSAGE });
    assert.throws(() => assertWritableOutput(relative(process.cwd(), join(root, path)), root), { message: FROZEN_MESSAGE });
    assert.throws(() => assertWritableOutput(join(root, path)), { message: FROZEN_MESSAGE }, "the default root is this repository");
  }

  const syntheticRoot = temporaryDirectory(t);
  assert.throws(() => assertWritableOutput(join(syntheticRoot, "data", "records.json"), syntheticRoot), { message: FROZEN_MESSAGE });
  assert.throws(() => assertWritableOutput(join(syntheticRoot, "data", "sequence-insertions.json"), syntheticRoot), { message: FROZEN_MESSAGE });
});

test("assertWritableOutput follows symbolic links and hard links to the frozen outputs", async (t) => {
  const { assertWritableOutput } = await load();
  const directory = temporaryDirectory(t);
  const refused = (path, label) => assert.throws(() => assertWritableOutput(path, root), { message: FROZEN_MESSAGE }, label);
  for (const frozen of ["data/records.json", "data/sequence-insertions.json"]) {
    const name = frozen.split("/")[1];
    // A symbolic link to the file, absolute and relative.
    symlinkSync(join(root, frozen), join(directory, `absolute-${name}`));
    refused(join(directory, `absolute-${name}`), `absolute link to ${frozen}`);
    symlinkSync(relative(directory, join(root, frozen)), join(directory, `relative-${name}`));
    refused(join(directory, `relative-${name}`), `relative link to ${frozen}`);
    // A chain of links.
    symlinkSync(join(directory, `absolute-${name}`), join(directory, `chain-${name}`));
    refused(join(directory, `chain-${name}`), `link chain to ${frozen}`);
  }
  // A symbolic link to the data directory, or to the repository itself.
  symlinkSync(join(root, "data"), join(directory, "datadir"));
  refused(join(directory, "datadir", "records.json"), "linked data directory");
  refused(join(directory, "datadir", "sequence-insertions.json"), "linked data directory");
  refused(`${join(directory, "datadir", "current")}/../records.json`, "'..' after a linked directory");
  symlinkSync(root, join(directory, "repository"));
  refused(join(directory, "repository", "data", "records.json"), "linked repository");
  // '..' is applied after following a link, as the kernel does: datadir/current/..
  // is data/, not the temporary directory.
  symlinkSync(join(root, "data", "current"), join(directory, "currentdir"));
  refused(`${join(directory, "currentdir")}/../records.json`, "'..' out of a linked subdirectory");
  // A hard link is the same file.
  try {
    linkSync(join(root, "data/records.json"), join(directory, "hardlink.json"));
  } catch (error) {
    if (!["EXDEV", "EPERM", "ENOTSUP"].includes(error.code)) throw error;
  }
  if (existsSync(join(directory, "hardlink.json"))) refused(join(directory, "hardlink.json"), "hard link");

  // A dangling link into a synthetic root whose frozen output does not exist yet.
  const syntheticRoot = temporaryDirectory(t);
  mkdirSync(join(syntheticRoot, "data"));
  symlinkSync(join(syntheticRoot, "data", "records.json"), join(directory, "dangling.json"));
  assert.throws(() => assertWritableOutput(join(directory, "dangling.json"), syntheticRoot), { message: FROZEN_MESSAGE });
  symlinkSync("records.json", join(syntheticRoot, "data", "relative-dangling.json"));
  symlinkSync(join(syntheticRoot, "data", "relative-dangling.json"), join(directory, "via-relative.json"));
  assert.throws(() => assertWritableOutput(join(directory, "via-relative.json"), syntheticRoot), { message: FROZEN_MESSAGE });

  // Links to other files stay writable, and a link loop is refused.
  symlinkSync(join(directory, "elsewhere.json"), join(directory, "other.json"));
  assert.doesNotThrow(() => assertWritableOutput(join(directory, "other.json"), root));
  assert.doesNotThrow(() => assertWritableOutput(join(directory, "datadir", "current", "records.json"), root));
  symlinkSync(join(directory, "loop-b"), join(directory, "loop-a"));
  symlinkSync(join(directory, "loop-a"), join(directory, "loop-b"));
  assert.throws(() => assertWritableOutput(join(directory, "loop-a"), root), /symbolic link/i);
  assert.equal(readFileSync(join(root, "data/records.json")).length, 1420733, "the guard never writes");
});

test("assertWritableOutput accepts temporary and current-layer paths", async (t) => {
  const { assertWritableOutput } = await load();
  const directory = temporaryDirectory(t);
  assert.doesNotThrow(() => assertWritableOutput(join(directory, "records.json"), root));
  assert.doesNotThrow(() => assertWritableOutput(join(directory, "sequence-insertions.json"), root));
  assert.doesNotThrow(() => assertWritableOutput(join(directory, "data", "records.json"), root));
  assert.doesNotThrow(() => assertWritableOutput(join(root, "data", "current", "records.json"), root));
  assert.equal(existsSync(join(directory, "records.json")), false, "the guard never writes");
});

test("pinnedVideoUrl pins the revision and encodes each path segment", async () => {
  const { pinnedVideoUrl, REPOSITORY, COLLECTION } = await load();
  assert.equal(REPOSITORY, "maxwellinked/time-lapse-artifacts");
  assert.equal(COLLECTION, "Standard_Time_Lapses");
  assert.equal(
    pinnedVideoUrl(revision, "Standard_Time_Lapses/2026-10/Rec01 & detail #2.mp4"),
    `${resolvePrefix}Standard_Time_Lapses/2026-10/Rec01%20%26%20detail%20%232.mp4`,
  );
});

test("isCanonicalStandardRow keeps the canonical Standard MP4 filter", async () => {
  const { isCanonicalStandardRow } = await load();
  assert.equal(isCanonicalStandardRow(row), true);
  assert.equal(isCanonicalStandardRow({ ...row, is_canonical: "TRUE" }), true);
  assert.equal(isCanonicalStandardRow({ ...row, file_name: "Standard_Time_Lapses/Rec01.MP4" }), true);
  assert.equal(isCanonicalStandardRow({ ...row, is_canonical: "false" }), false);
  assert.equal(isCanonicalStandardRow({ ...row, is_canonical: "" }), false);
  assert.equal(isCanonicalStandardRow({ ...row, collection_tier: "pre_standard" }), false);
  assert.equal(isCanonicalStandardRow({ ...row, file_name: "Real_Time/Rec01.mp4" }), false);
  assert.equal(isCanonicalStandardRow({ ...row, file_name: "Standard_Time_Lapses/Rec01.mov" }), false);
});

test("mapMetadataRow returns exactly the 16 browser fields for one metadata row", async () => {
  const { mapMetadataRow } = await load();
  const record = mapMetadataRow(row, 3, revision);
  const url = `${resolvePrefix}Standard_Time_Lapses/2026-10/Rec01%20%26%20detail%20%232.mp4`;
  assert.deepEqual(Object.keys(record), [
    "recordId", "rowIndex", "videoUrl", "sourceUrl", "filename", "date", "time", "tool", "medium",
    "support", "dimensions", "durationSeconds", "orientation", "recordingMode", "captureType", "integrityReference",
  ]);
  assert.deepEqual(record, {
    recordId: "tla-00000000000000a1",
    rowIndex: 3,
    videoUrl: url,
    sourceUrl: url,
    filename: "Rec01 & detail #2.mp4",
    date: "2026-10-20",
    time: null,
    tool: "pen",
    medium: "ink",
    support: "paper",
    dimensions: "21 x 29.7 cm",
    durationSeconds: 12.5,
    orientation: "portrait",
    recordingMode: "time_lapse",
    captureType: "standard-2026-08-27",
    integrityReference: "c".repeat(64),
  });
  assert.equal(typeof record.durationSeconds, "number");
  assert.equal(record.videoUrl, record.sourceUrl);
  assert.equal(mapMetadataRow({ ...row, time: "09:05" }, 0, revision).time, "09:05");
});

test("mapMetadataRow keeps the legacy no-mode default and its row-numbered refusals", async () => {
  const { mapMetadataRow } = await load();
  const { recording_mode: _omitted, ...legacy } = row;
  assert.equal(mapMetadataRow(legacy, 0, revision).recordingMode, "time_lapse");
  assert.throws(() => mapMetadataRow({ ...row, recording_mode: "real_time" }, 3, revision),
    { message: "Canonical row 5 has an invalid recording_mode" });
  assert.throws(() => mapMetadataRow({ ...row, recording_mode: "" }, 3, revision),
    { message: "Canonical row 5 has an invalid recording_mode" });
  assert.throws(() => mapMetadataRow({ ...row, tool: "" }, 3, revision),
    { message: "Canonical row 5 lacks tool" });
  assert.throws(() => mapMetadataRow({ ...row, duration_seconds: "0" }, 3, revision),
    { message: "Canonical row 5 has an invalid duration" });
  assert.throws(() => mapMetadataRow({ ...row, record_id: "tla-XYZ" }, 3, revision),
    { message: "Canonical row 5 has an invalid record_id" });
  assert.throws(() => mapMetadataRow({ ...row, hub_xet_hash: "C".repeat(64) }, 3, revision),
    { message: "Canonical row 5 has an invalid hub_xet_hash" });
});

test("compareNewestFirst sorts newest first, stably, with a null time read as 00:00", async () => {
  const { compareNewestFirst } = await load();
  const records = [
    { recordId: "a", date: "2026-10-20", time: "11:30" },
    { recordId: "b", date: "2026-10-24", time: null },
    { recordId: "c", date: "2026-10-24", time: "00:00" },
    { recordId: "d", date: "2026-10-24", time: "00:01" },
    { recordId: "e", date: "2026-10-20", time: "11:30" },
    { recordId: "f", date: "2026-10-24", time: null },
  ];
  assert.equal(compareNewestFirst(records[1], records[2]), 0, "null time equals 00:00");
  assert.ok(compareNewestFirst(records[3], records[1]) < 0, "00:01 is newer than a null time");
  assert.ok(compareNewestFirst(records[0], records[1]) > 0, "the older date sorts later");
  assert.deepEqual([...records].sort(compareNewestFirst).map(({ recordId }) => recordId), ["d", "b", "c", "f", "a", "e"]);
});

test("assertUniqueRecords refuses empty or duplicate record identities, paths and content", async () => {
  const { assertUniqueRecords } = await load();
  const message = "Canonical records must have unique IDs, paths, and content identities";
  const one = { recordId: "tla-0000000000000001", sourceUrl: `${resolvePrefix}one.mp4`, integrityReference: "a".repeat(64) };
  const two = { recordId: "tla-0000000000000002", sourceUrl: `${resolvePrefix}two.mp4`, integrityReference: "b".repeat(64) };
  assert.doesNotThrow(() => assertUniqueRecords([one, two]));
  assert.throws(() => assertUniqueRecords([]), { message });
  assert.throws(() => assertUniqueRecords([one, { ...two, recordId: one.recordId }]), { message });
  assert.throws(() => assertUniqueRecords([one, { ...two, sourceUrl: one.sourceUrl }]), { message });
  assert.throws(() => assertUniqueRecords([one, { ...two, integrityReference: one.integrityReference }]), { message });
});

test("record-index.mjs holds no clock-derived values", () => {
  const source = readFileSync(new URL("../tools/record-index.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\bDate\b/);
  assert.doesNotMatch(source, /Math\.random|performance\.now|process\.hrtime/);
});

test("sync-records without --output stops on the frozen layer before any network request", () => {
  const before = sha256(join(root, "data", "records.json"));
  const result = runSync(["--revision", "1111111111111111111111111111111111111111"]);
  assert.equal(result.error, undefined, result.error?.message);
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(FROZEN_MESSAGE), result.stderr);
  assert.ok(!result.stderr.includes(NETWORK_BLOCKED), `a network request was attempted:\n${result.stderr}`);
  assert.equal(sha256(join(root, "data", "records.json")), before);
});

test("sync-records refuses a frozen output given explicitly, also without --revision", () => {
  for (const args of [
    ["--revision", "1111111111111111111111111111111111111111", "--output", "data/records.json"],
    ["--output", join(root, "data", "records.json")],
    [],
  ]) {
    const result = runSync(args);
    assert.notEqual(result.status, 0, args.join(" "));
    assert.ok(result.stderr.includes(FROZEN_MESSAGE), result.stderr);
    assert.ok(!result.stderr.includes(NETWORK_BLOCKED), `a network request was attempted:\n${result.stderr}`);
  }
});

test("sync-records refuses a frozen sequence output before any network request", (t) => {
  const directory = temporaryDirectory(t);
  const output = join(directory, "records.json");
  const before = sha256(join(root, "data", "sequence-insertions.json"));
  const result = runSync([
    "--revision", "1111111111111111111111111111111111111111",
    "--output", output,
    "--sequence-output", join(root, "data", "sequence-insertions.json"),
  ]);
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(FROZEN_MESSAGE), result.stderr);
  assert.ok(!result.stderr.includes(NETWORK_BLOCKED), `a network request was attempted:\n${result.stderr}`);
  assert.equal(existsSync(output), false);
  assert.equal(sha256(join(root, "data", "sequence-insertions.json")), before);
});

test("sync-sequence-insertions refuses the frozen sequence projection before any source read", () => {
  const syncSequences = fileURLToPath(new URL("../tools/sync-sequence-insertions.mjs", import.meta.url));
  const target = join(root, "data", "sequence-insertions.json");
  const before = sha256(target);
  for (const args of [[], ["--output", target]]) {
    const result = spawnSync(process.execPath, ["--import", blockFetch, syncSequences, ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: 5000,
    });
    assert.notEqual(result.status, 0, args.join(" "));
    assert.ok(result.stderr.includes(FROZEN_MESSAGE), result.stderr);
    assert.ok(!result.stderr.includes(NETWORK_BLOCKED), `a network request was attempted:\n${result.stderr}`);
  }
  assert.equal(sha256(target), before);
});
