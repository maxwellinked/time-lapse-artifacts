// Inserts or refreshes the registry's source-notice block on the three
// hand-written historical or pinned pages (spec 4.4, 5.6), and checks that the
// block is the only difference from the freeze base.
//
//   node tools/apply-static-notices.mjs --write   insert or refresh, then check
//   node tools/apply-static-notices.mjs --check   check only; writes nothing
//
// The notice kinds come from data/projections.json (pages); the texts and the
// block format come from assets/source-notices.js. Nothing is fetched.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripNoticeBlock } from "../assets/source-notices.js";
import { renderPageNotices } from "./page-notices.mjs";
import { REGISTRY_PATH, ROOT, loadRegistry } from "./projection-registry.mjs";

// page -> anchor; the block goes immediately after the anchor, which must occur once.
export const STATIC_NOTICE_PAGES = Object.freeze({
  "drawings.html": "<h1>Drawing photographs</h1>",
  "inspection/index.html": "<h1>Inspect the recording.</h1>",
  "inspection/native.html": "<h1>Follow the recording. Inspect the detail.</h1>",
});

// Same pattern as stripNoticeBlock in assets/source-notices.js.
const NOTICE_BLOCKS = /\n<section class="source-notices" data-notice-block="v1"[^>]*>[\s\S]*?\n<\/section>/g;
const USAGE = "Usage: node tools/apply-static-notices.mjs --write | --check";
// ignoreBOM keeps a leading U+FEFF in the text, so a byte-order mark added to a
// page (or present at the freeze base) is a difference the check reports.
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function occurrences(text, part) {
  return text.split(part).length - 1;
}

function noticeBlocks(html) {
  return html.match(NOTICE_BLOCKS) ?? [];
}

// Removes an existing block (wherever it is), then inserts `block` directly after
// the single `anchor`. Throws on a missing or repeated anchor or on several blocks.
export function insertNoticeBlock(html, anchor, block) {
  const text = noticeBlocks(html).length === 0 ? html : stripNoticeBlock(html);
  const parts = text.split(anchor);
  if (parts.length !== 2) throw new Error(`Notice anchor ${anchor} must occur exactly once`);
  return parts[0] + anchor + block + parts[1];
}

// Returns every reason why `html` is not `baseHtml` plus `block` after `anchor`.
export function staticNoticeProblems(page, html, baseHtml, block, anchor = STATIC_NOTICE_PAGES[page]) {
  if (occurrences(baseHtml, anchor) !== 1) {
    return [`${page}: anchor ${anchor} must occur exactly once in the freeze base`];
  }
  let stripped;
  try {
    stripped = stripNoticeBlock(html);
  } catch (error) {
    return [`${page}: ${error.message}`];
  }
  const problems = [];
  if (stripped !== baseHtml) problems.push(`${page}: differs from the freeze base beyond its source-notice block`);
  if (noticeBlocks(html)[0] !== block) problems.push(`${page}: source-notice block does not match the notices listed in ${REGISTRY_PATH}`);
  if (problems.length === 0 && html !== insertNoticeBlock(baseHtml, anchor, block)) {
    problems.push(`${page}: source-notice block is not directly after ${anchor}`);
  }
  return problems;
}

function decode(page, bytes, where) {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw new Error(`${page} is not valid UTF-8 ${where}`);
  }
}

function gitShow(root, base, page) {
  try {
    return execFileSync("git", ["show", `${base}:${page}`], { cwd: root, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 });
  } catch {
    throw new Error(`Freeze base ${base} does not provide ${page}; fetch full history`);
  }
}

export function main(argv = process.argv.slice(2), {
  root = ROOT,
  readPage = (page) => readFileSync(join(root, page)),
  writePage = (page, bytes) => writeFileSync(join(root, page), bytes),
  readBase = null,
  log = console.log,
  error = console.error,
} = {}) {
  if (argv.length !== 1 || !["--write", "--check"].includes(argv[0])) {
    error(USAGE);
    return 1;
  }
  try {
    const base = loadRegistry(root).freeze?.base;
    if (typeof base !== "string" || !/^[0-9a-f]{40}$/.test(base)) throw new Error(`${REGISTRY_PATH} has no full freeze.base commit`);
    const baseBytes = readBase ?? ((page) => gitShow(root, base, page));
    const problems = [];
    for (const [page, anchor] of Object.entries(STATIC_NOTICE_PAGES)) {
      const block = renderPageNotices(page, root);
      const before = readPage(page);
      let html = decode(page, before, "in the working tree");
      if (argv[0] === "--write") {
        html = insertNoticeBlock(html, anchor, block);
        const after = Buffer.from(html, "utf8");
        if (!after.equals(before)) {
          writePage(page, after);
          log(`WROTE ${page}`);
        } else log(`UNCHANGED ${page}`);
      }
      const baseHtml = decode(page, baseBytes(page), `at freeze base ${base}`);
      problems.push(...staticNoticeProblems(page, html, baseHtml, block, anchor));
    }
    if (problems.length) {
      for (const problem of problems) error(`CHECK FAIL: ${problem}`);
      return 1;
    }
    const count = Object.keys(STATIC_NOTICE_PAGES).length;
    log(`CHECK PASS: static source notices match ${REGISTRY_PATH} and freeze base ${base} for ${count} pages`);
    return 0;
  } catch (failure) {
    error(failure.message);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
