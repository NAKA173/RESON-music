"""Validate exception records and expiry. Never grants a release waiver."""
import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
FIELDS = {
    "id", "reference", "scope", "severity", "justification", "riskOwner",
    "compensatingControl", "approvedBy", "approvedOn", "expiresOn", "evidenceRef",
}
SEVERITIES = {"informational", "low", "medium", "high", "critical"}


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("expected YYYY-MM-DD")
    return date.fromisoformat(value)


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def validate(document, today=None):
    today = today or datetime.now(timezone.utc).date()
    if (not isinstance(document, dict) or set(document) != {"schemaVersion", "exceptions"}
            or type(document["schemaVersion"]) is not int or document["schemaVersion"] != 1
            or not isinstance(document["exceptions"], list)):
        return ["Invalid exception register structure or version"]
    errors, seen = [], set()
    for index, entry in enumerate(document["exceptions"], 1):
        label = f"Exception row {index}"
        if not isinstance(entry, dict) or set(entry) != FIELDS:
            errors.append(f"{label}: missing or unexpected fields")
            continue
        if any(not isinstance(value, str) or not value.strip() for value in entry.values()):
            errors.append(f"{label}: every field must be nonempty text")
            continue
        identifier = entry["id"]
        if not re.fullmatch(r"EXC-[A-Z0-9][A-Z0-9-]{0,63}", identifier) or identifier in seen:
            errors.append(f"{label}: invalid or duplicate exception ID")
        seen.add(identifier)
        if entry["severity"] not in SEVERITIES:
            errors.append(f"{label}: invalid severity")
        try:
            approved = parse_date(entry["approvedOn"])
            expires = parse_date(entry["expiresOn"])
        except ValueError:
            errors.append(f"{label}: invalid approval or expiry date")
            continue
        if approved > today:
            errors.append(f"{label}: approval is in the future")
        if expires <= approved:
            errors.append(f"{label}: expiry must follow approval")
        if expires <= today:
            errors.append(f"{label}: exception has expired")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, default=ROOT / "security/policies/exceptions.json")
    args = parser.parse_args()
    try:
        doc = json.loads(args.file.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        errors = validate(doc)
    except (OSError, ValueError, TypeError):
        print("Exception register unreadable or malformed", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("Exception records are structurally valid and unexpired; no waiver or release approval implied.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
