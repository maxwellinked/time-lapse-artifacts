> [!WARNING]
> **Historical documentation snapshot: August 23, 2026**
>
> The historical text below is preserved from the August 23, 2026 documentation snapshot. Its counts, schema, and workflow descriptions may be outdated.
>
> For current archive information, see the [Hugging Face dataset](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts). For current field definitions, see [SCHEMA.md](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/main/SCHEMA.md).
>
> The last section, [Current record fields](#current-record-fields-hugging-face-v211-december-17-2026), was added on December 17, 2026 and is not part of the snapshot. It describes this browser's current layer at Hugging Face v2.1.1. The dataset is gated: Hugging Face files other than the repository-root `README.md` and `LICENSE` require approved Hugging Face access.

# Metadata & Provenance

## What Provenance Means

In this dataset, **provenance** refers to the **documented relationship between a physical drawing and its time-lapse record**, rather than to histories of ownership or sale.

## Metadata Philosophy

The metadata distinguishes:
- **Documented facts**
- **Established historical relationships**
- **Unresolved information**

Uncertain relationships are **not** promoted to verified relationships solely because dates or filenames look similar.

## Evidence Base

Metadata may include:
- Exact file/blob identity
- Original filenames and repository paths
- File sizes and hashes
- Duration comparison
- Visual continuity across recordings
- Documented physical references
- Repository commit history

## Annotation State

### Session-Level Curation

Session-level descriptive and provenance metadata are **curated by the creator** from:
- The physical practice
- Filenames
- File properties
- Retained historical evidence

### Scope of Creator Annotations

- `annotations_creators`: expert-generated (creator-curated)
- **Does not** mean frame-level task labels exist
- `language: en` describes filename vocabulary, metadata, and documentation (not incidental audio)

### Video Classification Task

The video-classification task facet refers to possible session-level targets such as:
- Documented tool
- Medium
- Support

**Note**: The release does **not** define label encodings, an official benchmark, or train/validation/test partitions.

## What's NOT Provided

The videos themselves are primarily **raw and unannotated**. The release does not provide:

- Frame-level bounding boxes or segmentation masks
- Hand, pen-tip, pose, or stroke labels
- Aesthetic or quality scores
- Imposed stylistic classifications
- Calibrated physical trajectories
- Original capture timestamps for individual time-lapse frames

**Researchers may derive annotations**, but derived labels should identify the source `record_id` and pinned repository revision.

## Metadata Encoding

### Multiple Values

The active CSV files and live Viewer use **semicolons** for multiple tool and medium values:

```
Example: Pencil;FountainPen
Example: Graphite;Ink
```

**Important**: A pipe (|) is **not** a valid separator (as of v0.2). The two fields are independent observed-value lists; equal list lengths and positional pairing are **not** guaranteed. See SCHEMA.md for details.

### Frame Rate & Temporal Concepts

**`encoded_frame_rate`** is the **encoded playback rate**. It is **NOT** the original temporal sampling rate of the drawing process.

## Acquisition & Video Orientation

### Protocol Version

The acquisition protocol effective **July 13, 2025** is documented in Archive_Specifications.md.

### Orientation Distinction

The protocol's **capture orientation** and a file's **stored pixel orientation** are different concepts:
- `orientation`, `width_px`, and `height_px` metadata describe the **published encoded file**
- Historical canonicalization may include rotation, crop, or transcode
- Transformations are documented only where evidence currently exists
- **Must not** be inferred from dimensions alone

### Protocol Boundary as Metadata

The July 13, 2025 protocol boundary is **explicitly encoded** in canonical metadata. It:
- Supports era-aware comparison of repeated physical-media practice
- Is an **acquisition change**, not a skill-change label
- Differences across boundary may reflect capture conditions as well as practice development

## Data Completeness

### Standard Tier (362 rows)

- **Complete core technical metadata** for every direct Standard file
- Consistent acquisition conditions since July 13, 2025
- Full provenance documentation

### Pre-Standard Tier (128 rows)

- **Complete core technical metadata**
- Historical descriptive and provenance gaps remain
- Missing values must **not** be interpreted as zero, false, or evidence of absence
- Published for archival continuity

### Published-Index Definition

Published-index completeness is defined by:
- 362 rows in `canonical/archive` + 128 rows in `pre_standard/archive`
- Their generated Parquet exports
- Hugging Face's column Statistics job is auxiliary and asynchronous; its availability is **not** used to claim/reject row-level completeness

## Validation & Quality Assurance

Run the included validator before publishing a metadata change:

```bash
python tools/validate_metadata.py metadata.csv \
  --pre-standard-metadata Pre_Standard_Time_Lapses/metadata.csv
```

### Related Tools

- **`tools/enrich_prestandard.py`** — Reproduces Pre-Standard technical fields from pinned Hub inventory and MP4 container headers (uses HTTP range requests; does not download complete videos)
- **`tools/capture_hub_inventory.py`** — Records Xet file IDs without following redirects or transferring payloads
- **`tools/repair_metadata.py`** — Regenerates index from source plus audited additions

## Media filename convention

The source naming policy is maintained on Hugging Face in [Media_Naming/README.md](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/main/Media_Naming/README.md) and its checksum-bound rename map. Readable media names begin with their documented date/time context, followed by the media role and recording number where known. Photograph labels describe associated recording context, not photograph capture time. Candidate pairings, unknown dates/times, and multiple documented labels remain explicit. Original filenames, permanent IDs and media bytes are retained.

`tools/migrate-media-names.py` prepares a bounded browser update from an immutable source migration commit and an immutable browser baseline. It verifies old/new LFS object identities, preserves selection and relationship evidence, copies authoritative download metadata with its declared media pins, updates current access bindings and cache versions, and preserves local derivative media bytes. Rebuild the real-time and photograph clarification pages and run the full validation suite before publishing the browser. Historical source URLs keep their original revision/path pairs.

Current additive reproduction binds Hugging Face `4f563085afacfc454496ac2d61606614268b2cb8` to browser baseline `19ac65ee020f8b40c332fb5e1bb022b1610f99b1`. `tools/refresh-additive-projection.py` checks all existing complete metadata rows and relationship inputs, preserves the corrected lookup/evidence and appends 47 explicit unlinked entries, giving 1,303 Standard rows. New work IDs remain blank, image references remain null and no recording-start declarations are inferred. The exact source pin, prior population and byte bindings are retained in `data/source-refresh.json`; `browserBase` identifies preparation history rather than the commit containing newly generated bytes.

The separate historical reproduction starts from creator-corrected browser baseline `bfe047340508ef4cbb9c685bca72a632b5b6fccb` and Hugging Face migration commit `12d5713326886bc18669f2a5c571c4fe7ac1fb73`. Its original 18 outputs are compared against the retained browser snapshot. The rename map binds source base `253e2ad859ea93b183110f19b5bbd78fc0bd6289`; the authoritative download index separately declares media at `dcfe6cb22fe20bc6677464875f2333600f32bf64`. The [pinned verification instructions](README.md) use committed Git metadata and LFS identities without downloading media payloads; partial clones may fetch missing pinned metadata and pointer objects during a check. The integration tests verify the current additive projection, historical migration and retained derivative bytes, not the original private candidate selection or JPEG encoding recipe. Future source or selection publications require explicit review and updates to the reproduction pins while preserving the exact comparisons.

The earlier correction and five-master overlay remains a separate historical stage: `tools/extend-selected-fronts.py` binds the exact seven source inputs and five materialized masters at Hugging Face commit `253e2ad859ea93b183110f19b5bbd78fc0bd6289` to browser baseline `26392f5c981f1d3207414f819c88ab8dbd8dc30f`. It retains 430 surviving candidate displays and their evidence while applying the explicit creator correction. Re-encoding its five derivatives requires the recorded Pillow 12.2.0, JPEG 8.0 and LittleCMS 2.18 toolchain. Its historical row and evidence guards remain binding; current renamed inputs belong to the migration stage. Neither stage changes authoritative Hugging Face metadata or transfers historical evidence to new source bindings.

---

## Current record fields (Hugging Face v2.1.1, December 17, 2026)

This section is current as of December 17, 2026. It is not part of the August 23
snapshot above.

[`data/current/records.json`](data/current/records.json) is this browser's
current recording index. It holds 1,388 records from Hugging Face release v2.1.1
(tag `v2.1.1`, commit `2ec2ff325edffc171e942148c8123b00940f7a32`).

`tools/build-current-index.mjs` builds it from four files:
- `metadata.csv`
- `SHA256SUMS`
- `Work_Identity/works.csv`
- `Work_Identity/work_record_links.csv`

The builder accepts each file only when its sha256 and size match the
`cr:FileObject` that `croissant.json` publishes for it. It also checks that
`SCHEMA.md` declares every observed value of `recording_mode`,
`acquisition_protocol_version`, `recording_start_basis` and
`finish_label_scope`. `SCHEMA.md` declares the `notes`, `provenance_status`
and `evidence_method` columns too, but no closed vocabulary for them; see
[Provenance-status and evidence-method vocabularies](#provenance-status-and-evidence-method-vocabularies).

Hugging Face holds the authoritative values and definitions. This repository
copies none of these files. [`data/current/source-receipt.json`](data/current/source-receipt.json)
records their hashes. The frozen historical index,
[`data/records.json`](data/records.json), keeps its own 16 fields at Hugging
Face `c8a93d435ebd3e32f6041611102df59e09c84942`.

### Fields 1–16

Fields 1–16 use the same keys and mapping as the historical index
(`tools/record-index.mjs`):

`recordId`, `rowIndex`, `videoUrl`, `sourceUrl`, `filename`, `date`, `time`,
`tool`, `medium`, `support`, `dimensions`, `durationSeconds`, `orientation`,
`recordingMode`, `captureType` and `integrityReference`.

In the current index:
- `videoUrl` and `sourceUrl` are pinned to `resolve/2ec2ff325edffc171e942148c8123b00940f7a32/`.
- `time` is `null` on the 37 records whose source `time` is blank.

### Fields 17–29

| # | Field | Source at v2.1.1 | Values at v2.1.1 |
|---|---|---|---|
| 17 | `sourceSha256` | the `SHA256SUMS` line for the record's `file_name` | SHA-256 of the source MP4 (64 hex) |
| 18 | `sizeBytes` | `metadata.csv` `size_bytes` | size of the source MP4 in bytes |
| 19 | `workId` | `metadata.csv` `work_id`; it must equal the link's `work_id`, and the work must be active in `works.csv` | `tlaw-` plus 16 hex; never blank |
| 20 | `workLinkConfirmation` | `work_record_links.csv` `owner_confirmation_state`, verbatim | `owner_confirmed` on all 1,388 |
| 21 | `workLinkEvidenceState` | `work_record_links.csv` `evidence_state`, verbatim (tokens joined by `;`) | see the vocabulary below |
| 22 | `workLinkSourceHubRevision` | `work_record_links.csv` `source_hub_revision`, verbatim | a 40-hex Hugging Face revision |
| 23 | `workLinkNotes` | `work_record_links.csv` `notes`, verbatim; `null` when blank | present on 1,235 records |
| 24 | `finishLabelScope` | `metadata.csv` `finish_label_scope` | `complete_drawing_or_group` ×1,024; `historical_scope_unspecified` ×364 |
| 25 | `recordingStartLocal` | `metadata.csv` `recording_start_local`; `null` when blank | present on 607 records, always with an explicit UTC offset |
| 26 | `recordingStartBasis` | `metadata.csv` `recording_start_basis` | `device_filename_interpreted_in_declared_timezone` ×607; `not_in_timing_snapshot` ×547; `unknown` ×234 |
| 27 | `recordNotes` | `metadata.csv` `notes`, verbatim; `null` when blank | present on 1,374 records; `null` on 14 |
| 28 | `provenanceStatus` | `metadata.csv` `provenance_status`, verbatim; `null` when blank | a token from the vocabulary below; `null` on 20 records |
| 29 | `evidenceMethod` | `metadata.csv` `evidence_method`, verbatim; `null` when blank | a token from the vocabulary below; `null` on the same 20 records |

Fields 27–29 were appended after field 26; fields 1–26 kept their values and
order. Historical-only records do not have fields 27–29.

`SCHEMA.md` at `2ec2ff325edffc171e942148c8123b00940f7a32` (sha256
`8bc996b00f26f09ccf359331e69a5e9b40ec710bcd0bf0f931c5da1b52dc6b58`, 24,135
bytes) defines the source columns of fields 24–26 and the two finish-label
aliases, in its column table at
[lines 176–180](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/SCHEMA.md#L176-L180).
The file requires approved Hugging Face access, and this repository does not
copy its text. Read the definitions there. In summary, as this projection
applies them:

- `recording_start_local` is a reviewed start time taken from the device
  filename, with an explicit UTC offset. It is blank when the start is unknown
  or outside the reviewed timing coverage. The current index then holds
  `null`, and the browser shows "Not established" instead of a time. It is
  not a playback or encoded-media time.
- `recording_start_basis` says how that start was established, or why it is
  missing: `unknown` for a reviewed record whose start is unknown, and
  `not_in_timing_snapshot` for a record outside the registered timing
  evidence at this revision. The browser shows the basis beside the start.
- `documented_finish_date` and `documented_finish_time` are exact aliases of
  `date` and `time`. For prospective groups the finish time is not a
  per-record stop time.
- `finish_label_scope` says what a finish label covers: a complete drawing or
  group under protocol `standard-2026-08-27`, or an unspecified historical
  scope for other surviving labels.

`SCHEMA.md` declares the source columns of fields 27–29, each a string or
blank, in its historical provenance fields table at
[lines 287–297](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/SCHEMA.md#L287-L297).
These lines, like the column table above, require approved Hugging Face access.
In summary, as this projection applies them:

- `notes` is free text with the record's evidence or qualifications. A
  canonical file need not be an unaltered or full-duration master: `SCHEMA.md`
  allows a shortened derivative to be canonical when `notes` discloses that
  limitation ([lines 271–274](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/SCHEMA.md#L271-L274)).
  For example, the notes of `tla-c043b4f55b583c4e` say that its file is not a
  full-duration master.
- `provenance_status` is the record's current provenance-relationship status,
  and `evidence_method` names the main evidence behind that status.
- A blank provenance value means that the value is not documented or does not
  apply, and must not be promoted to a verified relationship
  ([lines 299–300](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/SCHEMA.md#L299-L300)).
  The current index holds `null`, and the dialog shows no row.

### Evidence-state vocabulary

`evidence_state` and `owner_confirmation_state` are not defined in `SCHEMA.md`,
which has no column table for `work_record_links.csv`. Their only definition is
in `Work_Identity/README.md`, and croissant does not hash-bind that file. At
`2ec2ff3` its computed sha256 is
`ebe021b2a560d54c51ae43bbfe6d071c782f3042275d4c1dd7c794ac377336cc` (43,275
bytes). Because the definition is not hash-bound, `data/current/records.json`
lists the observed tokens under `undeclaredVocabularies` with
`"hashBound": false`.

Observed `evidence_state` tokens, with the number of records carrying each:

| Token | Records |
|---|---|
| `published_creator_confirmation` | 1,388 |
| `canonical_record_join` | 1,388 |
| `sequence_sidecar_join` | 858 |
| `historical_relationship_join` | 15 |
| `correction_ledger_join` | 12 |

The dialog turns each token into plain words, for example "Canonical record
join". It shows an unknown token verbatim. It claims no definition beyond the
token itself. Hugging Face follow-up 5 in
[the sync record](docs/hf-v2.1.1-sync.md#hugging-face-follow-ups) asks for a
hash-bound definition.

### Provenance-status and evidence-method vocabularies

`SCHEMA.md` is bound by croissant, but it names the observed
`provenance_status` and `evidence_method` values only in an open "Observed …
include" sentence ([lines 308–313](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/SCHEMA.md#L308-L313))
and defines none of them. `data/current/records.json` therefore lists them
under `undeclaredVocabularies` as `metadata.provenance_status` and
`metadata.evidence_method`, each with `"definitionPath": "SCHEMA.md"` and
`"hashBound": false`. The dialog shows these tokens verbatim and claims no
meaning for them.

Observed `provenance_status` values (field 28), with the number of records
carrying each:

| Token | Records |
|---|---|
| `direct_root_upload` | 1,075 |
| `legacy_match_verified` | 285 |
| `legacy_candidates_rejected` | 5 |
| `legacy_aliases_verified` | 1 |
| `legacy_duplicate_removed` | 1 |
| `tier_promotion_verified` | 1 |
| blank (`null`) | 20 |

Observed `evidence_method` values (field 29):

| Token | Records |
|---|---|
| `manual_confirmation` | 1,051 |
| `blob_identity` | 259 |
| `commit_history` | 27 |
| `visual_continuity` | 24 |
| `visual_comparison` | 5 |
| `blob_identity_and_physical_date` | 2 |
| blank (`null`) | 20 |

The two fields are blank on the same 20 records.

### Distinct concepts

The current index and the dialog keep these concepts apart. None of them is
derived from another.

- **Recording mode.** `recordingMode` comes from `recording_mode` and is
  `time_lapse` on all 1,388 records. It says how the file was recorded. It is
  separate from the acquisition protocol, the file extension and the frame
  rate. Real-time MOVs (`recording_mode` `real_time`) form a separate
  historical projection.
- **Acquisition protocol.** `captureType` comes from
  `acquisition_protocol_version`, and dialogs label it "Acquisition protocol".
  Values: `standard-2026-08-27` ×1,024 and `standard-2025-07-13` ×364. It marks
  a change in acquisition conditions, not in skill.
- **Encoded duration.** `durationSeconds` comes from `duration_seconds` and is
  labelled "Encoded video duration". It is the playback length of the encoded
  file, not drawing time. The encoded frame rate is not the capture rate.
- **Documented finish label.**
  - `date` and `time` carry the documented finish label;
    `documented_finish_date` and `documented_finish_time` are exact aliases of
    them.
  - `finishLabelScope` says what the label covers. For `standard-2026-08-27` it
    is the complete drawing or recording group, not a per-file stop time. For
    older labels the scope is unspecified.
  - The 24 pending records share drawing-level finish labels. They were
    ingested on Hugging Face at v1.0.0 (commit
    `b87799a128b4e33a87b15c5ddffc0cf3823f6014`) and are in release v2.1.1, but
    they are not in this site's historical index (`c8a93d4`).
- **Recording start.**
  - `recordingStartLocal` is a reviewed start taken from the device filename,
    with an explicit UTC offset. It is present only when `recordingStartBasis`
    is `device_filename_interpreted_in_declared_timezone`.
  - Otherwise it is `null`, and the dialog shows "Not established".
  - It is never derived from the finish label or the duration.
- **Record qualification and evidence status.**
  - `recordNotes`, `provenanceStatus` and `evidenceMethod` describe the
    recording file itself: its qualifications and the evidence for its
    provenance relationship.
  - They are separate from the work link's notes and evidence state (fields
    21 and 23), which describe the link between the recording and its work.
- **Work identity.**
  - `workId` is the creator-confirmed work that the recording belongs to.
  - The link fields (20–23) keep the link's evidence and qualifications
    verbatim.
  - A shared work does not establish a session, an order or completion.
- **Sequence relationships.**
  - The browser groups strict consecutive `Rec01`…`RecNN` filename runs for
    viewing. This is a presentation heuristic.
  - Current records use no insertion projection.
  - Explicit sequence evidence for the 24 pending records is in
    `Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv`.
    Croissant does not bind that file, so the browser does not use it (Hugging
    Face follow-up 8).
  - The historical insertion supplements apply only to historical records.

### Dialog rows

For a current record, the recording dialog adds these rows:
- Index layer
- Record qualification (`recordNotes`, verbatim), shown only when present
- Provenance status (`provenanceStatus`, the raw token), shown only when present
- Evidence method (`evidenceMethod`, the raw token), shown only when present
- Work identity
- Work link
- Work link evidence
- Work link qualification, shown only when notes exist
- Finish label scope
- Recording start (device filename)
- Recording start basis

The labels are display aids; the stored values stay verbatim tokens. The
dialog calls the Hugging Face file the "source recording" (for example
"Motion preview · source recording requires approved Hugging Face access"),
because a record's qualification can say that the file is a shortened
derivative. The dialog also says that photograph, real-time and native-frame
details shown with a current record come from historical projections. A
historical-only record gains only the Index layer row. Its dialog says that the
record was removed from Hugging Face `main` at v2.0.0 and that its source link
stays pinned to `c8a93d4`.
