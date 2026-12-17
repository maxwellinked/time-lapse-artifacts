// V8 for the four builder-generated historical pages: each page is its
// freeze-base bytes plus exactly one source-notice block, the block is the
// registry's notice list rendered by assets/source-notices.js, and every
// builder reproduces the freeze-base bytes when it is called without notices.
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stripNoticeBlock } from "../assets/source-notices.js";
import { pageNotices, renderPageNotices } from "../tools/page-notices.mjs";
import { buildRealTimeProjection, buildRealTimePage, loadRealTimePresentation } from "../tools/build-real-time-recordings.mjs";
import { buildClarificationPage } from "../tools/build-photograph-clarifications.mjs";
import { buildDrawingProcessPage, loadDrawingProcessInputs } from "../tools/build-drawing-process.mjs";

const root = new URL("../", import.meta.url);
const cwd = fileURLToPath(root);
const read = (path) => readFileSync(new URL(path, root));
const readJson = (path) => JSON.parse(read(path));
const FREEZE_BASE = readJson("data/projections.json").freeze.base;
const NOTICE_BLOCKS = /\n<section class="source-notices" data-notice-block="v1"[^>]*>[\s\S]*?\n<\/section>/g;
const freezeBase = (page) => execFileSync("git", ["show", `${FREEZE_BASE}:${page}`], { cwd, maxBuffer: 32 * 1024 * 1024 }).toString("utf8");

const recordData = readJson("data/records.json");
const realTime = buildRealTimeProjection(recordData, {
  manifest: readJson("data/real-time-source/manifest.json"),
  csv: read("data/real-time-source/metadata.csv"),
  sums: read("data/real-time-source/SHA256SUMS"),
});
const presentation = loadRealTimePresentation(realTime, recordData);
const clarificationInputs = [recordData, readJson("data/physical-references.json"), readJson("data/reference-link-evidence.json")];

const PAGES = {
  "real-time-recordings.html": {
    anchor: "<h1>Real-time recordings</h1>",
    build: (notices) => buildRealTimePage(realTime, recordData, null, notices),
    tool: "tools/build-real-time-recordings.mjs",
  },
  "real-time-viewing.html": {
    anchor: "<h1>Real-time recordings</h1>",
    build: (notices) => buildRealTimePage(realTime, recordData, presentation, notices),
    tool: "tools/build-real-time-recordings.mjs",
  },
  "photograph-clarifications.html": {
    anchor: "<h1>Photograph clarification list</h1>",
    build: (notices) => buildClarificationPage(...clarificationInputs, notices),
    tool: "tools/build-photograph-clarifications.mjs",
  },
  "drawing-process.html": {
    anchor: "<main id=\"main\">",
    build: (notices) => buildDrawingProcessPage({ ...loadDrawingProcessInputs(), notices }),
    tool: "tools/build-drawing-process.mjs",
  },
};

for (const [page, { anchor, build }] of Object.entries(PAGES)) {
  test(`${page}: stripping the notice block restores the freeze-base bytes`, () => {
    const html = read(page).toString("utf8");
    assert.equal(stripNoticeBlock(html), freezeBase(page));
  });

  test(`${page}: the single notice block is the registry's rendered notice list, directly after its anchor`, () => {
    const html = read(page).toString("utf8");
    const blocks = html.match(NOTICE_BLOCKS) ?? [];
    assert.equal(blocks.length, 1);
    const expected = renderPageNotices(page);
    assert.equal(blocks[0], expected);
    assert.ok(pageNotices(page).length > 0, "a stripToFreezeBase page lists at least one notice");
    for (const kind of pageNotices(page)) assert.ok(blocks[0].includes(`data-notice="${kind}"`), kind);
    assert.equal(html.split(anchor).length, 2, `anchor ${anchor} occurs exactly once`);
    assert.ok(html.includes(anchor + expected), "the block follows its anchor directly");
  });

  test(`${page}: the builder reproduces the freeze base without notices and the page with registry notices`, () => {
    assert.equal(build(null), freezeBase(page));
    assert.equal(build(undefined), freezeBase(page));
    assert.equal(build(pageNotices(page)), read(page).toString("utf8"));
  });
}

test("builders reject unknown notice kinds instead of printing an empty notice", () => {
  for (const { build } of Object.values(PAGES)) {
    assert.throws(() => build(["not-a-notice-kind"]), /Unknown source-notice kind/);
  }
});

test("each builder's --check path verifies the pages with their registry notices", () => {
  for (const tool of new Set(Object.values(PAGES).map(({ tool }) => tool))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, [tool, "--check"], { cwd, stdio: "pipe" }), tool);
  }
});
