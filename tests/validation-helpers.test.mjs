import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { NOTICE_TEXTS, UI_TEXTS, renderNoticeBlock } from "../assets/source-notices.js";
import {
  SOURCE_NOTICES_IMPORT,
  createValidationServer,
  currentMediaFileProblems,
  gatedNoticeProblems,
  gitBlobOid,
  hasRequiredSourceLinks,
  noticeParagraph,
  pageNoticeProblems,
  pendingMediaMessage,
  staticTextProblems,
  unregisteredMediaProblems,
} from "../tools/validation-helpers.mjs";

const dataset = "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts";
const license = "https://creativecommons.org/licenses/by-nc/4.0/";

test("required source links compare whole href values, preserving canonical anchors", () => {
  assert.ok(hasRequiredSourceLinks(`<a\n href="${dataset}" target="_blank">Dataset</a><a href='${license}'>License</a>`));
  assert.ok(hasRequiredSourceLinks(`<A title="a > b" HREF = '${dataset}'>Dataset</A><a href="${license}">License</a>`));
  assert.ok(hasRequiredSourceLinks(`<a href=${dataset}>Dataset</a><a href=${license}>License</a>`));
  for (const expected of [dataset, license]) {
    const other = expected === dataset ? license : dataset;
    for (const invalid of [
      `https://evil.invalid/?next=${expected}`,
      `${expected}-different`,
      `${expected}?next=https://evil.invalid/`,
      expected.replace("https://", "https://evil.invalid/"),
    ]) {
      assert.equal(hasRequiredSourceLinks(`<a href="${invalid}">Wrong destination</a><a href="${other}">Other</a>`), false, invalid);
    }
    for (const fake of [
      expected,
      `<a data-href="${expected}">Not a link</a>`,
      `<a title="href='${expected}'">Attribute text</a>`,
      `<!-- <a href="${expected}">Comment</a> -->`,
      `<a href="https://evil.invalid/" href="${expected}">Duplicate</a>`,
      `<a href=https://evil.invalid/ href="${expected}">Unquoted duplicate</a>`,
      `<a href href="${expected}">Valueless duplicate</a>`,
      `<a-link href="${expected}">Custom element</a-link>`,
    ]) {
      assert.equal(hasRequiredSourceLinks(`${fake}<a href="${other}">Other</a>`), false, fake);
    }
  }
  const anchors = `<a href="${dataset}">Dataset</a><a href="${license}">License</a>`;
  for (const element of ["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "noscript"]) {
    assert.equal(hasRequiredSourceLinks(`<${element}>${anchors}</${element}>`), false, element);
    assert.equal(hasRequiredSourceLinks(`<${element}>${anchors}`), false, `unclosed ${element}`);
  }
  assert.equal(hasRequiredSourceLinks(`<plaintext>${anchors}`), false);
  assert.equal(hasRequiredSourceLinks(`<a\u00a0href="${dataset}">Not an anchor</a><a href="${license}">License</a>`), false);
});

test("required source links exclude anchors in template and select contexts", () => {
  const anchors = `<a href="${dataset}">Dataset</a><a href="${license}">License</a>`;
  for (const element of ["template", "select"]) {
    assert.equal(hasRequiredSourceLinks(`<${element}>${anchors}</${element}>`), false, element);
    assert.equal(hasRequiredSourceLinks(`<${element}>${anchors}`), false, `unclosed ${element}`);
    assert.equal(hasRequiredSourceLinks(`<${element.toUpperCase()}>${anchors}</${element.toUpperCase()}>`), false, `uppercase ${element}`);
    assert.equal(hasRequiredSourceLinks(`<${element}/>${anchors}`), false, `self-closing ${element}`);
    assert.ok(hasRequiredSourceLinks(`<${element}>Ignored</${element}>${anchors}`), `after ${element}`);
    for (const expected of [dataset, license]) {
      const other = expected === dataset ? license : dataset;
      assert.equal(hasRequiredSourceLinks(`<${element}><a href="${expected}">Hidden</a></${element}><a href="${other}">Visible</a>`), false, `${expected} in ${element}`);
    }
  }
  assert.equal(hasRequiredSourceLinks(`<template><template></template>${anchors}</template>`), false, "nested templates");
  assert.equal(hasRequiredSourceLinks(`<select><template></select></template>${anchors}</select>`), false, "crossed template and select closes");
  assert.equal(hasRequiredSourceLinks(`<template><script>"</template>"</script>${anchors}</template>`), false, "raw-text closing tag");
  assert.equal(hasRequiredSourceLinks(`<template><!-- </template> -->${anchors}</template>`), false, "comment closing tag");
  assert.equal(hasRequiredSourceLinks(`<template><span title="</template>"></span>${anchors}</template>`), false, "attribute closing tag");
  assert.ok(hasRequiredSourceLinks(`<template><template>Ignored</template></template>${anchors}`));
  assert.ok(hasRequiredSourceLinks(`<template><select>Ignored</select></template>${anchors}`));
});

test("required source links retain ordinary anchors beside unsupported rendering contexts", () => {
  const anchors = `<a href="${dataset}">Dataset</a><a href="${license}">License</a>`;
  for (const [context, markup] of [
    ["browser-repaired select", `<select><input>${anchors}</select>`],
    ["foreign template", `<svg><template>${anchors}</template></svg>`],
    ["declarative shadow root", `<div><template shadowrootmode="open">${anchors}</template></div>`],
  ]) {
    assert.equal(hasRequiredSourceLinks(markup), false, context);
    assert.ok(hasRequiredSourceLinks(`${markup}${anchors}`), `ordinary fallback after ${context}`);
  }
});

test("validation HTTP serves its eleven resources, including the current layer, and rejects filesystem paths and aliases", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "tla-validation-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = join(directory, "checkout");
  const resources = [
    ["/", "index.html", "text/html"],
    ["/assets/style.css", "assets/style.css", "text/css"],
    ["/assets/app.js", "assets/app.js", "text/javascript"],
    ["/assets/data-loader.js", "assets/data-loader.js", "text/javascript"],
    ["/assets/reference-policy.js", "assets/reference-policy.js", "text/javascript"],
    ["/assets/record-sequences.js", "assets/record-sequences.js", "text/javascript"],
    ["/data/records.json", "data/records.json", "application/json"],
    // V13: the layered browser also loads these four resources.
    ["/data/current/records.json", "data/current/records.json", "application/json"],
    ["/assets/archive-layers.js", "assets/archive-layers.js", "text/javascript"],
    ["/assets/source-notices.js", "assets/source-notices.js", "text/javascript"],
    ["/previews/current-manifest.json", "previews/current-manifest.json", "application/json"],
  ];
  for (const [, path] of resources) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), `fixture: ${path}`);
  }
  await writeFile(join(directory, "outside.txt"), "outside the checkout");
  await writeFile(join(root, "unlisted.txt"), "not an allowed resource");
  await symlink(join(directory, "outside.txt"), join(root, "leak.txt"));
  const server = createValidationServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const request = (path) => new Promise((resolve, reject) => {
    // Preserve raw dot segments: fetch() would normalize the attack before sending.
    get({ hostname: "127.0.0.1", port: server.address().port, path }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, type: response.headers["content-type"], body }));
    }).on("error", reject);
  });
  for (const [route, path, type] of resources) {
    assert.deepEqual(await request(route), { status: 200, type, body: `fixture: ${path}` });
  }
  for (const path of [
    "/../../outside.txt", "/../../../etc/passwd", "/%2e%2e/%2e%2e/outside.txt",
    "/..%2f..%2foutside.txt", "/..\\..\\outside.txt", "/%252e%252e/outside.txt",
    "/unlisted.txt", "/leak.txt", "/assets/../index.html", "//assets/app.js",
    "/assets/app.js?query=1", "http://localhost/assets/app.js",
  ]) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.body, "Not found", path);
  }
  // The request handler continues to work without any request-time file access.
  await rm(root, { recursive: true });
  assert.equal((await request("/")).body, "fixture: index.html");
});

