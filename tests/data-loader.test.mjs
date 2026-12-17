import assert from "node:assert/strict";
import test from "node:test";

import {
  loadRecords,
  RecordsDataError,
  validateRecordsPayload,
} from "../assets/data-loader.js";

const revision = "a".repeat(40);
const record = {
  recordId: "tla-0123456789abcdef",
  rowIndex: 0,
  filename: "2026-08-10.1201.BallpointPen.Ink.Paper.9x12.mp4",
  date: "2026-08-10",
  time: "12:01",
  tool: "BallpointPen",
  medium: "Ink",
  support: "Paper",
  dimensions: "9x12",
  durationSeconds: 81.566,
  recordingMode: "time_lapse",
  captureType: "standard-2026-08-27",
  integrityReference: "b".repeat(64),
  videoUrl:
    `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/${revision}/` +
    "Standard_Time_Lapses/2026-08-10.1201.BallpointPen.Ink.Paper.9x12.mp4",
};
record.sourceUrl = record.videoUrl;

function payload(records = [record]) {
  return { sourceRevision: revision, records };
}

function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

const fastOptions = {
  retryDelayMs: 0,
  sleep: async () => {},
  random: () => 0,
};

test("validates a pinned, newest-first payload", () => {
  assert.equal(validateRecordsPayload(payload()).records[0].recordId, record.recordId);
});

test("Standard recording mode is explicit and separate from acquisition protocol", () => {
  const valid = validateRecordsPayload(payload()).records[0];
  assert.equal(valid.recordingMode, "time_lapse");
  assert.equal(valid.captureType, "standard-2026-08-27");
  for (const recordingMode of [undefined, "real_time", "standard-2026-08-27", "mp4", 30]) {
    assert.throws(() => validateRecordsPayload(payload([{ ...record, recordingMode }])),
      (error) => error instanceof RecordsDataError && error.code === "invalid_payload");
  }
});

test("rejects duplicate record IDs", () => {
  assert.throws(
    () => validateRecordsPayload(payload([record, { ...record }])),
    (error) => error instanceof RecordsDataError && error.code === "invalid_payload",
  );
});

test("rejects duplicate source row indexes", () => {
  const duplicateRow = { ...record, recordId: "tla-fedcba9876543210" };
  assert.throws(
    () => validateRecordsPayload(payload([record, duplicateRow])),
    (error) => error instanceof RecordsDataError && error.code === "invalid_payload",
  );
});

test("rejects media URLs that are not pinned to the declared revision", () => {
  const invalid = { ...record, videoUrl: record.videoUrl.replace(revision, "c".repeat(40)) };
  invalid.sourceUrl = invalid.videoUrl;
  assert.throws(
    () => validateRecordsPayload(payload([invalid])),
    (error) => error instanceof RecordsDataError && error.code === "invalid_payload",
  );
});

test("loads and validates a recording index", async () => {
  const fetchImpl = async () => jsonResponse(payload());
  const result = await loadRecords("data/records.json", { fetchImpl, ...fastOptions });
  assert.equal(result.records.length, 1);
});

test("cached legacy Standard payloads remain loadable while strict publication checks require mode", async () => {
  const { recordingMode, ...legacy } = record;
  assert.throws(() => validateRecordsPayload(payload([legacy])), /mode/);
  const result = await loadRecords("data/records.json", {fetchImpl:async()=>jsonResponse(payload([legacy])), ...fastOptions});
  assert.equal(result.records[0].recordId, record.recordId);
  assert.equal(result.records[0].sourceUrl, record.sourceUrl);
  await assert.rejects(loadRecords("data/records.json", {fetchImpl:async()=>jsonResponse(payload([{...legacy, recordingMode:"real_time"}])), ...fastOptions}), /mode/);
});

test("retries transient HTTP failures and bypasses cache on retry", async () => {
  const caches = [];
  const fetchImpl = async (_url, options) => {
    caches.push(options.cache);
    return caches.length === 1
      ? new Response("Unavailable", { status: 503 })
      : jsonResponse(payload());
  };

  const result = await loadRecords("data/records.json", { fetchImpl, ...fastOptions });
  assert.equal(result.records.length, 1);
  assert.deepEqual(caches, ["default", "reload"]);
});

