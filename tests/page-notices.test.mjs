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
import { main as applyStaticNotices } from "../tools/apply-static-notices.mjs";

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

test("drawing-process.html does not say its derived files were removed: they are still on derived main", () => {
  const html = read("drawing-process.html").toString("utf8");
  assert.deepEqual(pageNotices("drawing-process.html"), ["historical-source", "gated-access"]);
  assert.equal(html.includes('data-notice="historical-derived"'), false);
  assert.equal(html.includes("85f7583c79618794048faa58fb8259b589a50e39"), false, "the removal pin is not this page's pin");
  assert.ok(html.includes("/time-lapse-artifacts-derived/resolve/63fe923cd4399f1612005c4f68dd2f29822de815/Drawing_Process/2026-11-13/"));
  assert.ok(pageNotices("inspection/native.html").includes("historical-derived"), "the native inspector's derived packs were removed");
});

test("apply-static-notices --check compares bytes: a byte-order mark added to a frozen page fails", () => {
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const run = (withBom) => {
    const errors = [];
    const logs = [];
    const code = applyStaticNotices(["--check"], {
      root: cwd,
      readPage: (page) => {
        const bytes = readFileSync(new URL(page, root));
        return withBom(page) ? Buffer.concat([BOM, bytes]) : bytes;
      },
      log: (message) => logs.push(message),
      error: (message) => errors.push(message),
    });
    return { code, errors: errors.join("\n"), logs: logs.join("\n") };
  };
  const clean = run(() => false);
  assert.equal(clean.code, 0, clean.errors);
  assert.match(clean.logs, /CHECK PASS/);
  for (const page of ["inspection/index.html", "drawings.html", "inspection/native.html"]) {
    const result = run((candidate) => candidate === page);
    assert.equal(result.code, 1, page);
    assert.match(result.errors, new RegExp(`CHECK FAIL: ${page.replace(/[.]/g, "\\.")}: differs from the freeze base beyond its source-notice block`));
    assert.doesNotMatch(result.logs, /CHECK PASS/);
  }
  // A BOM at the freeze base is a difference too.
  const base = (page) => execFileSync("git", ["show", `${FREEZE_BASE}:${page}`], { cwd, maxBuffer: 32 * 1024 * 1024 });
  const errors = [];
  const code = applyStaticNotices(["--check"], {
    root: cwd,
    readBase: (page) => (page === "drawings.html" ? Buffer.concat([BOM, base(page)]) : base(page)),
    log: () => {},
    error: (message) => errors.push(message),
  });
  assert.equal(code, 1);
  assert.match(errors.join("\n"), /CHECK FAIL: drawings\.html: differs from the freeze base beyond its source-notice block/);
});

// Most notice-bearing pages do not load assets/style.css, so the block itself
// carries the wrap rule: the 40-hex commits it quotes must not widen a phone page.
const WRAPPING_BLOCK_START = '\n<section class="source-notices" data-notice-block="v1" aria-label="Source status" style="overflow-wrap:anywhere">';

test("every registered notice block wraps its long commits without the site stylesheet", () => {
  const pages = Object.entries(readJson("data/projections.json").pages).filter(([, entry]) => entry.stripToFreezeBase === true);
  assert.deepEqual(pages.map(([page]) => page).sort(), ["drawing-process.html", "drawings.html", "inspection/index.html",
    "inspection/native.html", "photograph-clarifications.html", "real-time-recordings.html", "real-time-viewing.html"]);
  for (const [page] of pages) {
    const blocks = read(page).toString("utf8").match(NOTICE_BLOCKS) ?? [];
    assert.equal(blocks.length, 1, page);
    assert.ok(blocks[0].startsWith(WRAPPING_BLOCK_START), page);
    assert.equal(blocks[0], renderPageNotices(page), page);
  }
  assert.ok(stripNoticeBlock(`<h1>T</h1>${renderPageNotices("inspection/native.html")}\n`) === "<h1>T</h1>\n", "the strip pattern still matches");
});

test("inspection/native.html names the derived v2.0.0 commit in its historical-derived notice", () => {
  const html = read("inspection/native.html").toString("utf8");
  assert.ok(html.includes("at its v2.0.0 release (commit f0e8021e8586016ea2cbace7a3c265d07adb396e; release date not recorded here)"));
  assert.ok(!html.includes("exact commit and date not recorded here"));
});
