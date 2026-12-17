import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

// Hermetic tests for the layered preview generator and its authenticated,
// redacted Hugging Face download. No network: every request goes to a fake
// fetch, and FFmpeg is a recording double that writes a large-enough preview.
const exec = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const download = () => import(new URL("../tools/hf-download.mjs", import.meta.url).href);
const generator = () => import(new URL("../tools/generate-previews.mjs", import.meta.url).href);
const media = () => import(new URL("../tools/current-media.mjs", import.meta.url).href);

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const putJson = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
const TOKEN = "hf_layeredTestToken0123456789SECRETvalue";
const REVISION = "0123456789abcdef0123456789abcdef01234567";
const FROZEN_REVISION = "fedcba9876543210fedcba9876543210fedcba98";
const RESOLVE = `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${REVISION}/`;
const FFMPEG_VERSION = "ffmpeg version 9.9-layered-test";
const URL_PATTERN = /https?:\/\//;
const ID = {
  inherited: "tla-00000000000000a1",
  historicalOnly: "tla-00000000000000f9",
  pending: ["tla-00000000000000b1", "tla-00000000000000b2", "tla-00000000000000b3", "tla-00000000000000b4"],
};

const sourceBytes = (id) => Buffer.from(`synthetic source bytes for ${id}\n`.repeat(40));
const authorization = (headers = {}) =>
  Object.entries(headers).find(([name]) => name.toLowerCase() === "authorization")?.[1];
const plenty = () => ({ bavail: 2 ** 32, bsize: 4096 });

async function temporaryDirectory(t, prefix) {
  const path = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

async function snapshotTree(root, skip = () => false) {
  const files = {};
  async function walk(directory) {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name);
      const name = relative(root, path);
      if (skip(name)) continue;
      if (entry.isDirectory()) await walk(path);
      else files[name] = hash(await readFile(path));
    }
  }
  await walk(root);
  return files;
}

// A fake Hugging Face: the pinned resolve URL redirects to a CDN that serves bytes.
function fakeHub(sources, { deny = new Set(), delayMs = 0, redirectTo = null } = {}) {
  const requests = [];
  let active = 0;
  let maxActive = 0;
  const idByUrl = new Map([...sources.keys()].map((id) => [`${RESOLVE}Standard_Time_Lapses/${id}.mp4`, id]));
  async function fetchImpl(url, init = {}) {
    requests.push({ url, redirect: init.redirect, headers: { ...(init.headers ?? {}) } });
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      const parsed = new URL(url);
      if (parsed.origin === "https://huggingface.co" && idByUrl.has(url)) {
        const id = idByUrl.get(url);
        if (deny.has(id)) return new Response("access denied", { status: 403 });
        return new Response(null, { status: 302, headers: { location: redirectTo ?? `https://cdn.example/xet/${id}?signature=abc` } });
      }
      if (parsed.origin === "https://cdn.example") {
        return new Response(sources.get(parsed.pathname.split("/").pop()), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    } finally {
      active -= 1;
    }
  }
  return { fetchImpl, requests, maxActive: () => maxActive };
}

// ---------------------------------------------------------------------------
// downloadVerified
// ---------------------------------------------------------------------------

async function downloadCase(t, { responses, expected = Buffer.from("verified source bytes"), ...options } = {}) {
  const { downloadVerified } = await download();
  const directory = await temporaryDirectory(t, "tla-download-test-");
  const dest = join(directory, "source.mp4");
  const requests = [];
  const queue = [...responses];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, redirect: init.redirect, headers: { ...(init.headers ?? {}) } });
    const next = queue.shift();
    if (!next) throw new Error("unexpected request");
    return typeof next === "function" ? next(url) : next;
  };
  const run = () => downloadVerified({
    url: `${RESOLVE}Standard_Time_Lapses/a.mp4`, token: TOKEN, recordId: "tla-00000000000000d1",
    expectedSha256: hash(expected), expectedBytes: expected.length, dest, fetchImpl, ...options,
  });
  return { run, dest, requests, directory };
}

