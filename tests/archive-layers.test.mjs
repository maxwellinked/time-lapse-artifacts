import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";

import { composeArchive, loadPreviewStatus } from "../assets/archive-layers.js";
import { deriveRecordingSequences } from "../assets/record-sequences.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const historical = read("data/records.json");
const historicalProjection = read("data/sequence-insertions.json");
const current = read("data/current/records.json");
const previewStatus = read("previews/current-manifest.json");

// SPEC section 1.5: the 24 records that are not in this site's historical index (c8a93d4)
// and start with pending media. Hugging Face ingested them at v1.0.0 (b87799a); they are
// in release v2.1.1 like every other current record.
const PENDING_IDS = [
  "tla-89d2fd85324c1e63", "tla-cb240d213f09bf8d", "tla-51983192c92eb86e", "tla-c9322467d8d924bc",
  "tla-e2fc0acc065d4d79", "tla-79c3a912219503b8", "tla-e0fc6cfc158ab857", "tla-38add102fe7b297f",
  "tla-838f9f2ae9133f81", "tla-ef30e2282b521959", "tla-b595fa1a1bb1978e", "tla-1f1dc8588c5d59c4",
  "tla-00bca219c18e62c2", "tla-f6e22f0d8923c0c9", "tla-3d660c4e90d4c84a", "tla-99315a82f5776fb1",
  "tla-f673a8576fbb72e7", "tla-a1ed7a59a2fbe966", "tla-d680c1ad0673096e", "tla-a19bcb64a615db77",
  "tla-81a1422189054b34", "tla-25b1c27d3a34ef9d", "tla-c15632520da3983e", "tla-8ce21e842946a06c",
];
const sorted = (values) => [...values].sort();
const timestamp = (record) => `${record.date}T${record.time ?? "00:00"}`;

function compose(overrides = {}) {
  return composeArchive({ historical, historicalProjection, current, previewStatus, ...overrides });
}

const archive = compose();

test("composeArchive merges the current index with the historical-only records", () => {
  assert.deepEqual(archive.counts, { current: 1388, historicalOnly: 55, merged: 1443 });
  assert.equal(archive.records.length, 1443);

  const currentIds = new Set(current.records.map((record) => record.recordId));
  const expectedHistoricalOnly = historical.records
    .filter((record) => !currentIds.has(record.recordId))
    .map((record) => record.recordId);
  assert.equal(expectedHistoricalOnly.length, 55);

  const mergedIds = archive.records.map((record) => record.recordId);
  assert.equal(new Set(mergedIds).size, 1443);
  assert.equal(archive.layers.size, 1443);
  const historicalLayer = mergedIds.filter((id) => archive.layers.get(id) === "historical");
  assert.deepEqual(sorted(historicalLayer), sorted(expectedHistoricalOnly));
  assert.deepEqual(
    sorted(mergedIds.filter((id) => archive.layers.get(id) === "current")),
    sorted(currentIds),
  );
  assert.ok([...archive.layers.values()].every((layer) => layer === "current" || layer === "historical"));

  // Shared records come from the current index, not the historical one.
  const byId = new Map(archive.records.map((record) => [record.recordId, record]));
  for (const record of current.records) assert.equal(byId.get(record.recordId), record);
  for (const record of historical.records) {
    if (!currentIds.has(record.recordId)) assert.equal(byId.get(record.recordId), record);
  }
});

test("pending media are the 24 new records, from the preview status and from the fallback", () => {
  assert.equal(PENDING_IDS.length, 24);
  assert.ok(archive.pendingMedia instanceof Set);
  // After a merge to main the previews workflow generates them: the live manifest lists
  // each of the 24 as pending or as generated, never both, and lists nothing else as pending.
  const pendingNow = Object.keys(previewStatus.pending);
  assert.deepEqual(sorted(archive.pendingMedia), sorted(pendingNow));
  assert.ok(pendingNow.every((recordId) => PENDING_IDS.includes(recordId)));
  for (const recordId of PENDING_IDS) {
    assert.notEqual(Object.hasOwn(previewStatus.pending, recordId), Object.hasOwn(previewStatus.generated, recordId), recordId);
  }

  for (const fallback of [compose({ previewStatus: null }), compose({ previewStatus: undefined })]) {
    assert.deepEqual(sorted(fallback.pendingMedia), sorted(PENDING_IDS));
  }
  const { previewStatus: _omitted, ...withoutStatus } = { historical, historicalProjection, current, previewStatus };
  assert.deepEqual(sorted(composeArchive(withoutStatus).pendingMedia), sorted(PENDING_IDS));
});

