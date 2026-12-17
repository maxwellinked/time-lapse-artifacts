import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Offline derivatives of existing public preview clips only. No source downloads.
// Two modes, selected by the repository this script belongs to:
// - layered: data/projections.json exists. Anchors are appended for current
//   records whose previews were generated; assets/record-anchors/manifest.json
//   and the frozen WebPs are never written, staged or replaced.
// - legacy: no registry. The original staged whole-directory build, unchanged.
const scriptRoot = fileURLToPath(new URL("../", import.meta.url));
const USAGE = "Usage: node tools/generate-record-anchors.mjs [--limit 12 --output separate-directory] [--ffmpeg executable]";
const IMAGE_SETTINGS = Object.freeze({
  frameIndex: 0, width: 48, height: 48, fit: "contain", quality: 45, audio: false, padding: "#1c2026",
});
const ANCHOR_ARGUMENTS = Object.freeze([
  "-hide_banner", "-loglevel", "error", "-nostdin", "-threads", "1", "-filter_threads", "1",
  "-i", "pipe:0", "-map", "0:v:0", "-frames:v", "1", "-an",
  "-vf", "select=eq(n\\,0),scale=48:48:force_original_aspect_ratio=decrease:flags=lanczos,pad=48:48:(ow-iw)/2:(oh-ih)/2:color=0x1c2026,setsar=1,format=yuv420p",
  "-c:v", "libwebp", "-quality", "45", "-compression_level", "6", "-f", "webp", "pipe:1",
]);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function parseOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index];
    if (!["--limit", "--output", "--ffmpeg"].includes(name) || !args[index + 1] || Object.hasOwn(options, name)) {
      throw new Error(USAGE);
    }
    options[name] = args[index + 1];
  }
  return options;
}

function runFfmpeg(ffmpeg, parameters, input) {
  return new Promise((accept, reject) => {
    const child = spawn(ffmpeg, parameters, { windowsHide: true, shell: false, stdio: ["pipe", "pipe", "pipe"] });
    const chunks = [];
    let stderr = "";
    let outputBytes = 0;
    let failure;
    const deadline = setTimeout(() => {
      failure = new Error("FFmpeg exceeded its 60 second deadline");
      child.kill();
    }, 60_000);
    child.stdout.on("data", (bytes) => {
      outputBytes += bytes.length;
      if (outputBytes > 1024 * 1024) {
        failure = new Error("FFmpeg output exceeded the 1 MiB process limit");
        child.kill();
      } else chunks.push(bytes);
    });
    child.stderr.on("data", (bytes) => { stderr = (stderr + bytes.toString()).slice(-16_384); });
    child.on("error", (error) => { failure = error; });
    // A one-frame decoder can close stdin before the rest of a four-second clip
    // is written. Successful exit and validated image bytes still remain required.
    child.stdin.on("error", (error) => { if (!["EPIPE", "EOF"].includes(error.code)) failure = error; });
    child.on("close", (code, signal) => {
      clearTimeout(deadline);
      if (failure || code !== 0) reject(failure ?? new Error(`FFmpeg exited ${code ?? signal}: ${stderr}`));
      else accept(Buffer.concat(chunks));
    });
    child.stdin.end(input);
  });
}

function webpDimensions(bytes) {
  if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP" || bytes.readUInt32LE(4) + 8 !== bytes.length) {
    throw new Error("Invalid WebP output");
  }
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > bytes.length) throw new Error("Truncated WebP chunk");
    if (kind === "VP8 " && size >= 10 && bytes.subarray(start + 3, start + 6).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
      return [bytes.readUInt16LE(start + 6) & 0x3fff, bytes.readUInt16LE(start + 8) & 0x3fff];
    }
    if (kind === "VP8X" && size >= 10) return [bytes.readUIntLE(start + 4, 3) + 1, bytes.readUIntLE(start + 7, 3) + 1];
    if (kind === "VP8L" && size >= 5 && bytes[start] === 0x2f) {
      const bits = bytes.readUInt32LE(start + 1);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    offset = start + size + (size % 2);
  }
  throw new Error("WebP dimensions unavailable");
}

