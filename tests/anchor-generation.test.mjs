import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import { isCompletePreview } from "../tools/preview-media.mjs";

const exec = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const putJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`);

// Run the actual generators in isolated filesystem fixtures. Encoder doubles
// return committed WebPs so these orchestration/failure tests need no native
// dependencies or network; they do not test FFmpeg or Sharp's encoding quality.
async function fixture(t, kind) {
  const root = await mkdtemp(join(tmpdir(), "tla-anchor-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const output = join(root, `assets/${kind}-anchors`);
  for (const path of ["tools", "data", "previews", "reference-previews", `assets/${kind}-anchors`]) {
    await mkdir(join(root, path), { recursive: true });
  }
  const copy = async (path) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await copyFile(join(repository, path), join(root, path));
  };
  const script = `tools/generate-${kind}-anchors.mjs`;
  await copy(script);
  await copy(`assets/${kind}-anchors/manifest.json`);
  const manifest = await json(join(output, "manifest.json"));
  let ids;
  if (kind === "record") {
    const records = await json(join(repository, "data/records.json"));
    // These cache fixtures use ordinary previews. The short-preview test runs the real decoder separately.
    records.records = records.records.filter(({ durationSeconds }) => durationSeconds >= 0.5).slice(0, 3);
    ids = records.records.map(({ recordId }) => recordId);
    await putJson(join(root, "data/records.json"), records);
    const previews = await json(join(repository, "previews/manifest.json"));
    previews.records = ids.length;
    previews.recordIdentities = Object.fromEntries(ids.map((id) => [id, previews.recordIdentities[id]]));
    await putJson(join(root, "previews/manifest.json"), previews);
    manifest.records = Object.fromEntries([...ids].sort().map((id) => [id, manifest.records[id]]));
    await putJson(join(output, "manifest.json"), manifest);
    for (const id of ids) await copy(`previews/${id}.mp4`);
    const encoder = join(root, "ffmpeg-test.cjs");
    await writeFile(encoder, `#!${process.execPath}\n
const fs = require('node:fs');
if (process.argv.includes('-version')) console.log(process.env.TEST_FFMPEG_VERSION || ${JSON.stringify(manifest.processing.ffmpegVersion)});
else {
  if (process.env.TEST_NO_ENCODING === '1') throw new Error('Unexpected encoding of unchanged bytes');
  process.stdin.resume();
  process.stdin.on('end', () => process.stdout.write(fs.readFileSync(${JSON.stringify(join(repository, `assets/record-anchors/${ids[0]}.webp`))})));
}
`);
    await chmod(encoder, 0o755);
  } else {
    ids = Object.keys(manifest.images);
    for (const path of ["assets/reference-policy.js", "assets/reference-preview-paths.js", "data/physical-references.json", "reference-previews/manifest.json"]) await copy(path);
    const previews = await json(join(root, "reference-previews/manifest.json"));
    const first = previews.images[ids[0]];
    for (const id of ids) {
      if (previews.images[id]) await copy(previews.images[id].assetPath ?? `reference-previews/${id}.jpg`);
      else {
        // Supply a third verified display-preview fixture, avoiding any download
        // of the small public original that is deliberately not stored in Git.
        previews.images[id] = { ...first, sourceUrl: manifest.images[id].sourceUrl };
        delete previews.images[id].assetPath;
        await copyFile(join(root, `reference-previews/${ids[0]}.jpg`), join(root, `reference-previews/${id}.jpg`));
      }
    }
    await putJson(join(root, "reference-previews/manifest.json"), previews);
    await mkdir(join(root, "node_modules/sharp"), { recursive: true });
    await writeFile(join(root, "node_modules/sharp/index.js"), `