test("does not retry non-transient HTTP failures", async () => {
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;
    return new Response("Missing", { status: 404 });
  };

  await assert.rejects(
    loadRecords("data/records.json", { fetchImpl, ...fastOptions }),
    (error) => error instanceof RecordsDataError && error.status === 404,
  );
  assert.equal(attempts, 1);
});

test("retries invalid JSON before reporting the failure", async () => {
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;
    return new Response("not json", { status: 200 });
  };

  await assert.rejects(
    loadRecords("data/records.json", { fetchImpl, maxAttempts: 2, ...fastOptions }),
    (error) => error instanceof RecordsDataError && error.code === "invalid_json",
  );
  assert.equal(attempts, 2);
});

test("times out stalled attempts", async () => {
  const fetchImpl = async (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true },
      );
    });

  await assert.rejects(
    loadRecords("data/records.json", {
      fetchImpl,
      maxAttempts: 1,
      timeoutMs: 5,
      ...fastOptions,
    }),
    (error) => error instanceof RecordsDataError && error.code === "timeout",
  );
});

// Current layer: data/current/records.json, built from Hugging Face v2.1.1.
// (Appended; the namespace import keeps the tests above independent of the new export.)
import { readFileSync } from "node:fs";
import * as dataLoaderModule from "../assets/data-loader.js";
import { CURRENT_SOURCE } from "../assets/source-notices.js";

const currentPayload = JSON.parse(
  readFileSync(new URL("../data/current/records.json", import.meta.url), "utf8"),
);
const validateCurrent = (value) => dataLoaderModule.validateCurrentRecordsPayload(value);
const DEVICE_START = "device_filename_interpreted_in_declared_timezone";

function invalidPayloadMatching(pattern) {
  return (error) =>
    error instanceof RecordsDataError &&
    error.code === "invalid_payload" &&
    pattern.test(error.message);
}

function withRecordPatch(predicate, patch) {
  const index = currentPayload.records.findIndex(predicate);
  assert.notEqual(index, -1, "the real current index has a record for this case");
  return {
    ...currentPayload,
    records: currentPayload.records.map((item, position) =>
      position === index ? { ...item, ...patch } : item),
  };
}

function repinned(value, revision) {
  const retarget = (url) => url.replace(`/resolve/${value.sourceRevision}/`, `/resolve/${revision}/`);
  return {
    ...value,
    sourceRevision: revision,
    records: value.records.map((item) => ({
      ...item,
      videoUrl: retarget(item.videoUrl),
      sourceUrl: retarget(item.sourceUrl),
    })),
  };
}

test("validateCurrentRecordsPayload accepts the committed current index", () => {
  assert.equal(typeof dataLoaderModule.validateCurrentRecordsPayload, "function");
  const result = validateCurrent(currentPayload);
  assert.equal(result, currentPayload);
  assert.equal(result.records.length, 1388);
  assert.equal(result.sourceRevision, CURRENT_SOURCE.revision);
});

test("current index validation rejects a source revision other than v2.1.1", () => {
  const otherRevision = "f".repeat(40);
  // Consistently re-pinned URLs pass the base check, so only the release pin can reject it.
  assert.doesNotThrow(() => validateRecordsPayload(repinned(currentPayload, otherRevision)));
  assert.throws(() => validateCurrent(repinned(currentPayload, otherRevision)),
    invalidPayloadMatching(/v2\.1\.1/));
  assert.throws(() => validateCurrent({ ...currentPayload, sourceRevision: otherRevision }),
    invalidPayloadMatching(/./));
});

test("current index validation rejects another schema version, contract or layer", () => {
  assert.throws(() => validateCurrent({ ...currentPayload, schemaVersion: 1 }),
    invalidPayloadMatching(/schema version/));
  assert.throws(() => validateCurrent({ ...currentPayload, schemaVersion: "2" }),
    invalidPayloadMatching(/schema version/));
  assert.throws(() => validateCurrent({ ...currentPayload, contract: "tla-current-recording-index/v2" }),
    invalidPayloadMatching(/contract/));
  assert.throws(() => validateCurrent({ ...currentPayload, layer: "historical" }),
    invalidPayloadMatching(/current layer/));
  const { layer, ...withoutLayer } = currentPayload;
  assert.throws(() => validateCurrent(withoutLayer), invalidPayloadMatching(/current layer/));
});

