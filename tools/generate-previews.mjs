import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { isCompletePreview } from "./preview-media.mjs";

// Two modes, selected by the repository this script belongs to:
// - layered: data/projections.json exists. The frozen historical pack
//   (previews/manifest.json and its MP4s) is never written or pruned. Only the
//   current layer's pending previews are made, each from a gated source that is
//   downloaded with HF_TOKEN, verified against SHA256SUMS and encoded locally.
// - legacy: no registry. The original single-layer behaviour, unchanged.
const scriptRoot = fileURLToPath(new URL("../", import.meta.url));
const GIB = 1024 ** 3;
const MAX_LAYERED_CONCURRENCY = 2;
const REMOTE_INPUT_OPTIONS = [
  "-rw_timeout",
  "60000000",
  "-reconnect",
  "1",
  "-reconnect_streamed",
  "1",
  "-reconnect_delay_max",
  "5",
  "-seekable",
  "1",
  "-multiple_requests",
  "1",
];
// HTTP options are rejected for a local file (FFmpeg: "Value 1 for parameter
// 'seekable' out of range"), so a downloaded source is read as a file only.
const LOCAL_INPUT_OPTIONS = ["-protocol_whitelist", "file"];

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// The FFmpeg arguments for one preview attempt. Legacy mode reads the pinned
// URL; layered mode reads a verified local copy of the same source.
export function previewArguments(record, { input, output, attempt = 0, spec, remote = true }) {
  const fraction = spec.sampleFractions[Math.min(attempt, spec.sampleFractions.length - 1)];
  const clipSeconds = Math.min(spec.maxDurationSeconds, Math.max(0.5, record.durationSeconds - 0.1));
  const latestStart = Math.max(0, record.durationSeconds - clipSeconds - 0.15);
  const seekSeconds = Math.max(0, Math.min(latestStart, record.durationSeconds * fraction)).toFixed(3);

  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-y",
    ...(remote ? REMOTE_INPUT_OPTIONS : LOCAL_INPUT_OPTIONS),
    "-ss",
    seekSeconds,
    "-i",
    input,
    "-t",
    clipSeconds.toFixed(3),
    "-map",
    "0:v:0",
    "-an",
    "-vf",
    `fps=${spec.framesPerSecond},scale='if(gt(iw,ih),${spec.longEdgePixels},-2)':'if(gt(iw,ih),-2,${spec.longEdgePixels})':flags=lanczos`,
    "-c:v",
    "libx264",
    "-preset",
    spec.preset,
    "-crf",
    String(spec.crf),
    "-pix_fmt",
    spec.pixelFormat,
    "-g",
    String(spec.framesPerSecond * spec.maxDurationSeconds),
    "-keyint_min",
    String(spec.framesPerSecond * spec.maxDurationSeconds),
    "-sc_threshold",
    "0",
    "-movflags",
    "+faststart",
    output,
  ];
}

