import { createHash } from "node:crypto";
import * as nodeFs from "node:fs";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

import { NOTICE_TEXTS, UI_TEXTS, escapeHtml, renderNoticeBlock, stripNoticeBlock } from "../assets/source-notices.js";
import { isCompletePreview } from "./preview-media.mjs";

const REQUIRED_LINKS = [
  "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts",
  "https://creativecommons.org/licenses/by-nc/4.0/",
];

// Conservative check for this site's ordinary static HTML source links.
// It compares complete href values without emulating browser repairs, foreign
// namespaces, or declarative shadow roots; retain ordinary anchors for those cases.
export function hasRequiredSourceLinks(html) {
  const links = new Set();
  const rawText = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "noscript"]);
  const inertElements = new Set(["template", "select"]);
  const inertStack = [];
  const tags = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z0-9:-]*)(?=[\t\n\f\r />])((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi;
  let tag;
  while ((tag = tags.exec(html))) {
    if (!tag[2]) continue; // Comments are not links.
    const closing = Boolean(tag[1]);
    const name = tag[2].toLowerCase();
    // Template contents are inert; select descendants do not satisfy source links.
    // Only matching closes leave these contexts; malformed crossed closes can
    // be ignored by HTML parsing. A stray "/>" does not close either element.
    if (inertElements.has(name)) {
      if (!closing) inertStack.push(name);
      else if (inertStack.at(-1) === name) inertStack.pop();
      continue;
    }
    if (closing) continue;
    if (name === "plaintext") break;
    if (rawText.has(name)) {
      const end = new RegExp(`</${name}[\\t\\n\\f\\r ]*>`, "gi");
      end.lastIndex = tags.lastIndex;
      tags.lastIndex = end.exec(html) ? end.lastIndex : html.length;
      continue;
    }
    if (name !== "a" || inertStack.length) continue;
    // Include unquoted and valueless attributes so a later duplicate cannot win.
    const attributes = tag[3].matchAll(/([^\t\n\f\r />=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r >]*)))?/g);
    for (const [, name, doubleQuoted, singleQuoted, unquoted] of attributes) {
      if (name.toLowerCase() === "href") {
        links.add(doubleQuoted ?? singleQuoted ?? unquoted ?? "");
        break; // Browsers use the first value when an attribute is duplicated.
      }
    }
  }
  return REQUIRED_LINKS.every((url) => links.has(url));
}

export function createValidationServer(root) {
  // This server only checks these fixed resources. Requests never name files.
  const routes = new Map([
    ["/", "index.html", "text/html"],
    ["/assets/style.css", "assets/style.css", "text/css"],
    ["/assets/app.js", "assets/app.js", "text/javascript"],
    ["/assets/data-loader.js", "assets/data-loader.js", "text/javascript"],
    ["/assets/reference-policy.js", "assets/reference-policy.js", "text/javascript"],
    ["/assets/record-sequences.js", "assets/record-sequences.js", "text/javascript"],
    ["/data/records.json", "data/records.json", "application/json"],
    // V13: the layered browser also loads the current index, its composition
    // module, the shared notice texts and the current preview status.
    ["/data/current/records.json", "data/current/records.json", "application/json"],
    ["/assets/archive-layers.js", "assets/archive-layers.js", "text/javascript"],
    ["/assets/source-notices.js", "assets/source-notices.js", "text/javascript"],
    ["/previews/current-manifest.json", "previews/current-manifest.json", "application/json"],
  ].map(([route, path, contentType]) => [route, { body: readFileSync(join(root, path)), contentType }]));

  return createServer((request, response) => {
    const resource = routes.get(request.url);
    if (!resource) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": resource.contentType });
    response.end(resource.body);
  });
}

const SHA256 = /^[a-f0-9]{64}$/;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// ---------------------------------------------------------------- V4

// The object id that `git hash-object` gives these bytes as a blob.
export function gitBlobOid(bytes) {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

// ---------------------------------------------------------------- V8

const NOTICE_KIND_ATTRIBUTE = /\bdata-notice="([^"]*)"/g;
// Same pattern as stripNoticeBlock in assets/source-notices.js.
const NOTICE_BLOCKS = /\n<section class="source-notices" data-notice-block="v1"[^>]*>[\s\S]*?\n<\/section>/g;

