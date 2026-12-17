# active-memory handoff: Time-Lapse Artifacts (repo-state snapshot)

**Handoff #1** · 2026-12-17 · Lineage: #1 (2026-12-17): repo-state snapshot built from the repository, GitHub and Hugging Face; the earlier chat's conversation was NOT available, so its task, rules and corrections are not captured here.

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: None active. If the user types /amcodeword, start every reply with the phrase they choose (default "Yes Boss!").
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with <next step>?" Then wait for the user's go.

## 1. Mission
- **Goal:** Maintain the Time-Lapse Artifacts public browser (GitHub Pages, repo `maxwellinked/time-lapse-artifacts`) as a lightweight, revision-pinned projection of the authoritative Hugging Face dataset `maxwellinked/time-lapse-artifacts` and its derived repo `maxwellinked/time-lapse-artifacts-derived`.
- **Done looks like:** Unknown for the current task. The earlier chat's task was not available (see section 12). Per AGENTS.md, a data/metadata task is done only when the HF source publication and the GitHub projection are both verified and each repository's publication status is reported.
- **Why it matters / context:** "The archive documents recorded drawing processes and photographed drawing states." (README.md:12). The site exposes the time-lapse and real-time recordings and the drawing photographs for browsing and comparison, keeping uncertainty visible.

## 2. About the user (as relevant to this work)
- Owns the GitHub repo and both HF repos (account `maxwellinked`). The user is also the archive's creator ("creator-confirmed" works and photographs are their confirmations).
- Works with several coding agents. Codex authored commits and drove 50 of 82 PR branches (`codex/...`). This chat used Claude Code with the active-memory plugin and ultracode (workflow orchestration) on.
- In this chat the user's messages were terse ("yes, write the repo-state handoff").

## 3. Style & communication
- **Language:** English.
- **Tone:** Not stated in this chat. Default: direct and plain.
- **Reply length:** Not stated. The user wrote short messages; keep replies short and lead with the result.
- **Formatting:** Not stated. Markdown with tables for data has been used.
- **Working style:** Not stated in this chat. The repo's history shows the user expects scoped PRs, exact revision pins and explicit validation evidence.
- **Repo writing conventions (observed in git/PRs, not stated by the user):**
  - Commit subjects are imperative and sentence-case, almost always with no `feat:`-style prefix (2 of 118 non-merge commits on `main` use `docs:`). Non-merge subjects have a median of 55 characters and a maximum of 86.
  - 40 of 118 non-merge commits have a body. It is usually one prose paragraph (29 of 40), often naming a pinned 40-hex HF revision and what is preserved. Squash-merge bodies are often `* ` bullet lists.
  - PR bodies have no headings. They give prose paragraphs (what changed, full 40-hex pins in backticks, exact counts). #79 and #82 then have a literal `Validation:` line with `- ` bullets and a closing preservation/publication-status paragraph. #80 (publication-only) is four prose paragraphs with no `Validation:` section.
  - The repo has no PR template.
- **Avoid:** Nothing stated in this chat.

## 4. Hard rules (word for word)
From `AGENTS.md`, which says it is "the user's stated architecture". Repo-wide, binding:
1. "Hugging Face is the authoritative repository for Time-Lapse Artifacts data and metadata: `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts`. The Hugging Face derived repository holds published evidence derivatives. This GitHub repository is a lightweight browser and reproducible projection."
2. "Create and maintain authoritative metadata fields, definitions, relationships, qualifications, and evidence on Hugging Face first. A browser-only label or JSON field does not complete a requested metadata enrichment."
3. "Update the affected canonical indexes, schema declarations, validators, and generated dataset tables together. Preserve source identities and all existing values unless the user authorizes a supported correction."
4. "Make GitHub consume and validate the published, revision-pinned Hugging Face values. Retained input snapshots, display indexes, and bounded previews are derived access aids, never a competing source of truth."
5. "Keep recording mode, acquisition protocol, encoded playback timing, observed physical timing, work identity, and candidate relationships distinct. Preserve uncertainty and evidence status in both the source and its display."
6. "Verify the source publication and its downstream projection before reporting the metadata update complete. Report publication status for each repository explicitly."
7. "This is the user's stated architecture. Apply it to every future data or metadata task in this repository."

