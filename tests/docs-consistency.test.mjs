// The maintained documentation must describe the repository as it now stands.
// Counts, pins, page notices, projection events and record fields are read from
// the committed registry, index and notice module, so a later change that
// leaves the documentation behind fails here. Hugging Face facts that this
// repository does not hold (DOI scopes, CI runs) are pinned as literals.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SOURCE_EVENTS } from "../assets/source-notices.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const DOCS = [
  "README.md",
  "docs/hf-v2.1.1-sync.md",
  "Access-&-Reproducibility.md",
  "Metadata-&-Provenance.md",
  "Repository-Structure.md",
  "License-&-Citation.md",
];
const read = (path) => readFileSync(join(root, path), "utf8");
// Whitespace-normalized, so a phrase broken across lines still matches.
const flat = (text) => text.replace(/\s+/g, " ");
const docs = Object.fromEntries(DOCS.map((path) => [path, read(path)]));
const registry = JSON.parse(read("data/projections.json"));
const current = JSON.parse(read("data/current/records.json"));
const COUNT = new Intl.NumberFormat("en-US");
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function withoutCode(text) {
  return text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "");
}

// The text from a heading line to the next heading of the same or a higher level.
function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === heading);
  assert.ok(start >= 0, `missing heading ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = lines[index].match(/^(#+) /);
    if (match && match[1].length <= level) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

function tableRows(text) {
  return text
    .split("\n")
    .filter((line) => /^\|.*\|$/.test(line) && !/^\|[-\s|]+\|$/.test(line))
    .map((line) => line.slice(1, -1).split("|").map((cell) => cell.trim()));
}

// GitHub's heading anchors: lower case, punctuation removed, spaces to hyphens,
// with -1, -2 ... on repeats.
function anchors(text) {
  const seen = new Map();
  const result = new Set();
  for (const line of withoutCode(text).split("\n")) {
    const match = line.match(/^#{1,6} (.+?)\s*#*\s*$/);
    if (!match) continue;
    const base = match[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
      .replace(/\s/g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    result.add(count ? `${base}-${count}` : base);
  }
  return result;
}

test("the 24 pending records are not described as added to Hugging Face at v2.1.1", () => {
  const stale = [
    /\b(?:records?|recordings?) new (?:in|at) v2\.1\.1/i,
    /\bnew in v2\.1\.1\b/i,
    /\b24 new (?:records|recordings)\b/i,
  ];
  for (const [path, text] of Object.entries(docs)) {
    for (const pattern of stale) assert.doesNotMatch(flat(text), pattern, `${path}: ${pattern}`);
  }
  // They were ingested at v1.0.0 (b87799a) and are new only relative to c8a93d4.
  for (const path of ["README.md", "docs/hf-v2.1.1-sync.md", "Metadata-&-Provenance.md"]) {
    const text = flat(docs[path]);
    assert.match(text, /ingested on Hugging Face at v1\.0\.0/, path);
    assert.match(text, /b87799a/, path);
    assert.match(text, /c8a93d4/, path);
  }
});

test("the DOI scopes are stated as Hugging Face publishes them", () => {
  for (const [path, text] of Object.entries(docs)) {
    const prose = flat(text);
    assert.doesNotMatch(prose, /not yet stated|does not yet state|ambiguous which DOI/i, path);
  }
  for (const path of ["README.md", "License-&-Citation.md", "docs/hf-v2.1.1-sync.md"]) {
    const text = flat(docs[path]);
    for (const value of [
      "10.57967/hf/10529",
      "f6d92df35b8f9dd25e6ecd5289c73262080b0324",
      "10.57967/hf/10449",
      "0bbf65fc3024b412c76cd0e0076fce02618e4715",
    ]) {
      assert.ok(text.includes(value), `${path} lacks ${value}`);
    }
  }
  // The real Hugging Face defect: the v2.1.1 citeAs reuses the DOI of another snapshot.
  const followUps = section(docs["docs/hf-v2.1.1-sync.md"], "## Hugging Face follow-ups");
  assert.match(flat(followUps), /citeAs[^.]*10\.57967\/hf\/10529/);
});

test("the derived v2.0.0 commit is recorded as published", () => {
  const revision = SOURCE_EVENTS["derived-v2.0.0"].revision;
  assert.equal(registry.events["derived-v2.0.0"].revision, revision);
  const sync = flat(docs["docs/hf-v2.1.1-sync.md"]);
  assert.ok(sync.includes(revision), "the sync record names the derived v2.0.0 commit");
  for (const [path, text] of Object.entries(docs)) {
    assert.doesNotMatch(
      flat(text),
      /only the prefix `?f0e8021e`? is known|Exact commit unknown|derived v2\.0\.0 commit and date are not published/i,
      path,
    );
  }
});

test("the sync record reports the token-backed CI runs that passed", () => {
  const sync = flat(docs["docs/hf-v2.1.1-sync.md"]);
  assert.doesNotMatch(sync, /have not yet run/i);
  assert.doesNotMatch(sync, /If `croissant\.json` is not a git file at that commit/);
  for (const value of [
    "49978161084",
    "49985222197",
    "8944a3d",
    "CHECK PASS: current index matches Hugging Face v2.1.1 inputs (1388 records)",
  ]) {
    assert.ok(sync.includes(value), `sync record lacks ${value}`);
  }
});

test("downloads are described as checked against SHA256SUMS and metadata.csv size_bytes", () => {
  const header = read("tools/hf-download.mjs").split("\nimport ")[0];
  const stale = [
    /sha256 and size (?:in|match) `?SHA256SUMS/i,
    /SHA-256 and length equal the values published in SHA256SUMS/i,
  ];
  for (const [path, text] of [...Object.entries(docs), ["tools/hf-download.mjs", header]]) {
    for (const pattern of stale) assert.doesNotMatch(flat(text), pattern, `${path}: ${pattern}`);
  }
  for (const [path, text] of [
    ["README.md", docs["README.md"]],
    ["Access-&-Reproducibility.md", docs["Access-&-Reproducibility.md"]],
    ["tools/hf-download.mjs", header],
  ]) {
    assert.match(text, /size_bytes/, path);
  }
});

