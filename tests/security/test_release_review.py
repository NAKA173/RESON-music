import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("release_review", ROOT / "scripts/security/release-review.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
IDENTITY = {"repository": "fixture/project", "sourceCommit": "a" * 40, "branch": "main"}


def run_fixture(**overrides):
    run = {
        "id": 100, "run_number": 10, "run_attempt": 1,
        "head_sha": IDENTITY["sourceCommit"], "head_branch": IDENTITY["branch"],
        "head_repository": {"full_name": IDENTITY["repository"]},
        "path": ".github/workflows/sbom.yml", "event": "push",
        "status": "completed", "conclusion": "success",
    }
    run.update(overrides)
    return run


def run_list(*runs):
    return {"workflow_runs": list(runs), "total_count": len(runs)}


class ReleaseReviewTests(unittest.TestCase):
    def test_default_branch_only(self):
        env = {
            "GITHUB_REPOSITORY": IDENTITY["repository"], "GITHUB_SHA": IDENTITY["sourceCommit"],
            "GITHUB_REF_NAME": "main", "RELEASE_DEFAULT_BRANCH": "main",
            "GITHUB_REF_TYPE": "branch", "GITHUB_EVENT_NAME": "workflow_dispatch",
        }
        with patch.dict(os.environ, env):
            self.assertEqual(MODULE.candidate(), IDENTITY)
            with patch.dict(os.environ, {"GITHUB_REF_NAME": "feature"}):
                with self.assertRaises(ValueError):
                    MODULE.candidate()
            with patch.dict(os.environ, {"GITHUB_EVENT_NAME": "pull_request"}):
                with self.assertRaises(ValueError):
                    MODULE.candidate()

    def test_same_commit_success(self):
        self.assertEqual(MODULE.select_run(run_list(run_fixture()), "sbom.yml", IDENTITY)["id"], 100)

    def test_mismatched_commit_repo_branch_workflow_and_pr(self):
        for changes in (
            {"head_sha": "b" * 40}, {"head_repository": {"full_name": "other/project"}},
            {"head_branch": "feature"}, {"path": ".github/workflows/other.yml"},
            {"event": "pull_request"},
        ):
            with self.subTest(changes=changes):
                with self.assertRaises(ValueError):
                    MODULE.select_run(run_list(run_fixture(**changes)), "sbom.yml", IDENTITY)

    def test_latest_failure_or_pending_blocks(self):
        for changes in ({"conclusion": "failure"}, {"status": "in_progress", "conclusion": None}):
            with self.subTest(changes=changes):
                newer = run_fixture(id=101, run_number=11, **changes)
                with self.assertRaises(ValueError):
                    MODULE.select_run(run_list(run_fixture(), newer), "sbom.yml", IDENTITY)

    def test_latest_rerun_blocks(self):
        with self.assertRaises(ValueError):
            MODULE.select_run(run_list(run_fixture(), run_fixture(run_attempt=2, conclusion="cancelled")), "sbom.yml", IDENTITY)

    def test_truncated_run_listing(self):
        with self.assertRaises(ValueError):
            MODULE.select_run({"total_count": 2, "workflow_runs": [run_fixture()]}, "sbom.yml", IDENTITY)

    def test_manifest_missing_or_stale(self):
        checks = {
            key: {"workflow": workflow, "id": index + 1, "attempt": 1, "result": "success", "event": "push"}
            for index, (key, workflow) in enumerate(MODULE.WORKFLOWS.items())
        }
        manifest = {"schemaVersion": 1, **IDENTITY, "checks": checks}
        MODULE.check_manifest(manifest, IDENTITY)
        bad = copy.deepcopy(manifest)
        del bad["checks"]["dast"]
        with self.assertRaises(ValueError):
            MODULE.check_manifest(bad, IDENTITY)
        with self.assertRaises(ValueError):
            MODULE.check_manifest(manifest, {**IDENTITY, "sourceCommit": "b" * 40})

    def test_artifact_identity_digest_and_high_alerts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            records = []
            for name, (version, schema_commit, filename) in MODULE.SCHEMAS.items():
                data = b'{"fixture":true}'
                (root / filename).write_bytes(data)
                records.append({
                    "format": name, "version": version, "schemaCommit": schema_commit,
                    "sha256": hashlib.sha256(data).hexdigest(),
                })
            MODULE.write_json(root / "sbom-validation.json", {
                "schemaVersion": 1, "sourceCommit": IDENTITY["sourceCommit"],
                "result": "valid", "checks": records,
            })
            zap = {
                "schemaVersion": 1, "commit": IDENTITY["sourceCommit"], "mode": "report-only",
                "scope": "anonymous disposable local application", "sites": 1,
                "alertRuleCounts": {"informational": 0, "low": 0, "medium": 1, "high": 0},
            }
            MODULE.write_json(root / "zap-summary.json", zap)
            result = MODULE.verify_artifacts(IDENTITY, root, root)
            self.assertEqual(result["zapAlertRuleCounts"]["medium"], 1)
            zap["alertRuleCounts"]["high"] = 1
            MODULE.write_json(root / "zap-summary.json", zap)
            with self.assertRaises(ValueError):
                MODULE.verify_artifacts(IDENTITY, root, root)
            zap["alertRuleCounts"]["high"] = 0
            zap["commit"] = "b" * 40
            MODULE.write_json(root / "zap-summary.json", zap)
            with self.assertRaises(ValueError):
                MODULE.verify_artifacts(IDENTITY, root, root)
            zap["commit"] = IDENTITY["sourceCommit"]
            MODULE.write_json(root / "zap-summary.json", zap)
            (root / "sbom.cdx.json").write_bytes(b"changed")
            with self.assertRaises(ValueError):
                MODULE.verify_artifacts(IDENTITY, root, root)

    def test_confirmation_and_reference(self):
        self.assertEqual(MODULE.review_reference("review:fixture-1", "true"), "review:fixture-1")
        for value, confirmed in (("", "true"), ("review:fixture", "false"), ("line\nbreak", "true")):
            with self.assertRaises(ValueError):
                MODULE.review_reference(value, confirmed)


if __name__ == "__main__":
    unittest.main()
