// Gated-media error texts and static-page source notices (spec 4.3, 4.4, 5.6, 6.5;
// ADDENDUM A4). Every text is compared with assets/source-notices.js, the single
// source of truth; no older spec string is copied here.
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { UI_TEXTS, renderNoticeBlock, stripNoticeBlock } from "../assets/source-notices.js";
import { sourceErrorMessage } from "../assets/real-time-player.js";
import { pageNotices, renderPageNotices } from "../tools/page-notices.mjs";
import {
  STATIC_NOTICE_PAGES,
  insertNoticeBlock,
  main as applyStaticNotices,
  staticNoticeProblems,
} from "../tools/apply-static-notices.mjs";

const root = new URL("../", import.meta.url);
const cwd = fileURLToPath(root);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const FREEZE_BASE = JSON.parse(read("data/projections.json")).freeze.base;
const freezeBaseBytes = (page) => execFileSync("git", ["show", `${FREEZE_BASE}:${page}`], { cwd, maxBuffer: 32 * 1024 * 1024 });
const IMPORT_TOKEN = "?v=hf-v2.1.1-2ec2ff325edf";
const STATIC_PAGES = ["drawings.html", "inspection/index.html", "inspection/native.html"];
const ANCHORS = {
  "drawings.html": "<h1>Drawing photographs</h1>",
  "inspection/index.html": "<h1>Inspect the recording.</h1>",
  "inspection/native.html": "<h1>Follow the recording. Inspect the detail.</h1>",
};

// Returns the single source line that starts with `prefix` (after indentation).
function singleLine(text, prefix) {
  const lines = text.split("\n").filter((line) => line.trimStart().startsWith(prefix));
  assert.equal(lines.length, 1, `expected exactly one line starting with ${prefix}`);
  return lines[0].trim();
}

// ---------------------------------------------------------------- real-time player

test("sourceErrorMessage maps media error codes 2, 3 and 4 to their UI_TEXTS", () => {
  assert.equal(sourceErrorMessage(2), UI_TEXTS.rtSourceNetwork);
  assert.equal(sourceErrorMessage(3), UI_TEXTS.rtSourceDecode);
  assert.equal(sourceErrorMessage(4), UI_TEXTS.rtSourceUnsupported);
});

test("sourceErrorMessage maps null, a missing code and any other code to rtSourceUnknown", () => {
  for (const code of [null, undefined, 0, 1, 5, "2", NaN]) {
    assert.equal(sourceErrorMessage(code), UI_TEXTS.rtSourceUnknown, `code ${String(code)}`);
  }
});

test("the real-time player reads its texts from the shared module and drops the old codec-only text", () => {
  const player = read("assets/real-time-player.js");
  assert.ok(player.includes(`import { UI_TEXTS } from "./source-notices.js${IMPORT_TOKEN}";`));
  assert.ok(player.includes("sourceErrorMessage("));
  assert.ok(player.includes("UI_TEXTS.rtSourceUnsupported"));
  assert.ok(player.includes("fail(sourceErrorMessage(video.error?.code ?? null))"), "play() rejection path");
  assert.ok(player.includes('video.addEventListener("error", () => fail(sourceErrorMessage(video.error?.code)));'));
  assert.ok(!player.includes('fail("This browser could not play the source format or codec.")'));
  assert.ok(!player.includes("The original source could not be loaded over the network.\""));
});

// ---------------------------------------------------------------- inspection pilot

test("inspection/app.js inlines the decode and access texts behind v.error?.code===3", () => {
  const app = read("inspection/app.js");
  assert.ok(app.includes("v.error?.code===3"));
  assert.ok(app.includes(UI_TEXTS.inspectionSourceDecode));
  assert.ok(app.includes(UI_TEXTS.inspectionSourceAccess));
  assert.equal(
    singleLine(app, "v.onerror="),
    `v.onerror=()=>{if(myRequest===request)$('seek-status').textContent=v.error?.code===3?'${UI_TEXTS.inspectionSourceDecode}':'${UI_TEXTS.inspectionSourceAccess}';};`,
  );
});

