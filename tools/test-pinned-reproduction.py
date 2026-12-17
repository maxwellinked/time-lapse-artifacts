#!/usr/bin/env python3
"""Check the published migration from its retained creator-corrected baseline.

Run with HF_SOURCE_ROOT pointing to a Git repository containing the pinned HF
commits. Only Git text/pointer objects and committed local displays are read;
no source media are decoded or generated. A partial clone may fetch missing Git
objects. This does not reconstruct the original selection candidate or JPEGs.

Browser files (templates, receipts, their outputs and the retained displays)
are read from Git at the registry freeze base, data/projections.json
freeze.base, and never from the working tree. Templates such as index.html and
assets/app.js change after the freeze, so these replays prove the freeze base
equals the Hugging Face rebuild; rule V2 in tools/validate.mjs proves that the
frozen working-tree files still equal the freeze base.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]


def load_freeze_base():
    base = json.loads((ROOT / "data/projections.json").read_bytes())["freeze"]["base"]
    if not re.fullmatch("[a-f0-9]{40}", base):
        raise ValueError("data/projections.json freeze.base must be a full 40-hex commit")
    if subprocess.run(["git", "cat-file", "-e", base + "^{commit}"], cwd=ROOT, capture_output=True).returncode:
        raise RuntimeError(f"Freeze base {base} is not available; fetch full history")
    return base


FREEZE_BASE = load_freeze_base()
SOURCE_REVISION = "12d5713326886bc18669f2a5c571c4fe7ac1fb73"
SOURCE_BASE = "253e2ad859ea93b183110f19b5bbd78fc0bd6289"
BROWSER_BASE = "bfe047340508ef4cbb9c685bca72a632b5b6fccb"
MIGRATION_BROWSER = "19ac65ee020f8b40c332fb5e1bb022b1610f99b1"
EXPECTED_OUTPUTS = {
    "data/records.json", "data/physical-references.json",
    "data/reference-link-evidence.json", "data/selected-fronts.json",
    "data/photograph-downloads.json", "previews/manifest.json",
    "reference-previews/manifest.json", "assets/record-anchors/manifest.json",
    "assets/visual-anchors/manifest.json", "data/real-time-source/metadata.csv",
    "data/real-time-source/SHA256SUMS", "data/real-time-source/manifest.json",
    "assets/selected-fronts.js", "assets/photograph-downloads.js",
    "assets/app.js", "assets/drawing-archive.js", "index.html", "drawings.html",
}

SPEC = importlib.util.spec_from_file_location("pinned_migration", ROOT / "tools/migrate-media-names.py")
MIGRATION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MIGRATION)
PHOTO_SPEC = importlib.util.spec_from_file_location('photo_projection', ROOT / 'tools/export-photo-selections.py')
PHOTO = importlib.util.module_from_spec(PHOTO_SPEC)
PHOTO_SPEC.loader.exec_module(PHOTO)


def baseline_json(path):
    return json.loads(subprocess.check_output(["git", "show", f"{BROWSER_BASE}:{path}"], cwd=ROOT))


def frozen(path):
    """Return the bytes of a browser file at the freeze base."""
    return subprocess.check_output(["git", "show", f"{FREEZE_BASE}:{path}"], cwd=ROOT)


def frozen_exists(path):
    return subprocess.run(["git", "cat-file", "-e", f"{FREEZE_BASE}:{path}"],
                          cwd=ROOT, capture_output=True).returncode == 0


class PinnedReproductionTests(unittest.TestCase):
    def test_published_inputs_reproduce_every_retained_migration_output(self):
        source = os.environ.get("HF_SOURCE_ROOT")
        self.assertTrue(source, "Set HF_SOURCE_ROOT to the Git checkout with the pinned HF commits")
        outputs, binding = MIGRATION.migrate(Path(source).resolve(), SOURCE_REVISION, ROOT, BROWSER_BASE,
                                             asset_revision=MIGRATION_BROWSER)
        self.assertEqual(binding["base_revision"], SOURCE_BASE)
        self.assertEqual(binding["renamed_objects"], 557)
        self.assertEqual(set(outputs), EXPECTED_OUTPUTS)
        for path, expected in outputs.items():
            with self.subTest(path=path):
                historical = subprocess.check_output(["git", "show", f"{MIGRATION_BROWSER}:{path}"], cwd=ROOT)
                self.assertEqual(historical, expected, f"Retained pinned migration differs: {path}")

    def test_current_additive_recording_and_reference_outputs_are_exact(self):
        if not frozen_exists("data/source-refresh.json"):
            self.skipTest("No accepted additive source pin has been applied")
        receipt_bytes = frozen("data/source-refresh.json")
        receipt = json.loads(receipt_bytes)
        # A later confirmed-work release has its own bounded source contract.
        # V1 is still replayed byte-for-byte against its immutable retained
        # browser state; its historical blank-work guard is never relaxed.
        # Without one, the v1 outputs are the freeze-base outputs.
        retained_browser = FREEZE_BASE
        if frozen_exists("data/confirmed-work-refresh.json"):
            module_spec = importlib.util.spec_from_file_location("confirmed_refresh", ROOT / "tools/refresh-confirmed-work-projection.py")
            confirmed = importlib.util.module_from_spec(module_spec)
            module_spec.loader.exec_module(confirmed)
            confirmed.validate_current_receipt(json.loads(frozen("data/confirmed-work-refresh.json")), ROOT,
                                               asset_revision=FREEZE_BASE)
            retained_browser = confirmed.BROWSER_BASE
            original = subprocess.check_output(["git", "show", retained_browser + ":data/source-refresh.json"], cwd=ROOT)
            self.assertEqual(receipt_bytes, original, "Historical v1 receipt was rewritten")
        source = os.environ.get("HF_SOURCE_ROOT")
        self.assertTrue(source, "Set HF_SOURCE_ROOT to the pinned HF Git checkout")
        spec = importlib.util.spec_from_file_location("additive_refresh", ROOT / "tools/refresh-additive-projection.py")
        refresh = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(refresh)
        outputs = refresh.refresh(Path(source), receipt["sourceRevision"], ROOT, receipt["browserBase"],
                                  receipt["generatedAt"], receipt["addedCount"],
                                  receipt.get("realTime", {}).get("addedCount"), asset_revision=retained_browser)
        # Photo outputs have their own pinned source-registry replay. The fixed
        # reviewed allowlist cannot be enlarged by editing a manifest.
        photo_replayed = frozen_exists(PHOTO.MANIFEST)
        for path, expected in outputs.items():
            if photo_replayed and path in PHOTO.PHOTO_OUTPUTS:
                continue
            with self.subTest(path=path):
                actual = subprocess.check_output(["git", "show", retained_browser + ":" + path], cwd=ROOT)
                self.assertEqual(actual, expected, "Stale retained v1 source projection: " + path)

    def test_current_confirmed_work_outputs_are_exact(self):
        if not frozen_exists("data/confirmed-work-refresh.json"):
            self.skipTest("No confirmed-work source publication has been applied")
        source = os.environ.get("HF_SOURCE_ROOT")
        self.assertTrue(source, "Set HF_SOURCE_ROOT to the accepted HF Git object store")
        spec = importlib.util.spec_from_file_location("confirmed_refresh", ROOT / "tools/refresh-confirmed-work-projection.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        receipt = json.loads(frozen(module.CURRENT_RECEIPT))
        asset_revision = FREEZE_BASE
        visited = {asset_revision}
        while True:
            module.validate_current_receipt(receipt, ROOT, asset_revision=asset_revision)
            definition = receipt.get('appendDefinition')
            outputs = module.refresh(Path(source), receipt["sourceRevision"], ROOT, receipt["generatedAt"],
                                     append_definition=definition, asset_revision=asset_revision)
            self.assertEqual(set(outputs), set(receipt['outputs']) | {module.CURRENT_RECEIPT})
            for path, expected in outputs.items():
                actual = subprocess.check_output(['git', 'show', asset_revision + ':' + path], cwd=ROOT)
                with self.subTest(path=path, browser_revision=asset_revision):
                    self.assertEqual(actual, expected, "Stale confirmed-work projection: " + path)
            if definition is None:
                break
            asset_revision = definition['browserBase']
            self.assertNotIn(asset_revision, visited, 'Cyclic confirmed-work append history')
            visited.add(asset_revision)
            receipt = json.loads(subprocess.check_output(
                ['git', 'show', asset_revision + ':' + module.CURRENT_RECEIPT], cwd=ROOT))

    def test_retained_selections_displays_and_correction_evidence_are_unchanged(self):
        selected = json.loads(frozen("data/selected-fronts.json"))
        previous = baseline_json("data/selected-fronts.json")
        self.assertEqual(len({s["work_id"] for s in selected["selections"]}), len(selected["selections"]))
        self.assertEqual([PHOTO.selection_identity(s) for s in selected["selections"]],
                         [PHOTO.selection_identity(s) for s in previous["selections"]])
        self.assertEqual(len(selected["selections"]), 435)
        for selection in previous["selections"]:
            work = selection["work_id"]
            with self.subTest(work_id=work):
                raw = frozen(f"selected-fronts/{work}.jpg")
                self.assertEqual(hashlib.sha256(raw).hexdigest(), selection["display"]["output_display_sha256"])

        references = json.loads(frozen("data/physical-references.json"))
        historical = baseline_json("data/physical-references.json")
        self.assertEqual(references["workIdentityCorrection"], historical["workIdentityCorrection"])
        self.assertEqual(references["historicalSourceInputs"], historical["historicalSourceInputs"])
        self.assertEqual(references["mediaNamingMigration"]["previous_source_inputs"], historical["sourceInputs"])
        correction = references["workIdentityCorrection"]
        self.assertEqual(correction["revision"], SOURCE_BASE)
        self.assertEqual(correction["superseded_work_id"], "tlaw-b03bbfba8babbf3d")
        self.assertEqual(correction["survivor_work_id"], "tlaw-858a03eb138fbf47")
        self.assertNotIn(correction["superseded_work_id"], {s["work_id"] for s in selected["selections"]})
        for record in ("tla-109ffe803a4ae0b0", "tla-933e757350798d34"):
            with self.subTest(record_id=record):
                self.assertEqual(references["records"][record]["workId"], correction["survivor_work_id"])


if __name__ == "__main__":
    unittest.main()
