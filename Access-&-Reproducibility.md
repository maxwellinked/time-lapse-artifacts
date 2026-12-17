> [!WARNING]
> **Historical documentation snapshot: August 23, 2026**
>
> The historical text below is preserved from the August 23, 2026 documentation snapshot. Its counts, schema, and workflow descriptions may be outdated.
>
> For current archive information, see the [Hugging Face dataset](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts). For current field definitions, see [SCHEMA.md](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/main/SCHEMA.md).
>
> The last section, [Gated access and reproduction](#gated-access-and-reproduction-december-17-2026), was added on December 17, 2026 and is not part of the snapshot. Both Hugging Face datasets are now gated, so the downloads and streaming examples below work only with an account whose access request has been approved.

# Access & Reproducibility

## Dataset Size & Logistics

The active 490-video release contains **1,984,749,320,057 bytes** of video:
- Approximately **1.98 TB** (decimal)
- 1.81 TiB (binary)
- Canonical files are often several gigabytes each

**Recommendation**: Select records through `metadata.csv` before downloading video.

## Bandwidth-Safe Quick Start

Install Hugging Face Datasets, stream the archive, and disable decoding:

```python
from datasets import Video, load_dataset

dataset = load_dataset(
    "maxwellinked/time-lapse-artifacts",
    "canonical",
    split="archive",
    streaming=True,
)
metadata = dataset.cast_column("video", Video(decode=False))
first = next(iter(metadata))
print(first["video"]["path"], first["tool"], first["medium"])
```

This exposes the complete metadata schema **without transferring video bytes**.

### For Pre-Standard Tier

```python
dataset = load_dataset(
    "maxwellinked/time-lapse-artifacts",
    "pre_standard",
    split="archive",
    streaming=True,
)
```

### Full Decoding

Default decoded row access additionally requires:
- `torchcodec`
- A compatible video-decoding stack

Use `streaming=True` unless a full archive download is intentional.

## Reproducibility Best Practices

### Essential Documentation

For reproducible work, **always**:

1. **Pin a repository commit or release tag**
2. **Record the selected `record_id` values**
3. **Preserve the published `hub_xet_hash` values**
4. **State whether audio was retained**
5. **Document all rotation, crop, sampling, decoding, and proxy-generation steps**

### Validation Before Publishing Changes

Run the included validator before publishing a metadata change:

```bash
python tools/validate_metadata.py metadata.csv \
  --pre-standard-metadata Pre_Standard_Time_Lapses/metadata.csv
```

## Tools for Advanced Usage

### enrich_prestandard.py

Reproduces Pre-Standard technical fields from a pinned Hub inventory and MP4 container headers:

```bash
python tools/enrich_prestandard.py
```

**How it works**:
- Uses HTTP range requests through FFmpeg
- Does **not** intentionally download complete videos
- Efficiently extracts header metadata

### capture_hub_inventory.py

Records corresponding Xet file IDs from resolve headers:

```bash
python tools/capture_hub_inventory.py
```

**How it works**:
- Resolves Hub file identities
- Does **not** follow redirects or transfer video payloads

### repair_metadata.py

Regenerates v0.2 index from source plus audited additions:

```bash
python tools/repair_metadata.py source_metadata.csv metadata.csv \
  --additions tools/metadata_additions_v0.2.csv
```

## Identifier Stability

### record_id as Primary Identity

- **Stable identity**: `record_id` (persistent across updates)
- **Mutable**: Filename (may be corrected without creating new conceptual record)
- **Mutable with documentation**: Content (replacement must retain provenance, should receive new content hash)

### Versioning

The repository is under **active construction**. Version tags are immutable:

- **v0.3.0**: 467 rows (338 Standard, 129 Pre-Standard)
- Later versions documented in CHANGELOG.md

## Intended Uses

### Reasonable Uses

- Archival and drawing-process research
- Qualitative within-creator analysis of practice and skill development across repeated physical-media sessions
- Self-supervised video representation experiments
- Frame-change, scene, and workspace analysis
- Development of annotation and tracking methods

### Uses Requiring Additional Validation or Calibration

- Hand or pen-tip tracking
- Optical-flow comparison across acquisition eras
- Temporal behavior analysis
- Real-world trajectory, velocity, acceleration, or motor-control measurement

**Note**: The release does **not** currently provide:
- Capture intervals
- Acceleration factors
- Source-frame timestamps
- Camera calibration
- Pixel-to-physical coordinate mapping
- **Encoded time-lapse playback must NOT be treated as real drawing time**

### Not Validated

- Population-level claims about artists or drawing behavior
- Clinical, biometric, authorship, or identity inference
- Leakage-safe training or evaluation benchmark
- Commercial use outside CC BY-NC 4.0 terms

## Hub Configuration

The Hub configurations use the split name **archive**. No official train/validation/test partition has been defined.

---

## Gated access and reproduction (December 17, 2026)

This section is current as of December 17, 2026. It is not part of the August 23
snapshot above. It describes this GitHub browser and its checks. Hugging Face
remains the authoritative source.

### Gated access

- Both Hugging Face datasets are gated with manual approval:
  `maxwellinked/time-lapse-artifacts` (source) and
  `maxwellinked/time-lapse-artifacts-derived` (derived).
- Anonymous `resolve`, `raw` and `blob` requests return 401. Only the
  repository-root `README.md` and `LICENSE` and the tree pages are public.
- To read the files, sign in to Hugging Face and request access on each
  dataset page. After approval, use your own read token; the `datasets` library
  and `git` both need it.
- This browser keeps its links pinned. It shows a "requires approved Hugging
  Face access" notice wherever it links gated files. It mirrors no gated media.
- Its public copies are derived access aids and stay public: the 1,419 motion
  previews, the record anchors, the 435 selected-front JPEGs and the 3 reviewed
  JPEGs.
- The Hugging Face input files of the current index are not copied.
  [`data/current/source-receipt.json`](data/current/source-receipt.json)
  records their revision, path, size and sha256 instead.

### Offline and token-gated checks

| Check | Where it runs | What it proves |
|---|---|---|
| `node --test tests/*.test.mjs`, `node tools/build-native-companions.mjs --check`, six `python3 -B tools/test-*.py` suites, `node tools/validate-image-dedup.mjs` | offline; required `validate` job | Unit and fixture tests, and offline consistency checks of the retained projections |
| `node tools/build-current-index.mjs --check` | offline; required `validate` job | The source receipt equals the croissant hashes pinned in the builder; `data/current/records.json` has the right structure, rules and vocabularies; both media-status files are valid. No byte reproduction: the inputs are not in this repository, and the output says so. |
| `node tools/build-projection-registry.mjs --check` | offline; required `validate` job | `data/projections.json` matches every registered file and the freeze base |
| `node tools/apply-static-notices.mjs --check` | offline; required `validate` job | Each of the three static historical pages differs from its freeze-base bytes only by its notice block |
| `node tools/validate.mjs` | offline; required `validate` job | Every site rule, including registry, freeze, current index, media partition and page notices |
| `REQUIRE_PREVIEWS=1 node tools/validate.mjs` | offline; `validate` job except on push, and the preview workflow | The committed preview pack equals the historical previews plus the generated current ones |
| `node tools/build-current-index.mjs --check --inputs <dir>` | needs the inputs; local, or the token-backed `pinned-reproduction` job | Byte reproduction: rebuilding from croissant-verified inputs gives exactly the committed `data/current/records.json` and receipt |
| `python3 -B tools/test-pinned-reproduction.py`, `python3 -B tools/test-photo-selection-reproduction.py`, `python3 -B tools/build-reviewed-photographs.py --check`, `python3 -B tools/build-candidate-photographs.py --check` | token-backed `pinned-reproduction` job | The retained historical projections equal a rebuild from pinned Hugging Face git objects. The two replays compare against the freeze base; the photograph checks compare against the committed files. |
| HTTP and git access probe | token-backed `hf-access` job | `HF_TOKEN` can read both datasets; prints only HTTP status codes and ref counts |

**What the `pinned-reproduction` job fetches.** It makes a metadata-only partial
clone (`--filter=blob:none`) of these Hugging Face revisions:
- `253e2ad859ea93b183110f19b5bbd78fc0bd6289`
- `dcfe6cb22fe20bc6677464875f2333600f32bf64`
- `12d5713326886bc18669f2a5c571c4fe7ac1fb73`
- `2ec2ff325edffc171e942148c8123b00940f7a32`
- `98d913b7e143c6298c6581c9d13ea7239a5350ee`
- the revisions named by `data/source-refresh.json` and `data/confirmed-work-refresh.json`
- the selection-registry revision in `data/selected-fronts.json`

For the byte check it then writes the inputs to `$RUNNER_TEMP`, outside the
repository, and never commits them:
- `croissant.json` from `98d913b7e143c6298c6581c9d13ea7239a5350ee`;
- the five inputs from `2ec2ff325edffc171e942148c8123b00940f7a32`.

**Credentials in CI**
- The token reaches CI only through the repository secret `HF_TOKEN`, and only
  in the `env` of the steps that need it.
- For git, each step builds a Basic header from `hf:<token>`, masks it with
  `::add-mask::`, and passes it through `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0`
  and `GIT_CONFIG_VALUE_0`. It then unsets the token variable. Hugging Face git
  over HTTPS accepts Basic authentication, not a Bearer header.
- HTTP downloads use a Bearer header.
  - `tools/hf-download.mjs` sends it only to `https://huggingface.co` and
    follows redirects itself.
  - It redacts the token and every URL from its messages.
  - It keeps a download only when the bytes match the sha256 and size in
    `SHA256SUMS`.
- The token never appears in command arguments, URLs, git configuration files
  or logs.

**Without `HF_TOKEN`**
- `pinned-reproduction` and `hf-access` fail with one line:
  `HF_TOKEN secret is required: both Hugging Face datasets are gated (manual approval). Add a read token as the repository secret HF_TOKEN.`
- The preview workflow fails with the same line while any preview is pending.
- The required `validate` job is fully offline and does not need the secret.
- Pull requests from forks do not receive secrets, so `pinned-reproduction`
  and `hf-access` fail for them.

How to add the secret is in the
[README](README.md#current-and-historical-layers-hugging-face-v211).

### The freeze base

- Every historical projection is frozen at browser commit
  `7b03561c9c715d672bdbf2ace3437830da741366`.
- `data/projections.json` lists 35 freeze roots, which held 3,821 files at that
  commit.
- `node tools/validate.mjs` and `node tools/build-projection-registry.mjs --check`
  compare those roots with the freeze base. Only these additions are allowed:
  - `previews/current-manifest.json`
  - `previews/tla-*.mp4`
  - `previews/provenance/*.txt`
  - `assets/record-anchors/current-manifest.json`
  - `assets/record-anchors/tla-*.webp`
- Any other change fails with `Frozen historical file changed: <status> <path>`.
- Both checks need the freeze-base commit, so use a full-history checkout
  (`fetch-depth: 0` in CI). A shallow clone without it fails with
  `Freeze base <sha> is not available; fetch full history`.
- `data/records.json` is also bound to sha256
  `c8055a6595be15006e45a324eaea47d6b38884b0a2fab88d022f8ed3ae014caa`,
  1,420,733 bytes, git blob `fd1e02c9d37c12b3c5133d9d1bcfe164a7332a97`.

The Python replays (`tools/test-pinned-reproduction.py` and
`tools/test-photo-selection-reproduction.py`) read every template, receipt and
retained display from the freeze base with `git show`, never from the working
tree. Notice blocks and other page changes therefore cannot affect them. The
replays prove that the freeze base equals a rebuild from Hugging Face. The
offline freeze check proves that the working tree still equals the freeze base.
Both are needed.

### Pending previews

- `previews/current-manifest.json` sorts every current record into exactly one
  group:
  - `inherited`: 1,364 records, whose public preview is the frozen historical
    one;
  - `generated`: none yet;
  - `pending`: 24 records, whose source requires approved Hugging Face access.
- `assets/record-anchors/current-manifest.json` sorts the record anchors the
  same way.
- A pending record has no preview or anchor file. Validation enforces this.
- The browser shows a pending record as "Preview pending" and requests no file
  for it.

The **Generate dynamic previews** workflow runs only on `main`: on a push that
changes an index, the registry, a generator or the validator, or on manual
dispatch. Neither status file triggers it, which avoids a loop. Its steps:
1. **Check access.**
   - Without `HF_TOKEN` and with previews pending, it fails with the one-line
     error above.
   - With the token, it sets `REQUIRE_NO_PENDING=1`.
2. **Make previews.** `node tools/generate-previews.mjs --concurrency 6` runs in
   layered mode:
   - It downloads at most two sources at a time. Each needs its size plus 1 GiB
     of free temporary space; the 24 sources total about 38 GB.
   - It verifies each source against `SHA256SUMS` and encodes from the local
     copy.
   - It never touches the frozen historical pack.
3. **Make anchors.** `node tools/generate-record-anchors.mjs` makes the anchor
   for each generated preview.
4. **Validate.** `REQUIRE_PREVIEWS=1 node tools/validate.mjs` runs. When step 1
   set `REQUIRE_NO_PENDING=1`, it passes only when nothing is left pending.
5. **Publish.** `bash tools/publish-previews.sh` commits the new previews,
   anchors and both status files to an `automation/recording-previews-*`
   branch. It records their toolchain provenance and the sha256 of
   `previews/current-manifest.json`, opens a pull request and dispatches
   **Validate site** on that branch.

Merge only after the required `validate` check passes.

`REQUIRE_PREVIEWS=1` changed meaning with the layers:
- The frozen `previews/manifest.json` must still describe exactly the 1,419
  historical previews.
- The committed `.mp4` set must equal those previews plus the `generated` ones.
- Pending records are allowed.

Adding `REQUIRE_NO_PENDING=1` also requires that neither current manifest
lists a pending record. Otherwise validation fails with
`Pending previews remain: <n> (record anchors pending: <m>)`.