// A new index revision alone does not change image bytes. Each cache entry must
// still match the exact preview bytes, recording identity and image settings.
// Encoder version is provenance, not a reason to replace verified image bytes.
function imageSettings(value = {}) {
  return JSON.stringify(Object.entries(value).filter(([key]) => key !== "ffmpegVersion")
    .sort(([left], [right]) => left.localeCompare(right)));
}

// ---------------------------------------------------------------------------
// Legacy single-layer mode (no data/projections.json): behaviour unchanged.
// ---------------------------------------------------------------------------
async function runLegacy(options) {
  const root = scriptRoot;
  const defaultOutput = join(root, "assets", "record-anchors");
  const output = resolve(options["--output"] ?? defaultOutput);
  const outputParent = dirname(output);
  if (output === outputParent) throw new Error("Output must be a dedicated anchor directory, not a filesystem root");
  const limit = options["--limit"] === undefined ? null : Number(options["--limit"]);
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) throw new Error("Limit must be a positive integer");
  if (limit !== null && output.toLowerCase() === resolve(defaultOutput).toLowerCase()) {
    throw new Error("Partial builds require a separate --output directory; default assets must cover every recording");
  }
  const ffmpeg = options["--ffmpeg"] ?? process.env.FFMPEG_PATH ?? "ffmpeg";
  const started = performance.now();
  const recordData = JSON.parse(await readFile(join(root, "data", "records.json"), "utf8"));
  const previewManifest = JSON.parse(await readFile(join(root, "previews", "manifest.json"), "utf8"));
  if (!Array.isArray(recordData.records) || !recordData.records.length || !/^[a-f0-9]{40}$/.test(recordData.sourceRevision)) {
    throw new Error("Invalid recording index");
  }
  const ids = recordData.records.map((record) => record.recordId);
  if (new Set(ids).size !== ids.length || ids.some((id) => !/^tla-[a-f0-9]{16}$/.test(id))) throw new Error("Invalid or repeated record IDs");
  if (previewManifest.sourceRevision !== recordData.sourceRevision || previewManifest.records !== ids.length ||
      !previewManifest.recordIdentities || Object.keys(previewManifest.recordIdentities).length !== ids.length ||
      Object.keys(previewManifest.recordIdentities).some((id) => !ids.includes(id))) {
    throw new Error("Preview manifest revision or exact record coverage differs from recording index");
  }
  for (const record of recordData.records) {
    if (!record.integrityReference || previewManifest.recordIdentities[record.recordId] !== record.integrityReference) {
      throw new Error(`Preview identity differs for ${record.recordId}`);
    }
    const source = await stat(join(root, "previews", `${record.recordId}.mp4`));
    if (!source.isFile() || !source.size) throw new Error(`Missing or empty preview for ${record.recordId}`);
  }
  if (limit !== null && limit > ids.length) throw new Error("Limit exceeds recording count");

  const ffmpegVersion = (await runFfmpeg(ffmpeg, ["-version"])).toString().split(/\r?\n/)[0];
  const processing = { ffmpegVersion, ...IMAGE_SETTINGS };
  let previous;
  try { previous = JSON.parse(await readFile(join(output, "manifest.json"), "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  let outputExists = false;
  try {
    const current = await lstat(output);
    if (!current.isDirectory() || current.isSymbolicLink()) throw new Error("Output must be a regular dedicated directory");
    outputExists = true;
    const contents = await readdir(output, { withFileTypes: true });
    if ((contents.length && (previous?.schemaVersion !== 1 || !previous.records)) ||
        contents.some((entry) => !entry.isFile() || entry.isSymbolicLink() ||
          (entry.name !== "manifest.json" && !/^tla-[a-f0-9]{16}\.webp$/.test(entry.name)))) {
      throw new Error("Refusing to replace a directory containing files outside the anchor manifest/output contract");
    }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  const reusable = previous?.schemaVersion === 1 &&
    typeof previous.processing?.ffmpegVersion === "string" && previous.processing.ffmpegVersion.trim() &&
    imageSettings(previous.processing) === imageSettings(processing);
  // Keep the legacy default for reused entries. New encodes with a different
  // toolchain carry an entry-level override, so mixed builds remain truthful and
  // a cache-only run does not rewrite the manifest's encoder provenance.
  const manifestProcessing = reusable ? previous.processing : processing;
  const selected = limit === null ? recordData.records : recordData.records.slice(0, limit);
  // Stage a complete replacement beside the output. Never modify published files
  // during decoding, cache validation, or manifest preparation.
  const token = randomUUID();
  const staging = join(outputParent, `.record-anchors-stage-${token}`);
  const backup = join(outputParent, `.record-anchors-backup-${token}`);
  async function removeBuildDirectory(path) {
    if (![staging, backup].includes(path) || resolve(dirname(path)) !== resolve(outputParent) || path === output) {
      throw new Error("Refusing cleanup outside this build's exact sibling staging/backup paths");
    }
    await rm(path, { recursive: true, force: true });
  }
  await mkdir(outputParent, { recursive: true });
  await mkdir(staging);
  let stagingExists = true;
  const queue = [...selected];
  const entries = {};
  let generated = 0;
  let reused = 0;
  let stopped = false;
  async function worker() {
    while (!stopped && queue.length) {
      const record = queue.shift();
      try {
        const sourcePath = `previews/${record.recordId}.mp4`;
        // Feed these exact hashed bytes to FFmpeg, avoiding a second mutable source read.
        const source = await readFile(join(root, sourcePath));
        const sourceSha256 = sha256(source);
        const target = join(staging, `${record.recordId}.webp`);
        const cached = reusable && previous.records?.[record.recordId];
        if (cached && cached.sourcePath === sourcePath && cached.sourceSha256 === sourceSha256 &&
            cached.sourceIntegrityReference === record.integrityReference && cached.width === 48 && cached.height === 48) {
          let cachedBytes;
          try {
            const bytes = await readFile(join(output, `${record.recordId}.webp`));
            const dimensions = webpDimensions(bytes);
            if (bytes.length <= 2048 && bytes.length === cached.sizeBytes && sha256(bytes) === cached.sha256 &&
                dimensions[0] === 48 && dimensions[1] === 48) {
              cachedBytes = bytes;
            }
          } catch { /* Rebuild a missing or damaged derivative from the verified source. */ }
          if (cachedBytes) {
            await writeFile(target, cachedBytes);
            entries[record.recordId] = cached;
            reused += 1;
            continue;
          }
        }
        const bytes = await runFfmpeg(ffmpeg, [...ANCHOR_ARGUMENTS], source);
        const dimensions = webpDimensions(bytes);
        if (bytes.length > 2048 || dimensions[0] !== 48 || dimensions[1] !== 48) {
          throw new Error(`Anchor exceeds size/dimension contract: ${record.recordId}: ${bytes.length} bytes, ${dimensions}`);
        }
        const temporary = `${target}.tmp-${process.pid}`;
        await writeFile(temporary, bytes);
        await rename(temporary, target);
        entries[record.recordId] = {
          sourcePath, sourceSha256, sourceIntegrityReference: record.integrityReference,
          sha256: sha256(bytes), width: 48, height: 48, sizeBytes: bytes.length,
          ...(ffmpegVersion === manifestProcessing.ffmpegVersion ? {} : { ffmpegVersion }),
        };
        generated += 1;
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  }
  const manifestPath = join(output, "manifest.json");
  try {
    const results = await Promise.allSettled([worker(), worker()]);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
    if (Object.keys(entries).length !== selected.length || selected.some((record) => !entries[record.recordId])) {
      throw new Error("Anchor generation did not cover the exact selected recording set");
    }
    const manifest = {
      schemaVersion: 1, sourceRevision: recordData.sourceRevision, processing: manifestProcessing,
      records: Object.fromEntries(Object.entries(entries).sort(([left], [right]) => left.localeCompare(right))),
    };
    await writeFile(join(staging, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    const stagedNames = new Set(await readdir(staging));
    if (stagedNames.size !== selected.length + 1 || !stagedNames.has("manifest.json") ||
        selected.some((record) => !stagedNames.has(`${record.recordId}.webp`))) {
      throw new Error("Staged files differ from the exact manifest coverage");
    }
    // A successful refresh replaces the directory as a set, so retired IDs cannot
    // leave obsolete WebPs. Preserve the old set until the new one is in place.
    if (outputExists) await rename(output, backup);
    try {
      await rename(staging, output);
      stagingExists = false;
    } catch (error) {
      if (outputExists) {
        try { await rename(backup, output); }
        catch (rollbackError) {
          throw new AggregateError([error, rollbackError], `Publish and rollback failed; previous complete output remains at ${backup}`);
        }
      }
      throw error;
    }
    if (outputExists) await removeBuildDirectory(backup);
  } finally {
    if (stagingExists) await removeBuildDirectory(staging);
  }
  const sizes = Object.values(entries).map((entry) => entry.sizeBytes).sort((left, right) => left - right);
  console.log(JSON.stringify({
    output, manifestPath, selected: selected.length, totalRecords: ids.length, partial: selected.length !== ids.length,
    generated, reused, totalBytes: sizes.reduce((total, size) => total + size, 0),
    minBytes: sizes[0], medianBytes: sizes[Math.floor(sizes.length / 2)], maxBytes: sizes.at(-1),
    elapsedSeconds: Number(((performance.now() - started) / 1000).toFixed(3)), ffmpegVersion,
  }));
}

// ---------------------------------------------------------------------------
// Layered mode (data/projections.json present): append-only.
// ---------------------------------------------------------------------------

// The layered directory contract: the frozen manifest, the current status file
// and per-record WebPs, all regular files.
async function checkLayeredDirectory(output) {
  const directory = await lstat(output);
  if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("Output must be a regular dedicated directory");
  const contents = await readdir(output, { withFileTypes: true });
  if (contents.some((entry) => !entry.isFile() || entry.isSymbolicLink() ||
      (entry.name !== "manifest.json" && entry.name !== "current-manifest.json" &&
        !/^tla-[a-f0-9]{16}\.webp$/.test(entry.name)))) {
    throw new Error("Refusing to write into a directory containing files outside the anchor manifest/output contract");
  }
}

export async function runLayeredAnchors({ root = scriptRoot, ffmpeg = "ffmpeg", log = (line) => console.log(line) } = {}) {
  const started = performance.now();
  const {
    computeAnchorStatus, serialize, validateAnchorStatus, validatePreviewStatus,
    ANCHOR_STATUS_PATH, FROZEN_ANCHOR_MANIFEST_PATH, FROZEN_PREVIEW_MANIFEST_PATH, PREVIEW_STATUS_PATH,
  } = await import("./current-media.mjs");
  const output = join(root, "assets", "record-anchors");
  await checkLayeredDirectory(output);

  const current = JSON.parse(await readFile(join(root, "data", "current", "records.json"), "utf8"));
  const frozenManifestBytes = await readFile(join(root, FROZEN_PREVIEW_MANIFEST_PATH));
  const previewStatus = JSON.parse(await readFile(join(root, PREVIEW_STATUS_PATH), "utf8"));
  validatePreviewStatus(previewStatus, { current, frozenManifestBytes });
  const frozenAnchorManifestBytes = await readFile(join(root, FROZEN_ANCHOR_MANIFEST_PATH));
  const frozenAnchors = JSON.parse(frozenAnchorManifestBytes.toString("utf8"));
  const statusPath = join(root, ANCHOR_STATUS_PATH);
  const statusBytes = await readFile(statusPath);
  const context = { current, previewStatus, frozenAnchorManifestBytes };

  // A preview regenerated since its anchor was made leaves that anchor stale.
  // Only such entries are set aside; any other inconsistency still fails.
  let accepted = JSON.parse(statusBytes.toString("utf8"));
  let stale = [];
  try {
    validateAnchorStatus(accepted, context);
  } catch (error) {
    const generated = accepted?.generated && typeof accepted.generated === "object" ? accepted.generated : {};
    stale = Object.keys(generated).filter((id) =>
      generated[id]?.sourceSha256 !== previewStatus.generated[id]?.previewSha256);
    if (!stale.length || !Array.isArray(accepted.pending)) throw error;
    const pruned = {
      ...accepted,
      generated: Object.fromEntries(Object.entries(generated).filter(([id]) => !stale.includes(id))),
      pending: [...accepted.pending, ...stale].sort(),
    };
    try {
      validateAnchorStatus(pruned, context);
    } catch {
      throw error;
    }
    accepted = pruned;
  }
  if (imageSettings(accepted.processing) !== imageSettings(IMAGE_SETTINGS)) {
    throw new Error("Anchor status processing differs from this generator's image settings");
  }

  const records = new Map(current.records.map((record) => [record.recordId, record]));
  const anchorPath = (id) => join(output, `${id}.webp`);
  const anchorIsValid = (id, entry) => {
    try {
      const bytes = readFileSync(anchorPath(id));
      const [width, height] = webpDimensions(bytes);
      return bytes.length <= 2048 && bytes.length === entry.sizeBytes && sha256(bytes) === entry.sha256 &&
        width === 48 && height === 48;
    } catch {
      return false;
    }
  };
  const previewIds = Object.keys(previewStatus.generated).sort();
  const targets = previewIds.filter((id) =>
    !(Object.hasOwn(accepted.generated, id) && anchorIsValid(id, accepted.generated[id])));

  const entries = {};
  const written = [];
  let ffmpegVersion = null;
  let next;
  try {
    if (targets.length) ffmpegVersion = (await runFfmpeg(ffmpeg, ["-version"])).toString().split(/\r?\n/)[0];
    for (const id of targets) {
      if (Object.hasOwn(frozenAnchors.records ?? {}, id)) {
        throw new Error(`Anchor for ${id} would replace a frozen historical anchor`);
      }
      const preview = previewStatus.generated[id];
      const sourcePath = `previews/${id}.mp4`;
      // Feed these exact hashed bytes to FFmpeg, avoiding a second mutable source read.
      const source = await readFile(join(root, sourcePath));
      if (source.length !== preview.previewBytes || sha256(source) !== preview.previewSha256) {
        throw new Error(`Preview bytes for ${id} differ from ${PREVIEW_STATUS_PATH}`);
      }
      const bytes = await runFfmpeg(ffmpeg, [...ANCHOR_ARGUMENTS], source);
      const dimensions = webpDimensions(bytes);
      if (bytes.length > 2048 || dimensions[0] !== 48 || dimensions[1] !== 48) {
        throw new Error(`Anchor exceeds size/dimension contract: ${id}: ${bytes.length} bytes, ${dimensions}`);
      }
      // Write beside the directory, then move in: the directory never holds a partial file.
      const temporary = join(dirname(output), `.record-anchor-${id}-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, bytes);
        await rename(temporary, anchorPath(id));
      } finally {
        await rm(temporary, { force: true });
      }
      written.push(anchorPath(id));
      entries[id] = {
        sourcePath, sourceIntegrityReference: records.get(id).integrityReference, sourceSha256: preview.previewSha256,
        sha256: sha256(bytes), sizeBytes: bytes.length, width: 48, height: 48, ffmpegVersion,
      };
    }
    next = computeAnchorStatus({
      ...context, previous: { generated: { ...accepted.generated, ...entries } }, anchorIsValid,
    });
    const missing = previewIds.filter((id) => !Object.hasOwn(next.generated, id));
    if (missing.length) throw new Error(`Anchors did not validate for generated previews: ${missing.join(", ")}`);
    validateAnchorStatus(next, context);
    const bytes = Buffer.from(serialize(next));
    if (!bytes.equals(statusBytes)) {
      const temporary = join(dirname(output), `.record-anchors-current-manifest-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, bytes);
        await rename(temporary, statusPath);
      } finally {
        await rm(temporary, { force: true });
      }
    }
  } catch (error) {
    // A pending record keeps no anchor file.
    for (const path of written) await rm(path, { force: true });
    throw error;
  }
  log(JSON.stringify({
    mode: "layered", output, manifestPath: statusPath, generatedPreviews: previewIds.length,
    rendered: targets.length, reused: previewIds.length - targets.length, stale: stale.length,
    pendingAnchors: next.pending.length, elapsedSeconds: Number(((performance.now() - started) / 1000).toFixed(3)),
    ffmpegVersion,
  }));
  return next;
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
  const options = parseOptions(process.argv.slice(2));
  if (existsSync(join(scriptRoot, "data", "projections.json"))) {
    if (Object.hasOwn(options, "--limit") || Object.hasOwn(options, "--output")) {
      throw new Error("--limit and --output apply only to the legacy staged anchor build; layered mode appends to assets/record-anchors");
    }
    await runLayeredAnchors({ root: scriptRoot, ffmpeg: options["--ffmpeg"] ?? process.env.FFMPEG_PATH ?? "ffmpeg" });
  } else {
    await runLegacy(options);
  }
}