test("current index validation has no legacy recording-mode allowance", () => {
  const { recordingMode, ...legacy } = currentPayload.records[0];
  const payloadWithoutMode = { ...currentPayload, records: [legacy, ...currentPayload.records.slice(1)] };
  assert.throws(() => validateCurrent(payloadWithoutMode), invalidPayloadMatching(/mode/));
});

test("current index validation rejects a bad work identity", () => {
  for (const workId of [undefined, null, "", "tlaw-0123", "tla-0123456789abcdef", "tlaw-0123456789ABCDEF"]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { workId })),
      invalidPayloadMatching(/work identity/), String(workId));
  }
});

test("current index validation requires a work link confirmation state", () => {
  for (const workLinkConfirmation of [undefined, null, "", 1]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { workLinkConfirmation })),
      invalidPayloadMatching(/work link confirmation/), String(workLinkConfirmation));
  }
});

test("current index validation rejects a recording start when the basis is unknown", () => {
  const start = currentPayload.records.find((item) => item.recordingStartBasis === DEVICE_START)
    .recordingStartLocal;
  assert.match(start, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  for (const basis of ["unknown", "not_in_timing_snapshot"]) {
    assert.throws(
      () => validateCurrent(withRecordPatch((item) => item.recordingStartBasis === basis,
        { recordingStartLocal: start })),
      invalidPayloadMatching(/contradicts its start basis/), basis);
  }
});

test("current index validation rejects a missing start for a device-filename basis", () => {
  assert.throws(
    () => validateCurrent(withRecordPatch((item) => item.recordingStartBasis === DEVICE_START,
      { recordingStartLocal: null })),
    invalidPayloadMatching(/contradicts its start basis/));
});

test("current index validation rejects an invalid start time or start basis", () => {
  for (const recordingStartLocal of ["", "2026-10-16 10:59:16", "2026-10-16T10:59:16", "10:59", 0]) {
    assert.throws(
      () => validateCurrent(withRecordPatch((item) => item.recordingStartBasis === DEVICE_START,
        { recordingStartLocal })),
      invalidPayloadMatching(/recording start time/), String(recordingStartLocal));
  }
  for (const recordingStartBasis of [undefined, "", "device_filename", "Unknown"]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { recordingStartBasis })),
      invalidPayloadMatching(/recording start basis/), String(recordingStartBasis));
  }
});

test("current index validation rejects a bad finish label scope", () => {
  for (const finishLabelScope of [undefined, null, "", "complete", "Complete drawing or recording group"]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { finishLabelScope })),
      invalidPayloadMatching(/finish label scope/), String(finishLabelScope));
  }
  // "unknown" is a declared scope value even though v2.1.1 does not use it.
  assert.doesNotThrow(() =>
    validateCurrent(withRecordPatch(() => true, { finishLabelScope: "unknown" })));
});

test("current index validation rejects a bad work link evidence state", () => {
  for (const workLinkEvidenceState of [
    undefined, null, "", "Published creator confirmation", "canonical_record_join;",
    ";canonical_record_join", "canonical_record_join; sequence_sidecar_join", "canonical-record-join",
  ]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { workLinkEvidenceState })),
      invalidPayloadMatching(/evidence state/), String(workLinkEvidenceState));
  }
  // Unknown but well-formed tokens are kept verbatim; the vocabulary is not hash-bound.
  assert.doesNotThrow(() =>
    validateCurrent(withRecordPatch(() => true, { workLinkEvidenceState: "canonical_record_join;new_token" })));
});

test("current index validation rejects a bad source SHA-256", () => {
  for (const sourceSha256 of [undefined, null, "", "a".repeat(63), "A".repeat(64), "g".repeat(64)]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { sourceSha256 })),
      invalidPayloadMatching(/SHA-256/), String(sourceSha256));
  }
});

test("current index validation rejects a source size that is not a positive safe integer", () => {
  for (const sizeBytes of [0, -1, 1.5, "1687153708", null, Number.MAX_SAFE_INTEGER + 2]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { sizeBytes })),
      invalidPayloadMatching(/source size/), String(sizeBytes));
  }
});