From the repo docs (binding procedure):

8. "`data/records.json` identifies the exact Hugging Face revision used by the site. Refresh it only from a reviewed dataset state, passing the full commit SHA:" `node tools/sync-records.mjs --revision <40-character-hugging-face-commit>` (README.md:306-311)
9. "A changed projection requires an explicit update of the checked hash in `assets/selected-fronts.js`; it must not be accepted by weakening that check. Do not apply additional source rotation to these normalized display JPEGs." (README.md:221-223)
10. "Future source or selection publications require explicit review and updates to the reproduction pins, preserving the exact comparisons." (README.md:207-208)
11. "Historical reproduction must use the documented historical inputs and stages; do not relax guards, delete evidence or transfer confirmations to make a different input population pass." (AUDIT_FOLLOWUP_2026-11-01.md:52-54)
12. "Regenerate photo selections and downloads together using tools/export-photo-selections.py, then run the existing validator and tests. Do not edit choices independently." (REFERENCE_POLICY.md:22-24)
13. "`accepted_source_revision` must contain the actual verified 40-character final HF commit. A prepared/pending source is rejected. The tool returns derived bytes only; it never uploads, commits or publishes them. Rerun with `--check` after generation." (tools/projection-definitions/README.md:28-31)
14. "Retain the published media/index-stage commits in the final source ancestry through fast-forward or a reviewed merge. Copying files onto an unrelated commit fails the ancestry gate." (tools/projection-definitions/README.md:13-15)
15. "The explicit MOV count must match the source exactly, including zero when only repinning an unchanged collection." (README.md:371-372)
16. "A candidate does not inherit the time-lapse record's work identity, photograph or finish label." (README.md:78-79)
17. "Documented EXIF orientation is honored exactly once. No rotation, mirroring, front/back identification, or recording endpoint is inferred from dimensions, filenames, or a shared work ID." (README.md:455-457)
18. "Additional display rotation requires an explicit owner instruction bound to the exact work and photograph." (REFERENCE_POLICY.md:140-141)
19. "A shared work ID, visual resemblance, filename, or transitive relationship alone does not establish that identification." (REFERENCE_POLICY.md:60-61)
20. "Keep the canonical dataset and license links as ordinary static HTML anchors, outside templates and form controls." (README.md:274-275)
21. "On `main`, that workflow submits changes on a new `automation/recording-previews-*` branch and opens a pull request instead of pushing to the protected branch. It explicitly dispatches **Validate site** on the generated branch (including strict preview validation); merge only after the required `validate` check passes." (README.md:399-402)
22. "Never push, force-update, or auto-merge main; its required checks stay in force." (tools/publish-previews.sh:30)
23. "A failed preview keeps the original link available; it never automatically downloads the full-resolution source as a fallback." (README.md:500-501)

Generated files (never hand-edit):
- `drawing-process.html`, `real-time-recordings.html`, `real-time-viewing.html`, `photograph-clarifications.html` and `data/real-time-recordings.json` are generated. `tools/validate.mjs` regenerates them in memory and byte-compares.
- `index.html`, `drawings.html`, `assets/app.js` and `assets/drawing-archive.js` are hand-written, but their exact bytes are bound in `data/photo-selection-projection.json` (9 outputs) and `data/confirmed-work-refresh.json` (24 outputs). Any edit requires regenerating those receipts with `tools/export-photo-selections.py` and `tools/refresh-confirmed-work-projection.py` at the unchanged source revisions.

## 5. Corrections log
None. The earlier chat's corrections were not available, and the user made none in this chat.

## 6. Decisions
| Decision | Why |
|---|---|
| HF is authoritative; GitHub only consumes revision-pinned HF values | User's stated architecture (AGENTS.md) |
| Current photograph choices come from the HF selection registry (`Physical_References/Selected_Front_Downloads/selections.json`) | PR #68, merged 2026-10-30 as `996b00008ffc9bc502da8f0f8163fc38ee588b5d` |
| Record anchors (first-frame images) are decorative and imply no photograph; inferred export variants and proposed candidates are never promoted | README.md:416-418; REFERENCE_POLICY.md:75-78 |
| RT orientation review is optional for future RT ingest; unreviewed MOVs stay accessible as originals with no inferred rotation | PRs #75/#76; tools/projection-definitions/README.md:55-57 |
| This handoff is a repo-state snapshot (the earlier chat was unavailable) | User's call in this chat |