test("the inspection source error handler shows the decode text only for code 3", () => {
  const statement = singleLine(read("inspection/app.js"), "v.onerror=");
  const run = (error, current = 1) => {
    const elements = { "seek-status": { textContent: "unchanged" } };
    const context = vm.createContext({ v: { error }, myRequest: current, request: 1, $: (id) => elements[id] });
    vm.runInContext(statement, context);
    context.v.onerror();
    return elements["seek-status"].textContent;
  };
  assert.equal(run({ code: 3 }), UI_TEXTS.inspectionSourceDecode);
  for (const error of [{ code: 1 }, { code: 2 }, { code: 4 }, null]) assert.equal(run(error), UI_TEXTS.inspectionSourceAccess);
  assert.equal(run({ code: 3 }, 2), "unchanged", "a superseded request leaves the status alone");
});

test("the inspection sample error (app.js:59) is UI_TEXTS.inspectionSampleError", () => {
  const app = read("inspection/app.js");
  const statement = singleLine(app, "img.onerror=");
  assert.equal(
    statement,
    `img.onerror=()=>{if(loadId===imageRequest){$('resolution-note').textContent='${UI_TEXTS.inspectionSampleError}';$('frame-viewport').setAttribute('aria-busy','false');}};`,
  );
  const elements = { "resolution-note": { textContent: "" }, "frame-viewport": { setAttribute(name, value) { this[name] = value; } } };
  const context = vm.createContext({ img: {}, loadId: 4, imageRequest: 4, $: (id) => elements[id] });
  vm.runInContext(statement, context);
  context.img.onerror();
  assert.equal(elements["resolution-note"].textContent, UI_TEXTS.inspectionSampleError);
  assert.equal(elements["frame-viewport"]["aria-busy"], "false");
});

test("inspection/native-app.js reports UI_TEXTS.nativeFrameError for a failed native PNG", () => {
  const app = read("inspection/native-app.js");
  assert.ok(app.includes(UI_TEXTS.nativeFrameError));
  const start = app.indexOf("  image.onerror = () => {\n");
  assert.ok(start >= 0, "image.onerror handler");
  const end = app.indexOf("\n  };\n", start);
  const handler = app.slice(start, end + "\n  };".length);
  const elements = { "native-viewport": { setAttribute(name, value) { this[name] = value; } }, "native-retry": { hidden: true } };
  const calls = [];
  const context = vm.createContext({
    image: { hidden: false }, version: 7, loadVersion: 7,
    $: (id) => elements[id], status: (...args) => calls.push(args),
  });
  vm.runInContext(handler, context);
  context.image.onerror();
  assert.deepEqual(calls, [[UI_TEXTS.nativeFrameError, "error"]]);
  assert.equal(context.image.hidden, true);
  assert.equal(elements["native-retry"].hidden, false);
});

test("no inspection or player script claims gated PNGs remain usable or that access only may be needed", () => {
  for (const path of ["inspection/app.js", "inspection/native-app.js", "assets/real-time-player.js"]) {
    const text = read(path);
    assert.ok(!/remain usable/i.test(text), `${path}: remain usable`);
    assert.ok(!/may require approved access/i.test(text), `${path}: may require approved access`);
  }
});

// ---------------------------------------------------------------- static page notices

test("the static notice tool covers exactly the three spec 4.4 pages and anchors", () => {
  assert.deepEqual({ ...STATIC_NOTICE_PAGES }, ANCHORS);
  assert.ok(Object.isFrozen(STATIC_NOTICE_PAGES));
});

for (const page of STATIC_PAGES) {
  test(`${page}: stripping the notice block restores the freeze-base bytes`, () => {
    const bytes = readFileSync(new URL(page, root));
    assert.ok(Buffer.from(stripNoticeBlock(bytes.toString("utf8")), "utf8").equals(freezeBaseBytes(page)));
  });

  test(`${page}: the only change is the registry's notice block directly after its anchor`, () => {
    const html = read(page);
    const base = freezeBaseBytes(page).toString("utf8");
    const block = renderPageNotices(page);
    assert.equal(block, renderNoticeBlock(pageNotices(page)));
    assert.ok(pageNotices(page).includes("gated-access"));
    assert.equal(html, base.replace(ANCHORS[page], ANCHORS[page] + block));
    assert.equal(base.split(ANCHORS[page]).length, 2, "anchor occurs once in the freeze base");
  });
}

