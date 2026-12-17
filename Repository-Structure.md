> [!WARNING]
> **Historical documentation snapshot: August 23, 2026**
>
> The historical text below is preserved from the August 23, 2026 documentation snapshot. Its counts, schema, and workflow descriptions may be outdated.
>
> For current archive information, see the [Hugging Face dataset](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts). For current field definitions, see [SCHEMA.md](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/main/SCHEMA.md).
>
> The snapshot below describes the Hugging Face dataset. The last section, [Browser repository files for the layered projection](#browser-repository-files-for-the-layered-projection-december-17-2026), was added on December 17, 2026. It describes files in this GitHub browser repository and is not part of the snapshot.

# Repository Structure

## Directory Layout

### Standard_Time_Lapses/

The primary directory contains **362 direct MP4 files** organized as the canonical collection.

**Key points**:
- `metadata.csv` is the complete machine-readable canonical index
- Every direct file has one validated row with core technical metadata
- Direct file placement alone is not sufficient for future additions; metadata and release validation are required

#### Canonical Metadata Fields

Each canonical metadata row includes:

- Persistent `record_id`
- `collection_tier = standard`
- `is_canonical = true`
- `acquisition_protocol_version = standard-2025-07-13`
- Descriptive session fields
- Encoded video properties
- Repository content hash and size
- Provenance fields (where documented)

#### Filename Convention

Files use a structured filename convention (see SCHEMA.md for details). **Important**: A filename is descriptive, but it is **not** the stable identity of a record. External references should use `record_id`.

### Standard_Time_Lapses/Provenance/

This subtree contains **supporting historical records and retained exceptions**. It is **not** part of the canonical record set.

#### 2026-07-31/

Preserves the completed provenance release, including mappings between historical `Series_9x12` filenames and canonical records. Relationships are preserved through mappings, hashes, metadata, and repository history.

#### Unresolved_Series_9x12/

Contains distinct historical recordings that do not yet have enough documentation for promotion into the canonical collection.

### Pre_Standard_Time_Lapses/

Contains **128 recordings** that predate the standard acquisition protocol.

**Key characteristics**:
- Published for archival continuity
- **Not** interchangeable with canonical standard records
- Each has a stable `record_id`, exact Hub content hash, size, and playback duration
- Complete core technical metadata (dimensions, frame rate, codec, pixel format, container, audio presence)
- Historical dates, times, materials, and provenance remain **incomplete** where evidence is unavailable
- Missing values must **not** be interpreted as zero, false, or evidence that a property was absent

#### Metadata Index

`Pre_Standard_Time_Lapses/metadata.csv` is the active index loaded by the `pre_standard/archive` configuration. It follows the same 29-field schema as the canonical index while leaving undocumented historical fields empty.

**Material that does not meet the archive's ownership and provenance threshold is excluded** from both published media and the active metadata index.

### Earlier_Archive_2012_2016/

**Status**: Not part of current public release

- More than 8 TB of earlier material held outside this dataset
- Consists primarily of uploaded 1080p drawing videos with some livestream-derived material
- Ingestion pending
- References to 2012–2016 describe archive scope, not current downloadable coverage

## File Formats & Schema

### Metadata CSV Structure

- **29-column schema** (same for both Standard and Pre-Standard)
- Stored dimensions and byte sizes: nullable integers
- `has_audio`: nullable boolean
- `encoded_frame_rate`: float (because historical encodings include fractional rates)
- Undocumented values load as null (not zero or false)
- Tier membership declared directly in each row

### Video Files

- **Format**: MP4 (direct files)
- **Typical size**: Several gigabytes for canonical files
- **Audio**: Nearly all published masters retain an audio stream
- **Metadata**: `has_audio` records stream presence only; does not establish meaningful signal

## Related Documentation

- **SCHEMA.md** — Filename and metadata contracts
- **Archive_Specifications.md** — Acquisition specifications and known gaps
- **VALIDATION.md** — Validation scope and current results

---

## Browser repository files for the layered projection (December 17, 2026)

This section is current as of December 17, 2026. It is not part of the August 23
snapshot above. It lists the files that this GitHub browser repository added
when it took up Hugging Face release v2.1.1 beside its frozen historical
projections. See the [README](README.md#current-and-historical-layers-hugging-face-v211)
and [the v2.1.1 sync record](docs/hf-v2.1.1-sync.md).

### Data

| Path | Contents |
|---|---|
| [`data/current/records.json`](data/current/records.json) | The current index: 1,388 records from Hugging Face v2.1.1 (`2ec2ff325edffc171e942148c8123b00940f7a32`), 29 fields each. Fields 27–29 are `metadata.csv` `notes`, `provenance_status` and `evidence_method`, verbatim or `null`. Built only by `tools/build-current-index.mjs`. |
| [`data/current/source-receipt.json`](data/current/source-receipt.json) | The repository, revision, path, size and sha256 of each Hugging Face input, with its croissant `cr:FileObject` or `computed_unpublished`. `retainedCopies` is `none`: no Hugging Face file is copied here. |
| [`data/projections.json`](data/projections.json) | The projection registry: 12 projections with status, events, pins and per-file hashes; the freeze base, its 38 roots and the allowed additions; and the notices each page carries. Built by `tools/build-projection-registry.mjs`, and it must equal a fresh build from that tool's `DEFINITIONS`. The browser does not load it. |
| [`previews/current-manifest.json`](previews/current-manifest.json) | Preview status of the current layer: 1,364 `inherited`, 0 `generated`, 24 `pending`. The preview workflow updates it. |
| [`assets/record-anchors/current-manifest.json`](assets/record-anchors/current-manifest.json) | Record-anchor status of the current layer, grouped the same way. The anchor generator updates it. |

There is deliberately no `data/current/source/` directory.
`tools/build-current-index.mjs --check` fails if one appears.

### Browser modules

| Path | Contents |
|---|---|
| [`assets/source-notices.js`](assets/source-notices.js) | The single source of every notice and source-related UI text, the current and historical pins, and the label maps for the current fields. It is a DOM-free ES module. The browser scripts import it with `?v=hf-v2.1.1-2ec2ff325edf`, and the Node builders and validator import it too. |
| [`assets/archive-layers.js`](assets/archive-layers.js) | `composeArchive` merges the current records with the historical-only records, labels each record's layer and marks pending media. It refuses a historical sequence that spans both layers. `loadPreviewStatus` loads the preview status. |

### Tools

| Path | Purpose |
|---|---|
| [`tools/build-current-index.mjs`](tools/build-current-index.mjs) | Builds and checks the current layer. `--check` with no inputs runs offline and does not reproduce bytes; `--check --inputs <dir>` rebuilds and compares byte for byte. |
| [`tools/current-media.mjs`](tools/current-media.mjs) | Computes and validates the two current media-status manifests. |
| [`tools/record-index.mjs`](tools/record-index.mjs) | The shared metadata-row mapping, plus the guard that refuses to write the frozen `data/records.json` and `data/sequence-insertions.json`. The guard resolves the path the operating system would open, so a symbolic link, `..` or hard link to a frozen file is refused too. |
| [`tools/projection-registry.mjs`](tools/projection-registry.mjs) | Loads and validates the registry and runs the freeze check. |
| [`tools/build-projection-registry.mjs`](tools/build-projection-registry.mjs) | Writes or checks `data/projections.json` (`--write` or `--check`). Its `assertRegistryMatchesDefinitions` is also used by `tools/validate.mjs`. |
| [`tools/page-notices.mjs`](tools/page-notices.mjs) | Looks up and renders the notices registered for each page. |
| [`tools/apply-static-notices.mjs`](tools/apply-static-notices.mjs) | Inserts or checks the notice blocks of `drawings.html`, `inspection/index.html` and `inspection/native.html` (`--write` or `--check`). A byte-order mark on a page or its freeze base fails the check. |
| [`tools/hf-download.mjs`](tools/hf-download.mjs) | Authenticated, verified download of one gated source for preview generation. It sends the token only to `https://huggingface.co`, redacts it from messages, and keeps a file only when its sha256 matches `SHA256SUMS` and its size matches `size_bytes` in `metadata.csv`. |

Several existing tools changed too:
- `tools/validate.mjs` and `tools/validation-helpers.mjs` gained the layered rules, including the check that fails on any unregistered `previews/tla-*.mp4`, `assets/record-anchors/tla-*.webp` or misnamed `previews/provenance/*.txt`.
- `tools/generate-previews.mjs` and `tools/generate-record-anchors.mjs` gained layered mode.
- The real-time, photograph-clarification and drawing-process builders can add notices; their output without notices is unchanged.
- `tools/sync-records.mjs` and `tools/sync-sequence-insertions.mjs` now refuse their frozen outputs.
- The two Python replays now read from the freeze base.
- The workflows in `.github/workflows/` and `tools/publish-previews.sh` handle `HF_TOKEN`.

### Tests and documentation

New test files:
- `tests/source-notices.test.mjs`
- `tests/record-index.test.mjs`
- `tests/build-current-index.test.mjs`
- `tests/current-media.test.mjs`
- `tests/projection-registry.test.mjs`
- `tests/page-notices.test.mjs`
- `tests/archive-layers.test.mjs`
- `tests/layered-browser.test.mjs`
- `tests/gated-error-texts.test.mjs`
- `tests/layered-preview-generation.test.mjs`
- `tests/validate-layered.test.mjs`
- `tests/workflow-layered.test.mjs`
- `tests/docs-consistency.test.mjs`, which checks these documents against the registry, the current index and the notice module

[`tests/fixtures/current-index/`](tests/fixtures/current-index/) holds small
synthetic inputs for the builder tests. They are not copies of Hugging Face
files.

[`docs/hf-v2.1.1-sync.md`](docs/hf-v2.1.1-sync.md) records the inputs and their
hashes, the user's decisions, every projection's status and pins, the
publication status, and the open Hugging Face follow-ups.
