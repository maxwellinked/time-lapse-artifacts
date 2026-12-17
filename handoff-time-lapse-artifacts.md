# active-memory handoff: Time-Lapse Artifacts — sync GitHub with Hugging Face v2.1.1

**Handoff #1** · 2026-12-17 · Lineage: #1 (2026-12-17): synced the GitHub browser to HF v2.1.1 (current + frozen historical layers), user merged PR #83, fixed CI (HF 429) and tests broken by the previews PR #84; final CI green on branch commit 23daa76; this handoff committed to the branch (ee0a962, then updated).

## 0. Instructions for Claude (read first)

You are continuing work from a previous chat. That chat is gone; this file is the complete context and the source of truth.

1. Read this whole file before replying.
2. Follow sections 3 (Style), 4 (Hard rules) and 5 (Corrections) in every reply, for the rest of this chat. They override your defaults.
3. Use the values in section 8 exactly. Never round, re-estimate, or "correct" them.
4. Do not suggest anything listed in section 7 (Changed / rejected) again unless the user brings it up.
5. Code word: Start every reply with exactly "Yes Boss!"
6. Your first reply: at most 5 lines covering the goal, the current state, and the next step (section 11). Mention any files from section 13 that were not attached. Ask the questions in section 12 if there are any. End with "Ready to continue with <next step>?" Then wait for the user's go.

## 1. Mission
- **Goal:** Keep the GitHub repo `maxwellinked/time-lapse-artifacts` (a lightweight browser and reproducible projection) in step with the authoritative Hugging Face datasets. The task the user picked: "Sync GitHub with HF (Recommended)". Its option text: "Find what changed on Hugging Face since the revisions GitHub pins, then refresh the affected projections, validators and pages, verify them, and open a PR."
- **Done looks like:** The sync work, the review fixes, the CI fixes and the 24 new previews are all on `main` and deployed to GitHub Pages, with CI green. A final report states the publication status of each repository (rule in AGENTS.md).
- **Why it matters / context:** HF released v2.1.1 and gated both datasets (manual approval) on Dec 15–16, 2026. GitHub had last changed on Nov 15.