const redirect = (location, status = 302) => new Response(null, { status, headers: { location } });

test("downloadVerified sends the Bearer token only to https://huggingface.co and never to the redirect target", async (t) => {
  const bytes = Buffer.from("verified source bytes");
  const c = await downloadCase(t, { responses: [redirect("https://cdn.example/xet/a?sig=1"), new Response(bytes)] });
  await c.run();
  assert.equal(c.requests.length, 2);
  assert.equal(c.requests[0].url, `${RESOLVE}Standard_Time_Lapses/a.mp4`);
  assert.equal(c.requests[0].redirect, "manual");
  assert.equal(authorization(c.requests[0].headers), `Bearer ${TOKEN}`);
  assert.equal(c.requests[1].url, "https://cdn.example/xet/a?sig=1");
  assert.equal(c.requests[1].redirect, "manual");
  assert.equal(authorization(c.requests[1].headers), undefined);
  assert.ok(!JSON.stringify(c.requests[1].headers).includes(TOKEN));
  assert.deepEqual(await readFile(c.dest), bytes);
  assert.ok(!existsSync(`${c.dest}.part`));
});

test("downloadVerified resolves relative redirects and sends no header to look-alike origins", async (t) => {
  const bytes = Buffer.from("verified source bytes");
  const c = await downloadCase(t, {
    responses: [redirect("/api/resolve-cache/a", 307), redirect("https://huggingface.co.evil.example/a", 308), new Response(bytes)],
  });
  await c.run();
  assert.equal(c.requests[1].url, "https://huggingface.co/api/resolve-cache/a");
  assert.equal(authorization(c.requests[1].headers), `Bearer ${TOKEN}`);
  assert.equal(authorization(c.requests[2].headers), undefined);
});

test("downloadVerified refuses an http: redirect and a non-HTTPS start URL", async (t) => {
  const c = await downloadCase(t, { responses: [redirect("http://cdn.example/xet/a")] });
  await assert.rejects(c.run(), /HTTPS/);
  assert.equal(c.requests.length, 1, "the http: location is never requested");
  assert.deepEqual(await readdir(c.directory), []);
  const plain = await downloadCase(t, { responses: [], url: "http://huggingface.co/a.mp4" });
  await assert.rejects(plain.run(), /HTTPS/);
  assert.equal(plain.requests.length, 0);
});

test("downloadVerified follows at most five redirect hops", async (t) => {
  const bytes = Buffer.from("verified source bytes");
  const hops = (n) => Array.from({ length: n }, (_, index) => redirect(`https://cdn.example/hop/${index}`));
  const five = await downloadCase(t, { responses: [...hops(5), new Response(bytes)] });
  await five.run();
  assert.deepEqual(await readFile(five.dest), bytes);
  const six = await downloadCase(t, { responses: [...hops(6), new Response(bytes)] });
  await assert.rejects(six.run(), /Too many redirects for tla-00000000000000d1/);
  assert.equal(six.requests.length, 6);
  assert.ok(!existsSync(six.dest));
});

test("downloadVerified reports 401 and 403 as an approved-access requirement", async (t) => {
  const { HfAccessError } = await download();
  for (const status of [401, 403]) {
    const c = await downloadCase(t, { responses: [new Response("no", { status })] });
    await assert.rejects(c.run(), (error) => {
      assert.ok(error instanceof HfAccessError);
      assert.equal(error.message, "Approved Hugging Face access is required for tla-00000000000000d1");
      return true;
    });
    assert.deepEqual(await readdir(c.directory), []);
  }
  const redirected = await downloadCase(t, { responses: [redirect("https://cdn.example/a"), new Response("no", { status: 403 })] });
  await assert.rejects(redirected.run(), HfAccessError);
  const other = await downloadCase(t, { responses: [new Response("busy", { status: 503 })] });
  await assert.rejects(other.run(), { message: "Source download failed for tla-00000000000000d1 (HTTP 503)" });
});