## 7. Changed / rejected
- `data/source-refresh.json` (v1 additive, HF `08cff299…`, 2026-10-30) → `data/confirmed-work-refresh.json` is the current receipt (HF `c8a93d43…`, 2026-11-15). The old file is historical only.
- `tools/extract-records.mjs` (removed) → `tools/sync-records.mjs` for all current index refreshes.
- Work `tlaw-b03bbfba8babbf3d` (superseded) → `tlaw-858a03eb138fbf47` (July 25 correction).
- Legacy lookup builder `tools/build-reference-lookup.py` (active-work-only guard at L181-184) → superseded for current operations by the HF selection registry. It is not repaired; the guard is kept as a "retained compatibility limitation".
- ❌ PR #73 "Record published 168 source filename fills and verified native tables": closed unmerged 2026-11-01. It was a review-only draft because the HF publication was complete and no browser merge was needed.
- HF canonical v1.0.0 layout → v2.0.0 consolidation (2026-11-21, on HF only).
  - It pruned `Real_Time_Recordings/`, `Pre_Standard_Time_Lapses/`, `Physical_References/`, `Image_Source_Masters/`, `Work_Images/` and the 55 blank-`work_id` MP4s from HF `main`.
  - `Presentation/` is also absent since v2.0.0. The tree listing shows this; the CHANGELOG says only "noncanonical derivatives".
  - Everything pruned remains at tag v1.0.0.
  - A new, flat `Physical_References/` (46 `tlaw-*.jpg` stills) came back in v2.1.x.
  - GitHub has NOT followed this change (see sections 8 and 12).
- Wiki pages `Home.md`, `Overview-&-Quick-Start.md`, `Metadata-&-Provenance.md`, `Access-&-Reproducibility.md` and `Repository-Structure.md` are marked "Historical documentation snapshot: August 23, 2026" (490 rows: 362 Standard + 128 Pre-Standard). Do not treat their counts as current.

## 8. Data & facts (exact)

**Repositories and branches**
| Item | Value |
|---|---|
| GitHub repo | `maxwellinked/time-lapse-artifacts` (default branch `main`, protected per README) |
| Public site | https://maxwellinked.github.io/time-lapse-artifacts/ (static, dependency-free, root has `.nojekyll`; live pages byte-identical to `7b03561` on 2026-12-17) |
| GitHub `main` HEAD | `7b03561c9c715d672bdbf2ace3437830da741366`: "Merge pull request #82: verified two-drawing ingest", 2026-11-15. No commits since. |
| Open PRs / issues | none / none (82 PRs total, 0 issues ever) |
| HF canonical | `maxwellinked/time-lapse-artifacts`: HEAD `98d913b7e143c6298c6581c9d13ea7239a5350ee`, lastModified 2026-12-16T00:51:46Z, `gated: manual`, `private: false` |
| HF derived | `maxwellinked/time-lapse-artifacts-derived`: HEAD `41d1c19dc1e97cd636a26b5f72b2a77112dca385`, lastModified 2026-12-15T11:02:44Z, `gated: manual`, `private: false` |
| Anonymous access check (2026-12-17) | `curl -I https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/resolve/c8a93d435ebd3e32f6041611102df59e09c84942/metadata.csv` → **401**. The gate returns 401 for any path. The GitHub site root → 200. |