test("a valid preview status decides pending media; an invalid one uses the fallback", () => {
  // One pending record left, the other 23 marked generated: valid, and different from the fallback.
  const [stillPending, ...nowGenerated] = PENDING_IDS;
  const progressed = {
    ...previewStatus,
    generated: Object.fromEntries(nowGenerated.map((id) => [id, {}])),
    pending: { [stillPending]: previewStatus.pending[stillPending] },
  };
  assert.deepEqual([...compose({ previewStatus: progressed }).pendingMedia], [stillPending]);
  assert.deepEqual(
    [...compose({ previewStatus: { ...progressed, generated: { ...progressed.generated, [stillPending]: {} }, pending: {} } }).pendingMedia],
    [],
  );

  const invalid = {
    "wrong contract": { ...progressed, contract: "tla-layered-preview-status/v2" },
    "missing contract": { ...progressed, contract: undefined },
    "historical revision": { ...progressed, sourceRevision: historical.sourceRevision },
    "missing a current record": { ...progressed, inherited: progressed.inherited.slice(1) },
    "an unknown record": { ...progressed, pending: { ...progressed.pending, "tla-ffffffffffffffff": {} } },
    "a current record replaced by an unknown one": {
      ...progressed, inherited: ["tla-ffffffffffffffff", ...progressed.inherited.slice(1)],
    },
    "a current record replaced by a historical-only one": {
      ...progressed,
      inherited: [
        archive.records.find((r) => archive.layers.get(r.recordId) === "historical").recordId,
        ...progressed.inherited.slice(1),
      ],
    },
    "a historical-only record": {
      ...progressed,
      pending: { ...progressed.pending, [archive.records.find((r) => archive.layers.get(r.recordId) === "historical").recordId]: {} },
    },
    "a record listed twice": { ...progressed, inherited: [...progressed.inherited, stillPending] },
    "a duplicate inherited ID": { ...progressed, inherited: [...progressed.inherited, progressed.inherited[0]] },
    "inherited not an array": { ...progressed, inherited: {} },
    "generated not an object": { ...progressed, generated: null },
    "pending as an array": { ...progressed, pending: [stillPending] },
    "a string": "tla-layered-preview-status/v1",
    "an array": [progressed],
    "a number": 1388,
  };
  for (const [name, status] of Object.entries(invalid)) {
    assert.deepEqual(sorted(compose({ previewStatus: status }).pendingMedia), sorted(PENDING_IDS), name);
  }
});

test("the two sequence groups absent from the historical index have 11 and 13 members", () => {
  const members = (groupId) => [...archive.sequenceDetails]
    .filter(([, detail]) => detail.groupId === groupId)
    .map(([id, detail]) => ({ id, detail }));
  const first = members("recording-sequence:tla-89d2fd85324c1e63");
  const second = members("recording-sequence:tla-1f1dc8588c5d59c4");
  assert.equal(first.length, 11);
  assert.equal(second.length, 13);
  assert.ok(first.every(({ detail }) => detail.sequenceSize === 11));
  assert.ok(second.every(({ detail }) => detail.sequenceSize === 13));
  // Together the two groups are exactly the 24 new records.
  assert.deepEqual(sorted([...first, ...second].map(({ id }) => id)), sorted(PENDING_IDS));
});

test("only current records carry the Hugging Face record qualification and evidence fields", () => {
  const fields = ["recordNotes", "provenanceStatus", "evidenceMethod"];
  const currentById = new Map(current.records.map((record) => [record.recordId, record]));
  let historicalOnly = 0;
  for (const record of archive.records) {
    if (archive.layers.get(record.recordId) === "current") {
      for (const field of fields) {
        assert.ok(Object.hasOwn(record, field), `${record.recordId} ${field}`);
        assert.equal(record[field], currentById.get(record.recordId)[field]);
        assert.ok(record[field] === null || (typeof record[field] === "string" && record[field].length > 0));
      }
    } else {
      // A historical-only record never borrows current evidence.
      historicalOnly += 1;
      for (const field of fields) assert.ok(!Object.hasOwn(record, field), `${record.recordId} ${field}`);
    }
  }
  assert.equal(historicalOnly, 55);
});