test("the freeze roots, their file count and the validator rules are documented as they stand", () => {
  const roots = registry.freeze.roots;
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", registry.freeze.base], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\n")
    .filter((path) => roots.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry)));
  for (const path of ["docs/hf-v2.1.1-sync.md", "Access-&-Reproducibility.md"]) {
    const text = flat(docs[path]);
    assert.match(text, new RegExp(`\\b${roots.length} (?:paths|freeze roots)\\b`), `${path} states ${roots.length} roots`);
    assert.doesNotMatch(text, /\b35 (?:paths|freeze roots)\b|\b3,821\b/, path);
    assert.ok(text.includes(COUNT.format(files.length)), `${path} states ${files.length} files`);
    for (const asset of ["assets/drawing-archive.js", "assets/photograph-downloads.js", "assets/selected-fronts.js"]) {
      assert.ok(roots.includes(asset));
      assert.ok(text.includes(asset), `${path} lacks ${asset}`);
    }
  }
  for (const path of ["README.md", "Access-&-Reproducibility.md", "docs/hf-v2.1.1-sync.md"]) {
    const text = flat(docs[path]);
    assert.ok(text.includes("<run id>-<run attempt>.txt"), `${path}: provenance note naming`);
    assert.match(text, /any size/, `${path}: unregistered media of any size`);
    assert.match(text, /DEFINITIONS/, `${path}: registry equals the DEFINITIONS build`);
  }
});

test("the sync record's page-notice and projection tables equal the registry", () => {
  const sync = docs["docs/hf-v2.1.1-sync.md"];
  const notices = new Map();
  for (const [page, cell] of tableRows(section(sync, "## Projections"))) {
    const name = page.match(/^`([^`]+\.html)`$/)?.[1];
    if (name) notices.set(name, cell.startsWith("none") ? [] : cell.split(", "));
  }
  assert.deepEqual([...notices.keys()].sort(), Object.keys(registry.pages).sort());
  for (const [page, entry] of Object.entries(registry.pages)) {
    assert.deepEqual(notices.get(page), entry.notices, page);
  }
  const projections = new Map();
  for (const [id, status, events] of tableRows(section(sync, "## Projections"))) {
    const name = id.match(/^`([a-z0-9-]+)`$/)?.[1];
    if (name && !name.includes(".")) projections.set(name, { status, events: events === "—" ? [] : events.split(", ") });
  }
  assert.deepEqual([...projections.keys()].sort(), registry.projections.map((entry) => entry.id).sort());
  for (const entry of registry.projections) {
    assert.deepEqual(projections.get(entry.id), { status: entry.status, events: entry.events }, entry.id);
  }
});

test("every current record field and its observed vocabulary is documented", () => {
  const keys = Object.keys(current.records[0]);
  assert.equal(keys.length, 29);
  const metadata = docs["Metadata-&-Provenance.md"];
  const fields = section(metadata, "## Current record fields (Hugging Face v2.1.1, December 17, 2026)");
  keys.forEach((key, index) => {
    if (index < 16) assert.ok(fields.includes(`\`${key}\``), key);
    else assert.match(fields, new RegExp(`^\\| ${index + 1} \\| \`${key}\` \\|`, "m"), key);
  });
  assert.match(flat(docs["README.md"]), new RegExp(`with ${keys.length} fields per record`));
  assert.match(flat(docs["Repository-Structure.md"]), new RegExp(`${keys.length} fields each`));
  for (const path of DOCS) assert.doesNotMatch(flat(docs[path]), /\b26 fields\b/, path);

  for (const [vocabulary, field] of [
    ["metadata.provenance_status", "provenanceStatus"],
    ["metadata.evidence_method", "evidenceMethod"],
  ]) {
    const entry = current.undeclaredVocabularies[vocabulary];
    assert.equal(entry.definitionPath, "SCHEMA.md");
    assert.equal(entry.hashBound, false);
    assert.ok(fields.includes(vocabulary), vocabulary);
    for (const value of entry.observed) {
      const count = current.records.filter((record) => record[field] === value).length;
      assert.match(fields, new RegExp(`^\\| \`${escape(value)}\` \\| ${escape(COUNT.format(count))} \\|`, "m"), value);
    }
    const blank = current.records.filter((record) => record[field] === null).length;
    assert.match(fields, new RegExp(`^\\| blank \\(\`null\`\\) \\| ${blank} \\|`, "m"), `${field} blank`);
  }
  const notes = current.records.filter((record) => record.recordNotes !== null).length;
  assert.ok(flat(fields).includes(`present on ${COUNT.format(notes)} records`));
  // The record-level qualification is projected now; only the other columns stay out of scope.
  assert.doesNotMatch(flat(docs["docs/hf-v2.1.1-sync.md"]), /The `notes` column of `metadata\.csv`/);
  for (const row of ["Record qualification", "Provenance status", "Evidence method"]) {
    assert.ok(section(metadata, "### Dialog rows").includes(row), row);
  }
});

test("README marks the procedures that write frozen files as historical", () => {
  const readme = docs["README.md"];
  assert.doesNotMatch(flat(readme), /remains the playback source pin/);
  for (const heading of ["### Confirmed work appends", "### Coordinated Standard and real-time additions"]) {
    const text = flat(section(readme, heading));
    assert.match(text, /Historical procedure/, heading);
    assert.match(text, /isolated checkout at the freeze base/, heading);
  }
  const previews = section(readme, "## Physical-reference display previews");
  const visual = previews.split("\n\n").find((paragraph) => paragraph.includes("generate-visual-anchors.mjs"));
  assert.match(flat(visual), /Historical procedure/);
  assert.match(flat(visual), /isolated checkout at the freeze base/);
  const record = previews.split("\n\n").find((paragraph) => paragraph.includes("generate-record-anchors.mjs"));
  assert.match(flat(record), /layered mode/i);
  assert.doesNotMatch(flat(record), /stages the complete set before replacing the current directory/);
  const drawing = flat(section(readme, "## One drawing, plane by plane"));
  assert.doesNotMatch(drawing, /85f7583c/, "the drawing-process derived files were not removed");
  assert.match(drawing, /63fe923/);
});

test("CI credential documentation matches the workflow steps", () => {
  const workflow = read(".github/workflows/validate-site.yml");
  const access = flat(docs["Access-&-Reproducibility.md"]);
  for (const name of ["Fetch accepted source ledger guard tests", "Check accepted source ledger path and symlink guards on Linux"]) {
    assert.ok(workflow.includes(`- name: ${name}\n`), `workflow step ${name}`);
    assert.ok(access.includes(name), `Access doc names ${name}`);
  }
  assert.match(access, /not an isolation boundary/);
  for (const [path, text] of Object.entries(docs)) {
    assert.doesNotMatch(flat(text), /\bfull recordings?\b/i, `${path}: the UI says source recording`);
  }
});

test("documentation links and anchors resolve", () => {
  const cache = new Map();
  const anchorsOf = (path) => {
    if (!cache.has(path)) cache.set(path, anchors(read(path)));
    return cache.get(path);
  };
  for (const [path, text] of Object.entries(docs)) {
    for (const [, target] of withoutCode(text).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|mailto:)/.test(target)) continue;
      const [file, fragment] = target.split("#");
      const resolved = file ? normalize(join(dirname(path), decodeURIComponent(file))) : path;
      assert.ok(existsSync(join(root, resolved)), `${path}: ${target} does not exist`);
      if (fragment !== undefined && resolved.endsWith(".md")) {
        assert.ok(anchorsOf(resolved).has(fragment), `${path}: ${target} has no anchor #${fragment}`);
      }
    }
  }
});

test("no token-like string appears in the documentation", () => {
  const patterns = [
    /\bhf_[A-Za-z0-9]{20,}/,
    /\bgh[pousr]_[A-Za-z0-9]{20,}/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/,
    /Authorization:\s*(?:Bearer|Basic)\s+[A-Za-z0-9+/=._-]{12,}/,
  ];
  for (const [path, text] of [...Object.entries(docs), ["tools/hf-download.mjs", read("tools/hf-download.mjs")]]) {
    for (const pattern of patterns) assert.doesNotMatch(text, pattern, `${path}: ${pattern}`);
  }
});
