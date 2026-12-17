import { buildSequenceInsertions } from "./sync-sequence-insertions.mjs";
import { parseCsv } from "./parse-csv.mjs";
import {
  COLLECTION,
  REPOSITORY,
  assertUniqueRecords,
  assertWritableOutput,
  compareNewestFirst,
  isCanonicalStandardRow,
  mapMetadataRow,
} from "./record-index.mjs";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

async function currentRevision() {
  const response = await fetch(`https://huggingface.co/api/datasets/${REPOSITORY}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Dataset info returned ${response.status}`);
  const payload = await response.json();
  return payload.sha;
}

// Refuse the frozen historical outputs before any network request.
const outputPath = option("--output") ?? join(root, "data", "records.json");
const sequenceOutputPath =
  option("--sequence-output") ?? join(dirname(outputPath), "sequence-insertions.json");
assertWritableOutput(outputPath, root);
assertWritableOutput(sequenceOutputPath, root);

const requestedRevision = option("--revision");
const revision = requestedRevision ?? (await currentRevision());
if (!/^[a-f0-9]{40}$/.test(revision)) {
  throw new Error(`Expected a full 40-character source revision, received ${revision}`);
}

const metadataUrl = `https://huggingface.co/datasets/${REPOSITORY}/resolve/${revision}/metadata.csv`;
const metadataResponse = await fetch(metadataUrl, { cache: "no-store" });
if (!metadataResponse.ok) {
  throw new Error(`Pinned metadata.csv returned ${metadataResponse.status}`);
}

const metadata = parseCsv(await metadataResponse.text());
const canonicalRows = metadata.filter(({ values }) => isCanonicalStandardRow(values));
const records = canonicalRows.map(({ rowIndex, values }) => mapMetadataRow(values, rowIndex, revision));
records.sort(compareNewestFirst);
assertUniqueRecords(records);

const payload = {
  generatedAt: new Date().toISOString().slice(0, 10),
  sourceRepository: REPOSITORY,
  sourceRevision: revision,
  collection: COLLECTION,
  records,
};

// Validate every authoritative order binding before replacing either output.
const sequenceProjection = await buildSequenceInsertions(payload);
if (sequenceProjection) {
  writeFileSync(sequenceOutputPath, `${JSON.stringify(sequenceProjection, null, 2)}\n`);
}
writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(
  JSON.stringify({
    output: outputPath,
    sourceRevision: revision,
    records: records.length,
    newestRecord: records[0]?.recordId,
    newestDate: records[0]?.date,
  }),
);