// One notice exactly as assets/source-notices.js renders it (spec 4.4).
export function noticeParagraph(kind) {
  if (typeof kind !== "string" || !Object.hasOwn(NOTICE_TEXTS, kind)) throw new Error(`Unknown source-notice kind: ${kind}`);
  return `<p class="source-notice" data-notice="${kind}">${escapeHtml(NOTICE_TEXTS[kind])}</p>`;
}

// V8 for one page of data/projections.json `pages`: every listed kind appears
// as its exact notice paragraph and no unlisted kind appears. A page with
// stripToFreezeBase holds exactly one block, equal to the registry rendering,
// and removing it restores the freeze-base text `baseHtml`.
export function pageNoticeProblems(page, html, entry, baseHtml = null) {
  const problems = [];
  const notices = Array.isArray(entry?.notices) ? entry.notices : [];
  const listed = new Set(notices);
  for (const kind of notices) {
    if (!Object.hasOwn(NOTICE_TEXTS, kind)) problems.push(`${page} lists the unknown notice kind ${kind}`);
    else if (!html.includes(noticeParagraph(kind))) {
      problems.push(`${page} lacks the ${kind} notice listed for it in data/projections.json`);
    }
  }
  for (const kind of new Set([...html.matchAll(NOTICE_KIND_ATTRIBUTE)].map((match) => match[1]))) {
    if (!listed.has(kind)) problems.push(`${page} carries the unlisted notice kind ${kind}`);
  }
  if (entry?.stripToFreezeBase === true) {
    let stripped;
    try {
      stripped = stripNoticeBlock(html);
    } catch (error) {
      problems.push(`${page}: ${error.message}`);
      return problems;
    }
    let expected = null;
    try {
      expected = renderNoticeBlock(notices);
    } catch (error) {
      problems.push(`${page}: ${error.message}`);
    }
    if (expected !== null && html.match(NOTICE_BLOCKS)[0] !== expected) {
      problems.push(`${page} source-notice block differs from the registry rendering of its notices`);
    }
    if (typeof baseHtml !== "string") problems.push(`${page}: its freeze-base text is required`);
    else if (stripped !== baseHtml) problems.push(`${page} differs from its freeze base beyond its source-notice block`);
  }
  return problems;
}

// ---------------------------------------------------------------- V9

// A main-dataset file link. Tree pages are public; the derived repository is
// not matched because "-derived" breaks the pattern.
export const GATED_SOURCE_LINK = /huggingface\.co\/datasets\/maxwellinked\/time-lapse-artifacts\/(resolve|blob|raw)\//;