**GitHub's current HF pins**
| Pin | Repo | HF date | Governs |
|---|---|---|---|
| `c8a93d435ebd3e32f6041611102df59e09c84942` | canonical | 2026-11-15T22:31:59Z | `data/records.json`, `data/real-time-recordings.json`, `data/selected-fronts.json` selection_registry, `data/photograph-downloads.json`, `data/physical-references.json`, `data/reference-link-evidence.json`, `data/sequence-insertions.json`, `data/confirmed-work-refresh.json`, `previews/manifest.json` |
| `dcfe6cb22fe20bc6677464875f2333600f32bf64` | canonical | 2026-10-25T20:24:40Z | media_revision of all 435 selected-front downloads |
| `202226b18431f67f879629d8f49d72883643f810` | canonical | 2026-11-10T09:51:39Z | `data/reviewed-photographs.json`, `data/candidate-photographs.json` |
| `ebbcc105735d2f820cfdfa874610f60ecaf80aa6` | canonical | 2026-11-09T20:44:03Z | RT orientation overlay (`Presentation/real-time-orientation.json`, sha256 `dcd8cc4c813c45d626c3b1336e2e130c5292f11fbb790de22a35095144c14077`) |
| `5d9defcf8bfeb24a60dda29a17b7072c6823ad6b` | canonical | 2026-11-13T20:46:48Z | drawing-process note `docs/notes/drawing-process-2026-11-13/` |
| `63fe923cd4399f1612005c4f68dd2f29822de815` | derived | 2026-11-13T20:45:06Z | `Drawing_Process/2026-11-13/` media (newest derived pin) |
| `4b0870f45eac36c53b1084305934471ee8dd273b` | derived | 2026-11-10T19:54:20Z | `inspection/native.html` (2 recordings, 42 native PNGs) |
| `c3c45bc69b3ecd3f4c2e690710a5a06d55b851b3` / `29b90be21baf6adbae1e03b3d6e2362ed028053a` | canonical / derived | 2026-10-25 | historical inspection pilot (3 cases, 9 recordings, 81 frames) |

**HF commits newer than GitHub's pins.** Only these tags are known. They were found by probing likely tag names through the revision API, so others may exist. Titles and the full commit log need authenticated HF access.
| Repo | Tag | Commit | Date |
|---|---|---|---|
| canonical | v1.0.0 | `b87799a128b4e33a87b15c5ddffc0cf3823f6014` | 2026-11-19T22:09:56Z |
| canonical | v2.0.0 | `1af2da013370104ca579485f5a28c51ee4c5c8cf` | 2026-11-22T00:40:38Z |
| canonical | v2.0.1 | `4ccfc01540f1cf03ed905ec7eb2c1c61429bbb90` | 2026-11-26T09:06:07Z |
| canonical | v2.1.0 | `7f1808a998d97030dee6c8c5bb0b2c1887a9465c` | 2026-11-26T23:00:37Z |
| canonical | v2.1.1 | `2ec2ff325edffc171e942148c8123b00940f7a32` | 2026-11-27T01:28:23Z |
| canonical | HEAD | `98d913b7e143c6298c6581c9d13ea7239a5350ee` | 2026-12-16T00:51:46Z |
| derived | v2.0.0 | `f0e8021e8586016ea2cbace7a3c265d07adb396e` | 2026-11-26T07:02:29Z |
| derived | v2.0.1 | `1e5adc4b55b4c80ecfc44f08a96b9770793c3709` | 2026-11-26T07:58:53Z |
| derived | v2.1.0 | `c14da2e90283c6184f658a7c63d4a72f422dccb4` | 2026-11-26T09:07:16Z |
| derived | v2.2.0 | `b35a080d0e386c0056f829999c8f962b7fcfa79f` | 2026-11-27T00:08:10Z |
| derived | v2.2.1 | `ec01919fa15891e8999397de6adbef5e229b925b` | 2026-11-27T01:28:27Z |
| derived | HEAD | `41d1c19dc1e97cd636a26b5f72b2a77112dca385` | 2026-12-15T11:02:44Z |

**HF v2.0.0 (CHANGELOG 2026-11-21).**
- 1,388 Standard MP4s (364 `standard-2025-07-13` + 1,024 `standard-2026-08-27`) and 442 active works, with 0 blank `work_id` rows. Total size 2,254,658,070,338 bytes.
- Pruned from `main`: real-time recordings, `Pre_Standard_Time_Lapses/` [128], the 55 blank-`work_id` Standard MP4s, and the `Physical_References/`, `Image_Source_Masters/` and `Work_Images/` containers. All remain at tag v1.0.0.
- `Clock_Evidence/` moved to the derived repo.
- v1.0.0 had added 24 14×17 MP4s (`tlaw-da8352aec47408df` [11], `tlaw-4a16f361cc6215d3` [13]).
- HF v2.1.0 adds a 2012–2014 Sony BDAV cohort (6 masters, 150 60i RT windows across 50 takes, 46 stills) with 0 work_id overlap.
- The HF README now says the GitHub browser "is a pinned snapshot and may lag this dataset".