test("downloadVerified deletes the part file when the SHA-256 or length does not match", async (t) => {
  const expected = Buffer.from("verified source bytes");
  for (const served of [
    Buffer.from("verified source bytez"), // same length, different hash
    expected.subarray(0, expected.length - 1), // short
    Buffer.concat([expected, Buffer.from("+")]), // long
  ]) {
    const c = await downloadCase(t, { responses: [new Response(served)], expected });
    await assert.rejects(c.run(), { message: "Source bytes for tla-00000000000000d1 do not match SHA256SUMS" });
    assert.deepEqual(await readdir(c.directory), [], "neither the part file nor the destination remains");
  }
});

test("no message thrown by downloadVerified contains the token or any URL", async (t) => {
  const { redact } = await download();
  const cases = [
    [new Response("no", { status: 401 })],
    [new Response("no", { status: 403 })],
    [new Response("no", { status: 500 })],
    [redirect(`http://cdn.example/a?token=${TOKEN}`)],
    [redirect("https://cdn.example/a"), redirect("https://cdn.example/b"), redirect("https://cdn.example/c"),
      redirect("https://cdn.example/d"), redirect("https://cdn.example/e"), redirect("https://cdn.example/f")],
    [new Response(Buffer.from("tampered"))],
    [new Response(null, { status: 302 })],
    [(url) => { throw new TypeError(`fetch failed for ${url} with Authorization: Bearer ${TOKEN}`); }],
    [redirect("https://cdn.example/a"), (url) => { throw new Error(`socket hang up at ${url}#${TOKEN}`); }],
    [new Response(new ReadableStream({
      pull(controller) { controller.error(new Error(`stream reset by https://cdn.example/x ${TOKEN}`)); },
    }))],
  ];
  for (const responses of cases) {
    const c = await downloadCase(t, { responses });
    const error = await c.run().then(() => null, (failure) => failure);
    assert.ok(error, "every case fails");
    for (const text of [error.message, String(error), error.stack ?? ""]) {
      assert.ok(!text.includes(TOKEN), `token leaked: ${text}`);
      assert.doesNotMatch(text, URL_PATTERN, `URL leaked: ${text}`);
    }
    assert.match(error.message, /tla-00000000000000d1/);
    assert.deepEqual(await readdir(c.directory), []);
  }
  assert.equal(redact(`GET https://huggingface.co/x?a=1 with ${TOKEN} then http://cdn.example/y`, TOKEN),
    "GET <redacted> with <redacted> then <redacted>");
  assert.equal(redact("plain text", ""), "plain text");
});

// ---------------------------------------------------------------------------
// runLayered
// ---------------------------------------------------------------------------

function currentRecord(id) {
  const bytes = sourceBytes(id);
  const url = `${RESOLVE}Standard_Time_Lapses/${id}.mp4`;
  return {
    recordId: id, videoUrl: url, sourceUrl: url, filename: `${id}.mp4`, durationSeconds: 12.5,
    integrityReference: hash(`xet-${id}`), sourceSha256: hash(bytes), sizeBytes: bytes.length,
  };
}