test("current index validation rejects a bad work link source revision or qualification", () => {
  for (const workLinkSourceHubRevision of [undefined, "", "b87799a", "B".repeat(40)]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { workLinkSourceHubRevision })),
      invalidPayloadMatching(/work link source revision/), String(workLinkSourceHubRevision));
  }
  for (const workLinkNotes of [undefined, "", 7]) {
    assert.throws(() => validateCurrent(withRecordPatch(() => true, { workLinkNotes })),
      invalidPayloadMatching(/work link qualification/), String(workLinkNotes));
  }
});

test("the committed current index carries the record qualification and evidence fields", () => {
  for (const record of currentPayload.records) {
    for (const field of ["recordNotes", "provenanceStatus", "evidenceMethod"]) {
      assert.ok(Object.hasOwn(record, field), `${record.recordId} ${field}`);
    }
  }
  // Blank metadata.csv cells are null, not empty strings.
  assert.ok(currentPayload.records.some((record) => record.recordNotes === null));
  assert.ok(currentPayload.records.some((record) => record.provenanceStatus === null));
  assert.ok(currentPayload.records.some((record) => record.evidenceMethod === null));
});

test("current index validation requires the record qualification and evidence fields as string or null", () => {
  for (const [field, message] of [
    ["recordNotes", /invalid record qualification/],
    ["provenanceStatus", /invalid provenance status/],
    ["evidenceMethod", /invalid evidence method/],
  ]) {
    for (const value of [undefined, "", 7, false, ["manual_confirmation"]]) {
      assert.throws(() => validateCurrent(withRecordPatch(() => true, { [field]: value })),
        invalidPayloadMatching(message), `${field}=${String(value)}`);
    }
    const { [field]: _omitted, ...withoutField } = currentPayload.records[0];
    assert.throws(
      () => validateCurrent({ ...currentPayload, records: [withoutField, ...currentPayload.records.slice(1)] }),
      invalidPayloadMatching(message), `${field} missing`);
    // A null (blank in metadata.csv) or a non-empty string is accepted verbatim; the
    // vocabularies are not closed, so an unseen well-formed value is kept as it is.
    assert.doesNotThrow(() => validateCurrent(withRecordPatch(() => true, { [field]: null })), `${field}=null`);
    assert.doesNotThrow(() => validateCurrent(withRecordPatch(() => true, { [field]: "new_value" })), field);
  }
});

test("loadRecords uses an injected validator for the parsed payload", async () => {
  const calls = [];
  const validated = { validated: true };
  const result = await loadRecords("data/current/records.json", {
    fetchImpl: async () => jsonResponse(payload()),
    validate: (value) => {
      calls.push(value);
      return validated;
    },
    ...fastOptions,
  });
  assert.equal(result, validated);
  assert.deepEqual(calls, [payload()]);
});

test("loadRecords with the current validator loads the current index and rejects other payloads without retrying", async () => {
  const loaded = await loadRecords("data/current/records.json", {
    fetchImpl: async () => jsonResponse(currentPayload),
    validate: dataLoaderModule.validateCurrentRecordsPayload,
    ...fastOptions,
  });
  assert.equal(loaded.records.length, 1388);
  assert.equal(loaded.sourceRevision, CURRENT_SOURCE.revision);

  let attempts = 0;
  await assert.rejects(
    loadRecords("data/current/records.json", {
      fetchImpl: async () => {
        attempts += 1;
        return jsonResponse(payload());
      },
      validate: dataLoaderModule.validateCurrentRecordsPayload,
      ...fastOptions,
    }),
    (error) => error instanceof RecordsDataError && error.code === "invalid_payload",
  );
  assert.equal(attempts, 1);
});

test("loadRecords stays legacy-tolerant by default and rejects a validator that is not a function", async () => {
  const { recordingMode, ...legacy } = record;
  for (const options of [{}, { validate: undefined }]) {
    const result = await loadRecords("data/records.json", {
      fetchImpl: async () => jsonResponse(payload([legacy])),
      ...options,
      ...fastOptions,
    });
    assert.equal(result.records[0].recordId, record.recordId);
  }
  await assert.rejects(
    loadRecords("data/records.json", {
      fetchImpl: async () => jsonResponse(payload()),
      validate: "strict",
      ...fastOptions,
    }),
    TypeError,
  );
});
