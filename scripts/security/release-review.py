"""Verify same-commit security evidence. This preflight does not deploy or certify."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

WORKFLOWS = {
    "ci": "ci.yml",
    "e2e": "playwright.yml",
    "payments": "payment-accounting-checks.yml",
    "static_report": "njsscan.yml",
    "dast": "security-dast.yml",
    "sbom": "sbom.yml",
    "governance": "security-governance.yml",
}
EVENTS = {"push", "schedule", "workflow_dispatch"}
SEVERITIES = {"informational", "low", "medium", "high"}
SCHEMAS = {
    "CycloneDX": ("1.5", "c320fc0f0b46873864927d9d5684eea7ba439728", "sbom.cdx.json"),
    "SPDX": ("2.3", "aadf3b0b8dbbabdb4d880b0fc714255fea436ff7", "sbom.spdx.json"),
}


def sha40(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{40}", value) is not None


def positive_int(value):
    return type(value) is int and value > 0


def candidate():
    repo = os.environ["GITHUB_REPOSITORY"]
    sha = os.environ["GITHUB_SHA"]
    branch = os.environ["GITHUB_REF_NAME"]
    default = os.environ["RELEASE_DEFAULT_BRANCH"]
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo) or not sha40(sha):
        raise ValueError("Invalid repository or source commit")
    if os.environ.get("GITHUB_REF_TYPE") != "branch" or not branch or branch != default:
        raise ValueError("Release preflight must run on the repository default branch")
    if os.environ.get("GITHUB_EVENT_NAME") != "workflow_dispatch":
        raise ValueError("Release preflight is manual only")
    return {"repository": repo, "sourceCommit": sha, "branch": branch}


def select_run(document, workflow, identity):
    runs = document["workflow_runs"]
    count = document["total_count"]
    if not isinstance(runs, list) or type(count) is not int or count != len(runs):
        raise ValueError(f"{workflow}: run listing incomplete")
    path = ".github/workflows/" + workflow
    eligible = [
        run for run in runs
        if run.get("head_sha") == identity["sourceCommit"]
        and run.get("head_branch") == identity["branch"]
        and (run.get("head_repository") or {}).get("full_name") == identity["repository"]
        and str(run.get("path", "")).split("@", 1)[0] == path
        and run.get("event") in EVENTS
    ]
    if not eligible:
        raise ValueError(f"{workflow}: no same-commit default-branch run")
    for run in eligible:
        if not all(positive_int(run.get(key)) for key in ("id", "run_number", "run_attempt")):
            raise ValueError(f"{workflow}: invalid workflow run identifiers")
    latest = max(eligible, key=lambda r: (r["run_number"], r["run_attempt"], r["id"]))
    if latest.get("status") != "completed" or latest.get("conclusion") != "success":
        raise ValueError(f"{workflow}: latest eligible run has not succeeded")
    return {
        "workflow": workflow,
        "id": latest["id"],
        "attempt": latest["run_attempt"],
        "event": latest["event"],
        "result": "success",
    }


def collect_runs(identity):
    checks = {}
    for key, workflow in WORKFLOWS.items():
        request = subprocess.run(
            [
                "gh", "api", "--hostname", "github.com", "--method", "GET",
                f"repos/{identity['repository']}/actions/workflows/{workflow}/runs",
                "-f", f"head_sha={identity['sourceCommit']}",
                "-f", f"branch={identity['branch']}",
                "-f", "per_page=100",
            ],
            check=True, capture_output=True, text=True, timeout=45,
        )
        checks[key] = select_run(json.loads(request.stdout), workflow, identity)
    return {"schemaVersion": 1, **identity, "checks": checks}


def check_manifest(manifest, identity):
    if type(manifest.get("schemaVersion")) is not int or manifest["schemaVersion"] != 1:
        raise ValueError("Invalid run evidence version")
    if any(manifest.get(key) != val for key, val in identity.items()):
        raise ValueError("Run evidence does not match the release candidate")
    checks = manifest["checks"]
    if set(checks) != set(WORKFLOWS):
        raise ValueError("Required workflow evidence missing")
    for key, workflow in WORKFLOWS.items():
        check = checks[key]
        if (check.get("workflow") != workflow or check.get("result") != "success"
                or check.get("event") not in EVENTS or not positive_int(check.get("id"))
                or not positive_int(check.get("attempt"))):
            raise ValueError(f"{workflow}: invalid run evidence")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify_artifacts(identity, sbom_dir, zap_dir):
    sha = identity["sourceCommit"]
    sbom = read_json(sbom_dir / "sbom-validation.json")
    if (type(sbom.get("schemaVersion")) is not int or sbom["schemaVersion"] != 1
            or sbom.get("sourceCommit") != sha or sbom.get("result") != "valid"):
        raise ValueError("SBOM validation evidence does not match the candidate")
    entries = sbom["checks"]
    if not isinstance(entries, list) or len(entries) != len(SCHEMAS):
        raise ValueError("Incomplete SBOM validation evidence")
    checks = {entry["format"]: entry for entry in entries}
    if set(checks) != set(SCHEMAS):
        raise ValueError("Required SBOM format missing")
    hashes = {}
    for name, (version, schema_commit, filename) in SCHEMAS.items():
        entry = checks[name]
        digest = hashlib.sha256((sbom_dir / filename).read_bytes()).hexdigest()
        if (entry.get("version") != version or entry.get("schemaCommit") != schema_commit
                or entry.get("sha256") != digest):
            raise ValueError(f"{name}: SBOM evidence mismatch")
        hashes[name] = digest
    zap = read_json(zap_dir / "zap-summary.json")
    if (type(zap.get("schemaVersion")) is not int or zap["schemaVersion"] != 1
            or zap.get("commit") != sha or zap.get("mode") != "report-only"
            or zap.get("scope") != "anonymous disposable local application"
            or not positive_int(zap.get("sites"))):
        raise ValueError("ZAP evidence does not match the candidate or required scope")
    counts = zap["alertRuleCounts"]
    if set(counts) != SEVERITIES or any(type(value) is not int or value < 0 for value in counts.values()):
        raise ValueError("Invalid ZAP alert counts")
    if counts["high"] != 0:
        raise ValueError("High ZAP alerts require resolution before release preflight")
    return {"sbomSha256": hashes, "zapAlertRuleCounts": counts}


def review_reference(value, confirmed):
    if confirmed != "true" or not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:/#-]{0,127}", value):
        raise ValueError("Explicit review confirmation and a non-sensitive reference are required")
    return value


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    collect = sub.add_parser("collect")
    collect.add_argument("--output", type=Path, required=True)
    verify = sub.add_parser("verify")
    verify.add_argument("--runs", type=Path, required=True)
    verify.add_argument("--sbom-dir", type=Path, required=True)
    verify.add_argument("--zap-dir", type=Path, required=True)
    verify.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.unlink(missing_ok=True)
    try:
        identity = candidate()
        if args.command == "collect":
            manifest = collect_runs(identity)
            write_json(args.output, manifest)
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
                for key in ("sbom", "dast"):
                    output.write(f"{key}_run={manifest['checks'][key]['id']}\n")
            print("Required same-commit workflow runs succeeded.")
        else:
            manifest = read_json(args.runs)
            check_manifest(manifest, identity)
            evidence = verify_artifacts(identity, args.sbom_dir, args.zap_dir)
            reference = review_reference(os.environ.get("RELEASE_REVIEW_REFERENCE"), os.environ.get("RELEASE_REVIEW_CONFIRMED"))
            write_json(args.output, {
                **manifest,
                "evidence": evidence,
                "manualReviewReference": reference,
                "manualReviewActor": os.environ["GITHUB_ACTOR"],
                "result": "evidence_verified",
                "scope": "Unsigned preflight evidence; not deployment, independent approval or compliance certification",
            })
            print("Same-commit artifact evidence validated.")
    except ValueError as error:
        # The scripts only raise fixed, non-sensitive review messages.
        print(f"Release preflight blocked: {error}", file=sys.stderr)
        return 1
    except (OSError, KeyError, TypeError, AttributeError, subprocess.SubprocessError) as error:
        print(f"Release preflight could not complete ({type(error).__name__})", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