// V9: `pages` is an iterable of [page, html].
export function gatedNoticeProblems(pages) {
  const notice = noticeParagraph("gated-access");
  const problems = [];
  for (const [page, html] of pages) {
    if (GATED_SOURCE_LINK.test(html) && !html.includes(notice)) {
      problems.push(`${page} links a gated Hugging Face file but does not carry the gated-access notice`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------- V10 (A3, A4)

export const SOURCE_NOTICES_IMPORT = "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";
// These browser modules use the shared texts and must import them. Any other
// browser module that imports the texts must use the same single URL token.
const SOURCE_NOTICES_IMPORTERS = Object.freeze(["assets/app.js", "assets/data-loader.js", "assets/real-time-player.js"]);
const SOURCE_NOTICES_SPECIFIER = /["'`]([^"'`\n]*source-notices\.js[^"'`\n]*)["'`]/g;

// [path, rule, value]: "absent" and "present" compare literal text; "text"
// requires the exact UI_TEXTS value, which these files inline.
const STATIC_TEXT_RULES = Object.freeze([
  ["assets/app.js", "absent", "Try its published photograph link."],
  ["assets/app.js", "absent", "Open the full-resolution photograph using the link below."],
  ["assets/app.js", "absent", "listed for this record in the source snapshot."],
  ["assets/app.js", "present", 'elements.fullVideo.addEventListener("error"'],
  ["assets/app.js", "present", "state.recordData.records.map((record) => record.recordId)"],
  ["assets/app.js", "present", "loadRecords(CURRENT_DATA_URL"],
  ["index.html", "absent", "Motion preview · full recording available"],
  ["assets/real-time-player.js", "present", "sourceErrorMessage("],
  ["assets/real-time-player.js", "present", "UI_TEXTS.rtSourceUnsupported"],
  ["assets/real-time-player.js", "absent", 'fail("This browser could not play the source format or codec.")'],
  ["inspection/app.js", "present", "v.error?.code===3"],
  ["inspection/app.js", "text", "inspectionSourceAccess"],
  ["inspection/app.js", "text", "inspectionSourceDecode"],
  ["inspection/app.js", "text", "inspectionSampleError"],
  ["inspection/native-app.js", "text", "nativeFrameError"],
]);
// ADDENDUM A4: those PNGs are gated derived files too, so this claim must not
// reappear in any checked file.
const SUPERSEDED_EVERYWHERE = Object.freeze(["The exact PNGs remain usable"]);

// V10: `texts` maps repository paths to file text. It must hold every path the
// rules name; any further .js entries are scanned for the import token, and
// every entry for the superseded claims.
export function staticTextProblems(texts) {
  const problems = [];
  const has = (path) => typeof texts[path] === "string";
  const required = new Set([...STATIC_TEXT_RULES.map(([path]) => path), ...SOURCE_NOTICES_IMPORTERS]);
  for (const path of required) if (!has(path)) problems.push(`${path} is missing`);
  for (const [path, rule, value] of STATIC_TEXT_RULES) {
    if (!has(path)) continue;
    const text = texts[path];
    if (rule === "absent" && text.includes(value)) problems.push(`${path} still contains ${JSON.stringify(value)}`);
    if (rule === "present" && !text.includes(value)) problems.push(`${path} lacks ${value}`);
    if (rule === "text" && !text.includes(UI_TEXTS[value])) problems.push(`${path} lacks the ${value} text`);
  }
  for (const [path, text] of Object.entries(texts)) {
    if (typeof text !== "string") continue;
    for (const claim of SUPERSEDED_EVERYWHERE) {
      if (text.includes(claim)) problems.push(`${path} still contains ${JSON.stringify(claim)}`);
    }
    if (!path.endsWith(".js") || path === "assets/source-notices.js") continue;
    const specifiers = [...text.matchAll(SOURCE_NOTICES_SPECIFIER)].map((match) => match[1]);
    for (const specifier of specifiers) {
      if (specifier !== SOURCE_NOTICES_IMPORT) problems.push(`${path} imports ${specifier} instead of ${SOURCE_NOTICES_IMPORT}`);
    }
    if (SOURCE_NOTICES_IMPORTERS.includes(path) && !specifiers.length) {
      problems.push(`${path} does not import ${SOURCE_NOTICES_IMPORT}`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------- V6 and V7

// V6 file checks for the current layer's media status (whose structure
// tools/current-media.mjs validates): every generated preview is a complete
// preview with its recorded sha256 and size; every generated record anchor
// passes the same binding, fixity and byte-limit checks as the frozen anchors;
// and no pending record has a preview or anchor file.
export function currentMediaFileProblems({
  root,
  current,
  previewStatus,
  anchorStatus,
  isComplete = isCompletePreview,
  fs = nodeFs,
}) {
  const problems = [];
  const records = new Map(current.records.map((record) => [record.recordId, record]));
  const read = (relative) => {
    try {
      return fs.readFileSync(join(root, relative));
    } catch {
      return null;
    }
  };
  for (const [id, entry] of Object.entries(previewStatus.generated)) {
    const relative = `previews/${id}.mp4`;
    const record = records.get(id);
    const bytes = read(relative);
    if (!record || !bytes || !isComplete(record, join(root, relative))) {
      problems.push(`Generated preview ${id} is missing or incomplete`);
      continue;
    }
    if (bytes.length !== entry.previewBytes || sha256(bytes) !== entry.previewSha256) {
      problems.push(`Generated preview ${id} does not match its status entry`);
    }
  }
  let generatedAnchorBytes = 0;
  for (const [id, anchor] of Object.entries(anchorStatus.generated)) {
    const record = records.get(id);
    if (!record || anchor?.sourcePath !== `previews/${id}.mp4` ||
        anchor.sourceIntegrityReference !== record.integrityReference ||
        typeof anchor.ffmpegVersion !== "string" || !anchor.ffmpegVersion.trim() ||
        !SHA256.test(anchor.sourceSha256 ?? "") || !SHA256.test(anchor.sha256 ?? "") ||
        anchor.width !== 48 || anchor.height !== 48) {
      problems.push(`Invalid generated record anchor binding: ${id}`);
      continue;
    }
    const bytes = read(`assets/record-anchors/${id}.webp`);
    if (!bytes) {
      problems.push(`Generated record anchor ${id} is missing`);
      continue;
    }
    const source = read(anchor.sourcePath);
    if (!source || sha256(source) !== anchor.sourceSha256) {
      problems.push(`Invalid generated record anchor binding: ${id}`);
      continue;
    }
    if (bytes.length > 2048 || bytes.length !== anchor.sizeBytes ||
        bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" ||
        sha256(bytes) !== anchor.sha256) {
      problems.push(`Generated record anchor fixity or byte limit failed: ${id}`);
      continue;
    }
    generatedAnchorBytes += bytes.length;
  }
  const exists = (relative) => fs.existsSync(join(root, relative));
  for (const id of Object.keys(previewStatus.pending)) {
    for (const relative of [`previews/${id}.mp4`, `assets/record-anchors/${id}.webp`]) {
      if (exists(relative)) problems.push(`Pending record ${id} must not have ${relative}`);
    }
  }
  for (const id of anchorStatus.pending) {
    const relative = `assets/record-anchors/${id}.webp`;
    if (!Object.hasOwn(previewStatus.pending, id) && exists(relative)) {
      problems.push(`Pending record ${id} must not have ${relative}`);
    }
  }
  return { problems, generatedAnchorBytes };
}

// The note name tools/publish-previews.sh writes: ${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}.txt.
export const PREVIEW_PROVENANCE_NOTE = /^[1-9][0-9]*-[1-9][0-9]*\.txt$/;

// V7, checked unconditionally: the freeze accepts any new previews/tla-*.mp4,
// assets/record-anchors/tla-*.webp and previews/provenance/*.txt (allowed
// additions), so every such file must also be registered. A tla preview or
// anchor, whatever its size, belongs to a historical record (its frozen file) or
// is listed as generated in the current media-status file of its kind; a
// provenance note carries the run name the preview workflow gives it.
export function unregisteredMediaProblems({ root, historicalIds, previewStatus, anchorStatus, fs = nodeFs }) {
  const problems = [];
  const list = (relative) => {
    try {
      return fs.readdirSync(join(root, relative)).sort();
    } catch {
      return [];
    }
  };
  const historical = [...historicalIds];
  const media = [
    ["previews", ".mp4", "preview", previewStatus?.generated, "previews/current-manifest.json"],
    ["assets/record-anchors", ".webp", "record anchor", anchorStatus?.generated, "assets/record-anchors/current-manifest.json"],
  ];
  for (const [directory, extension, label, generated, statusPath] of media) {
    const registered = new Set([...historical, ...Object.keys(generated ?? {})]);
    for (const name of list(directory)) {
      if (!name.startsWith("tla-") || !name.endsWith(extension)) continue;
      if (!registered.has(name.slice(0, -extension.length))) {
        problems.push(`Unregistered ${label} ${directory}/${name}: its record is neither historical nor listed as generated in ${statusPath}`);
      }
    }
  }
  for (const name of list("previews/provenance")) {
    if (name.endsWith(".txt") && !PREVIEW_PROVENANCE_NOTE.test(name)) {
      problems.push(`Preview provenance note previews/provenance/${name} is not named <run id>-<run attempt>.txt as tools/publish-previews.sh writes it`);
    }
  }
  return problems;
}

// V7 with REQUIRE_NO_PENDING=1: null when both current media manifests have an
// empty pending section, otherwise the failure message.
export function pendingMediaMessage(previewStatus, anchorStatus) {
  const previews = Object.keys(previewStatus?.pending ?? {}).length;
  const anchors = Array.isArray(anchorStatus?.pending) ? anchorStatus.pending.length : 0;
  if (!previews && !anchors) return null;
  return `Pending previews remain: ${previews} (record anchors pending: ${anchors})`;
}