async function layeredFixture(t, { pending = 1 } = {}) {
  const { computePreviewStatus, serialize } = await media();
  const root = await temporaryDirectory(t, "tla-layered-preview-test-");
  const temp = join(root, "tmp");
  const bin = join(root, "bin");
  for (const path of ["data/current", "previews", "assets/record-anchors", "tmp", "bin"]) {
    await mkdir(join(root, path), { recursive: true });
  }
  const pendingIds = ID.pending.slice(0, pending);
  const sources = new Map(pendingIds.map((id) => [id, sourceBytes(id)]));
  const records = [currentRecord(ID.inherited), ...pendingIds.map(currentRecord)];
  const current = { schemaVersion: 2, contract: "tla-current-recording-index/v1", layer: "current", sourceRevision: REVISION, records };
  await putJson(join(root, "data/projections.json"), { schemaVersion: 1, contract: "tla-projection-registry/v1" });
  await putJson(join(root, "data/records.json"), {
    schemaVersion: 1, sourceRevision: FROZEN_REVISION,
    records: [{ recordId: ID.inherited }, { recordId: ID.historicalOnly }],
  });
  await putJson(join(root, "data/current/records.json"), current);
  const frozen = {
    schemaVersion: 1, generationVersion: 2, sourceRevision: FROZEN_REVISION, records: 2,
    container: "mp4", videoCodec: "h264", sampleFractions: [0.82, 0.68, 0.52], maxDurationSeconds: 4,
    framesPerSecond: 12, longEdgePixels: 480, audio: false, preset: "veryfast", crf: 30, pixelFormat: "yuv420p",
    recordIdentities: { [ID.inherited]: records[0].integrityReference, [ID.historicalOnly]: hash("xet-historical-only") },
  };
  await putJson(join(root, "previews/manifest.json"), frozen);
  const frozenManifestBytes = await readFile(join(root, "previews/manifest.json"));
  for (const id of [ID.inherited, ID.historicalOnly]) await writeFile(join(root, `previews/${id}.mp4`), Buffer.alloc(9000, id));
  await writeFile(join(root, "previews/current-manifest.json"), serialize(computePreviewStatus({ current, frozenManifestBytes })));

  const ffmpegLog = join(root, "ffmpeg-calls.jsonl");
  const ffmpegPath = join(bin, "ffmpeg-fake.cjs");
  await writeFile(ffmpegPath, `#!${process.execPath}
const fs = require('node:fs');
const crypto = require('node:crypto');
const args = process.argv.slice(2);
if (args.includes('-version')) { console.log(${JSON.stringify(FFMPEG_VERSION)}); process.exit(0); }
const input = args[args.indexOf('-i') + 1];
const output = args.at(-1);
const bytes = fs.readFileSync(input);
fs.appendFileSync(${JSON.stringify(ffmpegLog)}, JSON.stringify({
  args, inputSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  hfToken: process.env.HF_TOKEN ?? null,
}) + '\\n');
fs.writeFileSync(output, Buffer.concat([Buffer.from('preview of '), bytes, Buffer.alloc(9000, 7)]));
`);
  await chmod(ffmpegPath, 0o755);
  const lines = [];
  const options = (extra = {}) => ({
    root, token: TOKEN, ffmpegPath, concurrency: 6, log: (line) => lines.push(String(line)),
    tempDirectory: temp, statfs: plenty, ...extra,
  });
  const calls = async () => existsSync(ffmpegLog)
    ? (await readFile(ffmpegLog, "utf8")).trim().split("\n").map((line) => JSON.parse(line))
    : [];
  const snapshot = () => snapshotTree(root, (name) => name.startsWith("bin") || name === "ffmpeg-calls.jsonl");
  return { root, temp, current, records, pendingIds, sources, frozenManifestBytes, options, lines, calls, snapshot };
}

test("runLayered without a token prints the pending notice, exits 0 and changes no file", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 2 });
  const before = await f.snapshot();
  const hub = fakeHub(f.sources);
  for (const token of [undefined, "", "   "]) {
    f.lines.length = 0;
    const result = await runLayered(f.options({ token, fetchImpl: hub.fetchImpl }));
    assert.equal(result.exitCode, 0);
    assert.ok(f.lines.includes(
      "::notice title=Gated previews pending::2 recordings need approved Hugging Face access; their previews stay pending.",
    ), f.lines.join("\n"));
  }
  assert.equal(hub.requests.length, 0);
  assert.deepEqual(await f.calls(), []);
  assert.deepEqual(await f.snapshot(), before);
});

