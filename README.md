# Time-Lapse Artifacts website

Public browsing interface for the Standard Time Lapses collection in
[`maxwellinked/time-lapse-artifacts`](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts).

The site is intentionally dependency-free. It uses revision-pinned index
snapshots and committed four-second motion previews derived deterministically
from the pinned Hugging Face source MP4s. Full playback remains user-initiated
and streams from Hugging Face, which requires approved Hugging Face access; the
preview clips are presentation derivatives, not archive records or replacements
for the source recordings. The current index follows Hugging Face release
v2.1.1, and the earlier projections are kept as historical layers; see
[Current and historical layers](#current-and-historical-layers-hugging-face-v211).

The archive documents recorded drawing processes and photographed drawing states. Their documented relationships support comparison while leaving intention, perceptual experience and unrecorded activity open to investigation.

The gallery keeps strict, consecutive `Rec01` through `RecNN` filename runs in
numbered order for viewing continuity. Registered insertion supplements provide
explicit viewing positions for their members. These presentation rules do not
assert a shared work, session, or completion state.

Public URL: <https://maxwellinked.github.io/time-lapse-artifacts/>

The recording dialog and drawing gallery also expose the historical projection
of the published October 31,
November 1 and November 10 work-reference photographs beside their 70 recordings.
They retain their source association details and full-size JPEG links without
changing the 435 selected fronts. Reproduce this access map with
`python tools/build-reviewed-photographs.py --check`; see
[the photograph policy](REFERENCE_POLICY.md#published-work-references).
Thirteen further recordings expose existing candidate DNG downloads with their
provisional associations; they remain outside the displayed-photograph filter.

## Current and historical layers (Hugging Face v2.1.1)

The current source is Hugging Face release v2.1.1, tag `v2.1.1` at commit
`2ec2ff325edffc171e942148c8123b00940f7a32`. At v2.0.0, on 2026-11-21, Hugging
Face removed several collections from `main` that this site still shows. The
site therefore keeps two recording layers.

- **Current layer.** [`data/current/records.json`](data/current/records.json)
  is built from the v2.1.1 inputs. It holds 1,388 canonical Standard recordings
  of 442 active works, with 29 fields per record: the 16 browser fields, plus
  the source hash and size, the work link, the timing qualifications and the
  record's own qualification, provenance status and evidence method (from
  `metadata.csv` `notes`, `provenance_status` and `evidence_method`, verbatim).
  See [the current record fields](Metadata-&-Provenance.md#current-record-fields-hugging-face-v211-december-17-2026).
- **Historical layer.** [`data/records.json`](data/records.json) is frozen at
  Hugging Face `c8a93d435ebd3e32f6041611102df59e09c84942` with 1,419 recordings.
  Every other existing data, manifest and media file is frozen with it, and so
  are the three browser scripts that the historical replays generate
  (`assets/drawing-archive.js`, `assets/photograph-downloads.js` and
  `assets/selected-fronts.js`).
  These files stay byte-identical to the freeze base
  `7b03561c9c715d672bdbf2ace3437830da741366`, and validation fails on any change
  except the allowed additions.

**What the browse page shows**
- 1,443 recordings: the 1,388 current records plus 55 historical-only records.
  The historical-only records are the 55 blank-`work_id` recordings that are in
  `data/records.json` but were removed at v2.0.0. The record count reads
  "1,388 current · 55 historical".
- Each historical-only card is labelled "Historical record". Its dialog says it
  was removed from Hugging Face `main` at v2.0.0 and that its source link stays
  pinned to `c8a93d4`.
- The 1,364 records in both layers show their current values.
- 24 current records show "Preview pending". These recordings of two 14x17
  drawings were ingested on Hugging Face at v1.0.0 (commit
  `b87799a128b4e33a87b15c5ddffc0cf3823f6014`) and are in release v2.1.1, but
  they are not in this site's historical index (`c8a93d4`), from which the
  earlier public previews were built. They have no motion preview or record
  anchor until an access-approved build generates them (see below).
- A current record's dialog also shows its record qualification, provenance
  status and evidence method, verbatim from `metadata.csv`, when Hugging Face
  gives them. A qualification can say, for example, that the source file is a
  shortened derivative rather than a full-duration master, so the dialog calls
  the Hugging Face file the "source recording".

**Historical and pinned views.** The photograph, real-time,
sequence-insertion, drawing-process and native-companion views are historical
projections, and the inspection v1 page is a pinned snapshot. Each keeps its
original pins, and its page says so. Photograph, real-time and native-frame
details shown with a current record come from these historical projections,
and the dialog says that too; its native link reads "Inspect 21 historical
native frames (pinned derived pack) →".

**Registry and notices.**
- [`data/projections.json`](data/projections.json) lists 12 projections. Each
  has:
  - a status: `current`, `historical` or `pinned`;
  - its own pins;
  - the sha256 and size of each file;
  - the Hugging Face revisions its files link to.
- The registry also records the freeze base and its roots, and the notices that
  each HTML page must carry.
- The notice texts live only in [`assets/source-notices.js`](assets/source-notices.js).
  Pages carry them as `<p class="source-notice" data-notice="…">` paragraphs
  inside one `<section class="source-notices" data-notice-block="v1" …>` block.
- Each historical page carries one notice block; removing it restores the
  freeze-base bytes.
- [The v2.1.1 sync record](docs/hf-v2.1.1-sync.md) lists every projection with
  its pins, the inputs with their hashes, the user's decisions and the open
  Hugging Face follow-ups.

**Gated access.**
- Both Hugging Face datasets, the source and the derived repository, are gated
  with manual approval.
- Anonymous `resolve`, `raw` and `blob` requests return 401. Only the
  repository-root `README.md` and `LICENSE` and the tree pages are public.
- Links on this site stay pinned. Every page that links gated files says that
  they require approved Hugging Face access. So do the error messages for
  source recordings, real-time sources and inspection frames.
- No gated media is mirrored here. The public copies made earlier stay public:
  the 1,419 motion previews, the record anchors, the 435 selected-front JPEGs
  and the 3 reviewed JPEGs. New previews follow the same rule.
- The Hugging Face input files are not copied either.
  [`data/current/source-receipt.json`](data/current/source-receipt.json)
  records each file's revision, path, size and sha256. Each entry is bound to a
  `cr:FileObject` in `croissant.json` or marked `computed_unpublished`.

**Checks.** The required `validate` CI job runs these checks offline:

```console
node tools/build-current-index.mjs --check
node tools/build-projection-registry.mjs --check
node tools/apply-static-notices.mjs --check
node tools/validate.mjs
```

- The offline `build-current-index.mjs --check` checks the source receipt
  against the pinned croissant hashes. It also checks the structure and rules of
  `data/current/records.json`.
- It does not reproduce the bytes of `data/current/records.json`, and its output
  says so. Byte reproduction needs the verified inputs:

  ```console
  node tools/build-current-index.mjs --check --inputs <dir>
  ```

  - `<dir>` holds `croissant.json` and the five inputs, either as a real tree
    or with `/` flattened to `__` (for example `Work_Identity__works.csv`).
  - The builder refuses any input whose sha256 or size differs from croissant.
  - The token-backed `pinned-reproduction` CI job runs this check from Hugging
    Face git objects. It passed in CI run 49985222197 on commit `8944a3d`
    (`CHECK PASS: current index matches Hugging Face v2.1.1 inputs (1388
    records)`); see [the sync record](docs/hf-v2.1.1-sync.md#verification).
- `node tools/build-projection-registry.mjs --check` and `node tools/validate.mjs`
  both require `data/projections.json` to equal a fresh build from the
  `DEFINITIONS` in `tools/build-projection-registry.mjs`.
- `node tools/validate.mjs` needs the freeze base commit, so it needs a
  full-history checkout.

**Preview validation**
- `REQUIRE_PREVIEWS=1 node tools/validate.mjs` has changed meaning:
  - Before: it required a preview for every record in `data/records.json`.
  - Now: the frozen `previews/manifest.json` must still describe exactly the
    1,419 historical previews. The committed `.mp4` set must equal those
    previews plus the ones listed as `generated` in `previews/current-manifest.json`.
  - Pending records are allowed, but must have no preview or record-anchor file.
- Without the flag, `node tools/validate.mjs` still fails on any
  `previews/tla-*.mp4` or `assets/record-anchors/tla-*.webp`, of any size,
  whose record is neither historical nor listed as `generated` in its current
  manifest, and on any `previews/provenance/*.txt` not named
  `<run id>-<run attempt>.txt` (the name `tools/publish-previews.sh` gives it).
  The flag adds the check that no expected preview is missing.
- `REQUIRE_PREVIEWS=1 REQUIRE_NO_PENDING=1 node tools/validate.mjs` also fails
  while either current media manifest lists a pending record. The error is
  `Pending previews remain: <n> (record anchors pending: <m>)`; today `<n>` is
  24. The preview workflow sets `REQUIRE_NO_PENDING=1` only when `HF_TOKEN` is
  available.

**Adding the `HF_TOKEN` secret**
1. Use a Hugging Face account whose access requests to both
   `maxwellinked/time-lapse-artifacts` and
   `maxwellinked/time-lapse-artifacts-derived` have been approved.
2. On Hugging Face, create an access token of type **read** for that account.
3. In this GitHub repository, open **Settings → Secrets and variables →
   Actions → New repository secret**. Enter the name `HF_TOKEN` and paste the
   token as the value.
4. Never paste the token into issues, pull requests, commits, workflow files
   or logs. CI reads it only from the secret, into the environment of the steps
   that need it. Git receives a masked Basic header (`hf:<token>`) through
   `GIT_CONFIG_*` variables. HTTP requests use a Bearer header; the preview
   downloader sends it only to `https://huggingface.co`, never to a redirect
   target on another host. Neither header appears in command arguments.
5. Run the **Validate site** workflow. The `hf-access` job prints only HTTP
   status codes and ref counts for both datasets. The `pinned-reproduction`
   job in the same workflow runs the token-backed checks.

Without the secret, `pinned-reproduction` and `hf-access` fail with the
one-line error `HF_TOKEN secret is required: both Hugging Face datasets are
gated (manual approval). Add a read token as the repository secret HF_TOKEN.`
**Generate dynamic previews** fails with the same error while any preview is
pending. The required `validate` job does not use the secret.

**Previews for the 24 pending records.** With the secret, the preview workflow on
`main` does the following:
1. It downloads each pending source with
   [`tools/hf-download.mjs`](tools/hf-download.mjs), at most two at a time,
   and verifies its sha256 against `SHA256SUMS` and its size against
   `size_bytes` in `metadata.csv`. Each download needs its size plus
   1 GiB of free temporary space; the 24 sources total about 38 GB.
2. It encodes the preview and the record anchor locally.
3. It validates with `REQUIRE_PREVIEWS=1` and `REQUIRE_NO_PENDING=1`.
4. It opens a pull request.

It never rewrites or prunes the frozen historical previews. See
[Access & Reproducibility](Access-&-Reproducibility.md#gated-access-and-reproduction-december-17-2026)
for the full workflow and the freeze base.

## One drawing, plane by plane

The [drawing-process example](drawing-process.html) follows six photographs and
one locally matched real-time/time-lapse detail, alongside the artist's current
method account. It publishes reviewed excerpts, previews and source-file
identities; the full original files remain outside this release. Nominal paper
dimensions and unmeasured drawing quantities retain their source qualifications.

Hugging Face owns the dated note, structured records and display template under
`docs/notes/drawing-process-2026-11-13/`. Its derived repository supplies the
excerpts and previews under `Drawing_Process/2026-11-13/`. The exact retained
template, derivative declaration and note manifest are bound by
[`data/drawing-process-source/source.json`](data/drawing-process-source/source.json)
to independent immutable source and derived revisions. The browser substitutes
only those two revisions into the authoritative template. This example does not
change the existing Standard, RT or photograph projection pins.

```console
node tools/build-drawing-process.mjs --check
node tools/build-drawing-process.mjs --sync --revision <published-source-commit>
```

The sync fetches three small source files and verifies their content bindings
before changing the local projection. It does not download original recordings.
The normal site validator checks exact regeneration, declared media/source links,
and the homepage entry link.

This page is now a historical projection: Hugging Face removed the source note
from `main` at v2.0.0. Its derived excerpts and previews were not removed. They
stay pinned at derived revision `63fe923cd4399f1612005c4f68dd2f29822de815`, and
a 2026-12-17 inventory found all 18 declared derivative files on the derived
`main` with the same sizes. The page therefore carries the historical-source
and gated-access notices, but no historical-derived notice. The inputs under
`data/drawing-process-source/` are frozen. `--check` stays offline and still
applies. Regenerate the page only with the plain
`node tools/build-drawing-process.mjs`. Do not run `--sync`: it would fetch from
the gated dataset without credentials and rewrite frozen inputs.

## Source authority

**Hugging Face owns the data and metadata. GitHub consumes and presents them.**
The canonical dataset holds recording facts, field definitions, relationships,
and evidence qualifications. Its derived repository holds published evidence
derivatives. This repository supplies a lightweight browser and reproducible,
revision-pinned access projections.

A metadata enrichment is completed in the Hugging Face indexes, schemas,
validators, and affected dataset exports first. The browser then reads and
validates those published fields. A browser-only label or JSON field does not
complete a source-metadata change. Retained source snapshots and display assets
remain derived access aids. See [project guidance](AGENTS.md).

## Recording mode and real-time evidence

The [real-time recording list](real-time-recordings.html) exposes the separately
indexed MOV collection and all of its original metadata values in
[`data/real-time-recordings.json`](data/real-time-recordings.json). Each entry
retains its published candidate relationship, timing basis, source-role status,
demux result and notes. Standard recording dialogs link to their listed
real-time candidates. A candidate does not inherit the time-lapse record's work
identity, photograph or finish label.

`recordingMode` in the Standard browser index is `time_lapse`; `recording_mode`
in the real-time projection is `real_time`. Both import the source CSV's explicit
`recording_mode` when present and reject blank or contradictory source values.
Older pinned source indexes without that column retain a documented-collection
fallback. These values are separate from file extension, encoded frame rate and the
existing `captureType` field, which is retained as the acquisition-protocol
version for compatibility. Dialogs label that value **Acquisition protocol**.
Durations are labeled as encoded video duration.

The real-time projection preserves every source CSV field as a string, including
blank values and an explicit source recording mode. Its `recordingModeBasis` is
`source_metadata` when the source supplies the field; older pinned inputs use
`documented_collection` and add only that derived mode. Its source revision
matches the historical Standard snapshot (`c8a93d4`). The small retained CSV/checksum inputs
and their hashes support deterministic offline regeneration:

```console
node tools/build-real-time-recordings.mjs --check
node tools/build-real-time-recordings.mjs
```

After reviewing a changed source snapshot, `--sync` downloads only the four
metadata/definition files at `data/records.json`'s pinned revision, validates the
CSV and checksum coverage, and rebuilds the projection and page. It does not
download MOVs. IDs outside the Standard gallery remain visible without a
fabricated gallery link. Source metadata and relationship authority remain on
Hugging Face; this access projection does not change them.

The real-time collection was removed from Hugging Face `main` at v2.0.0, so both
real-time pages are historical projections. Their retained inputs are frozen.
The plain command above rebuilds the pages, with their notice blocks, from those
inputs. Do not run `--sync`: it would fetch from the gated dataset without
credentials and rewrite frozen inputs.

The [oriented real-time viewing page](real-time-viewing.html) offers **Play
oriented view** for 18 reviewed recordings out of 54 in the real-time index.
Both pages are historical projections and use the same historical source pin. Historical reproduction
receipts retain their original byte bindings. The player streams the pinned
original only after activation and applies an additional viewing rotation after
the browser's source-display orientation. The player fits the complete frame,
retains the different camera angle, and keeps playback
controls upright. The original-source links remain available for compatible
players when a browser cannot decode a MOV.

The viewing settings are published on Hugging Face in
[`Presentation/real-time-orientation.json`](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/ebbcc105735d2f820cfdfa874610f60ecaf80aa6/Presentation/real-time-orientation.json).
The exact retained copy in `data/real-time-orientation.json` is bound by
`data/real-time-orientation-source.json` to that independent presentation revision.
Generation validates each reviewed entry's source path and SHA-256, candidate
ID, path and Xet identity, and review evidence before applying a rotation. New
recordings can appear without a reviewed entry. Unreviewed MOVs retain their
original source link and display an unreviewed notice, with no inferred
rotation or oriented player. This
does not change the Standard browser's source pin, any original metadata value,
the MOV bytes, or native Hugging Face file-player behavior.

The [drawing photograph view](drawings.html), recording dialog and photograph
filter retain the same 435 selected fronts as a historical projection. The
historical photograph registry has 440 active
registered drawings and 1,364 Standard recording joins. The historical Standard index contains
1,419 recordings at Hugging Face revision
`c8a93d435ebd3e32f6041611102df59e09c84942`. Its 55 unlinked recordings have no assigned
work IDs or photograph links. They remain available in the recording browser.
The drawing gallery groups recordings with an assigned work ID.

The November 10 snapshot at `202226b18431f67f879629d8f49d72883643f810` had
1,381 Standard recordings, 1,326 Standard recording joins, and 438 active
registered drawings. That append added 32 original MP4s in creator-confirmed
groups of 3 and 29, for works
`tlaw-e5c89a91491998a7` and `tlaw-6a4a3ee3fdd84066`. These two works and the
October 31 work `tlaw-d5e993f2657744f6` remain explicitly unselected in the
photograph map, alongside the two works added by the November 15 projection.
The creator described both November 10 drawings as complete. Recording coverage
and capture continuity remain unknown. Intermediate viewing order
follows source basenames and does not establish every capture position.
The 430 surviving earlier displays retain their exact candidate bytes.
Five additional displays (51 recording joins) are bounded derivatives of the
owner-confirmed fronts in the separate Hugging Face master release, at the exact
revision recorded in `data/selected-fronts.json`. The projection records the original
candidate's hashes and a separate hash-bound master supplement; the original
embedded image table still covers 431 works. Each selected display is a bounded,
normalized JPEG. Source photographs, display bytes and work identities remain
distinct. Historical references retain their own evidence and qualifications
under Reference details.

Additional reviewed photographs are available in the
[native Hugging Face folder](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/tree/44ac0117e9240f2c3f2877d8739abdc159b8370f/Physical_References/Reviewed_Photographs/2026-10-31).
The [November 10 photograph folder](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/tree/202226b18431f67f879629d8f49d72883643f810/Physical_References/Reviewed_Photographs/2026-11-10/images)
adds two full-size JPEG access derivatives. These editions' qualified
associations do not replace selected fronts or establish recording
endpoints. Use a file's download control when it exceeds the Hub preview limit.

The creator confirmed that the July 25 recordings at 10:17 and 19:16 show two
stages of one physical drawing. Both now join `tlaw-858a03eb138fbf47` and share its
existing selected display. Superseded ID `tlaw-b03bbfba8babbf3d` and its former
selection remain in the immutable Git baseline. The explicit current-identity
overlay binds the new Hugging Face registry, correction ledger and creator note;
the original photograph evidence and video-source revision pins retain their
historical scope. Recording IDs, media bytes and documented times are unchanged.

Verify the historical projections from a full-history checkout of this browser and a
metadata-only Git clone of the authoritative Hugging Face repository. Preserve
committed line endings and skip LFS media downloads. The Hugging Face repository
is gated, so git needs an account with approved access. Pass a read token as
HTTP Basic credentials with the username `hf`, through a credential helper or
`GIT_CONFIG_*` environment variables. Never put the token in a URL, a command
argument or a remote configuration. The checks compare against the freeze base
`7b03561c9c715d672bdbf2ace3437830da741366`, not the working tree, so the browser
checkout must contain that commit:

```console
GIT_LFS_SKIP_SMUDGE=1 git -c core.autocrlf=false clone --filter=blob:none --no-checkout https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts /path/to/hf-git
GIT_LFS_SKIP_SMUDGE=1 git -C /path/to/hf-git fetch origin c8a93d435ebd3e32f6041611102df59e09c84942
GIT_LFS_SKIP_SMUDGE=1 git -C /path/to/hf-git fetch origin 202226b18431f67f879629d8f49d72883643f810 44ac0117e9240f2c3f2877d8739abdc159b8370f 08cff299256b152828b69e261ad9d791dbc2376d 3a9c13f603f7255a86ddf2e47d403934dbe09f78 4f563085afacfc454496ac2d61606614268b2cb8 12d5713326886bc18669f2a5c571c4fe7ac1fb73 253e2ad859ea93b183110f19b5bbd78fc0bd6289 dcfe6cb22fe20bc6677464875f2333600f32bf64
HF_SOURCE_ROOT=/path/to/hf-git python3 -B tools/test-pinned-reproduction.py
```

The retained historical v1 additive check starts from browser baseline
`088d42c6293b056c5bd11941a5eae915bdd11ddf`. It preserves all 1,305 earlier Standard
recordings, the corrected lookup and all 49 existing unlinked entries, then adds
six Standard recordings with empty reference entries. The separate real-time
index preserves its five earlier rows as exact bytes and adds thirteen MOV rows.
The earlier two-file restoration at `3a9c13f603f7255a86ddf2e47d403934dbe09f78`
remains separately pinned. The earlier 47-file release
at `4f563085afacfc454496ac2d61606614268b2cb8` retains its original publication scope.
`data/source-refresh.json` records that historical source pin, generation date, prior
population and byte bindings; its browser baseline is not a commit containing the
new records. The separate historical check reproduces the original 18 migration
outputs against the retained browser snapshot, starting from creator-corrected
baseline `bfe047340508ef4cbb9c685bca72a632b5b6fccb`. The source migration's base is
`253e2ad859ea93b183110f19b5bbd78fc0bd6289`; the authoritative download index also
declares media at `dcfe6cb22fe20bc6677464875f2333600f32bf64`. Keep all three source
commits and their ancestry available. The checks read committed Git blobs and
local browser files and use only Python's standard library and Git. Partial Git
clones may fetch missing pinned metadata and LFS pointer objects during a check;
no media payloads are downloaded. The pinned-input CI job runs the same
integration checks, plus two unchanged source-ledger path/symlink guard tests on
Linux. These verify the confirmed-work projection as it stands at the freeze base, retained historical
additive projection, exact migration and retained display bytes; they do not reconstruct the original candidate selection or encode JPEGs.
Future source or selection publications require explicit review and updates to
the reproduction pins, preserving the exact comparisons.

The earlier stages can be reconstructed separately in isolated destinations.
The original display export requires the private validated common candidate and
Python `pyarrow` and `Pillow`:

```console
python tools/export-selected-fronts.py --candidate <candidate-directory> --destination <historical-browser-directory> --assets
```

The candidate directory contains `selected_fronts.json` and its hash-bound
`drawing_photographs.parquet`. The export verifies every cell before writing and
omits private paths and confirmation objects from the public JSON projection.
A changed projection requires an explicit update of the checked hash in
`assets/selected-fronts.js`; it must not be accepted by weakening that check.
Do not apply additional source rotation to these normalized display JPEGs.

To check the later creator correction and five-work supplement, use a separate
browser checkout at `bfe047340508ef4cbb9c685bca72a632b5b6fccb` that also retains
Git baseline `26392f5c981f1d3207414f819c88ab8dbd8dc30f`. Its separate Hugging Face
source checkout must be at `253e2ad859ea93b183110f19b5bbd78fc0bd6289`, with the
seven `SOURCE_INPUTS` paths in `tools/extend-selected-fronts.py` unchanged from
that commit. Materialize the five exact published masters at the paths named by
that revision's download index; LFS pointer files alone are insufficient. Exact
JPEG reproduction requires Pillow 12.2.0, JPEG 8.0 and LittleCMS 2.18:

```console
python3 /path/to/browser-overlay/tools/extend-selected-fronts.py --source-root /path/to/hf-overlay --source-revision 253e2ad859ea93b183110f19b5bbd78fc0bd6289 --destination /path/to/browser-overlay --check
```

To regenerate that historical stage, omit `--check` in the isolated browser
checkout, then run `node tools/build-photograph-clarifications.mjs` there. Do not
run this stage against the current renamed source or current browser output.
The tool verifies the exact committed input bytes, owner receipts, all five master
hashes, source/work joins, supersession and existing recording memberships before writing.
It applies EXIF orientation once, converts to sRGB, fits the complete frame within
1024 pixels without upscaling or cropping, and saves quality-82 JPEGs. It preserves
the 430 surviving earlier selections and display assets. Full-size masters stay on Hugging
Face. The source index retains null display hashes for the five additions; their
new display hashes belong only to this derived access projection.

The same tool removes 38 exact JPEG copies by reusing their existing selected-front
paths. `reference-previews/manifest.json` retains each historical source binding,
output hash and dimensions, with an explicit `assetPath` for shared bytes.
`assets/reference-preview-paths.js` is the generated, validated local-path map used
by the browser and preview tools. Obsolete current assets are retired; old Git
revisions preserve their paths and bytes. No source photograph authority changes.

`tools/build-drawing-parquet.py` remains a historical export tool for older pinned
site revisions. It rejects revisions containing the new selected-front map to
prevent regeneration from the older primary-reference policy. Current derived
views follow the pinned overlay and migration stages above. No export tool uploads files.

## Validation

See the [November 1 audit follow-up](AUDIT_FOLLOWUP_2026-11-01.md) for the
scoped reconciliation of the October 27 photograph-lookup finding.

Run the dependency-free checks before publishing:

```console
node --test tests/*.test.mjs
node tools/validate-image-dedup.mjs
node tools/validate.mjs
```

Keep the canonical dataset and license links as ordinary static HTML anchors,
outside templates and form controls. The source-link check is conservative: it
does not reproduce browser repairs for malformed markup, foreign-namespace
parsing, or declarative shadow roots. Links that rely on those features do not
replace the required ordinary anchors.

The [photograph clarification list](photograph-clarifications.html), also linked
beside the recording filters, groups questions and coverage gaps by work and
links every listed recording by stable ID. Supported indirect references are
not treated as unverified matches merely because their status is proposed.
Refresh it from the bundled, reviewed snapshot with
`node tools/build-photograph-clarifications.mjs`; validation rejects a stale list.

The historical photograph lookup generator's `--check` also requires the Git objects for
the lookup's `githubRevision` and Hugging Face `sourceRevision`. Use full-history
checkouts, or fetch the required commits and ancestry before checking a shallow
checkout. Inputs must retain their committed bytes; clone with
`-c core.autocrlf=false` when local Git settings would convert line endings. A
missing baseline object does not mean that the recorded baseline is invalid or
should be replaced. Use the pinned migration and integration commands above for
current verification. The historical overlay's guards and evidence pins retain
their original scope; a later filename migration does not authorize relaxing
those guards or transferring historical evidence to new bindings.

The browser validates the bundled index before rendering it, retries transient
same-origin failures with a bounded timeout, and offers a visible retry action
if the index remains unavailable. Normal browser and GitHub Pages HTTP caching
remain authoritative; the site does not keep a second local copy of archive
metadata.

## Refreshing the index

### The historical index is frozen

`data/records.json` is the frozen historical layer. It is pinned to Hugging Face
`c8a93d435ebd3e32f6041611102df59e09c84942`, holds 1,419 records, and is bound by
sha256 `c8055a6595be15006e45a324eaea47d6b38884b0a2fab88d022f8ed3ae014caa`,
1,420,733 bytes and git blob `fd1e02c9d37c12b3c5133d9d1bcfe164a7332a97`. Do not
refresh it.

`node tools/sync-records.mjs` refuses to write `data/records.json` or
`data/sequence-insertions.json`, and checks this before it reads any source.
The refusal reads: "data/records.json is the frozen historical layer
(c8a93d435ebd3e32f6041611102df59e09c84942); build the current layer with
tools/build-current-index.mjs". The tool still runs with `--output` pointing to
a path that is not frozen. Its sequence output then defaults to the same
directory. It downloads `metadata.csv` without credentials, so it fails against
the gated dataset.

### The current index

`data/current/records.json` is built from Hugging Face release inputs that are
verified against `croissant.json`. Refresh it only from a reviewed release, with
verified inputs you obtained through approved Hugging Face access:

```console
node tools/build-current-index.mjs --write --inputs <dir>
node tools/build-current-index.mjs --check --inputs <dir>
node tools/build-projection-registry.mjs --write
node tools/validate.mjs
```

- `<dir>` holds `croissant.json`, `metadata.csv`, `SHA256SUMS`, `SCHEMA.md`,
  `Work_Identity/works.csv` and `Work_Identity/work_record_links.csv`, as a
  tree or with `/` flattened to `__`. You can pass the six files instead with
  `--croissant`, `--metadata`, `--works`, `--links`, `--sha256sums` and
  `--schema`.
- The builder checks the croissant against its pinned hash authority before it
  reads anything else.
- It refuses any input whose sha256 or size differs from that input's
  `cr:FileObject`.
- It writes nothing until every check passes. It then writes
  `data/current/source-receipt.json`, `data/current/records.json` and both
  current media manifests.
- A new release needs a reviewed change to the pin in
  `tools/build-current-index.mjs`. No command-line flag can override that pin.

Rows are mapped with the same rules as the historical index
(`tools/record-index.mjs`). Each record carries its row index and content
identity, and every playback URL is pinned to the release revision. Verify
record count, ordering, filters, source links and record hashes before
publishing.

The legacy `tools/extract-records.mjs` helper has been removed; retrieve it from
Git history only to reproduce historical rendered index snapshots.

## Refreshing source projections and previews

### Confirmed work appends

**Historical procedure.** These steps built projections that are now frozen.
`tools/refresh-confirmed-work-projection.py` writes `data/records.json` and
other frozen files, such as `previews/manifest.json`,
`data/selected-fronts.json` and `assets/selected-fronts.js`, and it has no
freeze guard of its own. Its outputs also include `assets/app.js`,
`index.html` and `drawings.html`, which have changed since the freeze base.
Run it only in an isolated checkout at the freeze base
`7b03561c9c715d672bdbf2ace3437830da741366`, to reproduce or audit those
projections, and never in this checkout: here validation fails with `Frozen
historical file changed`. Hugging Face changes now reach this site through the
current layer; see [The current index](#the-current-index).

The November 15 browser projection adds 38 Standard time-lapses and 36 real-time
recordings for two creator-confirmed works. Its exact source confirmation,
per-work counts, and prior browser commit are recorded in the `appendDefinition`
of `data/confirmed-work-refresh.json`. The November 10 two-work/32-record and
October 31 one-work/38-record contracts remain independently reproducible from
their immutable browser snapshots.
In that historical procedure `data/records.json` was the playback source pin.
It now pins only the historical layer: current records play from
`data/current/records.json`, whose URLs resolve at v2.1.1
(`2ec2ff325edffc171e942148c8123b00940f7a32`). The photograph registry keeps its
own explicit source binding.

`data/source-refresh.json` continues to describe the retained historical v1
release of six unlinked Standard files and thirteen MOV files. It is not the
current source pin after a confirmed-work release. V1's blank-work restriction
and exact historical replay remain unchanged. The current check preserves every
older metadata row against the accepted pre-ingest source baseline, every prior
work/link row, all 435 photograph selections and display bytes, and historical
correction evidence. The source baseline separately binds 168 earlier
`original_filename` enrichments that do not change browser record values.
Published confirmation bytes bind each new work's exact original path/hash/size
membership. All five unselected work IDs appear in the source's sorted order.

In that isolated checkout, with the exact Hugging Face revision that was
published and independently checked:

```console
python3 -B tools/refresh-confirmed-work-projection.py --source-root /path/to/hf-git --source-revision <accepted-40-character-HF-commit> --browser-root . --generated-at YYYY-MM-DD --output . --append-definition /path/to/reviewed-append-definition.json
python3 -B tools/refresh-confirmed-work-projection.py --source-root /path/to/hf-git --source-revision <accepted-40-character-HF-commit> --browser-root . --generated-at YYYY-MM-DD --output . --append-definition /path/to/reviewed-append-definition.json --check
python3 -B tools/test-confirmed-work-projection.py
python3 -B tools/test-multiple-work-projection.py
HF_SOURCE_ROOT=/path/to/hf-git python3 -B tools/test-pinned-reproduction.py
```

That checkout then generated the ordinary motion previews and recording images
before strict site validation. This source projection changed no gallery layout
or navigation and uploaded no original MP4, DNG or full-size photograph to
GitHub.

### Coordinated Standard and real-time additions

**Historical procedure.** `tools/refresh-additive-projection.py` writes
`data/records.json`, `data/source-refresh.json`, the real-time projection,
`previews/manifest.json`, `assets/selected-fronts.js` and
`assets/drawing-archive.js`, all of which are frozen here. Its outputs also
include `assets/app.js`, `index.html` and `drawings.html`, which have changed
since the freeze base. Like the confirmed-work procedure, run it only in an
isolated checkout at the freeze base
`7b03561c9c715d672bdbf2ace3437830da741366`, with the reviewed, immutable
Hugging Face commit. In this checkout validation fails on its outputs. The
additive tool can include a separately approved MOV append scope:

```console
python3 -B tools/refresh-additive-projection.py --source-root /path/to/hf-git --source-revision <accepted-40-character-HF-commit> --browser-root . --browser-base <current-40-character-browser-commit> --generated-at YYYY-MM-DD --expected-additions <new-Standard-count> --expected-real-time-additions <new-MOV-count> --output .
node tools/build-real-time-recordings.mjs --check
node tools/build-photograph-clarifications.mjs
```

The explicit MOV count must match the source exactly, including zero when only
repinning an unchanged collection. Omitting it retains the historical strict
no-change contract for earlier receipts. The coordinated path keeps the prior
real-time CSV bytes as an exact prefix, with identical columns, field values,
quoting and line endings. Every historical checksum line must remain unchanged.
It validates the complete appended index using the normal browser contract and
checks each new MOV's SHA-256 and byte length against its Git/LFS object.

This generates `data/real-time-source/{metadata.csv,SHA256SUMS,manifest.json}`,
`data/real-time-recordings.json` and `real-time-recordings.html` together with the
Standard projection and its existing evidence bindings. `data/source-refresh.json`
records the separate `realTime` population, addition IDs and input hashes so the
pinned reproduction check can repeat the same operation. No MOV is downloaded
or decoded by this metadata step. Real-time records remain outside the Standard
gallery and do not inherit work or photograph associations from candidate links.

Retained works, selected displays and photograph download representations stay
unchanged. The two unchanged [DNG source masters](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/tree/08cff299256b152828b69e261ad9d791dbc2376d/Image_Source_Masters/v1)
are preserved in a separate archival source collection. They retain their embedded
metadata and do not assign work identities or change selected-front JPEGs or
default gallery images. The linked source contract records their qualifications.
The movement investigation remains open and paused until the creator resumes it;
this source publication adds no motor-control or paper-size-effect conclusion.

In this checkout, run `node tools/generate-previews.mjs` on a machine with
FFmpeg, network access and `HF_TOKEN` set to a read token with approved access,
then `node tools/generate-record-anchors.mjs`, before running
`REQUIRE_PREVIEWS=1 node tools/validate.mjs`. Commit the new files in
`previews` and `assets/record-anchors`; the preview workflow performs these
steps in that order.

**Layered mode.** Both generators run in layered mode because
`data/projections.json` exists.
- They never write, regenerate or prune the frozen historical pack: `previews/manifest.json`, the 1,419 historical previews, `assets/record-anchors/manifest.json` and their anchors.
- They work only on the current layer's pending records, listed in `previews/current-manifest.json` and `assets/record-anchors/current-manifest.json`.
- `generate-previews.mjs` reads the token from `HF_TOKEN`, and takes it out of the environment before starting FFmpeg.
  - Without a token, it prints a notice and leaves every pending record pending.
  - With a token, it downloads each source with `tools/hf-download.mjs`, at most two at a time (a higher `--concurrency` is capped at two). It accepts a download only when its sha256 equals the record's line in `SHA256SUMS` and its length equals the record's `size_bytes` in `metadata.csv`; `SHA256SUMS` lists no sizes. Before each download it checks for the source size plus 1 GiB of free temporary space.
  - It encodes from the local copy and deletes that copy afterwards.
  - Only after every target succeeds does it move the records from `pending` to `generated` in `previews/current-manifest.json`. If any target fails, it deletes the previews it wrote in that run and leaves the manifest unchanged.
- A generated preview whose file no longer matches its manifest entry is made again on the next run.
- `generate-record-anchors.mjs` then makes the anchor for each generated preview and moves the record the same way in the anchor manifest.
- Commit each new preview, its anchor and both current manifests together.
On `main`, that workflow submits changes on a new `automation/recording-previews-*`
branch and opens a pull request instead of pushing to the protected branch.
It explicitly dispatches **Validate site** on the generated branch (including
strict preview validation); merge only after the required `validate` check passes.
GitHub Actions must be allowed to create pull requests in the repository settings.
A run with no asset changes creates no commit or pull request.

Each silent H.264 preview samples up to four seconds beginning at 82% of the
documented source duration, at 12 frames per second and a 480-pixel long edge.
Two deterministic retry positions handle source files that cannot be read at
the primary position. The browser loads these clips only as they enter view and
keeps them paused when reduced motion is requested. The manifest binds each
preview to its record ID and Hub content identity, so unchanged clips are reused
across source-revision refreshes while new or changed records are regenerated.
In layered mode the frozen `previews/manifest.json` keeps that binding for the
historical pack, and `previews/current-manifest.json` binds each generated
preview to its record's integrity reference, source sha256 and size, and the
preview's own sha256 and size.

## Physical-reference display previews

Every recording card and detail heading has a 48-by-48-pixel decorative anchor taken from
the first frame of that record's existing public motion preview. Validation
requires an anchor for every record that has a public preview. The 24 records
with pending previews have no anchor; their cards hide the anchor and make no
request for it. No photograph availability is implied. These
small images load lazily and do not fetch the photograph lookup. Generate them
offline with `node tools/generate-record-anchors.mjs`, using the existing FFmpeg
binary through `FFMPEG_PATH`. The generator runs in layered mode because
`data/projections.json` exists. It never writes, stages or replaces the frozen
`assets/record-anchors/manifest.json` or the historical WebPs. It appends an
anchor only for each current record whose preview is listed as `generated` in
`previews/current-manifest.json`, after checking the preview bytes against that
entry. Each WebP is written beside the directory and then moved in, and the
record moves from `pending` to `generated` in
`assets/record-anchors/current-manifest.json`. If an anchor fails, the anchors
written in that run are removed. An anchor whose preview was made again is set
aside and redone. `--limit` and `--output` belong to the legacy mode only,
which runs in a checkout without the registry and stages the complete set
before replacing the directory. Each manifest binds every output to its
recording, source preview bytes and existing source integrity reference.
Original footage and all photograph associations remain unchanged. Unchanged
outputs are reused. An FFmpeg version difference alone does not invalidate
verified image bytes.
Image settings, source-preview hashes, recording identities, and output hashes
must still match. The manifest's `processing.ffmpegVersion` is the default encoder
provenance; an entry's optional `ffmpegVersion` overrides it for newly encoded
images from a different toolchain. Reused images retain their original provenance.

Three fixed, decorative photographs in the page heading use separate 48-pixel
WebP derivatives of already published, eligible photographs. Their source
and output hashes are recorded in `assets/visual-anchors/manifest.json`. They add
no recording associations or interactive behavior and do not load the photograph
lookup. The combined image budget is 12 KiB. **Historical procedure.**
`assets/visual-anchors/` is a frozen historical root, and
`tools/generate-visual-anchors.mjs` has no freeze guard of its own, so run the
steps below only in an isolated checkout at the freeze base
`7b03561c9c715d672bdbf2ace3437830da741366`; in this checkout validation fails
on any change. To regenerate them there, use
Sharp 0.35.5 with its bundled libvips 8.18.7 and run
`node tools/generate-visual-anchors.mjs`. Existing display JPEGs are reused as
inputs. For a small source without a display JPEG, supply the published JPEG,
named `<source SHA>.jpg`, in `VISUAL_ANCHOR_SOURCE_DIRECTORY`. Input hashes are
checked, existing output bytes are cached, and no network access is used.
Cache reuse also verifies the current local input hash and byte size. Supply the
small published JPEG even for a cache-only build when no display preview exists.
All three images and their manifest are staged together before replacing the
published directory; a failed build preserves the previous complete set.

The retained historical source-reference renderer distinguishes directly
owner-confirmed sources, limited receipt-bound JPEGs, inferred source variants,
supplemental photographs and proposed relationships. Those classifications remain
unchanged in the source lookup and qualified Reference details. They do not
replace the common selected-front map used by the current gallery, recording
dialogs and photograph filter. Supported indirect links still require checked
public premises and a matching processing receipt; other proposals remain
explicitly unverified here.

Documented EXIF orientation is honored exactly once. No rotation, mirroring,
front/back identification, or recording endpoint is inferred from dimensions,
filenames, or a shared work ID. A direct owner identification is accepted as
drawing evidence; the current metadata does not separately attest alignment
relative to the video frame. See [the shared reference policy](REFERENCE_POLICY.md)
for current selected-front handling and the retained historical source rules.

Recording dialogs open the same bounded selected-display JPEG shown inline.
Historical source-photograph links remain in Reference details with their own
source and resolution limits; they are separate from the selected display.
A small display JPEG is not evidence of original-file or fine-detail quality.

For the historical `owner_confirmed_display_derivative` source class, its qualified link opens the
limited public JPEG itself. It does not expose or claim the original photograph
bytes. The pinned source manifest retains the review identifier, public-image
hash, processing specification and limited-resolution class; its confirmation
receipt keeps original-source hashes separate from public display hashes.
The [M002/M055 public confirmation receipt](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/bfa25fb932b8103e83e8c8e96c79b5e99f4c197d/Physical_References/Photographs/Confirmations/2026-10-20-public-display-pilot.json)
binds these two limited JPEGs to their existing works and eight recording IDs.

Historical source previews retain their existing source bindings. Current selected
fronts use the separately generated exact display assets. Other photographs of a
work are not interchangeable with the selected front. The site does not depend
on expiring Dataset Viewer image URLs.

The historical preview generator accepts only the unchanged retained lookup. A
lookup refresh requires an explicit dependency review and corresponding guard
update before regeneration or pruning. `reference-previews/` is now a frozen
historical root, and validation rejects any change to it. The steps below
document how the retained set was made. For that retained input, generate one
preview per oversized selected source hash:

```console
npm install --no-save --package-lock=false sharp@0.34.5
node tools/generate-reference-previews.mjs
node tools/validate.mjs
```

Sharp is a build-time dependency only. The generator verifies the downloaded source
SHA-256, applies EXIF orientation once, fits the entire frame within 1024 × 1024
without upscaling or cropping, converts to sRGB, and emits quality-82 JPEGs. It
performs no enhancement. `reference-previews/manifest.json` binds each source hash
and pinned URL to the preview hash, dimensions, bytes, and processing settings.
Unchanged, verified previews are reused; commit the generated files and manifest
with the lookup refresh. Existing validation checks coverage, bindings, size bounds,
and preview hashes offline, and rejects obsolete JPEGs. After a successful build,
the generator removes hash-named previews no longer in the selected set.
A failed preview keeps the original link available;
it never automatically downloads the full-resolution source as a fallback.

## Selected photograph downloads

The drawing gallery and recording dialogs offer source-bound JPEG downloads from
the main Hugging Face archive. Inline images remain the existing bounded JPEGs.
`data/photograph-downloads.json` pins a separate media revision and binds each
download to the exact selected source hash and work ID. Labels distinguish
native-resolution JPEGs, limited references and supplied source-resolution JPEGs.
Original camera containers remain separate from their extracted renderings.
An entry's optional full-SHA `media_revision` overrides the historical default.
The five new entries resolve the published master-release ref to its exact commit;
the 430 surviving earlier row objects and download URLs are preserved. `source_index`
records the published manifest's exact revision, path and SHA-256.

Validation checks the download-manifest hash and selected-source joins. If that
manifest cannot load, the existing photograph display remains available.


## Registered sequence insertions

The gallery can consume `data/sequence-insertions.json`, a derived projection of
Hugging Face's registered insertion supplements. Hugging Face removed these
supplements from `main` at v2.0.0, so this is a frozen historical projection:
all 19 of its record IDs belong to the historical layer, and it applies only to
historical records. Current records are grouped from their filenames, with no
insertion projection. It uses the same exact source
revision as `data/records.json`; its registry and manifest path/hash bindings
identify the source bytes. Existing filename-based groups retain their previous
behavior. Insertion suffixes such as `Rec03a` and `Rec03b` require this validated
projection; missing, malformed, stale or contradictory supplements stop index
loading instead of presenting an unsupported order.

`tools/sync-records.mjs` builds and validates both projections before replacing
outputs. It now refuses the frozen default outputs; see
[Refreshing the index](#refreshing-the-index). `tools/refresh-additive-projection.py` uses the same source consumer
against pinned Git objects, retains existing source rows and reference entries,
and adds empty reference entries for blank-work recordings. It does not assign
work IDs. To reproduce only the supplement from accepted source bytes:

```console
node tools/sync-sequence-insertions.mjs --records data/records.json --source-root /path/to/hf-checkout --check
```

Omit `--source-root` to read small source files from the pinned Hugging Face
revision. That read has no credentials, so it fails now that the dataset is
gated; use a local checkout made with approved access instead. Without
`--check`, the tool refuses to write the frozen `data/sequence-insertions.json`
before it reads any source. The generator joins all members to metadata and checksums, verifies the
manifest's metadata input revision, and checks that the pinned historical packet
and all predecessor member identities remain unchanged. Final source publication
also requires the authoritative Hugging Face inventory validator; this browser
projection does not establish remote media identity independently of that source.
Locally prepared supplements with unbound source revisions or Xet values cannot
be projected as published data.

Within a registered group, explicit positions control both date sort directions,
filtered playback, page boundaries and previous/next navigation. The interface
shows those positions separately from persistent filenames. It preserves
owner-confirmed membership, visually inferred order corroborated by device
metadata, unknown sequence completeness and unestablished gapless capture.


The F restoration adds the two unchanged, previously deferred recordings so all
eleven retained F recordings can be inspected together for drawing progression
and the evidence supporting their order. This restores access to omitted source
material while keeping capture continuity and sequence completeness explicitly
unknown. The source supplement preserves all nine earlier paths and record IDs;
its order is Rec01, Rec02, Rec03, Rec03a, Rec03b, Rec04, Rec05, Rec06, Rec07,
Rec08, Rec09. Rec03 retains the recorded qualification of 3,343 coded samples
versus 3,342 presented frames under the recorded default edit-list handling.
The [pinned authoritative supplement](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/3a9c13f603f7255a86ddf2e47d403934dbe09f78/Standard_Time_Lapses/Provenance/Sequence_Insertions/2026-10-29-F/sequence.json)
binds the complete retained files and their qualified order; it does not establish
complete capture of the drawing process or eliminate unobserved intervals.

## Photo selection source (historical projection)

Photos and downloads were projected from the authoritative HF registry at
`c8a93d435ebd3e32f6041611102df59e09c84942`. Hugging Face removed that registry
from `main` at v2.0.0, so the projection is now historical. Run the export
below only in an isolated checkout at the freeze base; in this checkout its
outputs are frozen, including `assets/selected-fronts.js`,
`assets/photograph-downloads.js` and `assets/drawing-archive.js`.
Use tools/export-photo-selections.py with --source-root, --source-revision and
--destination, then run the existing site validator and tests. The retained
source registry and exact binding reject mixed work/source/display/download
choices. Historical recording and reference pins keep their own scope.

### Bounded mixed recording admission

`tools/projection-definitions/2026-11-13-reference-drawings.json` defines the
mixed append contract used by the November 15 browser projection. The definition
binds the source confirmation and unchanged ingest plan independently per mode.
It contains no future source
publication pin. It belongs to the historical confirmed-work procedure: apply it
with `refresh-confirmed-work-projection.py --append-definition`, only in an
isolated checkout at the freeze base (see
[Confirmed work appends](#confirmed-work-appends)).

The adapter verifies all 74 positive work links, retains prior rows and
photograph selections, and records the separate 64 source-photo containers
without assigning them to works or selecting fronts. Hosted-object and
metadata-stage receipts must match actual immutable Git objects, and their
revisions must remain ancestors of the final source commit. Pending states
fail. The historical additive and confirmed-work contracts remain replayable.
See [the adapter procedure](tools/projection-definitions/README.md) for the
source and preview checks.

## License and citation

Visual media are licensed under CC BY-NC 4.0; metadata files under the Creative
Commons Attribution 4.0 International license; code under the MIT License.

This summarizes the three parts of the dataset's
[`LICENSE` at v2.1.1](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/LICENSE),
which anyone can read without approval:
- **Part I:** archival visual media, such as the Standard time-lapse MP4s, under
  CC BY-NC 4.0. The motion previews, record anchors and display JPEGs in this
  repository are derived from such media.
- **Part II:** tabular metadata, manifests, work-identity registries and
  provenance indexes under the Creative Commons Attribution 4.0 International
  license. This covers `metadata.csv`, `SHA256SUMS`, `Work_Identity/*.csv`, the
  provenance CSV and JSON files, `Media_Naming/*.csv`, `releases/*.json` and
  the out-of-distribution manifests.
- **Part III:** the dataset's validation and projection code under the MIT
  License.

`ADDITIONAL_PERMISSIONS.md` on Hugging Face grants further open-research
permissions ("CC+", `cc:morePermissions`) beyond CC BY-NC 4.0.

Both Hugging Face datasets are gated: reading the files needs approved
Hugging Face access.

Cite the exact Hugging Face revision you used. Hugging Face maps its two DOIs
in the public dataset README
([lines 475–478 at `98d913b`](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/98d913b7e143c6298c6581c9d13ea7239a5350ee/README.md#L475-L478))
and in `releases/RELEASE_TRANSITION_V2.0.0.json`:
- DOI [10.57967/hf/10529](https://doi.org/10.57967/hf/10529): the September 20,
  2026 snapshot, 845 indexed video files, revision
  `f6d92df35b8f9dd25e6ecd5289c73262080b0324`.
- DOI [10.57967/hf/10449](https://doi.org/10.57967/hf/10449): the v0.5.1
  snapshot, 709 indexed video files, revision
  `0bbf65fc3024b412c76cd0e0076fce02618e4715`.

The v2.1.1 citation in `croissant.json` cites
`https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/tree/2ec2ff325edffc171e942148c8123b00940f7a32`
but reuses DOI 10.57967/hf/10529, which identifies the September 20 snapshot,
not v2.1.1 (follow-up 2 in
[the sync record](docs/hf-v2.1.1-sync.md#hugging-face-follow-ups)). So cite
v2.1.1 by its commit. See [License & Citation](License-&-Citation.md) for
details.
