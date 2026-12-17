# License & Citation

## License

The dataset uses a split license. Visual media are licensed under **CC BY-NC 4.0**; metadata files under the **Creative Commons Attribution 4.0 International** license; code under the **MIT License**.

The authoritative terms are in the dataset's [`LICENSE` at release v2.1.1](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/2ec2ff325edffc171e942148c8123b00940f7a32/LICENSE) (commit `2ec2ff325edffc171e942148c8123b00940f7a32`). Anyone can read that file without approval. It has three parts:

- **Part I: archival visual media** (CC BY-NC 4.0). This includes the Standard time-lapse MP4s and the historical visual media preserved at earlier tags and DOIs.
- **Part II: tabular metadata, manifests, work-identity registries and provenance indexes** (Creative Commons Attribution 4.0 International). This includes `metadata.csv`, `SHA256SUMS`, `Work_Identity/*.csv`, the provenance CSV and JSON files, `Media_Naming/*.csv`, `releases/*.json` and the out-of-distribution manifests.
- **Part III: validation and projection code** (MIT License). This covers the dataset's `tools/` and its test suites.

`ADDITIONAL_PERMISSIONS.md`, in the root of the Hugging Face dataset, grants further open-research permissions from the creator (`CC+`, `cc:morePermissions`) beyond the CC BY-NC 4.0 baseline.

Both Hugging Face datasets, the source and the derived repository, are gated with manual approval. Apart from the repository-root `README.md` and `LICENSE`, their files open only for an account whose access request has been approved.

### License Scope

The license applies only to material for which the licensor holds the necessary rights. Users must conduct their own review of incidental third-party content and downstream use.

**This statement does not independently grant rights in:**
- Incidental third-party material that may appear on screens
- References visible in recordings
- Captured audio
- Other third-party content in the video frame

## Rights & Ownership

The creator confirms ownership of the published video files and depicted creator-owned drawings.

**Material that cannot pass the ownership and provenance review is:**
- Not part of the active public index
- Not distributed by this release

## Privacy, Audio & Content Review

### Audio in Published Videos

Nearly all published masters retain an audio stream. **Important**:

- `has_audio` records stream presence only
- It does **not** establish that the stream contains meaningful signal
- Users are responsible for reviewing audio content

### Content Review Responsibility

**Before redistribution or model release, users must review:**

- Audio content
- Visible screens and references
- Reflections and background objects
- Potentially identifying physical features (e.g., tattoos)
- Other third-party content in frame

### Future Proxy Release

A future proxy release should remove audio by default while preserving the archival masters.

## Citation

A DOI-backed snapshot is now available. DOI [10.57967/hf/10529](https://doi.org/10.57967/hf/10529) identifies the **September 20, 2026 snapshot** (845 indexed video files; Hugging Face revision `f6d92df`). For reproducibility, cite the exact Hugging Face repository revision used. The DOI identifies that snapshot and does not automatically identify later changes on the moving `main` branch.

Two DOIs are now preserved. Hugging Face states which snapshot each identifies, in the public dataset README ([lines 475–478 at `98d913b`](https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts/blob/98d913b7e143c6298c6581c9d13ea7239a5350ee/README.md#L475-L478)) and in the `preserved_dois` of `releases/RELEASE_TRANSITION_V2.0.0.json`:

- DOI [10.57967/hf/10529](https://doi.org/10.57967/hf/10529): the September 20, 2026 snapshot (845 indexed video files; revision `f6d92df35b8f9dd25e6ecd5289c73262080b0324`).
- DOI [10.57967/hf/10449](https://doi.org/10.57967/hf/10449): the v0.5.1 snapshot (709 indexed video files; revision `0bbf65fc3024b412c76cd0e0076fce02618e4715`).

Part I of `LICENSE` at v2.1.1 lists both DOIs, together with tag `v1.0.0` at `b87799a128b4e33a87b15c5ddffc0cf3823f6014`. The release v2.1.1 citation in `croissant.json` cites commit `2ec2ff325edffc171e942148c8123b00940f7a32` but reuses DOI 10.57967/hf/10529, which Hugging Face itself assigns to the September 20, 2026 snapshot; no DOI identifies v2.1.1. This is follow-up 2 in [the v2.1.1 sync record](docs/hf-v2.1.1-sync.md#hugging-face-follow-ups). Cite v2.1.1, or any other revision you used, by its exact commit, and give a DOI only for the snapshot it identifies. The cited files, apart from the repository-root `README.md` and `LICENSE`, require approved Hugging Face access.

### BibTeX Format

```bibtex
@dataset{maxwellinked_time_lapse_artifacts_2026,
  author    = {maxwellinked},
  title     = {time-lapse-artifacts},
  year      = {2026},
  publisher = {Hugging Face},
  doi       = {10.57967/hf/10529},
  url       = {https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts},
  note      = {September 20, 2026 snapshot; include the exact repository revision used}
}
```

### Citation Requirements

**Always include**:
- The DOI when citing the September 20, 2026 snapshot
- The exact Hugging Face repository revision (commit SHA or tag) used
- Selected `record_id` values if using a subset
- Pinned `hub_xet_hash` values for specific files
- Documentation of any preprocessing steps

## Limitations & Bias

### Scope Limitations

- The archive documents **one creator and one evolving practice**
- **Does not** represent artists, materials, studios, or drawing practices broadly
- Single-creator longitudinal archive useful for within-practice change studies only

### Coverage & Metadata Completeness

- Current public video coverage begins in **2024, not 2012**
- Earlier 2012–2016 archive (8+ TB) is not yet published
- Standard and pre-standard tiers have **substantially different** historical descriptive/provenance completeness
- Acquisition conditions differ between tiers

### Technical Limitations

- Workspace can contain hands, tools, phones, tablets, reference material, and other objects that may create visual shortcuts or occlusion
- Stored resolution and frame rate **do not** establish physical or temporal calibration
- Large files make exhaustive inspection and replication expensive
- **No official leakage-safe split exists**

### Data Characteristics

- `encoded_frame_rate` is playback rate, not original temporal sampling
- Encoded time-lapse playback must **not** be treated as real drawing time
- Missing metadata values must **not** be interpreted as zero or false

## Dataset Intended Use Summary

### ✓ Recommended Uses

- Archival and drawing-process research
- Qualitative within-creator analysis
- Self-supervised video experiments
- Frame-change and workspace analysis
- Annotation and tracking method development

### ⚠ Requires Validation

- Hand or pen-tip tracking
- Optical-flow comparison
- Temporal behavior analysis
- Real-world measurement (trajectory, velocity, acceleration)

### ✗ Not Validated

- Population-level claims about artists
- Clinical or biometric inference
- Authorship or identity inference
- Benchmark training/evaluation splits
- Commercial use of visual media outside CC BY-NC 4.0

---

**Dataset URL**: https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts
