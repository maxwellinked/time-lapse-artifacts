// Runs tools/validate.mjs on the real repository and checks the layered summary
// (spec section 7, V3-V7 and V14). The historical keys keep their historical
// values; the current layer, the merged browse list and the registry are added.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test, { before } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const CURRENT_REVISION = "2ec2ff325edffc171e942148c8123b00940f7a32";
const HISTORICAL_REVISION = "c8a93d435ebd3e32f6041611102df59e09c84942";
// Spec 1.5: 1,364 current records keep their frozen preview identity; the other
// 24 were added in Hugging Face v2.1.1 and start out pending.
const NEW_RECORDS = 24;

function runValidate(extraEnv = {}) {
  const env = { ...process.env };
  delete env.REQUIRE_PREVIEWS;
  delete env.REQUIRE_NO_PENDING;
  Object.assign(env, extraEnv);
  return new Promise((resolve) => {
    execFile(process.execPath, ["tools/validate.mjs"], { cwd: root, env, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr }));
  });
}

function mediaStatus() {
  const previews = JSON.parse(readFileSync(join(root, "previews/current-manifest.json"), "utf8"));
  const anchors = JSON.parse(readFileSync(join(root, "assets/record-anchors/current-manifest.json"), "utf8"));
  return {
    pendingPreviews: Object.keys(previews.pending).length,
    generatedPreviews: Object.keys(previews.generated).length,
    pendingAnchors: anchors.pending.length,
  };
}

let plain;
let requirePreviews;
let requireNoPending;
before(async () => {
  [plain, requirePreviews, requireNoPending] = await Promise.all([
    runValidate(),
    runValidate({ REQUIRE_PREVIEWS: "1" }),
    runValidate({ REQUIRE_PREVIEWS: "1", REQUIRE_NO_PENDING: "1" }),
  ]);
});

test("validate.mjs reports status valid with the unchanged historical summary keys", () => {
  assert.equal(plain.code, 0, plain.stderr);
  const summary = JSON.parse(plain.stdout);
  assert.equal(summary.status, "valid");
  assert.equal(summary.records, 1419);
  assert.equal(summary.previews, 1419);
  assert.equal(summary.recordAnchors, 1419);
  assert.equal(summary.sourceRevision, HISTORICAL_REVISION);
  assert.equal(summary.previewMode, "deterministic-motion-clips");
  for (const key of ["unknownFinishTimes", "recordAnchorBytes", "heroAnchorBytes", "photographPreviews",
    "displayedDrawingReferences", "displayedDrawingPhotographs"]) {
    assert.ok(Number.isSafeInteger(summary[key]) && summary[key] >= 0, key);
  }
});

test("validate.mjs adds the current layer, the merged browse list and the registry to the summary", () => {
  const summary = JSON.parse(plain.stdout);
  const media = mediaStatus();
  assert.deepEqual(Object.keys(summary.current).slice(0, 5),
    ["records", "sourceRevision", "inheritedPreviews", "generatedPreviews", "pendingPreviews"]);
  assert.equal(summary.current.records, 1388);
  assert.equal(summary.current.sourceRevision, CURRENT_REVISION);
  assert.equal(summary.current.inheritedPreviews, 1364);
  assert.equal(summary.current.generatedPreviews + summary.current.pendingPreviews, NEW_RECORDS);
  assert.equal(summary.current.pendingPreviews, media.pendingPreviews);
  assert.equal(summary.current.generatedPreviews, media.generatedPreviews);
  // Until an access-approved build generates their previews, all 24 are pending.
  if (media.generatedPreviews === 0) assert.equal(summary.current.pendingPreviews, 24);
  assert.equal(summary.historicalOnly, 55);
  assert.equal(summary.merged, 1443);
  assert.equal(summary.registry.projections, 12);
  assert.ok(Number.isSafeInteger(summary.registry.frozenPaths) && summary.registry.frozenPaths > 0);
});

test("REQUIRE_PREVIEWS=1 accepts the frozen pack plus generated previews while records stay pending", () => {
  assert.equal(requirePreviews.code, 0, requirePreviews.stderr);
  const summary = JSON.parse(requirePreviews.stdout);
  assert.equal(summary.status, "valid");
  assert.equal(summary.previews, 1419);
});

test("REQUIRE_PREVIEWS=1 REQUIRE_NO_PENDING=1 fails only with the pending message while media is pending", () => {
  const media = mediaStatus();
  if (media.pendingPreviews === 0 && media.pendingAnchors === 0) {
    assert.equal(requireNoPending.code, 0, requireNoPending.stderr);
    return;
  }
  assert.notEqual(requireNoPending.code, 0);
  assert.equal(requireNoPending.stdout, "");
  assert.match(requireNoPending.stderr, new RegExp(`Error: Pending previews remain: ${media.pendingPreviews}\\b`));
  if (media.generatedPreviews === 0) assert.match(requireNoPending.stderr, /Pending previews remain: 24/);
  // The pending message is the only failure: no other validator error is thrown.
  assert.equal((requireNoPending.stderr.match(/^Error: /gm) ?? []).length, 1);
});