test("historical-only sequence groups are namespaced: 8 groups holding 53 records", () => {
  const historicalGroups = new Map();
  for (const [id, detail] of archive.sequenceDetails) {
    if (!detail.groupId?.startsWith("historical:")) continue;
    assert.equal(archive.layers.get(id), "historical", id);
    historicalGroups.set(detail.groupId, (historicalGroups.get(detail.groupId) ?? 0) + 1);
  }
  assert.equal(historicalGroups.size, 8);
  assert.equal([...historicalGroups.values()].reduce((sum, size) => sum + size, 0), 53);

  // Current details are the current derivation without an insertion projection, unchanged.
  const currentDetails = deriveRecordingSequences(current.records, null, current.sourceRevision);
  const historicalDetails = deriveRecordingSequences(
    historical.records, historicalProjection, historical.sourceRevision,
  );
  for (const record of archive.records) {
    const id = record.recordId;
    if (archive.layers.get(id) === "current") {
      assert.deepEqual(archive.sequenceDetails.get(id), currentDetails.get(id), id);
      continue;
    }
    const detail = historicalDetails.get(id);
    if (!detail) {
      assert.equal(archive.sequenceDetails.has(id), false, id);
      continue;
    }
    assert.deepEqual(archive.sequenceDetails.get(id), {
      ...detail,
      groupId: detail.groupId === null ? null : `historical:${detail.groupId}`,
    }, id);
  }
  assert.notEqual(archive.sequenceDetails, currentDetails);
});

test("the merged list is newest first and keeps each layer's own order", () => {
  for (let index = 1; index < archive.records.length; index += 1) {
    const previous = timestamp(archive.records[index - 1]);
    const next = timestamp(archive.records[index]);
    assert.ok(previous.localeCompare(next) >= 0, `${previous} before ${next}`);
  }
  const currentOrder = archive.records.filter((r) => archive.layers.get(r.recordId) === "current");
  assert.deepEqual(currentOrder.map((r) => r.recordId), current.records.map((r) => r.recordId));
  const historicalOrder = archive.records.filter((r) => archive.layers.get(r.recordId) === "historical");
  const currentIds = new Set(current.records.map((r) => r.recordId));
  assert.deepEqual(
    historicalOrder.map((r) => r.recordId),
    historical.records.filter((r) => !currentIds.has(r.recordId)).map((r) => r.recordId),
  );
});

function syntheticRecord(recordId, rowIndex, date, time, filename = `${date}.${recordId}.mp4`) {
  return { recordId, rowIndex, date, time, filename };
}

test("ties in the merged list put current records before historical records", () => {
  const currentRevision = "c".repeat(40);
  const historicalRevision = "a".repeat(40);
  const shared = syntheticRecord("tla-0000000000000001", 0, "2026-05-01", "10:00");
  const historicalOnlyTie = syntheticRecord("tla-0000000000000002", 1, "2026-05-01", "10:00");
  const nullTimeCurrent = syntheticRecord("tla-0000000000000003", 2, "2026-04-01", null);
  const midnightHistorical = syntheticRecord("tla-0000000000000004", 3, "2026-04-01", "00:00");
  const newest = syntheticRecord("tla-0000000000000005", 4, "2026-06-01", "08:00");
  const result = composeArchive({
    // The historical index lists its tied record first; the merge must still put current first.
    historical: { sourceRevision: historicalRevision, records: [historicalOnlyTie, shared, midnightHistorical] },
    historicalProjection: null,
    current: { sourceRevision: currentRevision, records: [newest, { ...shared }, nullTimeCurrent] },
  });
  assert.deepEqual(result.records.map((r) => r.recordId), [
    newest.recordId, shared.recordId, historicalOnlyTie.recordId, nullTimeCurrent.recordId, midnightHistorical.recordId,
  ]);
  assert.deepEqual(result.counts, { current: 3, historicalOnly: 2, merged: 5 });
  assert.equal(result.layers.get(shared.recordId), "current");
  assert.equal(result.layers.get(historicalOnlyTie.recordId), "historical");
  assert.deepEqual(sorted(result.pendingMedia), sorted([newest.recordId, nullTimeCurrent.recordId]));
});

test("an empty current index leaves every historical record in the historical layer", () => {
  const result = composeArchive({
    historical, historicalProjection, current: { sourceRevision: "e".repeat(40), records: [] }, previewStatus: null,
  });
  assert.deepEqual(result.counts, { current: 0, historicalOnly: 1419, merged: 1419 });
  assert.deepEqual(result.records.map((r) => r.recordId), historical.records.map((r) => r.recordId));
  assert.equal(result.pendingMedia.size, 0);
  assert.ok([...result.sequenceDetails.values()].every((d) => d.groupId === null || d.groupId.startsWith("historical:")));
});

