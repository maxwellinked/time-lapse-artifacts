# Hugging Face v2.1.1 sync record

Written 2026-12-17. This record explains how this GitHub browser took up
Hugging Face release v2.1.1 while every earlier projection stayed unchanged.

Hugging Face is the authoritative source for every value listed here. This
repository consumes revision-pinned values, checks them, and presents them. A
value recorded in this repository is a derived access aid, never a competing
source of truth (see [project guidance](../AGENTS.md)).

Related documentation:
- [README: current and historical layers](../README.md#current-and-historical-layers-hugging-face-v211)
- [Access and reproducibility](../Access-&-Reproducibility.md#gated-access-and-reproduction-december-17-2026)
- [Current record fields](../Metadata-&-Provenance.md#current-record-fields-hugging-face-v211-december-17-2026)
- [New files](../Repository-Structure.md#browser-repository-files-for-the-layered-projection-december-17-2026)

## Publication status

Publication status: HF source unchanged; HF derived unchanged; GitHub: the layered projection is on branch `claude/eloquent-gates-hujao6` and is not merged into `main`.

| Repository | Status when this record was written |
|---|---|
| Hugging Face source, `maxwellinked/time-lapse-artifacts` | Unchanged; nothing was written. The input files were read through an authenticated Hugging Face connector and accepted only when their sha256 matched croissant. |
| Hugging Face derived, `maxwellinked/time-lapse-artifacts-derived` | Unchanged; nothing was written. One anonymous request confirmed that it is gated (HTTP 401). |
| GitHub, `maxwellinked/time-lapse-artifacts` | The layered projection is on branch `claude/eloquent-gates-hujao6`. The remote branch was at commit `8944a3d` when this record was written, and this record was added after that commit. The branch is not merged. `main` is still at the freeze base `7b03561c9c715d672bdbf2ace3437830da741366`. |

## Pins and hash authority

| Name | Value |
|---|---|
| Current source release | tag `v2.1.1` = `2ec2ff325edffc171e942148c8123b00940f7a32` |
| Hash authority | `croissant.json` read at Hugging Face `main` commit `98d913b7e143c6298c6581c9d13ea7239a5350ee`. sha256 `1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134`, 112,649 bytes, `version` `"2.1.1"`. Its `citeAs` cites `/tree/2ec2ff325edffc171e942148c8123b00940f7a32` and `doi = {10.57967/hf/10529}`. |
| Historical layer | `data/records.json` at Hugging Face `c8a93d435ebd3e32f6041611102df59e09c84942`, 1,419 records |
| Source event `source-v2.0.0` | tag `v2.0.0` = `1af2da013370104ca579485f5a28c51ee4c5c8cf`, 2026-11-21. The removed collections are retained at tag `v1.0.0` = `b87799a128b4e33a87b15c5ddffc0cf3823f6014`. Receipt `releases/RELEASE_TRANSITION_V2.0.0.json`, sha256 `188abc737abb495573f4ac1b81f7a929456b21804f13314b79506183741e5083`, 3,691 bytes, status `observed_unanchored` (croissant does not bind it). |
| Derived event `derived-v2.0.0` | Exact commit unknown; only the prefix `f0e8021e` is known. Date unknown. The removed derived files are retained at `85f7583c79618794048faa58fb8259b589a50e39`. |
| Freeze base (this repository) | `7b03561c9c715d672bdbf2ace3437830da741366` |

## Inputs bound by croissant

Each `contentUrl` in croissant is
`https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/2ec2ff325edffc171e942148c8123b00940f7a32/<path>`.
These files require approved Hugging Face access.

None of these files is copied into this repository. The user did not authorize
public copies of gated files (open question Q1, below), so
[`data/current/source-receipt.json`](../data/current/source-receipt.json)
records their repository, revision, path, size, sha256 and croissant
`cr:FileObject` instead.

| `cr:FileObject` @id | path | sha256 | bytes | use |
|---|---|---|---|---|
| file-metadata-csv | `metadata.csv` | `8cad3db1af4189fb90a9b3022f14ea6b129ee924d7c980054546a2e89d3d1a94` | 1,275,836 | input |
| file-works-csv | `Work_Identity/works.csv` | `9b4892e659e04aa728c9416fa009b51f90891c13b33804c3de989c8f3d836698` | 198,161 | input |
| file-work-record-links-csv | `Work_Identity/work_record_links.csv` | `7c8c50d06f2486b2f3f3a740768b50fad2b1a9e5afb9edb88010af7087bf99a3` | 477,799 | input |
| file-sha256sums | `SHA256SUMS` | `ad35d8202d911cf854ca607c885c088eb98ffffc4b90a0901863398543afebf1` | 203,191 | input |
| file-schema-md | `SCHEMA.md` | `8bc996b00f26f09ccf359331e69a5e9b40ec710bcd0bf0f931c5da1b52dc6b58` | 24,135 | input; checks that every observed vocabulary value is declared (K6); not projected |
| file-license | `LICENSE` | `016e921b68cc1b13ed7adf4c0f0cd648e0b6d65b43ef9ab71d3f937a6b900266` | 5,948 | recorded only |
| file-additional-permissions | `ADDITIONAL_PERMISSIONS.md` | `af99c4f820342a33cf1b8d18838cbd8d4554e9ea479446ea8bef579daa05640f` | 11,744 | recorded only |
| file-curatorial-evolution | `CURATORIAL_EVOLUTION.md` | `7da8b5226b2c9e8335f719e499140c1deb0aafb061f159409424074c1956fcf7` | 40,507 | recorded only |
| file-ood-takes-v21-csv | `Manifests/ood_2012_2014_takes_v21.csv` | `c1870b97e66e8f840bd5ece13a458116597b3839be30253ad8d056472eed6e76` | 50,603 | out of scope |
| file-ood-rt-windows-v21-csv | `Manifests/ood_2012_2014_rt_windows_v21.csv` | `84abdb52945745a1b6bcaf5b3fb00e105341745fdc331f57c2bf7821956d24f8` | 87,138 | out of scope |
| file-ood-physical-refs-v21-csv | `Manifests/ood_2012_2014_physical_refs_v21.csv` | `d6289d5fd19abbe2d5876264022cbe8fab64a2af0ac62186010515a44f548d79` | 16,761 | out of scope |

## Files not accepted as inputs

Croissant does not bind these files, so the builder does not parse them.

| path | sha256 | bytes | reason |
|---|---|---|---|
| `Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv` | `6efa6ce9e877d7f5a8621b000b5e3f203bcf2dde8913736249ac28893c6a289e` (computed; recorded in the receipt as `computed_unpublished`) | 15,503 | `not_bound_by_croissant` |
| `Work_Identity/Confirmations/2026-11-19-two-14x17-drawings.json` | prefix `7fc6734f` in the registry. The full value computed from the 2026-12-17 read is `7fc6734f27064fe233e8a9d45b7a6d8134babfc97a4f0af497c666491215b637`. | 3,357 (computed) | `not_bound_by_croissant` |
| `releases/RELEASE_TRANSITION_V2.0.0.json` | `188abc737abb495573f4ac1b81f7a929456b21804f13314b79506183741e5083` | 3,691 | `not_bound_by_croissant`; recorded only as event evidence (`observed_unanchored`) |
| `README.md` | not recorded | — | `documentation_not_bound` |
| `Standard_Time_Lapses/Provenance/README.md` | not recorded | — | `documentation_not_bound` |
| `Standard_Time_Lapses/Provenance/2026-11-19/README.md` | not recorded | — | `documentation_not_bound` |
| `Work_Identity/README.md` | `ebe021b2a560d54c51ae43bbfe6d071c782f3042275d4c1dd7c794ac377336cc` (computed; recorded in the receipt as `computed_unpublished`) | 43,275 | `documentation_not_bound`. It is the only definition of the `evidence_state` and `owner_confirmation_state` vocabularies. |

## The user's four decisions (2026-12-17)

**Decision 1. Keep the collections that Hugging Face pruned at v2.0.0, unchanged and labelled historical.**
- These collections were removed from Hugging Face `main` at v2.0.0 on 2026-11-21:
  - the 54 real-time MOVs and their orientation;
  - the 435 selected fronts, downloads, source-photo selections and photo-selection projection;
  - the reviewed and candidate photographs, and the reference previews;
  - the 55 blank-`work_id` Standard recordings;
  - the sequence insertions (19 record IDs, all pruned);
  - the Pre-Standard native companion `tla-5fe34f800eee6bb4`;
  - the drawing-process source note.
- They stay at their current pins and values, unchanged, and are labelled historical.
- They are retained on Hugging Face at tag `v1.0.0`, commit `b87799a128b4e33a87b15c5ddffc0cf3823f6014`. The derived packs are retained at `85f7583c79618794048faa58fb8259b589a50e39`.
- Each projection keeps its own pin.

**Decision 2. Keep the pinned links to gated media, and say clearly that they need approval.**
- Both Hugging Face datasets are gated with manual approval. Anonymous `resolve`, `raw` and `blob` requests return 401. Only the repository-root `README.md` and `LICENSE` and the tree pages are public.
- Pinned links stay. Pages show a "requires approved Hugging Face access" notice wherever gated links appear.
- Misleading error messages are corrected. For example, the inspection page no longer says "The exact PNGs remain usable", and the real-time player maps each media error code to an accurate message.
- Gated media is not mirrored into GitHub.

**Decision 3. Public copies stay public.**
- These stay public: the 1,419 motion previews (`previews/*.mp4`), the record anchors, the 435 selected-front JPEGs and the 3 reviewed JPEGs.
- New previews follow the same rule.

**Decision 4. Data access now and later.**
- Now: Hugging Face files are read through the connector and rebuilt byte-exactly. They are accepted only when their sha256 matches the hash that croissant.json publishes.
- Later: the user adds a Hugging Face read token as a GitHub Actions secret. CI then uses it for pinned reproduction and for the previews of the 24 new recordings.
- The secret `HF_TOKEN` now exists. Its first use in CI is described in [Access and reproducibility](../Access-&-Reproducibility.md#gated-access-and-reproduction-december-17-2026).

## Layers and counts

| Quantity | Value |
|---|---|
| Current records (`data/current/records.json`, v2.1.1) | 1,388 |
| Shared with the historical layer | 1,364 |
| New in v2.1.1 relative to `c8a93d4`, all with pending media | 24 |
| Historical-only records (in `data/records.json`, not in v2.1.1) | 55 |
| Records shown in the browser (current plus historical-only) | 1,443 |
| Historical records (`data/records.json`, unchanged) | 1,419 |
| Active works in `Work_Identity/works.csv` | 442 |

- The 1,364 shared records keep all 16 browser fields identical, except `rowIndex` (108 records differ) and the revision in their video URL.
- All 1,364 frozen preview identities (`recordId` to `integrityReference`) match the current values, so their public previews and anchors are inherited.
- Sequence groups:
  - The historical heuristic and explicit derivation gives 109 groups. None spans the two layers.
  - 8 groups are historical-only; they hold 53 of the 55 historical-only records.
  - The current derivation uses no insertion projection and gives 103 groups. Each shared historical group is reproduced identically.

**The 24 pending records.** Each has no public preview or record anchor yet. Its source requires approved Hugging Face access. The sources total 38,192,956,482 bytes; the largest is 3,695,555,300 bytes.

- Work `tlaw-da8352aec47408df`, 11 recordings `2026-11-15.1559.Pencil.Graphite.FountainPen.Ink.Paper.14x17.Rec01` to `Rec11`:
  `tla-89d2fd85324c1e63`, `tla-cb240d213f09bf8d`, `tla-51983192c92eb86e`, `tla-c9322467d8d924bc`,
  `tla-e2fc0acc065d4d79`, `tla-79c3a912219503b8`, `tla-e0fc6cfc158ab857`, `tla-38add102fe7b297f`,
  `tla-838f9f2ae9133f81`, `tla-ef30e2282b521959`, `tla-b595fa1a1bb1978e`.
- Work `tlaw-4a16f361cc6215d3`, 13 recordings `2026-11-19.0316.Pencil.Graphite.FountainPen.Ink.Paper.14x17.Rec01` to `Rec13`:
  `tla-1f1dc8588c5d59c4`, `tla-00bca219c18e62c2`, `tla-f6e22f0d8923c0c9`, `tla-3d660c4e90d4c84a`,
  `tla-99315a82f5776fb1`, `tla-f673a8576fbb72e7`, `tla-a1ed7a59a2fbe966`, `tla-d680c1ad0673096e`,
  `tla-a19bcb64a615db77`, `tla-81a1422189054b34`, `tla-25b1c27d3a34ef9d`, `tla-c15632520da3983e`,
  `tla-8ce21e842946a06c`.

Their shared date and time are drawing-level finish labels with scope
`complete_drawing_or_group`, not per-recording stop times.

## Projections

[`data/projections.json`](../data/projections.json) is the machine-checked
registry. Each projection has one status:
- `current`: built from v2.1.1;
- `historical`: retained unchanged after the Hugging Face v2.0.0 pruning;
- `pinned`: a snapshot at its own revisions, not updated to v2.1.1.

The registry records each file's sha256 and size, the JSON-pointer pins below,
and every Hugging Face revision embedded in the file's URLs. `node tools/validate.mjs` and
`node tools/build-projection-registry.mjs --check` enforce it. The browser does not read the registry.

| Projection | Status | Events | Pins (file `pointer` → revision) | Pruned at v2.0.0 |
|---|---|---|---|---|
| `current-records` | current | — | `data/current/records.json` `/sourceRevision` → `2ec2ff325edffc171e942148c8123b00940f7a32`, `/hashAuthority/revision` → `98d913b7e143c6298c6581c9d13ea7239a5350ee`; `data/current/source-receipt.json` `/sourceRevision` and `/hashAuthority/citesRevision` → `2ec2ff325edffc171e942148c8123b00940f7a32`, `/hashAuthority/revision` → `98d913b7e143c6298c6581c9d13ea7239a5350ee` | — |
| `current-media-status` | current | — | `previews/current-manifest.json` and `assets/record-anchors/current-manifest.json` `/sourceRevision` → `2ec2ff325edffc171e942148c8123b00940f7a32`. Both files are mutable: the preview build moves records from pending to generated. | — |
| `historical-records` | historical | source-v2.0.0 | `data/records.json`, `previews/manifest.json`, `assets/record-anchors/manifest.json`, `assets/visual-anchors/manifest.json`, `data/confirmed-work-refresh.json` `/sourceRevision` → `c8a93d435ebd3e32f6041611102df59e09c84942`; `data/source-refresh.json` `/sourceRevision` → `08cff299256b152828b69e261ad9d791dbc2376d` | 55 blank-work_id Standard recordings |
| `physical-references` | historical | source-v2.0.0 | `data/physical-references.json`, `data/reference-link-evidence.json`, `reference-previews/manifest.json` `/sourceRevision` → `c8a93d435ebd3e32f6041611102df59e09c84942` | reviewed and candidate photographs; reference previews |
| `photograph-selections` | historical | source-v2.0.0 | `data/selected-fronts.json` `/recording_links/revision`, `data/photograph-downloads.json` and `data/photo-selection-projection.json` `/selection_registry/revision` → `c8a93d435ebd3e32f6041611102df59e09c84942`; `data/photograph-downloads.json` `/media_revision` → `dcfe6cb22fe20bc6677464875f2333600f32bf64`; `data/source-photo-selections.json` has no pointer | 435 selected fronts, downloads, source-photo-selections and photo-selection-projection |
| `reviewed-candidate-photographs` | historical | source-v2.0.0 | `data/reviewed-photographs.json`, `data/candidate-photographs.json`, `data/reviewed-photo-source/preview-receipts.json`, `data/reviewed-photo-source/sources.json`, `data/candidate-photo-source/sources.json` `/sourceRevision` → `202226b18431f67f879629d8f49d72883643f810`; the other files in `data/reviewed-photo-source/` and `data/candidate-photo-source/` are pinned by hash only | reviewed and candidate photographs |
| `sequence-insertions` | historical | source-v2.0.0 | `data/sequence-insertions.json` `/sourceHubRevision` → `c8a93d435ebd3e32f6041611102df59e09c84942` | sequence insertions (19 record IDs) |
| `real-time` | historical | source-v2.0.0 | `data/real-time-recordings.json` and `data/real-time-source/manifest.json` `/sourceRevision` → `c8a93d435ebd3e32f6041611102df59e09c84942`; `data/real-time-source/metadata.csv` and `SHA256SUMS` by hash | 54 real-time MOVs plus orientation |
| `real-time-orientation` | historical | source-v2.0.0 | `data/real-time-orientation.json` `/sourceRevision` → `1232661117dd1720b4ead54f41ec9e5d4a5c5e0b`; `data/real-time-orientation-source.json` `/sourceRevision` → `ebbcc105735d2f820cfdfa874610f60ecaf80aa6` | 54 real-time MOVs plus orientation |
| `drawing-process` | historical | source-v2.0.0, derived-v2.0.0 | `data/drawing-process-source/source.json` `/sourceRevision` → `5d9defcf8bfeb24a60dda29a17b7072c6823ad6b`, `/derivedRevision` → `63fe923cd4399f1612005c4f68dd2f29822de815`; `data/drawing-process-source/derivatives.json` `/revision` → `63fe923cd4399f1612005c4f68dd2f29822de815`; `manifest.json` and `presentation.html` by hash | drawing-process source note |
| `native-companions` | historical | source-v2.0.0, derived-v2.0.0 | `inspection/native-source/manifest.json` `/source_revision` → `46e0be60f606635ee2b627be911bc98ab46565d3`; `inspection/native-data.json` `/sourceRevision` → `46e0be60f606635ee2b627be911bc98ab46565d3`, `/derivedRevision` → `4b0870f45eac36c53b1084305934471ee8dd273b`; `assets/native-inspection-index.js` by hash | Pre-Standard native companion tla-5fe34f800eee6bb4 |
| `inspection-v1` | pinned | — | `inspection/manifest.json` `/source_revision` → `c3c45bc69b3ecd3f4c2e690710a5a06d55b851b3`, `/asset_revision` → `29b90be21baf6adbae1e03b3d6e2362ed028053a`; `inspection/recorded_checks.json` `/source_revision` → `c3c45bc69b3ecd3f4c2e690710a5a06d55b851b3`; `inspection/data.js` and `inspection/recorded_checks_data.js` by hash | — |

Every historical projection has disposition `retained_unchanged`. Each
projection's `allowedRevisions` list in the registry holds every other
Hugging Face revision that its files link to verbatim, such as owner-confirmation links.

**Freeze.**
- `freeze.roots` lists 35 paths: every historical data, manifest and media root. These covered 3,821 files at the freeze base.
- A file under a root may differ from the freeze base only as one of these allowed additions:
  - `previews/current-manifest.json`
  - `previews/tla-*.mp4`
  - `previews/provenance/*.txt`
  - `assets/record-anchors/current-manifest.json`
  - `assets/record-anchors/tla-*.webp`
- `data/records.json` must also keep its recorded binding: sha256 `c8055a6595be15006e45a324eaea47d6b38884b0a2fab88d022f8ed3ae014caa`, 1,420,733 bytes, git blob `fd1e02c9d37c12b3c5133d9d1bcfe164a7332a97`.

**Page notices.** The notice texts live in one module,
[`assets/source-notices.js`](../assets/source-notices.js). The registry's
`pages` table lists which notices each page carries:

| Page | Notices, in order | Stripping the block restores the freeze-base bytes |
|---|---|---|
| `index.html` | current-index, historical-views, gated-access, historical-photographs, historical-real-time | no (the page changed) |
| `drawings.html` | historical-source, gated-access | yes |
| `drawing-process.html` | historical-source, historical-derived, gated-access | yes |
| `photograph-clarifications.html` | historical-source, gated-access | yes |
| `real-time-recordings.html` | historical-source, gated-access | yes |
| `real-time-viewing.html` | historical-source, gated-access | yes |
| `inspection/index.html` | pinned-snapshot, gated-access | yes |
| `inspection/native.html` | historical-source, historical-derived, gated-access | yes |
| `google64f28502e33b1552.html` | none (site verification, exempt) | — |

## Open questions and their resolution

The design proposed safe defaults for three questions. The user's answers of
2026-12-17 are recorded here.

- **Q1.** May the four Creative Commons Attribution 4.0 International metadata inputs be republished publicly in this repository, although they sit in a gated Hugging Face repository?
  - The user skipped the question. That is not an authorization, so no Hugging Face file is copied: there is no `data/current/source/` directory.
  - `data/current/source-receipt.json` records the hashes instead.
  - Without the files, the offline check cannot reproduce bytes. Byte reproduction needs the inputs: a maintainer's own approved copy, or the token-backed CI job.
- **Q2.** `LICENSE` at `2ec2ff3` uses a split license: visual media under CC BY-NC 4.0; tabular metadata, manifests, work-identity registries and provenance indexes under the Creative Commons Attribution 4.0 International license; code under the MIT License. The site footer said the whole dataset was CC BY-NC 4.0. Should the wording change?
  - Answered yes.
  - The `index.html` footer now reads: "Visual media are licensed under CC BY-NC 4.0; metadata files under the Creative Commons Attribution 4.0 International license; code under the MIT License."
  - The footer links the pinned, public `LICENSE` at v2.1.1.
  - [License and citation](../License-&-Citation.md) and the README carry the same split.
- **Q3.** Should the 55 historical-only records stay in the main grid with a "Historical record" label?
  - Yes, under decision 1. They stay in the grid with that label.

## Hugging Face follow-ups

These are defects or gaps on the Hugging Face side. They are reported here and
not fixed or worked around in this repository.

1. The Hugging Face README title says `v2.1.0`, but croissant `version` and its `citeAs` say 2.1.1.
2. LICENSE Part I cites "`v1.0.0` @ `b87799a128b4e33a87b15c5ddffc0cf3823f6014`, DOI `10.57967/hf/10529`, and DOI `10.57967/hf/10449`". It is ambiguous which DOI identifies which release. The v2.1.1 `citeAs` uses `10.57967/hf/10529`.
3. CURATORIAL_EVOLUTION.md says 488 works; `Work_Identity/works.csv` has 442 active works.
4. There is no changelog or release receipt for v2.0.1 to v2.1.1, and `releases/RELEASE_TRANSITION_V2.0.0.json` is not bound by croissant.
5. `Work_Identity/README.md` is stale and not bound by croissant, yet it is the only definition of the `evidence_state` and `owner_confirmation_state` vocabularies. SCHEMA.md has no column table for `work_record_links.csv`.
6. The derived repository's README and contract have issues. The derived v2.0.0 commit and date are not published; only the prefix `f0e8021e` is known.
7. The native companion `work_id` is null for `tla-0897038ffd1f516b`.
8. `Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv` and the 2026-11-19 confirmation JSON are not bound by croissant. The browser therefore cannot use explicit sequence evidence for the 24 new records; they are grouped by the filename heuristic only.

## Out of scope

- The 2012–2014 out-of-distribution cohort, its manifests and media.
- The derived v2 tables, splits, benchmarks and access proxies.
- The `notes` column of `metadata.csv` and the other columns the browser does not display.
- Writing anything to either Hugging Face repository.

## Remaining risks

- **First token-backed CI run.** The token-backed steps have not yet run against the real Hugging Face repositories:
  - git Basic authentication;
  - `git show 98d913b7e143c6298c6581c9d13ea7239a5350ee:croissant.json`;
  - the byte check of `data/current/records.json`.
  If `croissant.json` is not a git file at that commit, fetch it through its authenticated resolve URL instead. The builder's sha256 check makes either route safe.
- **Preview downloads.** Previews for the 24 pending records need about 38 GB of downloads, at most 2 at a time. Each download needs its size plus 1 GiB of free temporary space.
- **Historical details on current records.** Historical photograph, real-time and native details attach to current records by `recordId`. The dialog labels them historical, but readers may still take them as current evidence.
- **Unbound vocabulary.** The evidence-state vocabulary is not hash-bound (follow-up 5). The browser shows plain labels for its tokens and claims no definition beyond SCHEMA.md.
- **Page size.** Each page load fetches both indexes, about 1.4 MB historical and 2.4 MB current, plus the 49 KB preview status.
