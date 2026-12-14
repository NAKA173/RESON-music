"""Check ASVS inventory integrity; release mode additionally checks review state."""
import argparse
import csv
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
FIELDS = ["requirement_id", "level", "applicability", "status", "owner", "evidence", "notes"]
SCOPES = {"review_required", "applicable", "not_applicable"}
STATES = {"unassessed", "planned", "implemented", "verified", "accepted_risk", "not_applicable"}


def validate(catalogue_path, assessment_path, release=False):
    catalogue = json.loads(Path(catalogue_path).read_text(encoding="utf-8"))
    records = catalogue["requirements"]
    expected = {item["id"]: str(item["level"]) for item in records}
    if catalogue["version"] != "5.0.0" or len(expected) != 345 or len(records) != 345:
        return ["Unexpected ASVS 5.0.0 catalogue"]
    errors, seen = [], set()
    with open(assessment_path, encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != FIELDS:
            return ["Unexpected assessment CSV header"]
        for number, row in enumerate(reader, 2):
            if None in row or any(value is None for value in row.values()):
                errors.append(f"Line {number}: invalid column count")
                continue
            rid = row["requirement_id"]
            if rid not in expected or rid in seen or expected.get(rid) != row["level"]:
                errors.append(f"Line {number}: unknown or duplicate ID or level mismatch")
            seen.add(rid)
            scope, status = row["applicability"], row["status"]
            if scope not in SCOPES or status not in STATES:
                errors.append(f"{rid}: invalid applicability or status")
                continue
            if status == "verified" and (scope != "applicable" or not row["owner"].strip() or not row["evidence"].strip()):
                errors.append(f"{rid}: verified requires applicability, owner and evidence")
            if (scope == "not_applicable") != (status == "not_applicable"):
                errors.append(f"{rid}: inconsistent non-applicability")
            if status == "not_applicable" and (not row["owner"].strip() or not row["notes"].strip()):
                errors.append(f"{rid}: non-applicability requires owner and rationale")
            if status == "accepted_risk" and (scope != "applicable" or not row["owner"].strip() or not row["notes"].strip()):
                errors.append(f"{rid}: accepted risk requires owner and rationale")
            if release and (scope == "review_required" or status not in {"verified", "not_applicable"}):
                errors.append(f"{rid}: unresolved release assessment")
    missing = set(expected) - seen
    if missing:
        errors.append(f"{len(missing)} missing ASVS requirements")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", action="store_true")
    parser.add_argument("--catalogue", type=Path, default=ROOT / "security/asvs/catalogue.json")
    parser.add_argument("--file", type=Path, default=ROOT / "security/asvs/requirements.csv")
    args = parser.parse_args()
    try:
        errors = validate(args.catalogue, args.file, args.release)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"ASVS register unreadable: {exc}", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("ASVS register checks passed; this is not compliance certification.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