**Paths GitHub tooling reads that are missing at HF HEAD:**
- `Real_Time_Recordings/metadata.csv`
- `Presentation/real-time-orientation.json`
- `Physical_References/Selected_Front_Downloads/selections.json`
- `docs/notes/drawing-process-2026-11-13/presentation.html`
- `Pre_Standard_Time_Lapses/` and `Image_Source_Masters/`

The HF HEAD root contains only: `Manifests`, `Media_Naming`, `Physical_References`, `Records`, `Standard_Time_Lapses`, `Work_Identity`, `docs`, `releases`, `tools`, plus top-level files.

**GitHub projection counts (at `c8a93d43…`)**
| Item | Count |
|---|---|
| Standard recordings (`data/records.json`, all `time_lapse`) | 1,419 = 364 `standard-2025-07-13` + 1,055 `standard-2026-08-27` |
| Real-time MOVs (`data/real-time-recordings.json`) | 54 (18 with reviewed oriented view, reviewedAt 2026-11-09) |
| Selected fronts | 435 (+5 unselected works: `tlaw-10a9fba63ea2a7c6`, `tlaw-6a4a3ee3fdd84066`, `tlaw-d5e993f2657744f6`, `tlaw-e5c89a91491998a7`, `tlaw-f7f3c7dbddaadc18`) |
| Active registered drawings / Standard joins / unlinked recordings | 440 / 1,364 / 55 |
| Reviewed work-reference photographs | 3 works (`tlaw-6a4a3ee3fdd84066` 29, `tlaw-d5e993f2657744f6` 38, `tlaw-e5c89a91491998a7` 3) = 70 recordings |
| Candidate DNG photographs | 2 (`candidate_same_drawing`, workId null) covering 13 recordings |
| Media dirs | previews 1,419 `.mp4`; record anchors 1,419 `.webp`; selected-fronts 435 `.jpg`; reference-previews 51 `.jpg`; reviewed-photographs 3; visual anchors 3; thumbnails 357 (legacy, og:image only) |
| PR #82 delta | Standard 1,381→1,419 (+38), RT 18→54 (+36), works `tlaw-f7f3c7dbddaadc18` 42 (21 TL/21 RT) and `tlaw-10a9fba63ea2a7c6` 32 (17 TL/15 RT); 64 source-photo containers admitted on HF but unassigned |

**Checks run 2026-12-17 at `7b03561`** (Node v22.23.5, Python 3.13.18, Pillow 13.0.0)
| Check | Result |
|---|---|
| `node --test tests/*.test.mjs` | PASS 282/282 (leaves untracked `tools/__pycache__/`; delete it) |
| 6 CI Python unittests (`tools/test-reference-lookup.py`, `test-media-name-migration.py`, `test-additive-projection.py`, `test-confirmed-work-projection.py`, `test-multiple-work-projection.py`, `test-mixed-reference-projection.py`) | PASS 93 tests |
| `node tools/validate.mjs` and `REQUIRE_PREVIEWS=1 node tools/validate.mjs` | PASS (records 1419, previews 1419, sourceRevision `c8a93d43…`) |
| `node tools/validate-image-dedup.mjs`; `node tools/build-native-companions.mjs --check` | PASS |
| `--check` of build-drawing-process, build-real-time-recordings, build-photograph-clarifications, build-reviewed-photographs.py, build-candidate-photographs.py | PASS |
| HF-dependent: pinned-reproduction fetch, `test-photo-selection-reproduction.py`, `test-pinned-reproduction.py`, `build-reference-link-evidence.py --check`, `sync-sequence-insertions.mjs --check` | FAIL: HTTP 401 / needs `HF_SOURCE_ROOT` (HF gated) |
| Last CI "Validate site" on main | success, run 43772947421, 2026-11-15T23:06:10Z (both `validate` and `pinned-reproduction` jobs). "Validate site" has no schedule trigger and has not run since. Only weekly CodeQL code-scanning runs ("Scheduled") have run since, succeeding through 2026-12-12. |