const fs = require('node:fs');
function sharp() {
  const pipeline = {
    autoOrient() { return this; }, resize() { return this; }, withIccProfile() { return this; }, webp() { return this; },
    async toBuffer() {
      if (process.env.TEST_NO_ENCODING === '1') throw new Error('Unexpected encoding of unchanged bytes');
      return { data: fs.readFileSync(${JSON.stringify(join(repository, `assets/visual-anchors/${ids[0]}.webp`))}),
        info: ${JSON.stringify({ width: manifest.images[ids[0]].width, height: manifest.images[ids[0]].height })} };
    },
  };
  return pipeline;
}
sharp.versions = { sharp: '0.35.5', vips: '8.18.7' };
sharp.concurrency = () => {};
module.exports = sharp;
`);
  }
  for (const id of ids) await copy(`assets/${kind}-anchors/${id}.webp`);
  // Failure injection remains in the test subprocess, with no production flags.
  const hook = join(root, "failures.mjs");
  await writeFile(hook, `
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const write = fs.writeFile, rename = fs.rename;
let held = false;
fs.writeFile = async (path, ...args) => {
  if (process.env.TEST_FAIL_MANIFEST === '1' && String(path).endsWith('/manifest.json')) throw new Error('Injected manifest write failure');
  const result = await write(path, ...args);
  if (process.env.TEST_INTERRUPT === '1' && String(path).includes('.webp') && !held) {
    held = true;
    process.stdout.write('STAGED_IMAGE_READY\\n');
    await new Promise(() => setInterval(() => {}, 1000));
  }
  return result;
};
fs.rename = async (from, to) => {
  if (process.env.TEST_FAIL_PUBLISH === '1' && String(from).includes('-anchors-stage-') && String(to) === ${JSON.stringify(output)}) {
    throw new Error('Injected directory promotion failure');
  }
  return rename(from, to);
};
syncBuiltinESMExports();
`);
  const args = ["--import", pathToFileURL(hook).href, join(root, script)];
  if (kind === "record") args.push("--ffmpeg", join(root, "ffmpeg-test.cjs"));
  const env = (extra) => ({ ...process.env, VISUAL_ANCHOR_SOURCE_DIRECTORY: "", ...extra });
  const run = async (extra = {}) => JSON.parse((await exec(process.execPath, args, { env: env(extra), timeout: 15000 })).stdout);
  const snapshot = async (path = output) => Object.fromEntries(await Promise.all((await readdir(path)).sort()
    .map(async (name) => [name, hash(await readFile(join(path, name)))])));
  const clean = async () => assert.deepEqual((await readdir(join(root, "assets"))).filter((name) => name.startsWith(`.${kind}-anchors-`)), []);
  const forceRegeneration = async () => {
    const current = await json(join(output, "manifest.json"));
    current.processing = { ...current.processing, previousSettings: true };
    await putJson(join(output, "manifest.json"), current);
  };
  const interrupt = async () => {
    const child = spawn(process.execPath, args, { env: env({ TEST_INTERRUPT: "1" }), stdio: ["ignore", "pipe", "pipe"] });
    t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); });
    let stdout = "", stderr = "";
    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`No staged image: ${stderr}`)); }, 10000);
      child.stdout.on("data", (bytes) => {
        stdout += bytes;
        if (stdout.includes("STAGED_IMAGE_READY")) child.kill("SIGTERM");
      });
      child.stderr.on("data", (bytes) => { stderr += bytes; });
      child.on("error", reject);
      child.on("close", (code, signal) => {
        clearTimeout(deadline);
        if (signal === "SIGTERM" && stdout.includes("STAGED_IMAGE_READY")) resolve();
        else reject(new Error(`Unexpected exit ${code}/${signal}: ${stderr}`));
      });
    });
  };
  return { root, output, ids, run, snapshot, clean, forceRegeneration, interrupt };
}

for (const kind of ["record", "visual"]) {
  test(`${kind} images: complete regeneration, hash binding and byte-identical cache reuse`, async (t) => {
    const f = await fixture(t, kind);
    const sourcePath = kind === "record" ? "previews" : "reference-previews";
    const inputs = await f.snapshot(join(f.root, sourcePath));
    await rm(f.output, { recursive: true });
    assert.equal((await f.run()).generated, 3);
    const manifest = await json(join(f.output, "manifest.json"));
    const entries = manifest.records ?? manifest.images;
    assert.deepEqual(Object.keys(entries).sort(), [...f.ids].sort());
    for (const [id, entry] of Object.entries(entries)) {
      const bytes = await readFile(join(f.output, `${id}.webp`));
      assert.equal(hash(bytes), entry.sha256);
      assert.equal(bytes.length, entry.sizeBytes);
      assert.equal(hash(await readFile(join(f.root, entry.sourcePath))), entry.sourceSha256);
    }
    const before = await f.snapshot();
    assert.equal((await f.run({ TEST_NO_ENCODING: "1" })).reused, 3);
    assert.deepEqual(await f.snapshot(), before);
    assert.deepEqual(await f.snapshot(join(f.root, sourcePath)), inputs);
    await f.clean();
  });

  test(`${kind} images: missing input preserves the complete published set`, async (t) => {
    const f = await fixture(t, kind);
    await f.forceRegeneration();
    if (kind === "visual") {
      // Reproduce the review's exact late failure: two display JPEGs exist,
      // but the third small published original was not supplied locally.
      const path = join(f.root, "reference-previews/manifest.json"), previews = await json(path);
      delete previews.images[f.ids[2]];
      await putJson(path, previews);
    } else await rm(join(f.root, `previews/${f.ids[2]}.mp4`));
    const before = await f.snapshot();
    await assert.rejects(f.run(), kind === "visual" ? /VISUAL_ANCHOR_SOURCE_DIRECTORY/ : /ENOENT/);
    assert.deepEqual(await f.snapshot(), before);
    await f.clean();
  });

  test(`${kind} images: failed manifest write and failed promotion roll back completely`, async (t) => {
    const f = await fixture(t, kind);
    await f.forceRegeneration();
    const before = await f.snapshot();
    for (const flag of ["TEST_FAIL_MANIFEST", "TEST_FAIL_PUBLISH"]) {
      await assert.rejects(f.run({ [flag]: "1" }), /Injected/);
      assert.deepEqual(await f.snapshot(), before);
      await f.clean();
    }
  });

  test(`${kind} images: interrupted staged build preserves published bytes and can be retried`, async (t) => {
    const f = await fixture(t, kind);
    await f.forceRegeneration();
    const before = await f.snapshot();
    await f.interrupt();
    assert.deepEqual(await f.snapshot(), before);
    assert.equal((await f.run()).generated, 3);
    assert.equal(Object.keys(await f.snapshot()).length, 4);
    // SIGTERM can leave an isolated staging directory; it is never published
    // or consumed by the next build and fixture teardown removes it.
  });
}

test("visual images: revision-only source pins reuse exact bytes while other bindings still fail closed", async (t) => {
  const f = await fixture(t, "visual");
  const previewPath = join(f.root, "reference-previews/manifest.json"), previews = await json(previewPath);
  await f.run();
  const before = await f.snapshot();
  const lookupPath = join(f.root, "data/physical-references.json"), lookup = await json(lookupPath);
  const oldRevision = lookup.sourceRevision, revision = "0".repeat(40);
  lookup.sourceRevision = revision;
  for (const entry of Object.values(lookup.records)) {
    for (const image of [entry.mainImage, ...entry.additionalReferences].filter(Boolean)) {
      image.fullResolutionUrl = image.fullResolutionUrl.replace(`/resolve/${oldRevision}/`, `/resolve/${revision}/`);
    }
  }
  previews.sourceRevision = revision;
  for (const image of Object.values(previews.images)) {
    image.sourceUrl = image.sourceUrl.replace(`/resolve/${oldRevision}/`, `/resolve/${revision}/`);
  }
  await putJson(lookupPath, lookup); await putJson(previewPath, previews);
  assert.equal((await f.run({ TEST_NO_ENCODING: "1" })).reused, 3);
  for (const id of f.ids) assert.equal((await f.snapshot())[`${id}.webp`], before[`${id}.webp`]);
  const manifestPath = join(f.output, "manifest.json"), current = await json(manifestPath);
  assert.equal(current.sourceRevision, revision);
  assert.ok(Object.values(current.images).every((image) => image.sourceUrl.includes(`/resolve/${revision}/`)));
  for (const change of [
    (value) => { value.images[f.ids[0]].sourceSha256 = "0".repeat(64); },
    (value) => { value.images[f.ids[0]].workId = "tlaw-0000000000000000"; },
    (value) => { value.images[f.ids[0]].sourceSize = 1; },
    (value) => { value.images[f.ids[0]].width = 49; },
    (value) => { value.images[f.ids[0]].sourceUrl = value.images[f.ids[0]].sourceUrl.replace(/[^/]+$/, "another-file.jpg"); },
    (value) => { value.processing.previousSettings = true; },
  ]) {
    const changed = structuredClone(current); change(changed); await putJson(manifestPath, changed);
    await assert.rejects(f.run({ TEST_NO_ENCODING: "1" }), /Unexpected encoding/);
  }
  await putJson(manifestPath, current);
  const inputPath = join(f.root, current.images[f.ids[0]].sourcePath);
  const changedInput = Buffer.concat([await readFile(inputPath), Buffer.from([0])]);
  await writeFile(inputPath, changedInput);
  previews.images[f.ids[0]].sha256 = hash(changedInput);
  previews.images[f.ids[0]].sizeBytes = changedInput.length;
  await putJson(previewPath, previews);
  await assert.rejects(f.run({ TEST_NO_ENCODING: "1" }), /Unexpected encoding/);
  await f.clean();
});

test("recording refresh: new revision/count reuses unchanged images and stages both asset sets", async (t) => {
  const f = await fixture(t, "record");
  const workflow = await readFile(join(repository, ".github/workflows/generate-previews.yml"), "utf8");
  const motion = workflow.indexOf("run: node tools/generate-previews.mjs --concurrency 6");
  const anchors = workflow.indexOf("run: node tools/generate-record-anchors.mjs");
  const validation = workflow.indexOf("run: REQUIRE_PREVIEWS=1 node tools/validate.mjs");
  assert.ok(motion >= 0 && anchors > motion && validation > anchors, "generate both packs before strict validation");
  assert.match(workflow, /- tools\/generate-record-anchors\.mjs/);
  const publisher = await readFile(join(repository, "tools/publish-previews.sh"), "utf8");
  const stageCommand = publisher.match(/^(git add -- previews[^\n]*)$/m)?.[1];
  assert.ok(stageCommand?.includes("assets/record-anchors"));
  await exec("git", ["init", "-q", f.root]);
  await exec("git", ["add", "--", "previews", "assets/record-anchors"], { cwd: f.root });
  await exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Fixture"], { cwd: f.root });
  const before = await f.snapshot();
  const indexPath = join(f.root, "data/records.json"), records = await json(indexPath);
  const previewPath = join(f.root, "previews/manifest.json"), previews = await json(previewPath);
  records.sourceRevision = "0".repeat(40);
  await putJson(indexPath, records);
  await assert.rejects(f.run(), /revision or exact record coverage differs/);
  assert.deepEqual(await f.snapshot(), before);
  previews.sourceRevision = records.sourceRevision;
  await putJson(previewPath, previews);
  assert.equal((await f.run({ TEST_NO_ENCODING: "1" })).reused, 3);
  assert.equal((await json(join(f.output, "manifest.json"))).sourceRevision, records.sourceRevision);
  for (const id of f.ids) assert.equal((await f.snapshot())[`${id}.webp`], before[`${id}.webp`]);
  // Add one recording and retire another; retained identities must not encode.
  const newId = "tla-0000000000000000", retired = records.records.pop();
  records.records.push({ ...records.records[0], recordId: newId, integrityReference: "new-content-identity" });
  records.records.push({ ...retired, recordId: "tla-1111111111111111" });
  previews.records = records.records.length;
  previews.recordIdentities = Object.fromEntries(records.records.map((r) => [r.recordId, r.integrityReference]));
  await putJson(indexPath, records);
  await putJson(previewPath, previews);
  await rm(join(f.root, `previews/${retired.recordId}.mp4`));
  for (const id of [newId, "tla-1111111111111111"]) await copyFile(join(f.root, `previews/${f.ids[0]}.mp4`), join(f.root, `previews/${id}.mp4`));
  const result = await f.run();
  assert.equal(result.generated, 2);
  assert.equal(result.reused, 2);
  const current = await json(join(f.output, "manifest.json"));
  assert.deepEqual(Object.keys(current.records).sort(), records.records.map((r) => r.recordId).sort());
  assert.ok(!(await readdir(f.output)).includes(`${retired.recordId}.webp`));
  for (const id of f.ids.slice(0, 2)) assert.equal((await f.snapshot())[`${id}.webp`], before[`${id}.webp`]);
  await exec("bash", ["-c", stageCommand], { cwd: f.root });
  const staged = (await exec("git", ["diff", "--cached", "--name-only"], { cwd: f.root })).stdout.split("\n");
  for (const path of ["previews/manifest.json", "assets/record-anchors/manifest.json", `assets/record-anchors/${newId}.webp`, `assets/record-anchors/${retired.recordId}.webp`]) assert.ok(staged.includes(path), path);
  await f.clean();
});

test("recording cache rejects changed source bytes and changed recording identities", async (t) => {
  const f = await fixture(t, "record");
  await writeFile(join(f.root, `previews/${f.ids[0]}.mp4`), "changed preview bytes");
  const path = join(f.root, "data/records.json"), records = await json(path);
  const previewPath = join(f.root, "previews/manifest.json"), previews = await json(previewPath);
  records.records[1].integrityReference = "changed-content-identity";
  await putJson(path, records);
  await assert.rejects(f.run(), /Preview identity differs/);
  previews.recordIdentities[f.ids[1]] = records.records[1].integrityReference;
  await putJson(previewPath, previews);
  const result = await f.run({ TEST_FFMPEG_VERSION: "ffmpeg version 6.1.1-test" });
  assert.equal(result.generated, 2);
  assert.equal(result.reused, 1);
});

test("recording images: a different encoder preserves all verified bytes and original provenance", async (t) => {
  const f = await fixture(t, "record"), before = await f.snapshot();
  const result = await f.run({ TEST_FFMPEG_VERSION: "ffmpeg version 6.1.1-test", TEST_NO_ENCODING: "1" });
  assert.equal(result.generated, 0);
  assert.equal(result.reused, 3);
  assert.deepEqual(await f.snapshot(), before, "including the original manifest bytes");
});

test("recording images: damage and changed image settings still require regeneration", async (t) => {
  const f = await fixture(t, "record");
  await writeFile(join(f.output, `${f.ids[0]}.webp`), "damaged derivative");
  const result = await f.run({ TEST_FFMPEG_VERSION: "ffmpeg version 6.1.1-test" });
  assert.equal(result.generated, 1);
  assert.equal(result.reused, 2);
  await f.forceRegeneration();
  assert.equal((await f.run()).generated, 3);
});

test("new recording: generate its motion preview and image while preserving older encodes", async (t) => {
  const f = await fixture(t, "record"), before = await f.snapshot();
  const oldManifest = await json(join(f.output, "manifest.json"));
  await copyFile(join(repository, "tools/generate-previews.mjs"), join(f.root, "tools/generate-previews.mjs"));
  await copyFile(join(repository, "tools/preview-media.mjs"), join(f.root, "tools/preview-media.mjs"));
  const bin = join(f.root, "bin"), log = join(f.root, "motion-calls.jsonl");
  await mkdir(bin);
  // Exercise the actual preview cache/orchestration without fetching source video.
  await writeFile(join(bin, "ffmpeg"), `#!${process.execPath}\n