// ---------------------------------------------------------------------------
// Legacy single-layer mode (no data/projections.json): behaviour unchanged.
// ---------------------------------------------------------------------------
async function runLegacy() {
  const root = scriptRoot;
  const payload = JSON.parse(readFileSync(join(root, "data/records.json"), "utf8"));
  const outputDirectory = join(root, "previews");
  const manifestPath = join(outputDirectory, "manifest.json");
  const concurrencyFlag = process.argv.indexOf("--concurrency");
  const previousRecordsFlag = process.argv.indexOf("--previous-records");
  const concurrency = Math.max(
    1,
    Number(concurrencyFlag >= 0 ? process.argv[concurrencyFlag + 1] : 2) || 2,
  );
  const previousRecordsPath =
    previousRecordsFlag >= 0 ? process.argv[previousRecordsFlag + 1] : null;

  mkdirSync(outputDirectory, { recursive: true });

  const previewSpec = {
    schemaVersion: 1,
    generationVersion: 2,
    sourceRevision: payload.sourceRevision,
    records: payload.records.length,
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
    recordIdentities: Object.fromEntries(
      payload.records.map((record) => [record.recordId, record.integrityReference]),
    ),
  };
  let cachedManifest = null;
  try {
    cachedManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    cachedManifest = null;
  }
  const encodingFields = [
    "schemaVersion",
    "container",
    "videoCodec",
    "sampleFractions",
    "maxDurationSeconds",
    "framesPerSecond",
    "longEdgePixels",
    "audio",
    "preset",
    "crf",
    "pixelFormat",
  ];
  const cacheVersionCompatible =
    cachedManifest?.generationVersion === previewSpec.generationVersion ||
    (cachedManifest?.generationVersion === 1 && Boolean(previousRecordsPath));
  const cacheMatchesEncoding =
    cacheVersionCompatible &&
    encodingFields.every(
      (field) => JSON.stringify(cachedManifest[field]) === JSON.stringify(previewSpec[field]),
    );
  let cachedRecordIdentities = cachedManifest?.recordIdentities ?? null;

  if (!cachedRecordIdentities && previousRecordsPath && cachedManifest) {
    const previousPayload = JSON.parse(readFileSync(previousRecordsPath, "utf8"));
    if (
      previousPayload.sourceRevision !== cachedManifest.sourceRevision ||
      previousPayload.records.length !== cachedManifest.records
    ) {
      throw new Error("Previous records do not match the cached preview manifest");
    }
    cachedRecordIdentities = Object.fromEntries(
      previousPayload.records.map((record) => [record.recordId, record.integrityReference]),
    );
  }

  const queue = payload.records.map((record) => ({ record, attempt: 0 }));
  const validFilenames = new Set(payload.records.map((record) => `${record.recordId}.mp4`));
  const failures = [];
  let completed = 0;
  let skipped = 0;
  let generatedBytes = 0;

  for (const filename of readdirSync(outputDirectory)) {
    if (filename.endsWith(".mp4") && !validFilenames.has(filename)) {
      rmSync(join(outputDirectory, filename), { force: true });
    }
  }

  function outputPath(recordId) {
    return join(outputDirectory, `${recordId}.mp4`);
  }

  function isComplete(record, path, requireCurrentIdentity = true) {
    try {
      if (
        requireCurrentIdentity &&
        (!cacheMatchesEncoding ||
          cachedRecordIdentities?.[record.recordId] !== record.integrityReference)
      ) {
        return false;
      }
      return isCompletePreview(record, path);
    } catch {
      return false;
    }
  }

  function generate({ record, attempt }) {
    return new Promise((resolve) => {
      const finalPath = outputPath(record.recordId);
      const temporaryPath = `${finalPath}.part.mp4`;

      if (isComplete(record, finalPath)) {
        skipped += 1;
        completed += 1;
        process.stdout.write(
          `[${completed}/${payload.records.length}] ${record.recordId} cached\n`,
        );
        resolve();
        return;
      }

      rmSync(temporaryPath, { force: true });
      const args = previewArguments(record, {
        input: record.videoUrl,
        output: temporaryPath,
        attempt,
        spec: previewSpec,
        remote: true,
      });

      const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
      let errorText = "";
      child.stderr.on("data", (chunk) => {
        if (errorText.length < 4_000) errorText += chunk.toString();
      });
      child.on("error", (error) => {
        errorText += `\n${error.message}`;
      });

      child.on("close", (code) => {
        if (code === 0 && isComplete(record, temporaryPath, false)) {
          renameSync(temporaryPath, finalPath);
          const size = statSync(finalPath).size;
          generatedBytes += size;
          completed += 1;
          process.stdout.write(
            `[${completed}/${payload.records.length}] ${record.recordId} ${(size / 1024).toFixed(0)} KB\n`,
          );
        } else if (attempt < 2) {
          rmSync(temporaryPath, { force: true });
          queue.push({ record, attempt: attempt + 1 });
          process.stdout.write(`${record.recordId} retry ${attempt + 2}/3\n`);
        } else {
          rmSync(temporaryPath, { force: true });
          completed += 1;
          failures.push({
            recordId: record.recordId,
            filename: record.filename,
            error: errorText.trim().slice(-800),
          });
          process.stdout.write(
            `[${completed}/${payload.records.length}] ${record.recordId} FAILED\n`,
          );
        }
        resolve();
      });
    });
  }

  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      if (item) await generate(item);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (!failures.length) {
    writeFileSync(manifestPath, `${JSON.stringify(previewSpec, null, 2)}\n`);
  }

  console.log(
    JSON.stringify(
      {
        records: payload.records.length,
        completed,
        skipped,
        generatedMegabytes: Number((generatedBytes / 1024 / 1024).toFixed(2)),
        failures,
      },
      null,
      2,
    ),
  );

  if (failures.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Layered mode (data/projections.json present).
// ---------------------------------------------------------------------------

// FFmpeg and its helpers never need the Hugging Face token.
function encoderEnvironment() {
  const env = { ...process.env };
  delete env.HF_TOKEN;
  return env;
}

function encoderVersion(ffmpegPath) {
  const result = spawnSync(ffmpegPath, ["-version"], {
    encoding: "utf8",
    env: encoderEnvironment(),
    timeout: 60_000,
    windowsHide: true,
    shell: false,
  });
  const version = result.status === 0 ? String(result.stdout).split(/\r?\n/)[0].trim() : "";
  if (!version) throw new Error("FFmpeg did not report its version");
  return version;
}

function runEncoder(ffmpegPath, args) {
  return new Promise((resolve) => {
    let settled = false;
    let stderr = "";
    const finish = (code) => {
      if (!settled) {
        settled = true;
        resolve({ code, stderr });
      }
    };
    const child = spawn(ffmpegPath, args, {
      stdio: ["ignore", "ignore", "pipe"],
      env: encoderEnvironment(),
      shell: false,
      windowsHide: true,
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4_000) stderr += chunk.toString();
    });
    child.on("error", (error) => {
      stderr += `\n${error.message}`;
      finish(null);
    });
    child.on("close", (code) => finish(code));
  });
}

function freeBytes(statfs, directory) {
  const stats = statfs(directory);
  return Number(stats.bavail) * Number(stats.bsize);
}

export async function runLayered({
  root = scriptRoot,
  token,
  fetchImpl = globalThis.fetch,
  ffmpegPath = "ffmpeg",
  concurrency = MAX_LAYERED_CONCURRENCY,
  log = (line) => console.log(line),
  tempDirectory = tmpdir(),
  statfs = statfsSync,
} = {}) {
  // Imported on demand so legacy mode needs only this file and preview-media.mjs.
  const [
    { computePreviewStatus, serialize, validatePreviewStatus, FROZEN_PREVIEW_MANIFEST_PATH, PREVIEW_STATUS_PATH },
    { downloadVerified, redact },
  ] = await Promise.all([import("./current-media.mjs"), import("./hf-download.mjs")]);

  // 1. Read and validate the current index, the frozen pack and the status.
  const current = JSON.parse(readFileSync(join(root, "data/current/records.json"), "utf8"));
  const frozenManifestBytes = readFileSync(join(root, FROZEN_PREVIEW_MANIFEST_PATH));
  const frozenManifest = JSON.parse(frozenManifestBytes.toString("utf8"));
  const statusPath = join(root, PREVIEW_STATUS_PATH);
  const statusBytes = readFileSync(statusPath);
  const status = JSON.parse(statusBytes.toString("utf8"));
  validatePreviewStatus(status, { current, frozenManifest, frozenManifestBytes });
  const records = new Map(current.records.map((record) => [record.recordId, record]));
  const frozenIds = new Set(Object.keys(frozenManifest.recordIdentities ?? {}));
  const spec = status.spec;
  const previewPath = (id) => join(root, "previews", `${id}.mp4`);
  const previewMatches = (id, entry) => {
    try {
      const bytes = readFileSync(previewPath(id));
      return bytes.length === entry.previewBytes && sha256(bytes) === entry.previewSha256 &&
        isCompletePreview(records.get(id), previewPath(id));
    } catch {
      return false;
    }
  };

  // 2. Targets: every pending ID and every generated ID whose file is not intact.
  const targets = [
    ...Object.keys(status.pending),
    ...Object.keys(status.generated).filter((id) => !previewMatches(id, status.generated[id])),
  ].sort();
  const workers = Math.min(
    Math.max(1, Math.floor(Number(concurrency)) || 1),
    MAX_LAYERED_CONCURRENCY,
  );
  const summary = (extra) => ({
    mode: "layered",
    records: records.size,
    targets: targets.length,
    concurrency: workers,
    ...extra,
  });

  // 3. Nothing to do.
  if (!targets.length) {
    log("No pending previews.");
    return { exitCode: 0, ...summary({ generated: [], failures: [] }) };
  }

  // 4. Without approved access, stay offline and leave every file as it is.
  const accessToken = typeof token === "string" ? token.trim() : "";
  if (!accessToken) {
    log(
      `::notice title=Gated previews pending::${targets.length} recordings need approved Hugging Face access; their previews stay pending.`,
    );
    return { exitCode: 0, ...summary({ generated: [], failures: [] }) };
  }

  const failures = [];
  const written = [];
  const entries = {};
  const reserved = new Map();
  const queue = [...targets];
  let stopped = false;
  let generatedBytes = 0;
  const fail = (recordId, error) => {
    stopped = true;
    const message = redact(error?.message ?? String(error), accessToken);
    failures.push({ recordId, error: message });
    log(`::error title=Preview generation failed::${message}`);
  };

  let ffmpegVersion;
  try {
    ffmpegVersion = encoderVersion(ffmpegPath);
  } catch (error) {
    fail(null, error);
  }

  async function generate(id) {
    const record = records.get(id);
    if (frozenIds.has(id)) {
      throw new Error(`Preview for ${id} would replace a frozen historical preview; it stays pending`);
    }
    // 5. Disk guard: the whole source plus 1 GiB must fit beside the other downloads.
    const needed = record.sizeBytes + GIB;
    const available = freeBytes(statfs, tempDirectory) -
      [...reserved.values()].reduce((total, bytes) => total + bytes, 0);
    if (!(available >= needed)) {
      throw new Error(
        `Not enough temporary disk space for ${id}: ${needed} bytes needed, ${Math.max(0, available)} available`,
      );
    }
    reserved.set(id, record.sizeBytes);
    const source = join(tempDirectory, `tla-source-${id}.mp4`);
    const output = previewPath(id);
    const partial = `${output}.part.mp4`;
    try {
      // 6. Download, verify, then encode from the local file only.
      await downloadVerified({
        url: record.videoUrl,
        token: accessToken,
        expectedSha256: record.sourceSha256,
        expectedBytes: record.sizeBytes,
        dest: source,
        recordId: id,
        fetchImpl,
      });
      let lastError = "";
      for (let attempt = 0; attempt < spec.sampleFractions.length; attempt += 1) {
        rmSync(partial, { force: true });
        const result = await runEncoder(
          ffmpegPath,
          previewArguments(record, { input: source, output: partial, attempt, spec, remote: false }),
        );
        if (result.code === 0 && isCompletePreview(record, partial)) {
          renameSync(partial, output);
          written.push(output);
          const bytes = readFileSync(output);
          entries[id] = {
            integrityReference: record.integrityReference,
            sourceSha256: record.sourceSha256,
            sourceSizeBytes: record.sizeBytes,
            previewSha256: sha256(bytes),
            previewBytes: bytes.length,
            ffmpegVersion,
          };
          generatedBytes += bytes.length;
          log(`${id} ${(bytes.length / 1024).toFixed(0)} KB`);
          return;
        }
        lastError = result.stderr.trim().slice(-800);
        if (attempt + 1 < spec.sampleFractions.length) {
          log(`${id} retry ${attempt + 2}/${spec.sampleFractions.length}`);
        }
      }
      throw new Error(`FFmpeg did not produce a complete preview for ${id}: ${lastError}`);
    } finally {
      reserved.delete(id);
      rmSync(source, { force: true });
      rmSync(`${source}.part`, { force: true });
      rmSync(partial, { force: true });
    }
  }

  async function worker() {
    while (!stopped && queue.length) {
      const id = queue.shift();
      try {
        await generate(id);
      } catch (error) {
        fail(id, error);
      }
    }
  }

  if (!stopped) await Promise.all(Array.from({ length: Math.min(workers, targets.length) }, () => worker()));

  // 7. Record the new previews only when every target succeeded.
  let next = null;
  if (!failures.length) {
    try {
      const generated = { ...status.generated, ...entries };
      next = computePreviewStatus({
        current,
        frozenManifest,
        frozenManifestBytes,
        previous: { generated },
        previewIsValid: (id, entry) => previewMatches(id, entry),
      });
      const missing = targets.filter((id) => !Object.hasOwn(next.generated, id));
      if (missing.length) throw new Error(`Generated previews did not validate: ${missing.join(", ")}`);
      validatePreviewStatus(next, { current, frozenManifest, frozenManifestBytes });
    } catch (error) {
      fail(null, error);
    }
  }

  if (failures.length) {
    // A pending record keeps no preview file; the next run starts again from the verified source.
    for (const path of written) rmSync(path, { force: true });
    log(JSON.stringify(summary({ generated: [], failures }), null, 2));
    return { exitCode: 1, ...summary({ generated: [], failures }) };
  }

  const bytes = Buffer.from(serialize(next));
  if (!bytes.equals(statusBytes)) {
    const temporary = `${statusPath}.tmp-${process.pid}`;
    try {
      writeFileSync(temporary, bytes);
      renameSync(temporary, statusPath);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  const generated = Object.keys(entries).sort();
  log(JSON.stringify(summary({
    generated,
    generatedMegabytes: Number((generatedBytes / 1024 / 1024).toFixed(2)),
    failures,
  }), null, 2));
  return { exitCode: 0, ...summary({ generated, failures }) };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  if (existsSync(join(scriptRoot, "data/projections.json"))) {
    if (process.argv.includes("--previous-records")) {
      throw new Error("--previous-records applies only to the legacy single-layer preview pack");
    }
    const concurrencyFlag = process.argv.indexOf("--concurrency");
    const concurrency = Math.max(
      1,
      Number(concurrencyFlag >= 0 ? process.argv[concurrencyFlag + 1] : MAX_LAYERED_CONCURRENCY) ||
        MAX_LAYERED_CONCURRENCY,
    );
    // Child processes (FFmpeg, FFprobe) never inherit the token.
    const token = process.env.HF_TOKEN;
    delete process.env.HF_TOKEN;
    const result = await runLayered({ root: scriptRoot, token, concurrency });
    process.exitCode = result.exitCode;
  } else {
    await runLegacy();
  }
}
