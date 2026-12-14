"""Validate npm-generated SBOMs against immutable official JSON schemas."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
from urllib.request import urlopen

from jsonschema import Draft7Validator
from referencing import Registry, Resource

# Pinned upstream release commits and Git blob identities.
CDX_COMMIT = "c320fc0f0b46873864927d9d5684eea7ba439728"
SPDX_COMMIT = "aadf3b0b8dbbabdb4d880b0fc714255fea436ff7"
CDX_BASE = f"https://raw.githubusercontent.com/CycloneDX/specification/{CDX_COMMIT}/schema/"
SPDX_BASE = f"https://raw.githubusercontent.com/spdx/spdx-spec/{SPDX_COMMIT}/schemas/"
CDX_ID = "http://cyclonedx.org/schema/bom-1.5.schema.json"
SPDX_ID = "http://spdx.org/rdf/terms/2.3"
SCHEMAS = (
    (CDX_BASE + "bom-1.5.schema.json", "c149728127117c39317b795032ed6e9a92e2f950", CDX_ID),
    (CDX_BASE + "spdx.schema.json", "f04d013c74c48de35726e93e367f0f738f51135d", "http://cyclonedx.org/schema/spdx.schema.json"),
    (CDX_BASE + "jsf-0.82.schema.json", "f46bfb1e52731ad1280123ff3e2bd29bd18d4bc2", "http://cyclonedx.org/schema/jsf-0.82.schema.json"),
    (SPDX_BASE + "spdx-schema.json", "ee61e6686e885f8139c132647fd0b4f483b8fb81", SPDX_ID),
)
MAX_SCHEMA_BYTES = 2_000_000


def git_blob_id(raw):
    header = f"blob {len(raw)}\0".encode("ascii")
    return hashlib.sha1(header + raw, usedforsecurity=False).hexdigest()


def load_schema(raw, expected_blob, expected_id):
    if git_blob_id(raw) != expected_blob:
        raise ValueError("Official schema blob identity mismatch")
    schema = json.loads(raw)
    if schema.get("$id") != expected_id:
        raise ValueError("Official schema ID mismatch")
    Draft7Validator.check_schema(schema)
    return schema


def fetch_schema(url, expected_blob, expected_id):
    with urlopen(url, timeout=30) as response:
        raw = response.read(MAX_SCHEMA_BYTES + 1)
    if len(raw) > MAX_SCHEMA_BYTES:
        raise ValueError("Official schema exceeds size limit")
    return load_schema(raw, expected_blob, expected_id)


def registry_for(schemas):
    # No network retrieval callback: unknown remote references fail closed.
    return Registry().with_resources(
        (schema_id, Resource.from_contents(schema))
        for schema_id, schema in schemas.items()
    )


def validate_document(document, schema, registry):
    # Limit printed details to structural locations/keyword, not dependency values.
    return [
        {"path": list(error.absolute_path), "keyword": str(error.validator)}
        for error in Draft7Validator(schema, registry=registry).iter_errors(document)
    ]


def require_versions(cdx, spdx):
    if not isinstance(cdx, dict) or cdx.get("specVersion") != "1.5" or cdx.get("bomFormat") != "CycloneDX":
        raise ValueError("Expected CycloneDX 1.5; review schema pins before supporting a new version")
    if not isinstance(spdx, dict) or spdx.get("spdxVersion") != "SPDX-2.3":
        raise ValueError("Expected SPDX 2.3; review schema pins before supporting a new version")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cyclonedx", type=Path, default=Path("sbom.cdx.json"))
    parser.add_argument("--spdx", type=Path, default=Path("sbom.spdx.json"))
    parser.add_argument("--output", type=Path, default=Path("sbom-validation.json"))
    args = parser.parse_args()
    # Remove stale success evidence before starting.
    args.output.unlink(missing_ok=True)
    try:
        cdx_raw, spdx_raw = args.cyclonedx.read_bytes(), args.spdx.read_bytes()
        cdx, spdx = json.loads(cdx_raw), json.loads(spdx_raw)
        require_versions(cdx, spdx)
        schemas = {
            schema_id: fetch_schema(url, blob, schema_id)
            for url, blob, schema_id in SCHEMAS
        }
        registry = registry_for(schemas)
        errors = {
            "cyclonedx": validate_document(cdx, schemas[CDX_ID], registry),
            "spdx": validate_document(spdx, schemas[SPDX_ID], registry),
        }
        for name, problems in errors.items():
            if problems:
                print(f"{name}: {len(problems)} schema violations; first 20 locations: {json.dumps(problems[:20])}", file=sys.stderr)
        if any(errors.values()):
            return 1
        evidence = {
            "schemaVersion": 1,
            "sourceCommit": os.environ.get("GITHUB_SHA"),
            "result": "valid",
            "checks": [
                {"format": "CycloneDX", "version": "1.5", "sha256": hashlib.sha256(cdx_raw).hexdigest(), "schemaCommit": CDX_COMMIT},
                {"format": "SPDX", "version": "2.3", "sha256": hashlib.sha256(spdx_raw).hexdigest(), "schemaCommit": SPDX_COMMIT},
            ],
            "scope": "JSON Schema validation only; does not establish completeness, vulnerability status, or signed provenance",
        }
        args.output.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    except Exception as error:
        # A failed download, unknown schema reference, or invalid input must fail CI.
        if isinstance(error, ValueError) and str(error).startswith(("Official schema", "Expected ")):
            print(str(error), file=sys.stderr)
        else:
            print(f"SBOM schema validation could not complete ({type(error).__name__})", file=sys.stderr)
        return 1
    print("CycloneDX 1.5 and SPDX 2.3 official JSON Schema checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