## 9. People, terms & names
- **People:**
  - maxwellinked: owner of the GitHub and HF repos and creator of the works.
  - Codex (codex@openai.com): another agent that has committed here.
  - chatgpt-codex-connector[bot]: posts automated review comments on PRs (no findings on #79-#82).
- **Terms & nicknames:**
  - `tla-<16 hex>` = recording ID (`record_id`). Names `previews/<id>.mp4` and `assets/record-anchors/<id>.webp`.
  - `tlaw-<16 hex>` = work (physical drawing) ID. Names `selected-fronts/<id>.jpg`.
  - `tlar-<16 hex>` = evidence/reference ID (`data/physical-references.json`, `data/reference-link-evidence.json`).
  - Standard = `Standard_Time_Lapses` MP4s. Standardized acquisition began 2025-07-13; the browser's rows are 364 `standard-2025-07-13` + 1,055 `standard-2026-08-27`. Pre-Standard = earlier tier (128), not in the GitHub browser.
  - RT = real-time MOV collection `Real_Time_Recordings` (54). Separately, HF v2.1.0 uses "RT" for 2012–2014 60i windows; keep the two apart.
  - `recordingMode` (`time_lapse`/`real_time`) ≠ `captureType`. `captureType` is the acquisition protocol: `standard-2025-07-13` or `standard-2026-08-27`.
  - selected front = the one registry-chosen front photo per work (435). It does not establish an endpoint or timing.
  - reviewed work-reference photograph = shown only when no selected front exists.
  - `candidate_same_drawing` = qualified, unconfirmed relationship.
  - unlinked = recording with no work ID (55). unselected = work with no selected front (5).
  - RecNN / insertion supplements (e.g. Rec03a, Rec03b via `data/sequence-insertions.json`) = viewing order only.
  - pin / sourceRevision = full 40-hex HF commit.
  - receipt = JSON binding exact source pins and output hashes.
  - appendDefinition = reviewed append scope file in `tools/projection-definitions/` (current: `2026-11-13-reference-drawings.json`). The receipt it produces, `data/confirmed-work-refresh.json`, has contract `confirmed_mixed_reference_append_v1`.
  - `HF_SOURCE_ROOT` = path to a metadata-only HF git clone used by the pinned reproduction tests.
- **Names in use:**
  - CI workflows: `.github/workflows/validate-site.yml` ("Validate site": jobs `validate`, `pinned-reproduction`) and `.github/workflows/generate-previews.yml` ("Generate dynamic previews", main only; opens PRs from `automation/recording-previews-<run>-<attempt>`).
  - PR branch prefixes (82 PRs): `codex/` 50, `fix/` 7, `docs/` 4, `feat/` 3, and one each of `ingest/`, `metadata/`, `harden/`, `coherence/` and `cleanup/`. 13 are unprefixed (e.g. `publication-native-retry-20261110`). 47 of 82 contain a date.
  - Current docs: `README.md`, `REFERENCE_POLICY.md`, `AUDIT_FOLLOWUP_2026-11-01.md`, `inspection/README.md`, `tools/projection-definitions/README.md`.
  - Plan file: `docs/superpowers/plans/2026-11-10-native-browser-navigation.md`.
  - Citation: DOI `10.57967/hf/10529` (Sept 20, 2026 snapshot).
  - License: the GitHub site and wiki say CC BY-NC 4.0 (index.html:226, License-&-Citation.md:5). Since v2.0.1, HF uses a split-tier LICENSE:
    - archival visual media: CC BY-NC 4.0 plus the CC+ Open-Research Safe Harbor (`ADDITIONAL_PERMISSIONS.md`)
    - metadata, manifest and provenance tables: CC BY 4.0
    - `tools/`: MIT

    GitHub's license text has not followed this change.

## 10. Work state
| Item | Status | Version / location | Notes |
|---|---|---|---|
| Earlier chat's task | unknown | n/a | Not available to this handoff; ask the user |
| GitHub projection (Standard, RT, photos) | final at its pins | `main` `7b03561`, HF `c8a93d43…` | Behind HF v1.0.0 → v2.1.1 and HEAD `98d913b7…` |
| PR #82 two-drawing ingest | merged 2026-11-15T23:06:08Z | `codex/reference-drawings-2026-11-15` → `7b03561` | Pages deploy run 43772947084 succeeded. No post-merge live byte verification is recorded. |
| CI pinned-reproduction job | likely to fail next run (inferred) | `validate-site.yml:43-107` | Anonymous HF fetch now gets 401 |
| Public playback/download links | likely broken for anonymous visitors (inferred) | revision-pinned `/resolve/` URLs | HF gated `manual` |
| RT orientation review | partial | 18 of 54 reviewed | 36 newer MOVs are originals only |
| 64 HF source-photo containers | source-only | HF `Image_Source_Masters/v2` at `c8a93d43…` | No work assignment or front selection |
| Native-navigation plan | done in practice, checkbox open | plan file line 26 | Merged #79, Pages retry #80; live `inspection/native.html` matches |
| Session branch `claude/happy-meitner-y5qa38` | equal to `main`, never pushed | local only | A new session gets its own branch; push only when asked |
| This handoff file | final | `handoff-time-lapse-artifacts.md` (repo root), committed only on session branch `claude/happy-meitner-y5qa38` | Do not merge it into `main`: Pages serves the repo root, so it would be published |

Minor housekeeping found (not started):
- `src/dynamic-video-previews.js` and `assets/dynamic-preview.js` are loaded by no page.
- `thumbnails/` has no generator.
- `real-time-viewing.html` is linked only from README.md.
- `SECURITY.md` is the unedited GitHub template.
- There is no `.gitignore`.
- `tests/candidate-photographs.test.mjs:87,118` runs `python` without `-B`.

## 11. Next steps
1. **Next action:** Ask the user two things before changing any pin or file: (a) what the earlier chat was working on, and (b) whether the Hugging Face `gated: manual` setting on both repos is intentional, because it makes every pinned playback/download link and the CI pinned-reproduction job return 401.
2. Once answered, decide with the user how GitHub should consume HF v2.x (section 12, question 3). Any re-projection follows rule 8 (`node tools/sync-records.mjs --revision <full SHA>`) and the append-definition rules (13-14). Afterwards run `node --test tests/*.test.mjs`, the six CI Python tests and `node tools/validate.mjs`, then verify the HF source and the GitHub projection and report each repository's status separately (rule 6).
3. Afterwards, offer the housekeeping items from section 10 as separate, scoped PRs.

## 12. Open questions ⚠️
1. What was the earlier chat working on, and what was its next step? Candidates: unknown; ask.
2. Is the HF manual gating intentional? (a) Yes: then CI needs an HF token secret for `pinned-reproduction`, and the site needs a decision on links that anonymous visitors cannot open. (b) No: ungate on HF and nothing changes on GitHub.
3. How should GitHub follow HF v2.x, which removed RT, Pre-Standard, the photo containers and `Presentation/` from `main`? Options: (a) keep all GitHub pins at the pre-v2 `c8a93d43…` snapshot; (b) re-project the Standard index to a v2.x tag (1,388 recordings / 442 works) while RT and photograph projections stay pinned to pre-v2 revisions; (c) something else the user specifies.
4. Should the 24 14×17 MP4s (HF v1.0.0) and the HF v2.1.0 2012–2014 BDAV cohort be projected into the browser? Candidates: yes / no / later.
5. Post-merge live byte verification for PR #82 is not recorded. Do it now, or skip? Candidates: verify / skip.

## 13. Re-attach checklist
- [ ] Nothing from this chat needs attaching. The new chat must run in a checkout of `maxwellinked/time-lapse-artifacts` with GitHub access and, for HF work, authenticated Hugging Face access as `maxwellinked`.
- [ ] If the earlier chat (the one this snapshot could not see) produced files or notes, attach them too.

---
<sub>Audit: 13/13 sections · 23 rules · 0 corrections · 53 data points · secrets removed: none found · generated by active-memory</sub>