test("runLayered with a token downloads, verifies, encodes from a local path and moves the ID to generated", async (t) => {
  const { runLayered } = await generator();
  const { validatePreviewStatus } = await media();
  const f = await layeredFixture(t, { pending: 1 });
  const [id] = f.pendingIds;
  const record = f.records.find((entry) => entry.recordId === id);
  const before = await f.snapshot();
  const hub = fakeHub(f.sources);
  const previousEnv = process.env.HF_TOKEN;
  process.env.HF_TOKEN = TOKEN;
  let result;
  try {
    result = await runLayered(f.options({ fetchImpl: hub.fetchImpl }));
  } finally {
    if (previousEnv === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previousEnv;
  }
  assert.equal(result.exitCode, 0, f.lines.join("\n"));

  assert.equal(hub.requests.length, 2);
  assert.equal(hub.requests[0].url, record.videoUrl);
  assert.equal(authorization(hub.requests[0].headers), `Bearer ${TOKEN}`);
  assert.match(hub.requests[1].url, /^https:\/\/cdn\.example\//);
  assert.equal(authorization(hub.requests[1].headers), undefined);

  const calls = await f.calls();
  assert.equal(calls.length, 1);
  const localSource = join(f.temp, `tla-source-${id}.mp4`);
  assert.equal(calls[0].args[calls[0].args.indexOf("-i") + 1], localSource);
  assert.equal(calls[0].inputSha256, record.sourceSha256, "FFmpeg read the verified source bytes");
  assert.ok(calls[0].args.every((arg) => !arg.includes(TOKEN) && !URL_PATTERN.test(arg)), "only local paths in argv");
  assert.equal(calls[0].hfToken, null, "FFmpeg does not inherit HF_TOKEN");
  assert.deepEqual(await readdir(f.temp), [], "the temporary source is removed");
  assert.ok(f.lines.every((line) => !line.includes(TOKEN)));

  const preview = await readFile(join(f.root, `previews/${id}.mp4`));
  const status = JSON.parse(await readFile(join(f.root, "previews/current-manifest.json"), "utf8"));
  assert.deepEqual(status.pending, {});
  assert.deepEqual(status.generated, {
    [id]: {
      integrityReference: record.integrityReference, sourceSha256: record.sourceSha256,
      sourceSizeBytes: record.sizeBytes, previewSha256: hash(preview), previewBytes: preview.length,
      ffmpegVersion: FFMPEG_VERSION,
    },
  });
  assert.deepEqual(Object.keys(status.generated[id]),
    ["integrityReference", "sourceSha256", "sourceSizeBytes", "previewSha256", "previewBytes", "ffmpegVersion"]);
  validatePreviewStatus(status, { current: f.current, frozenManifestBytes: f.frozenManifestBytes });

  const after = await f.snapshot();
  for (const path of Object.keys(before)) {
    if (path !== "previews/current-manifest.json") assert.equal(after[path], before[path], `${path} is unchanged`);
  }
  assert.deepEqual(Object.keys(after).sort(), [...Object.keys(before), `previews/${id}.mp4`].sort(), "nothing pruned or added besides the preview");

  // A second run has nothing to do.
  f.lines.length = 0;
  const settled = await f.snapshot();
  const again = await runLayered(f.options({ fetchImpl: hub.fetchImpl }));
  assert.equal(again.exitCode, 0);
  assert.ok(f.lines.includes("No pending previews."));
  assert.equal(hub.requests.length, 2);
  assert.deepEqual(await f.snapshot(), settled);
});

test("runLayered regenerates a damaged generated preview and waits for a token before touching it", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 1 });
  const [id] = f.pendingIds;
  assert.equal((await runLayered(f.options({ fetchImpl: fakeHub(f.sources).fetchImpl }))).exitCode, 0);
  const good = await readFile(join(f.root, `previews/${id}.mp4`));
  await writeFile(join(f.root, `previews/${id}.mp4`), "damaged");
  const damaged = await f.snapshot();
  f.lines.length = 0;
  assert.equal((await runLayered(f.options({ token: "", fetchImpl: fakeHub(f.sources).fetchImpl }))).exitCode, 0);
  assert.ok(f.lines.some((line) => line.startsWith("::notice title=Gated previews pending::1 recordings")));
  assert.deepEqual(await f.snapshot(), damaged);
  assert.equal((await runLayered(f.options({ fetchImpl: fakeHub(f.sources).fetchImpl }))).exitCode, 0);
  assert.deepEqual(await readFile(join(f.root, `previews/${id}.mp4`)), good);
});