const fs = require('node:fs');
const output = process.argv.at(-1);
if (!output.endsWith('.part.mp4')) throw new Error('Expected a motion preview output');
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n');
fs.copyFileSync(${JSON.stringify(join(f.root, `previews/${f.ids[0]}.mp4`))}, output);
`);
  await chmod(join(bin, "ffmpeg"), 0o755);
  const path = join(f.root, "data/records.json"), index = await json(path);
  const id = "tla-0000000000000000", record = { ...index.records[0], recordId: id, integrityReference: "new-source-identity" };
  index.sourceRevision = "1".repeat(40);
  index.records.push(record);
  await putJson(path, index);
  await exec(process.execPath, [join(f.root, "tools/generate-previews.mjs")], {
    cwd: f.root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, timeout: 15000,
  });
  const calls = (await readFile(log, "utf8")).trim().split("\n").map(JSON.parse);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].at(-1), join(f.root, `previews/${id}.mp4.part.mp4`));
  assert.equal(calls[0][calls[0].indexOf("-i") + 1], record.videoUrl);
  const result = await f.run({ TEST_FFMPEG_VERSION: "ffmpeg version 6.1.1-test" });
  assert.equal(result.generated, 1);
  assert.equal(result.reused, 3);
  const current = await json(join(f.output, "manifest.json"));
  assert.deepEqual(current.processing, oldManifest.processing);
  assert.equal(current.records[id].ffmpegVersion, "ffmpeg version 6.1.1-test");
  assert.equal(current.records[id].sourceIntegrityReference, record.integrityReference);
  assert.equal(current.records[id].sourceSha256, hash(await readFile(join(f.root, `previews/${id}.mp4`))));
  for (const oldId of f.ids) {
    assert.deepEqual(current.records[oldId], oldManifest.records[oldId]);
    assert.equal((await f.snapshot())[`${oldId}.webp`], before[`${oldId}.webp`]);
  }
  const mixedSnapshot = await f.snapshot();
  assert.equal((await f.run({ TEST_FFMPEG_VERSION: "ffmpeg version 7-test", TEST_NO_ENCODING: "1" })).reused, 4);
  assert.deepEqual(await f.snapshot(), mixedSnapshot, "mixed encoder provenance survives the next cache-only run");
});

test("a sub-half-second preview can be smaller than 8 kB when its media validates", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "tla-short-preview-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const valid = join(root, "valid.mp4");
  await exec("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=black:s=270x480:r=12",
    "-frames:v", "2", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", valid,
  ], { timeout: 15_000 });
  const bytes = await readFile(valid);
  assert.ok(bytes.length < 8_000);
  assert.equal(isCompletePreview({ durationSeconds: 1 / 6 }, valid), true);
  assert.equal(isCompletePreview({ durationSeconds: 0.5 }, valid), false);
  const corrupt = join(root, "corrupt.mp4");
  await writeFile(corrupt, bytes.subarray(0, Math.floor(bytes.length / 2)));
  assert.equal(isCompletePreview({ durationSeconds: 1 / 6 }, corrupt), false);
});

test("layered mode: a generated current preview gains an appended anchor; frozen anchors and manifest.json stay unchanged", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "tla-layered-anchor-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const path of ["tools", "data/current", "previews", "assets/record-anchors"]) await mkdir(join(root, path), { recursive: true });
  for (const path of ["tools/generate-record-anchors.mjs", "tools/current-media.mjs"]) await copyFile(join(repository, path), join(root, path));
  const { computePreviewStatus, computeAnchorStatus, validateAnchorStatus, serialize } =
    await import(pathToFileURL(join(repository, "tools/current-media.mjs")).href);
  const realAnchors = await json(join(repository, "assets/record-anchors/manifest.json"));
  const historical = await json(join(repository, "data/records.json"));
  const inheritedId = historical.records.find(({ durationSeconds }) => durationSeconds >= 0.5).recordId;
  const frozenEntry = realAnchors.records[inheritedId];
  const newId = "tla-00000000000000c1", revision = "0123456789abcdef0123456789abcdef01234567";
  const resolveRoot = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${revision}/Standard_Time_Lapses/`;
  const record = (recordId, integrityReference) => ({
    recordId, integrityReference, videoUrl: `${resolveRoot}${recordId}.mp4`, sourceSha256: hash(`source-${recordId}`),
    sizeBytes: 1_000_000, durationSeconds: 12,
  });
  const current = { sourceRevision: revision, records: [record(inheritedId, frozenEntry.sourceIntegrityReference), record(newId, hash("xet-new"))] };
  await putJson(join(root, "data/projections.json"), { schemaVersion: 1 });
  await putJson(join(root, "data/current/records.json"), current);
  const frozenPreviews = {
    schemaVersion: 1, generationVersion: 2, sourceRevision: "f".repeat(40), records: 1, container: "mp4", videoCodec: "h264",
    sampleFractions: [0.82, 0.68, 0.52], maxDurationSeconds: 4, framesPerSecond: 12, longEdgePixels: 480, audio: false,
    preset: "veryfast", crf: 30, pixelFormat: "yuv420p", recordIdentities: { [inheritedId]: frozenEntry.sourceIntegrityReference },
  };
  await putJson(join(root, "previews/manifest.json"), frozenPreviews);
  await putJson(join(root, "assets/record-anchors/manifest.json"), {
    schemaVersion: 1, sourceRevision: "f".repeat(40), processing: realAnchors.processing, records: { [inheritedId]: frozenEntry },
  });
  await copyFile(join(repository, `previews/${inheritedId}.mp4`), join(root, `previews/${inheritedId}.mp4`));
  await copyFile(join(repository, `previews/${inheritedId}.mp4`), join(root, `previews/${newId}.mp4`));
  await copyFile(join(repository, `assets/record-anchors/${inheritedId}.webp`), join(root, `assets/record-anchors/${inheritedId}.webp`));
  const preview = await readFile(join(root, `previews/${newId}.mp4`));
  const frozenManifestBytes = await readFile(join(root, "previews/manifest.json"));
  const frozenAnchorManifestBytes = await readFile(join(root, "assets/record-anchors/manifest.json"));
  const previewStatus = computePreviewStatus({
    current, frozenManifestBytes, previewIsValid: () => true,
    previous: { generated: { [newId]: {
      integrityReference: current.records[1].integrityReference, sourceSha256: current.records[1].sourceSha256,
      sourceSizeBytes: 1_000_000, previewSha256: hash(preview), previewBytes: preview.length, ffmpegVersion: "ffmpeg version 6.1.1-test",
    } } },
  });
  assert.deepEqual(Object.keys(previewStatus.generated), [newId]);
  await writeFile(join(root, "previews/current-manifest.json"), serialize(previewStatus));
  const anchorStatus = computeAnchorStatus({ current, previewStatus, frozenAnchorManifestBytes });
  assert.deepEqual(anchorStatus.pending, [newId]);
  await writeFile(join(root, "assets/record-anchors/current-manifest.json"), serialize(anchorStatus));
  const encoder = join(root, "ffmpeg-test.cjs");
  const encoded = join(repository, `assets/record-anchors/${inheritedId}.webp`);
  await writeFile(encoder, `#!${process.execPath}\n
const fs = require('node:fs');
if (process.argv.includes('-version')) console.log('ffmpeg version 6.1.1-layered-test');
else {
  if (process.env.TEST_NO_ENCODING === '1') throw new Error('Unexpected encoding of unchanged bytes');
  process.stdin.resume();
  process.stdin.on('end', () => process.stdout.write(fs.readFileSync(${JSON.stringify(encoded)})));
}
`);
  await chmod(encoder, 0o755);
  const run = async (extra = {}) => JSON.parse((await exec(process.execPath,
    [join(root, "tools/generate-record-anchors.mjs"), "--ffmpeg", encoder],
    { env: { ...process.env, ...extra }, timeout: 15000 })).stdout.trim().split("\n").at(-1));
  const anchors = join(root, "assets/record-anchors");
  const before = await (async () => Object.fromEntries(await Promise.all((await readdir(anchors)).sort()
    .map(async (name) => [name, hash(await readFile(join(anchors, name)))]))))();

  const result = await run();
  assert.equal(result.mode, "layered");
  assert.equal(result.rendered, 1);
  const webp = await readFile(join(anchors, `${newId}.webp`));
  assert.deepEqual(webp, await readFile(encoded));
  const status = await json(join(anchors, "current-manifest.json"));
  assert.deepEqual(status.pending, []);
  assert.deepEqual(status.inherited, [inheritedId]);
  assert.deepEqual(status.generated, { [newId]: {
    sourcePath: `previews/${newId}.mp4`, sourceIntegrityReference: current.records[1].integrityReference,
    sourceSha256: hash(preview), sha256: hash(webp), sizeBytes: webp.length, width: 48, height: 48,
    ffmpegVersion: "ffmpeg version 6.1.1-layered-test",
  } });
  validateAnchorStatus(status, { current, previewStatus, frozenAnchorManifestBytes });
  assert.equal(hash(await readFile(join(anchors, "manifest.json"))), before["manifest.json"], "manifest.json is never written");
  assert.equal(hash(await readFile(join(anchors, `${inheritedId}.webp`))), before[`${inheritedId}.webp`]);
  assert.deepEqual((await readdir(join(root, "assets"))).sort(), ["record-anchors"], "no staging or backup directory");
  assert.deepEqual((await readdir(anchors)).sort(),
    ["current-manifest.json", "manifest.json", `${inheritedId}.webp`, `${newId}.webp`].sort());

  const settled = await readFile(join(anchors, "current-manifest.json"));
  const again = await run({ TEST_NO_ENCODING: "1" });
  assert.equal(again.rendered, 0);
  assert.deepEqual(await readFile(join(anchors, "current-manifest.json")), settled);

  // The layered directory contract allows current-manifest.json and nothing else new.
  await writeFile(join(anchors, "notes.txt"), "not an anchor");
  await assert.rejects(run(), /contract/);
  assert.deepEqual(await readFile(join(anchors, "current-manifest.json")), settled);
  await rm(join(anchors, "notes.txt"));

  // A regenerated preview makes its anchor stale: only that entry is re-rendered.
  const otherId = historical.records.filter(({ durationSeconds }) => durationSeconds >= 0.5)[1].recordId;
  await copyFile(join(repository, `previews/${otherId}.mp4`), join(root, `previews/${newId}.mp4`));
  const regenerated = await readFile(join(root, `previews/${newId}.mp4`));
  const nextPreviewStatus = structuredClone(previewStatus);
  nextPreviewStatus.generated[newId] = { ...previewStatus.generated[newId], previewSha256: hash(regenerated), previewBytes: regenerated.length };
  await writeFile(join(root, "previews/current-manifest.json"), serialize(nextPreviewStatus));
  const refreshed = await run();
  assert.equal(refreshed.rendered, 1);
  assert.equal(refreshed.stale, 1);
  const refreshedStatus = await json(join(anchors, "current-manifest.json"));
  assert.equal(refreshedStatus.generated[newId].sourceSha256, hash(regenerated));
  validateAnchorStatus(refreshedStatus, { current, previewStatus: nextPreviewStatus, frozenAnchorManifestBytes });
  assert.equal(hash(await readFile(join(anchors, "manifest.json"))), before["manifest.json"]);

  // Any other inconsistency in the anchor status still fails closed.
  const broken = { ...refreshedStatus, inherited: [] };
  await putJson(join(anchors, "current-manifest.json"), broken);
  await assert.rejects(run({ TEST_NO_ENCODING: "1" }), /Anchor status/);
});