// ---------------------------------------------------------------- V4

test("gitBlobOid equals git hash-object for the bytes", () => {
  assert.equal(gitBlobOid(Buffer.from("")), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  assert.equal(gitBlobOid(Buffer.from("hello\n")), "ce013625030ba8dba906f756967f9e9ca394464a");
});

// ---------------------------------------------------------------- V8

const BASE_PAGE = "<!doctype html>\n<main id=\"main\">\n<h1>Historical page</h1>\n<p>Body</p>\n</main>\n";
const STRIPPED_ENTRY = Object.freeze({ notices: ["historical-source", "gated-access"], stripToFreezeBase: true });
const withBlock = (base, kinds) => base.replace("</h1>", `</h1>${renderNoticeBlock(kinds)}`);

test("noticeParagraph renders the registry text for a kind", () => {
  assert.equal(noticeParagraph("gated-access"),
    `<p class="source-notice" data-notice="gated-access">${NOTICE_TEXTS["gated-access"]}</p>`);
  assert.throws(() => noticeParagraph("made-up"), /Unknown source-notice kind: made-up/);
});

test("pageNoticeProblems accepts a historical page that differs from its freeze base only by its block", () => {
  const html = withBlock(BASE_PAGE, STRIPPED_ENTRY.notices);
  assert.deepEqual(pageNoticeProblems("p.html", html, STRIPPED_ENTRY, BASE_PAGE), []);
});

test("pageNoticeProblems rejects missing, unlisted, repeated or altered notices and edits beyond the block", () => {
  const cases = [
    ["missing kind", withBlock(BASE_PAGE, ["historical-source"]), /p\.html lacks the gated-access notice/],
    ["unlisted kind", withBlock(BASE_PAGE, ["historical-source", "gated-access", "pinned-snapshot"]),
      /p\.html carries the unlisted notice kind pinned-snapshot/],
    ["no block", BASE_PAGE, /p\.html: Expected exactly one source-notice block/],
    ["two blocks", withBlock(withBlock(BASE_PAGE, STRIPPED_ENTRY.notices), STRIPPED_ENTRY.notices),
      /p\.html: Expected exactly one source-notice block/],
    ["block order", withBlock(BASE_PAGE, ["gated-access", "historical-source"]),
      /p\.html source-notice block differs from the registry rendering/],
    ["edit beyond the block", withBlock(BASE_PAGE, STRIPPED_ENTRY.notices).replace("Body", "B0dy"),
      /p\.html differs from its freeze base beyond its source-notice block/],
    ["altered text", withBlock(BASE_PAGE, STRIPPED_ENTRY.notices).replace("approved Hugging Face access", "access"),
      /p\.html lacks the gated-access notice/],
  ];
  for (const [label, html, pattern] of cases) {
    const problems = pageNoticeProblems("p.html", html, STRIPPED_ENTRY, BASE_PAGE);
    assert.ok(problems.some((problem) => pattern.test(problem)), `${label}: ${JSON.stringify(problems)}`);
  }
});

test("pageNoticeProblems checks single paragraphs on a page that is not stripped to its freeze base", () => {
  const entry = { notices: ["current-index", "gated-access"], stripToFreezeBase: false };
  const page = `<main>${noticeParagraph("current-index")}<div>${noticeParagraph("gated-access")}</div>${noticeParagraph("gated-access")}</main>`;
  assert.deepEqual(pageNoticeProblems("index.html", page, entry), []);
  assert.match(pageNoticeProblems("index.html", page.replaceAll(noticeParagraph("current-index"), ""), entry).join("\n"),
    /index\.html lacks the current-index notice/);
  assert.match(pageNoticeProblems("index.html", `${page}<p data-notice="historical-views">x</p>`, entry).join("\n"),
    /index\.html carries the unlisted notice kind historical-views/);
  const exempt = { notices: [], stripToFreezeBase: false, exempt: "site-verification" };
  assert.deepEqual(pageNoticeProblems("google.html", "google-site-verification", exempt), []);
  assert.match(pageNoticeProblems("google.html", noticeParagraph("gated-access"), exempt).join("\n"),
    /google\.html carries the unlisted notice kind gated-access/);
});

// ---------------------------------------------------------------- V9

test("gatedNoticeProblems requires the gated-access notice wherever a main-dataset file link appears", () => {
  const rev = "2ec2ff325edffc171e942148c8123b00940f7a32";
  const main = "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts";
  const notice = noticeParagraph("gated-access");
  for (const kind of ["resolve", "blob", "raw"]) {
    const link = `<a href="${main}/${kind}/${rev}/metadata.csv">source</a>`;
    assert.deepEqual(gatedNoticeProblems([["a.html", `${notice}${link}`]]), [], kind);
    assert.deepEqual(gatedNoticeProblems([["a.html", link]]),
      ["a.html links a gated Hugging Face file but does not carry the gated-access notice"], kind);
  }
  // Tree pages are public, and the derived repository is not matched by this rule.
  assert.deepEqual(gatedNoticeProblems([
    ["tree.html", `<a href="${main}/tree/${rev}/">tree</a>`],
    ["derived.html", `<a href="${main}-derived/resolve/${rev}/x.png">derived</a>`],
    ["plain.html", `<a href="${main}">dataset</a>`],
  ]), []);
  // A bare attribute does not count: the notice text must be the registry text.
  assert.equal(gatedNoticeProblems([["b.html", `<p data-notice="gated-access">x</p><a href="${main}/resolve/${rev}/a">a</a>`]]).length, 1);
});

// ---------------------------------------------------------------- V10

function validStaticTexts() {
  return {
    "assets/app.js": [
      `import { loadRecords } from "./data-loader.js?v=20261217-hf-v2.1.1";`,
      `import { UI_TEXTS } from "./source-notices.js${"?v=hf-v2.1.1-2ec2ff325edf"}";`,
      `elements.fullVideo.addEventListener("error", onError);`,
      `const ids = new Set(state.recordData.records.map((record) => record.recordId));`,
      `loadRecords(CURRENT_DATA_URL, { validate });`,
    ].join("\n"),
    "assets/data-loader.js": `import { CURRENT_SOURCE } from "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";`,
    "assets/archive-layers.js": `import { deriveRecordingSequences } from "./record-sequences.js?v=20261030-sequence-insertions";`,
    "assets/real-time-player.js": [
      `import { UI_TEXTS } from "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf";`,
      `export function sourceErrorMessage(code) { if (code === 4) return UI_TEXTS.rtSourceUnsupported; }`,
      `fail(sourceErrorMessage(video.error?.code));`,
    ].join("\n"),
    "inspection/app.js": `v.onerror=()=>{x=v.error?.code===3?'${UI_TEXTS.inspectionSourceDecode}':'${UI_TEXTS.inspectionSourceAccess}';};` +
      `img.onerror=()=>status('${UI_TEXTS.inspectionSampleError}');`,
    "inspection/native-app.js": `status('${UI_TEXTS.nativeFrameError}');`,
    "index.html": `<p class="media-role">${UI_TEXTS.dialogRoleDefault}</p>`,
  };
}

test("staticTextProblems accepts the A3 browser texts and the shared notice import token", () => {
  assert.equal(SOURCE_NOTICES_IMPORT, "./source-notices.js?v=hf-v2.1.1-2ec2ff325edf");
  assert.deepEqual(staticTextProblems(validStaticTexts()), []);
});

test("staticTextProblems rejects each superseded text, missing behaviour or stale import token", () => {
  const cases = [
    ["assets/app.js", (t) => `${t}\nconst a = "Try its published photograph link.";`, /assets\/app\.js still contains/],
    ["assets/app.js", (t) => `${t}\nconst a = "Open the full-resolution photograph using the link below.";`, /assets\/app\.js still contains/],
    ["assets/app.js", (t) => `${t}\nconst a = "No relationship is listed for this record in the source snapshot.";`, /assets\/app\.js still contains/],
    ["assets/app.js", (t) => t.replace('elements.fullVideo.addEventListener("error"', "x"), /assets\/app\.js lacks elements\.fullVideo/],
    ["assets/app.js", (t) => t.replace("state.recordData.records.map((record) => record.recordId)", "x"), /assets\/app\.js lacks state\.recordData/],
    ["assets/app.js", (t) => t.replace("loadRecords(CURRENT_DATA_URL", "x"), /assets\/app\.js lacks loadRecords\(CURRENT_DATA_URL/],
    ["assets/app.js", (t) => t.replace("?v=hf-v2.1.1-2ec2ff325edf", "?v=old"), /assets\/app\.js imports \.\/source-notices\.js\?v=old/],
    ["assets/app.js", (t) => t.replace(/^import \{ UI_TEXTS \}.*$/m, ""), /assets\/app\.js does not import/],
    ["assets/data-loader.js", () => "export const x = 1;", /assets\/data-loader\.js does not import/],
    ["assets/archive-layers.js", (t) => `${t}\nimport { NOTICE_TEXTS } from "./source-notices.js";`, /assets\/archive-layers\.js imports \.\/source-notices\.js instead/],
    ["index.html", (t) => `${t}<p>Motion preview · full recording available</p>`, /index\.html still contains/],
    ["assets/real-time-player.js", (t) => t.replaceAll("sourceErrorMessage(", "message("), /lacks sourceErrorMessage\(/],
    ["assets/real-time-player.js", (t) => t.replace("UI_TEXTS.rtSourceUnsupported", "x"), /lacks UI_TEXTS\.rtSourceUnsupported/],
    ["assets/real-time-player.js", (t) => `${t}\nfail("This browser could not play the source format or codec.");`, /real-time-player\.js still contains/],
    ["inspection/app.js", (t) => t.replace("v.error?.code===3", "v.error?.code==3"), /inspection\/app\.js lacks v\.error\?\.code===3/],
    ["inspection/app.js", (t) => t.replace(UI_TEXTS.inspectionSourceAccess, "Could not load."), /inspection\/app\.js lacks the inspectionSourceAccess text/],
    ["inspection/app.js", (t) => t.replace(UI_TEXTS.inspectionSourceDecode, "x"), /inspection\/app\.js lacks the inspectionSourceDecode text/],
    ["inspection/app.js", (t) => t.replace(UI_TEXTS.inspectionSampleError, "x"), /inspection\/app\.js lacks the inspectionSampleError text/],
    ["inspection/native-app.js", (t) => t.replace(UI_TEXTS.nativeFrameError, "x"), /inspection\/native-app\.js lacks the nativeFrameError text/],
    ["inspection/app.js", (t) => `${t}//The exact PNGs remain usable`, /inspection\/app\.js still contains "The exact PNGs remain usable"/],
  ];
  for (const [path, mutate, pattern] of cases) {
    const texts = validStaticTexts();
    texts[path] = mutate(texts[path]);
    const problems = staticTextProblems(texts);
    assert.ok(problems.some((problem) => pattern.test(problem)), `${path} ${pattern}: ${JSON.stringify(problems)}`);
  }
  const texts = validStaticTexts();
  delete texts["assets/real-time-player.js"];
  assert.match(staticTextProblems(texts).join("\n"), /assets\/real-time-player\.js is missing/);
});

// ---------------------------------------------------------------- V6 and V7

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const ID = { inherited: `tla-${"1".repeat(16)}`, generated: `tla-${"2".repeat(16)}`, pending: `tla-${"3".repeat(16)}`,
  anchorPending: `tla-${"4".repeat(16)}` };

async function mediaFixture(t, { previewBytes = Buffer.alloc(9000, 7), anchorBytes = null } = {}) {
  const root = await mkdtemp(join(tmpdir(), "tla-current-media-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "previews"), { recursive: true });
  await mkdir(join(root, "assets/record-anchors"), { recursive: true });
  const webp = anchorBytes ?? Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(100, 1)]);
  const anchorPendingPreview = Buffer.alloc(9100, 5);
  await writeFile(join(root, `previews/${ID.generated}.mp4`), previewBytes);
  await writeFile(join(root, `previews/${ID.anchorPending}.mp4`), anchorPendingPreview);
  await writeFile(join(root, `assets/record-anchors/${ID.generated}.webp`), webp);
  const record = (recordId) => ({ recordId, integrityReference: `xet-${recordId}`, durationSeconds: 30 });
  const current = { sourceRevision: "2ec2ff325edffc171e942148c8123b00940f7a32",
    records: [record(ID.inherited), record(ID.generated), record(ID.pending), record(ID.anchorPending)] };
  const previewEntry = (bytes, id) => ({ integrityReference: `xet-${id}`, sourceSha256: "a".repeat(64), sourceSizeBytes: 10,
    previewSha256: sha256(bytes), previewBytes: bytes.length, ffmpegVersion: "ffmpeg 6.1" });
  const previewStatus = {
    inherited: [ID.inherited],
    generated: { [ID.generated]: previewEntry(previewBytes, ID.generated), [ID.anchorPending]: previewEntry(anchorPendingPreview, ID.anchorPending) },
    pending: { [ID.pending]: { integrityReference: `xet-${ID.pending}` } },
  };
  const anchorStatus = {
    inherited: [ID.inherited],
    generated: { [ID.generated]: { sourcePath: `previews/${ID.generated}.mp4`, sourceIntegrityReference: `xet-${ID.generated}`,
      sourceSha256: sha256(previewBytes), sha256: sha256(webp), sizeBytes: webp.length, width: 48, height: 48, ffmpegVersion: "ffmpeg 6.1" } },
    pending: [ID.anchorPending, ID.pending].sort(),
  };
  return { root, current, previewStatus, anchorStatus };
}

test("currentMediaFileProblems accepts generated media bound to their status entries and absent pending media", async (t) => {
  const fixture = await mediaFixture(t);
  const completed = [];
  const result = currentMediaFileProblems({ ...fixture, isComplete: (record, path) => { completed.push([record.recordId, path]); return true; } });
  assert.deepEqual(result.problems, []);
  assert.equal(result.generatedAnchorBytes, 112);
  assert.deepEqual(completed.map(([id]) => id).sort(), [ID.generated, ID.anchorPending].sort());
  assert.ok(completed.every(([id, path]) => path === join(fixture.root, `previews/${id}.mp4`)));
});

test("currentMediaFileProblems rejects missing, incomplete or unbound generated media and any pending media file", async (t) => {
  const check = (fixture, options = {}) => currentMediaFileProblems({ ...fixture, isComplete: () => true, ...options }).problems.join("\n");
  let fixture = await mediaFixture(t);
  assert.match(check(fixture, { isComplete: () => false }), new RegExp(`Generated preview ${ID.generated} is missing or incomplete`));

  fixture = await mediaFixture(t);
  fixture.previewStatus.generated[ID.generated].previewSha256 = "b".repeat(64);
  assert.match(check(fixture), new RegExp(`Generated preview ${ID.generated} does not match its status entry`));

  fixture = await mediaFixture(t);
  await rm(join(fixture.root, `previews/${ID.generated}.mp4`));
  assert.match(check(fixture), new RegExp(`Generated preview ${ID.generated} is missing or incomplete`));

  fixture = await mediaFixture(t);
  await rm(join(fixture.root, `assets/record-anchors/${ID.generated}.webp`));
  assert.match(check(fixture), new RegExp(`Generated record anchor ${ID.generated} is missing`));

  fixture = await mediaFixture(t, { anchorBytes: Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(2100)]) });
  assert.match(check(fixture), new RegExp(`Generated record anchor fixity or byte limit failed: ${ID.generated}`));

  fixture = await mediaFixture(t, { anchorBytes: Buffer.alloc(120, 3) });
  assert.match(check(fixture), new RegExp(`Generated record anchor fixity or byte limit failed: ${ID.generated}`));

  fixture = await mediaFixture(t);
  fixture.anchorStatus.generated[ID.generated].sourceSha256 = "c".repeat(64);
  assert.match(check(fixture), new RegExp(`Invalid generated record anchor binding: ${ID.generated}`));

  fixture = await mediaFixture(t);
  fixture.anchorStatus.generated[ID.generated].sourceIntegrityReference = "xet-other";
  assert.match(check(fixture), new RegExp(`Invalid generated record anchor binding: ${ID.generated}`));

  fixture = await mediaFixture(t);
  await writeFile(join(fixture.root, `previews/${ID.pending}.mp4`), "x");
  assert.match(check(fixture), new RegExp(`Pending record ${ID.pending} must not have previews/${ID.pending}\\.mp4`));

  fixture = await mediaFixture(t);
  await writeFile(join(fixture.root, `assets/record-anchors/${ID.pending}.webp`), "x");
  assert.match(check(fixture), new RegExp(`Pending record ${ID.pending} must not have assets/record-anchors/${ID.pending}\\.webp`));

  fixture = await mediaFixture(t);
  await writeFile(join(fixture.root, `assets/record-anchors/${ID.anchorPending}.webp`), "x");
  assert.match(check(fixture), new RegExp(`Pending record ${ID.anchorPending} must not have assets/record-anchors/${ID.anchorPending}\\.webp`));
});

test("pendingMediaMessage reports pending previews and record anchors, or null when none remain", () => {
  const status = (n) => ({ pending: Object.fromEntries(Array.from({ length: n }, (_, i) => [`tla-${i}`, {}])) });
  const anchors = (n) => ({ pending: Array.from({ length: n }, (_, i) => `tla-${i}`) });
  assert.equal(pendingMediaMessage(status(0), anchors(0)), null);
  assert.equal(pendingMediaMessage(status(24), anchors(24)), "Pending previews remain: 24 (record anchors pending: 24)");
  assert.equal(pendingMediaMessage(status(0), anchors(3)), "Pending previews remain: 0 (record anchors pending: 3)");
});

test("unregisteredMediaProblems accepts frozen historical media, generated current media and run-named provenance notes", async (t) => {
  const fixture = await mediaFixture(t);
  const historical = `tla-${"5".repeat(16)}`;
  await writeFile(join(fixture.root, `previews/${historical}.mp4`), "h");
  await writeFile(join(fixture.root, `assets/record-anchors/${historical}.webp`), "h");
  await mkdir(join(fixture.root, "previews/provenance"), { recursive: true });
  for (const name of ["38037907030-1.txt", "39018008868-2.txt", "2026-10-23-source-previews.json"]) {
    await writeFile(join(fixture.root, "previews/provenance", name), "x");
  }
  await writeFile(join(fixture.root, "previews/manifest.json"), "{}");
  await writeFile(join(fixture.root, "previews/current-manifest.json"), "{}");
  const problems = unregisteredMediaProblems({ root: fixture.root, historicalIds: [historical],
    previewStatus: fixture.previewStatus, anchorStatus: fixture.anchorStatus });
  assert.deepEqual(problems, []);
  // Without the directories there is nothing to report.
  const empty = await mkdtemp(join(tmpdir(), "tla-unregistered-empty-"));
  t.after(() => rm(empty, { recursive: true, force: true }));
  assert.deepEqual(unregisteredMediaProblems({ root: empty, historicalIds: [], previewStatus: { generated: {} }, anchorStatus: { generated: {} } }), []);
});

test("unregisteredMediaProblems rejects any tla preview or anchor outside the historical and generated records, of any size", async (t) => {
  const junk = "tla-0123456789abcdef";
  const check = async (setup) => {
    const fixture = await mediaFixture(t);
    await setup(fixture);
    return unregisteredMediaProblems({ root: fixture.root, historicalIds: [ID.inherited],
      previewStatus: fixture.previewStatus, anchorStatus: fixture.anchorStatus }).join("\n");
  };
  assert.match(await check((f) => writeFile(join(f.root, `previews/${junk}.mp4`), Buffer.alloc(4000, 1))),
    new RegExp(`Unregistered preview previews/${junk}\\.mp4: its record is neither historical nor listed as generated in previews/current-manifest\\.json`));
  assert.match(await check((f) => writeFile(join(f.root, `previews/${junk}.mp4`), Buffer.alloc(20000, 1))),
    new RegExp(`Unregistered preview previews/${junk}\\.mp4`));
  assert.match(await check((f) => writeFile(join(f.root, `assets/record-anchors/${junk}.webp`), "x")),
    new RegExp(`Unregistered record anchor assets/record-anchors/${junk}\\.webp: its record is neither historical nor listed as generated in assets/record-anchors/current-manifest\\.json`));
  // A record pending in the current layer is not generated, so its file is unregistered too.
  assert.match(await check((f) => writeFile(join(f.root, `previews/${ID.pending}.mp4`), "x")),
    new RegExp(`Unregistered preview previews/${ID.pending}\\.mp4`));
  // A generated preview does not register an anchor of the same record (and vice versa).
  assert.match(await check((f) => writeFile(join(f.root, `assets/record-anchors/${ID.anchorPending}.webp`), "x")),
    new RegExp(`Unregistered record anchor assets/record-anchors/${ID.anchorPending}\\.webp`));
  assert.match(await check((f) => writeFile(join(f.root, "previews/tla-.mp4"), "x")), /Unregistered preview previews\/tla-\.mp4/);
  for (const name of ["evil.txt", "1.txt", "0-1.txt", "12-0.txt", "12-1-2.txt", "12-1.txt.txt", "-12-1.txt", "tla-0123456789abcdef.txt"]) {
    assert.match(await check(async (f) => {
      await mkdir(join(f.root, "previews/provenance"), { recursive: true });
      await writeFile(join(f.root, "previews/provenance", name), "x");
    }), new RegExp(`Preview provenance note previews/provenance/${name.replace(/[.]/g, "\\.")} is not named <run id>-<run attempt>\\.txt as tools/publish-previews\\.sh writes it`), name);
  }
});