test("K10: a historical sequence that straddles the layers is rejected", () => {
  const historicalDetails = deriveRecordingSequences(
    historical.records, historicalProjection, historical.sourceRevision,
  );
  const currentIds = new Set(current.records.map((r) => r.recordId));
  const groups = new Map();
  for (const [id, detail] of historicalDetails) {
    if (detail.groupId) groups.set(detail.groupId, [...(groups.get(detail.groupId) ?? []), id]);
  }
  const [groupId, members] = [...groups].find(([, ids]) => ids.length > 2 && ids.every((id) => currentIds.has(id)));
  // Drop one member from the current index: the historical group now spans both layers.
  const straddling = { ...current, records: current.records.filter((r) => r.recordId !== members[1]) };
  assert.throws(
    () => compose({ current: straddling, previewStatus: null }),
    (error) => error instanceof Error &&
      error.message === `Historical sequence ${groupId} spans the current and historical layers`,
  );

  const explicitGroup = "explicit-sequence:2026-10-27.0100.Pencil.Graphite.FountainPen.Ink.Paper.9x12";
  const explicitMembers = groups.get(explicitGroup);
  assert.equal(explicitMembers.length, 8);
  const plainMember = historical.records.find((r) => r.recordId === explicitMembers[0]);
  assert.doesNotMatch(plainMember.filename, /\.Rec\d{2,}[a-z]+\.mp4$/i);
  // Adding one historical-only member to the current index also straddles.
  const adopting = { ...current, records: [...current.records, plainMember] };
  assert.throws(
    () => compose({ current: adopting, previewStatus: null }),
    { message: `Historical sequence ${explicitGroup} spans the current and historical layers` },
  );
});

function response(body, { status = 200 } = {}) {
  return new Response(body, { status, headers: { "content-type": "application/json" } });
}

test("loadPreviewStatus fetches without the HTTP cache and returns the parsed status", async () => {
  const calls = [];
  const status = await loadPreviewStatus("previews/current-manifest.json", async (url, options) => {
    calls.push({ url, options });
    return response(JSON.stringify(previewStatus));
  });
  assert.deepEqual(status, previewStatus);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "previews/current-manifest.json");
  assert.equal(calls[0].options.cache, "no-cache");
  assert.ok(calls[0].options.signal instanceof AbortSignal);
});

test("loadPreviewStatus returns null on HTTP errors, invalid JSON and network failures", async () => {
  const failures = {
    404: async () => response("Not found", { status: 404 }),
    500: async () => response("Unavailable", { status: 500 }),
    "invalid JSON": async () => response("{\"contract\":"),
    "empty body": async () => response(""),
    "network rejection": async () => { throw new TypeError("Failed to fetch"); },
    "synchronous throw": () => { throw new Error("fetch exploded"); },
    "non-response": async () => null,
  };
  for (const [name, fetchImpl] of Object.entries(failures)) {
    assert.equal(await loadPreviewStatus("previews/current-manifest.json", fetchImpl), null, name);
  }
  assert.equal(await loadPreviewStatus("previews/current-manifest.json", "not a function"), null);
});

test("loadPreviewStatus returns null on a timeout, including a stalled body", async () => {
  let aborted = false;
  const honoursAbort = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      aborted = true;
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
  assert.equal(await loadPreviewStatus("status", honoursAbort, { timeoutMs: 10 }), null);
  assert.equal(aborted, true);

  const ignoresAbort = () => new Promise(() => {});
  assert.equal(await loadPreviewStatus("status", ignoresAbort, { timeoutMs: 10 }), null);

  const stalledBody = async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) });
  assert.equal(await loadPreviewStatus("status", stalledBody, { timeoutMs: 10 }), null);
});

test("loadPreviewStatus times out after 5 seconds by default", async (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  let settled = false;
  const pending = loadPreviewStatus("status", () => new Promise(() => {})).then((value) => {
    settled = true;
    return value;
  });
  await new Promise(setImmediate);
  mock.timers.tick(4_999);
  await new Promise(setImmediate);
  assert.equal(settled, false);
  mock.timers.tick(1);
  assert.equal(await pending, null);
});