test("drawings.html keeps its stylesheet token", () => {
  assert.ok(read("drawings.html").includes('href="assets/style.css?v=20261020-owner-rotation"'));
});

test("insertNoticeBlock inserts after a single anchor and refreshes a stale block", () => {
  const base = "<body>\n<h1>Title</h1>\n<p>x</p>\n</body>\n";
  const fresh = renderNoticeBlock(["historical-source", "gated-access"]);
  const stale = renderNoticeBlock(["pinned-snapshot"]);
  const once = insertNoticeBlock(base, "<h1>Title</h1>", fresh);
  assert.equal(once, `<body>\n<h1>Title</h1>${fresh}\n<p>x</p>\n</body>\n`);
  assert.equal(stripNoticeBlock(once), base);
  assert.equal(insertNoticeBlock(once, "<h1>Title</h1>", fresh), once, "idempotent");
  const staleSomewhere = base.replace("<p>x</p>", `<p>x</p>${stale}`);
  assert.equal(insertNoticeBlock(staleSomewhere, "<h1>Title</h1>", fresh), once, "a stale block anywhere is replaced");
  assert.throws(() => insertNoticeBlock(base, "<h1>Other</h1>", fresh), /exactly once/);
  assert.throws(() => insertNoticeBlock(base + base, "<h1>Title</h1>", fresh), /exactly once/);
  assert.throws(() => insertNoticeBlock(`${once}${stale}`, "<h1>Title</h1>", fresh), /Expected exactly one source-notice block/);
});

test("staticNoticeProblems flags extra edits, a wrong block, a moved block and a missing block", () => {
  const anchor = "<h1>Title</h1>";
  const base = "<body>\n<h1>Title</h1>\n<p>x</p>\n</body>\n";
  const block = renderNoticeBlock(["historical-source", "gated-access"]);
  const good = insertNoticeBlock(base, anchor, block);
  assert.deepEqual(staticNoticeProblems("p.html", good, base, block, anchor), []);
  const problems = (html) => staticNoticeProblems("p.html", html, base, block, anchor).join("\n");
  assert.match(problems(good.replace("<p>x</p>", "<p>y</p>")), /p\.html: differs from the freeze base beyond its source-notice block/);
  assert.match(problems(insertNoticeBlock(base, anchor, renderNoticeBlock(["gated-access"]))), /p\.html: source-notice block does not match/);
  assert.match(problems(base.replace("<p>x</p>", `<p>x</p>${block}`)), /p\.html: source-notice block is not directly after <h1>Title<\/h1>/);
  assert.match(problems(base), /p\.html: Expected exactly one source-notice block/);
  assert.match(staticNoticeProblems("p.html", good, base.replace(anchor, ""), block, anchor).join("\n"), /p\.html: anchor <h1>Title<\/h1> must occur exactly once in the freeze base/);
});

test("main --write inserts the registry blocks into freeze-base pages, then --check passes; bad usage exits 1", () => {
  const files = new Map(STATIC_PAGES.map((page) => [page, freezeBaseBytes(page)]));
  const output = [];
  const deps = {
    readPage: (page) => files.get(page),
    writePage: (page, bytes) => files.set(page, Buffer.from(bytes)),
    log: (line) => output.push(line),
    error: (line) => output.push(`ERR ${line}`),
  };
  assert.equal(applyStaticNotices(["--check"], deps), 1, "freeze-base pages lack the notices");
  assert.ok(output.some((line) => /Expected exactly one source-notice block/.test(line)));
  output.length = 0;
  assert.equal(applyStaticNotices(["--write"], deps), 0);
  for (const page of STATIC_PAGES) assert.equal(files.get(page).toString("utf8"), read(page));
  assert.equal(applyStaticNotices(["--check"], deps), 0);
  assert.ok(output.some((line) => line.startsWith("CHECK PASS: ")));
  assert.equal(applyStaticNotices([], deps), 1);
  assert.equal(applyStaticNotices(["--write", "--check"], deps), 1);
});

test("node tools/apply-static-notices.mjs --check passes on the repository", () => {
  const result = spawnSync(process.execPath, ["tools/apply-static-notices.mjs", "--check"], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /^CHECK PASS: static source notices match data\/projections\.json and freeze base [0-9a-f]{40} for 3 pages$/m);
});