test("one failing target exits 1, leaves current-manifest.json unchanged and leaks nothing", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 2 });
  const [allowed, denied] = f.pendingIds;
  const manifest = await readFile(join(f.root, "previews/current-manifest.json"));
  const before = await f.snapshot();
  const hub = fakeHub(f.sources, { deny: new Set([denied]) });
  const result = await runLayered(f.options({ fetchImpl: hub.fetchImpl }));
  assert.equal(result.exitCode, 1);
  assert.deepEqual(await readFile(join(f.root, "previews/current-manifest.json")), manifest);
  assert.ok(f.lines.some((line) => line.includes(`Approved Hugging Face access is required for ${denied}`)), f.lines.join("\n"));
  for (const line of f.lines) {
    assert.ok(!line.includes(TOKEN));
    assert.doesNotMatch(line, URL_PATTERN);
  }
  assert.ok(!existsSync(join(f.root, `previews/${allowed}.mp4`)), "a pending record keeps no preview file");
  assert.deepEqual(await f.snapshot(), before);
  assert.deepEqual(await readdir(f.temp), []);
});

test("runLayered clamps concurrency to 2", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 4 });
  const hub = fakeHub(f.sources, { delayMs: 25 });
  const result = await runLayered(f.options({ fetchImpl: hub.fetchImpl, concurrency: 6 }));
  assert.equal(result.exitCode, 0, f.lines.join("\n"));
  assert.equal(result.concurrency, 2);
  assert.equal(hub.maxActive(), 2);
  const status = JSON.parse(await readFile(join(f.root, "previews/current-manifest.json"), "utf8"));
  assert.deepEqual(Object.keys(status.generated), f.pendingIds);
  assert.deepEqual(status.pending, {});
});

test("a temporary-disk shortfall fails before any download", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 1 });
  const before = await f.snapshot();
  const hub = fakeHub(f.sources);
  const result = await runLayered(f.options({ fetchImpl: hub.fetchImpl, statfs: () => ({ bavail: 1024, bsize: 4096 }) }));
  assert.equal(result.exitCode, 1);
  assert.ok(f.lines.some((line) => line.includes(`Not enough temporary disk space for ${f.pendingIds[0]}`)), f.lines.join("\n"));
  assert.equal(hub.requests.length, 0);
  assert.deepEqual(await f.snapshot(), before);
});

test("runLayered refuses an invalid preview status before doing anything", async (t) => {
  const { runLayered } = await generator();
  const f = await layeredFixture(t, { pending: 1 });
  const path = join(f.root, "previews/current-manifest.json");
  const status = JSON.parse(await readFile(path, "utf8"));
  status.inherited = [];
  await putJson(path, status);
  const hub = fakeHub(f.sources);
  await assert.rejects(runLayered(f.options({ fetchImpl: hub.fetchImpl })), /Preview status/);
  assert.equal(hub.requests.length, 0);
});

test("the CLI selects layered mode from data/projections.json and stays offline without HF_TOKEN", async (t) => {
  const f = await layeredFixture(t, { pending: 2 });
  for (const path of ["generate-previews.mjs", "preview-media.mjs", "current-media.mjs", "hf-download.mjs"]) {
    await mkdir(join(f.root, "tools"), { recursive: true });
    await copyFile(join(repository, "tools", path), join(f.root, "tools", path));
  }
  const before = await f.snapshot();
  const { stdout } = await exec(process.execPath, [join(f.root, "tools/generate-previews.mjs"), "--concurrency", "6"], {
    cwd: f.root, env: { ...process.env, HF_TOKEN: "" }, timeout: 15_000,
  });
  assert.match(stdout, /^::notice title=Gated previews pending::2 recordings need approved Hugging Face access; their previews stay pending\.$/m);
  assert.deepEqual(await f.snapshot(), before);
});