## 2. About the user (as relevant to this work)
- Owns the GitHub repo and the HF account `maxwellinked` (both datasets). Merges PRs themselves (opened and merged PR #83 without asking Claude).
- Works from the Claude app in a cloud session and often answers with screenshots. Steps away for long stretches ("ok. going to rest now", later "Ready").
- Needed GitHub/HF settings explained click by click: typed the secret name as `HF-TOKEN`, opened the wrong settings page once.
- Declined to give a Hugging Face token to the container. The token lives only in the GitHub Actions secret `HF_TOKEN`.
- Memory: this session's memory holds only the user's general notes, and it has none. No repo memory is connected (no Claude GitHub App).

## 3. Style & communication
- **Language:** English.
- **Tone:** direct, plain, friendly. State facts and outcomes honestly, including failures and slips.
- **Reply length:** short status updates. The final report is longer and organised by repository.
- **Formatting:** markdown with short bold labels, bullets and small tables (e.g. CI results, publication status per repository). No emojis except inside the active-memory checkpoint format.
- **Working style:**
  - Ultracode was on in the old chat: the Workflow tool for substantive work, under 10 agents per workflow. A new chat has it only if the user turns it on again.
  - Verify before claiming done: tests, validators, CI runs.
  - For any settings task (GitHub, HF), give numbered steps, one action each, with the exact menu path and URL.
  - End with a single clear question when a decision is needed.
- **Avoid:** dense multi-step instruction blocks, asking for secrets in chat, opening PRs or touching HF without an explicit ask, jargon without explanation.

## 4. Hard rules (word for word)
1. AGENTS.md (in repo, verbatim key lines): "Hugging Face is the authoritative repository for Time-Lapse Artifacts data and metadata" · "Create and maintain authoritative metadata fields, definitions, relationships, qualifications, and evidence on Hugging Face first. A browser-only label or JSON field does not complete a requested metadata enrichment." · "Make GitHub consume and validate the published, revision-pinned Hugging Face values. Retained input snapshots, display indexes, and bounded previews are derived access aids, never a competing source of truth." · "Keep recording mode, acquisition protocol, encoded playback timing, observed physical timing, work identity, and candidate relationships distinct. Preserve uncertainty and evidence status in both the source and its display." · "Verify the source publication and its downstream projection before reporting the metadata update complete. Report publication status for each repository explicitly." · "This is the user's stated architecture. Apply it to every future data or metadata task in this repository."
2. Pruned collections: "Keep, label historical (Recommended)": "Keep their current pins and values unchanged, and add a visible note that HF v2 removed them from main and keeps them at v1.0.0. This needs code changes so each projection can keep its own pin."
3. Gated media: "Label + keep links (Recommended)": "Keep the pinned links, show a clear 'requires approved Hugging Face access' notice, and fix the error messages that now mislead. No media is copied."
4. Public copies: "Keep them public (Recommended)": "No change: the recording browser and drawings gallery keep working for everyone. Any new previews follow the same rule."
5. Data access: "Both (Recommended)": "Now: I rebuild metadata.csv, works.csv and work_record_links.csv through the signed-in HF connector, and accept each only if its SHA-256 matches HF's croissant.json. Later: you add an HF read token as a GitHub Actions secret, and CI uses it for the 24 previews and pinned reproduction."
6. License: "Update to split license (Recommended)": "Footer reads: 'Visual media are licensed under CC BY-NC 4.0; metadata files under the Creative Commons Attribution 4.0 International license; code under the MIT License.' It links the pinned HF LICENSE, which is publicly readable. The existing validator guard stays."
7. The question "Should GitHub keep byte-exact public copies of them (under data/current/source/, with attribution)?" was SKIPPED. "a skip is not a yes": do not republish gated HF files. Keep a hash receipt only.
8. The user declined a token in the container. Do not request it again with request_credential. Use the GitHub secret `HF_TOKEN` in CI only. Never print a token, never ask the user to paste one in chat, and mask derived header values.
9. Never write to either HF repository. Never mirror gated media.
10. Session and git rules:
    - Push only to branch `claude/eloquent-gates-hujao6`.
    - Do NOT create a PR unless the user explicitly asks. The task option text mentioned a PR, but none was opened by Claude; the user opened #83.
    - Never merge or approve a PR.
    - Do not run `generate-previews` by hand without the user's OK. It downloads ~38 GB and opens a PR.
11. Commit rules:
    - No model identifiers in commits or files.
    - End commit messages with the attribution lines the session's system reminder gives.
    - Never commit `tools/__pycache__/`.
    - Treat the user's email as private.
12. Environment stop hook (standing instruction): "There are untracked files in the repository. Please commit and push these changes to the remote branch." It also says: "If your last message asked the user a question, ask it again in full at the end of your reply." So never leave new files untracked: commit and push them to `claude/eloquent-gates-hujao6`, and delete `tools/__pycache__/` instead of committing it.

## 5. Corrections log
| # | Claude did | The user wanted |
|---|---|---|
| 1 | Gave the HF token setup (create token + add GitHub secret + CI explanation) as one dense block | "explain step 2 a step at a time" → numbered, one action per step |
| 2 | (self-caught, rule 7) Docs quoted gated SCHEMA.md lines verbatim | Pinned link `blob/2ec2ff3/SCHEMA.md#L176-L180` plus a paraphrase; no gated text republished |
| 3 | (self-caught, no-network rule) A helper agent (docs task T14) ran `sync-sequence-insertions` without `--source-root`, so it made one anonymous HF read, which failed | Offline only, with `--source-root`; reported honestly |
| 4 | (self-caught) Told the docs agent that the CI task T13 was partial when it had finished | Corrected in the design addendum (A9) |
| 5 | (self-caught) 8 tests assumed the 24 records stay "Preview pending" forever, which broke PR #84's CI | Tests build the pending state without the live manifest; fixed in 825b3b9 |
| 6 | (self-caught) First CI fix asked HF for 4,347 blobs in one request; HF refused it (`fatal: expected 'packfile'`) | Refetch the full history of the named commits' tips, at most 8 per request; fixed in 2e320f9 |

## 6. Decisions
| Decision | Why |
|---|---|
| Layered model: frozen historical layer (byte-identical, freeze check) + current layer `data/current/records.json` | Each projection keeps its own pin (user's call: keep, label historical) |
| Keep pruned collections, label historical | User's call |
| Label gated media, keep pinned links, fix misleading error texts | User's call |
| Keep 1,419 previews, record anchors, 435 selected fronts, 3 reviewed JPEGs public; new previews follow same rule | User's call |
| Connector reads accepted only on croissant sha256 match; CI uses `HF_TOKEN` secret | User's call ("Both") |
| Split-license footer | User's call |
| No public copies of gated metadata CSVs (hash receipt only) | Question skipped, so treated as not a yes |
| Git auth to HF: Basic `hf:<token>`; HTTP resolve: Bearer | Verified in CI: git rejects Bearer (0 refs), accepts Basic |
| Fetched HF code never runs in a step that holds `HF_TOKEN` (ledger step split); pinned checkout `persist-credentials: false` | Security; asserted in `tests/workflow-layered.test.mjs` |
| CI step "Fetch the full history of every named Hugging Face revision" | Stops HF HTTP 429; Claude's fix, green in CI |
| Branch rebased onto merged `main` (732a5e6), pushed with `--force-with-lease` | Git rule after a PR merge; review fixes carried forward unchanged |

## 7. Changed / rejected
- ❌ Repin pruned sets to v1.0.0; ❌ Retire them from the site (user chose keep + label).
- ❌ Remove broken embeds; ❌ Mirror gated media into GitHub (user chose label + keep links).
- ❌ Take down public previews/photographs (user chose keep public).
- ❌ Connector-only route; ❌ Actions-secret-only route (user chose Both).
- ❌ Keep old footer wording (user chose split license).
- Public copies of gated metadata CSVs → question skipped → hash receipt only.
- HF token inside the container → declined → GitHub Actions secret `HF_TOKEN`.
- Secret name `HF-TOKEN` → `HF_TOKEN` (GitHub allows only letters, digits, underscores).
- Git auth Bearer → Basic `hf:<token>` (Bearer kept for HTTP resolve/curl).
- HF secret value briefly invalid (HTTP 401 on both datasets) → user re-saved `HF_TOKEN` → passed.
- Partial clone `--filter=blob:none` with lazy per-blob fetches → HTTP 429 (quota 1,000 requests / 5 min) → full-history refetch of independent tips.
- One-request prefetch of 4,347 blobs (19f1a52) → refused by HF → replaced in 2e320f9.
- Tests reading pending state from live `previews/current-manifest.json` → staged pending state built with `previewStatus: null` (fallback).
- Branch head 1209497 → rebased: 7156c7c (same tree as 1209497) on top of `main` 732a5e6.

## 8. Data & facts (exact)

**Hugging Face**
- Source: `https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts`; derived: `maxwellinked/time-lapse-artifacts-derived`. Both gated, manual approval: anonymous resolve → 401. Public: repo-root README/LICENSE, tree pages, `/api/.../tree/...`.
- HF heads checked 2026-12-17: source `main` = `98d913b7e143c6298c6581c9d13ea7239a5350ee` (lastModified 2026-12-16T00:51:46Z); derived `main` = `41d1c19dc1e97cd636a26b5f72b2a77112dca385` (2026-12-15T11:02:44Z). Nothing written to either.

| Pin | Value |
|---|---|
| Source release v2.1.1 | `2ec2ff325edffc171e942148c8123b00940f7a32` |
| croissant.json (hash authority) | at `98d913b7e143c6298c6581c9d13ea7239a5350ee`, sha256 `1b359431e78d2c06d46462c6ead9801ddf58ae725a3fa8968304450ab3a98134`, 112,649 bytes, version "2.1.1" |
| Historical layer (`data/records.json`) | `c8a93d435ebd3e32f6041611102df59e09c84942`, 1,419 records |
| Freeze base | `7b03561c9c715d672bdbf2ace3437830da741366` |
| v1.0.0 | `b87799a128b4e33a87b15c5ddffc0cf3823f6014` |
| Derived v2.0.0 | `f0e8021e8586016ea2cbace7a3c265d07adb396e` (evidence: ADDITIONAL_PERMISSIONS.md §3(a), sha256 `af99c4f8…`, 11,744 B) |
| Derived retired packs | `85f7583c79618794048faa58fb8259b589a50e39` |
| Drawing_Process derived files | `63fe923` (still on derived main) |
| DOIs | `10.57967/hf/10529` = Sept 20 2026 snapshot `f6d92df35b8f9dd25e6ecd5289c73262080b0324` (845 files); `10.57967/hf/10449` = v0.5.1 `0bbf65f` (709 files) |

**Counts**
- 1,388 current records, 29 fields (fields 27–29: `recordNotes`, `provenanceStatus`, `evidenceMethod`).
- 55 historical-only records; 1,443 merged in the browser.
- 24 current records were "Preview pending": ingested on HF at v1.0.0 (b87799a), in v2.1.1, absent from historical index c8a93d4. IDs: `PENDING_IDS` in `tests/archive-layers.test.mjs`.
- 442 active works; 12 projections in `data/projections.json`; 3 pages with static notices; 580 Node tests.
- Previews for the 24: about 38 GB of downloads, at most 2 at a time, each needs its size + 1 GiB free temp space.

**CI (workflow "Validate site": jobs `validate` (offline, required), `hf-access`, `pinned-reproduction`)**
| Run | Commit | Result |
|---|---|---|
| 49978161084 att. 3 | 50d6147 | hf-access passed: HTTP 200 both datasets; git 145 / 17 refs |
| 49985222197 att. 2 | 8944a3d | all passed; "CHECK PASS: current index matches Hugging Face v2.1.1 inputs (1388 records)" |
| 49990431214 | 933c373 (PR #83) | pinned-reproduction failed: HTTP 429 |
| 49994205771 | 732a5e6 (main push) | pinned-reproduction failed: HTTP 429 |
| 49994205908 | 732a5e6 | "Generate dynamic previews" succeeded → opened PR #84 |
| 49995116101 | PR #84 branch | validate failed (8 tests), pinned-reproduction failed (429) |
| 50000146326 | 1209497 | pinned-reproduction failed: 429 |
| 50001502578 | 19f1a52 | new prefetch step failed: `fatal: expected 'packfile'` |
| 50002406304 | 2e320f9 | all passed: 44 named commits, 1 independent tip, 4,347 blobs, pack 9.50 MiB, 2 s; photo replay 93 s → 4 s |
| 50002847238 | 23daa76 | all passed (final); 580/580; 0 token-like strings in logs |

**GitHub state**
- PR #83 "Add current HF v2.1.1 layer beside the frozen historical projection": opened by maxwellinked 2026-12-17T06:15:36Z and squash-merged. `main` = `732a5e617e1405e0f5d0a8e2e0beeabfdb1e3398` (tree equals 933c373). Pages deployed it, so the live site lacks the review fixes.
- PR #84 "Update generated recording previews":
  - Author github-actions[bot]; branch `automation/recording-previews-49994205908-1`; head `f26f2b0`; open, not merged.
  - 51 files (+377/−78): 24 `previews/tla-*.mp4`, 24 `assets/record-anchors/tla-*.webp`, `previews/provenance/49994205908-1.txt`, 2 `current-manifest.json` files modified.
  - Branch + #84 merged locally: validators pass and 580/580 tests pass.
- Branch `claude/eloquent-gates-hujao6`: last code commit `23daa76c1f82decc9585eda2433fae782a04bac8` (final CI green). Then come `ee0a962a3c6d716e5573b8b508d7d7a4d8b2305f`, which added this handoff, and one more commit that updated it; run `git log -1` for the current head. Ahead of `main`:
  - `7156c7c` review fixes
  - `19f1a52` first prefetch, which failed
  - `2e320f9` working fetch fix
  - `825b3b9` pending-test fix
  - `23daa76` sync-record docs
  - `ee0a962` this handoff, plus its update
- No CI run on the handoff commits. They add only this markdown file; locally 580/580 tests and both validator runs passed with it.
- `generate-previews.yml` runs on push to `main` when any of these paths change: `.github/workflows/generate-previews.yml`, `data/records.json`, `data/current/records.json`, `data/projections.json`, `tools/generate-previews.mjs`, `tools/preview-media.mjs`, `tools/current-media.mjs`, `tools/hf-download.mjs`, `tools/generate-record-anchors.mjs`, `tools/publish-previews.sh`, `tools/validate.mjs`. The branch changes `data/current/records.json`, `data/projections.json`, `tools/validate.mjs` and `tools/hf-download.mjs`, so merging it re-runs previews unless #84's previews are already in.

**HF-side defects** (report only; full list in `docs/hf-v2.1.1-sync.md` § "Hugging Face follow-ups")
- README title v2.1.0 vs croissant 2.1.1.
- croissant `citeAs` for v2.1.1 cites DOI 10.57967/hf/10529, which HF says identifies snapshot f6d92df.
- CURATORIAL_EVOLUTION says 488 works vs 442 active in works.csv.
- No changelog or release receipt for v2.0.1–v2.1.1; `releases/RELEASE_TRANSITION_V2.0.0.json` is not croissant-bound.
- `Work_Identity/README.md`:
  - stale and unbound, yet the only definition of `evidence_state` / `owner_confirmation_state`;
  - still has a "440 active … 1,400 links" paragraph;
  - SCHEMA.md has no column table for `work_record_links.csv`.
- Derived README/contract:
  - LICENSE says 15 configs vs README 18;
  - Layer 5 "37 vs 38" / HALTED contradictions;
  - stale Drawing_Process README;
  - derived v2.0.0 date unpublished.
- Native companion `work_id` null for `tla-0897038ffd1f516b` (metadata has `tlaw-b1ff5ddda068f2b2`).
- `Standard_Time_Lapses/Provenance/2026-11-19/fragment_sequence_relationships.csv` and the 2026-11-19 confirmation JSON are not croissant-bound.
- OOD 2012–2014 cohort is missing from SCHEMA.md and works.csv.
- Byte-identical OOD stills under different work IDs: `tlaw-15598f577757bac1`/`tlaw-adccfdc96b627f31` and `tlaw-231f2359f63063ec`/`tlaw-d6e12ba60add4612`.
- 2026-11-13 confirmation lists 36 RT memberships removed from links; `rt_windows` positions possibly off by a factor of 100.

**Pre-existing, out of scope:** real-time pages scroll sideways on mobile (scrollWidth 609, same at the freeze base).

## 9. People, terms & names
- **People:** maxwellinked = the user, owner of the GitHub repo and both HF datasets. github-actions[bot] = author of PR #84.
- **Terms & nicknames:**
  - "current layer" = HF v2.1.1 index (`data/current/records.json`); "historical layer" = frozen c8a93d4 index (`data/records.json`).
  - "Preview pending" = current record without a generated preview.
  - "freeze check" = byte-identical files against the freeze base.
  - "pinned reproduction" = CI rebuild from pinned HF commits.
  - "gated" = HF manual-approval access.
- **Names in use:**
  - Workflows: `.github/workflows/validate-site.yml` (jobs `validate`, `hf-access`, `pinned-reproduction`) and `.github/workflows/generate-previews.yml`. New step: "Fetch the full history of every named Hugging Face revision".
  - Notices and data: `assets/source-notices.js` (single source of notice texts, import token `?v=hf-v2.1.1-2ec2ff325edf`), `data/current/source-receipt.json`, `data/projections.json`.
  - Tools: `tools/build-current-index.mjs` (`--check`, `--write`, `--inputs DIR`, `--croissant`), `tools/build-projection-registry.mjs` (DEFINITIONS), `tools/validate.mjs`, `tools/apply-static-notices.mjs`, `tools/hf-download.mjs`, `tools/test-pinned-reproduction.py`.
  - Sync record: `docs/hf-v2.1.1-sync.md`.
  - Tests: `tests/workflow-layered.test.mjs`, `tests/docs-consistency.test.mjs`, `tests/archive-layers.test.mjs`, `tests/layered-browser.test.mjs`.
  - Secret name: `HF_TOKEN`.

## 10. Work state
| Item | Status | Version / location | Notes |
|---|---|---|---|
| HF v2.1.1 sync (layers, UI, notices, validators, docs) | Done | `main` 732a5e6 (merged via #83) | Live on Pages without the review fixes |
| Review fixes (dialog rows 27–29, notices, validator/freeze rules, CSS) | Done, CI green | branch `7156c7c` | Not on `main` yet |
| CI 429 fix | Done, CI green | branch `2e320f9` | Not on `main` yet |
| Pending-test fix | Done | branch `825b3b9` | Needed for #84 to pass |
| Sync record update | Done | branch `23daa76`, `docs/hf-v2.1.1-sync.md` | Cites run 50002406304; publication status as of #84 open |
| 24 new previews + anchors | Generated, unmerged | PR #84, head `f26f2b0` | Its CI fails until `main` has branch fixes |
| Pull request for the branch | Not opened | — | Only if the user explicitly asks |
| HF-side defects | Reported only | section 8 | User must fix on HF |
| This handoff file | Committed and pushed | branch, repo root `handoff-time-lapse-artifacts.md` (added in `ee0a962`) | Reaches `main` when the branch is merged; delete it before or after the merge if it should not stay |

Verification commands (all pass on 23daa76 and on the handoff commits): `node --test` (580/580) · `node tools/validate.mjs` and `REQUIRE_PREVIEWS=1 node tools/validate.mjs` (exit 0) · `node tools/build-current-index.mjs --check` · `node tools/build-projection-registry.mjs --check` · `node tools/apply-static-notices.mjs --check`. Dispatch CI: `gh api -X POST repos/maxwellinked/time-lapse-artifacts/actions/workflows/validate-site.yml/dispatches -f ref=claude/eloquent-gates-hujao6`.

## 11. Next steps
1. **Next action:** get the user's answer on merge order (section 12, question 1), then carry out only that.
   - Recommended option 1: cherry-pick PR #84's commit `f26f2b0` onto `claude/eloquent-gates-hujao6`, run the full local suite and validators, push, dispatch CI and confirm all three jobs pass.
2. If the user explicitly asks, open one PR from the branch into `main`, with the repo's PR template headings if any. Otherwise the user opens it.
3. After the user merges, confirm the previews workflow finds nothing pending, that `main`'s "Validate site" run passes, and that Pages deployed. Then report publication status per repository (HF source, HF derived, GitHub `main`, branch, PR #84).
4. Remind the user that the HF-side defects in section 8 need fixing on HF. They are not fixable from GitHub.

## 12. Open questions ⚠️
- **Merge order** (asked at the end of the old chat, unanswered). Merging the branch triggers `generate-previews` again (~38 GB) unless the 24 previews are already in. Options:
  1. Claude adds #84's preview commit `f26f2b0` to the branch, so one PR carries everything and the user closes #84 (recommended; tests already pass with it).
  2. User merges #84 first despite its failing checks, then merges the branch.
  3. User merges the branch first, accepts the repeat 38 GB run, and closes #84 in favour of the new PR.
- **Who opens the PR:** Claude may open it only if the user explicitly asks.

## 13. Re-attach checklist
- [ ] `handoff-time-lapse-artifacts.md` (this file): the new chat's only context. It is also committed in the repo root on branch `claude/eloquent-gates-hujao6`, so a new cloud session on that branch can read it there.
- Nothing else: everything else is in the GitHub repo (branch `claude/eloquent-gates-hujao6` and `docs/hf-v2.1.1-sync.md`). The old chat's design notes lived in a temporary scratchpad and will be lost; the sync record replaces them.

---
<sub>Audit: 13/13 sections · 12 rules · 6 corrections · 62 data points · secrets removed: none found · generated by active-memory</sub>
